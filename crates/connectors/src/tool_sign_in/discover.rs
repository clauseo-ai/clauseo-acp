//! How a tool's sign-in finds its service (the MCP authorization spec):
//!
//! 1. An unauthenticated MCP `initialize` POST to the server ([`probe`]). A 401's
//!    `WWW-Authenticate` may name `resource_metadata` and `scope` ([`Challenge`]).
//! 2. The protected resource metadata (RFC 9728): that `resource_metadata`, else
//!    `/.well-known/oauth-protected-resource{path}`, then at the root. Its `resource` must be the
//!    server's URL (same origin and path, a trailing `/` aside); its first
//!    `authorization_servers` entry is the issuer.
//! 3. The authorization server metadata (RFC 8414): `/.well-known/oauth-authorization-server`
//!    with the issuer's path inserted, then `OpenID`'s `openid-configuration` (inserted, then
//!    appended). Its `issuer` must be the one asked for (§3.3), `S256` must be among its
//!    `code_challenge_methods_supported` and it must name a `registration_endpoint`; without one
//!    the service is [`ToolSignInError::Unsupported`].
//!
//! Every URL passes the [`AddressGuard`](super::AddressGuard); every answer must be a 200
//! JSON object of at most [`MAX_METADATA`] bytes. Errors name the step, never a URL.

use serde_json::Value;
use url::Url;

use super::{ToolSignIn, ToolSignInError};
use crate::http::SendBody;

/// The most of a metadata document read.
pub(crate) const MAX_METADATA: u64 = 64 * 1024;

/// The `initialize` a probe sends: no session, no token.
const INITIALIZE: &[u8] = br#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"Clauseo","version":"1"}}}"#;

/// What a 401's `WWW-Authenticate` says (RFC 9728 §5.1, RFC 6750 §3).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Challenge {
    pub(crate) resource_metadata: Option<String>,
    pub(crate) scope: Option<String>,
}

/// What an unauthenticated `initialize` got.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Answered {
    /// 401, with its challenge.
    Unauthorized(Challenge),
    /// Any other status.
    Other(u16),
}

/// The endpoints and choices a sign-in goes on with.
#[derive(Debug, Clone)]
pub(crate) struct Found {
    /// The server's URL, as checked.
    pub(crate) server: Url,
    /// The RFC 8707 `resource`.
    pub(crate) resource: String,
    /// The issuer, as its metadata names it (the callback's `iss` must be this).
    pub(crate) issuer: String,
    pub(crate) authorization_endpoint: Url,
    pub(crate) token_endpoint: Url,
    pub(crate) registration_endpoint: Url,
    /// Whether the service says it sends `iss` on its callback (RFC 9207).
    pub(crate) sends_iss: bool,
    /// The `scope` to ask for, if any.
    pub(crate) scope: Option<String>,
}

/// Step 1: one unauthenticated `initialize` POST; its body is never read.
pub(crate) fn probe(client: &ToolSignIn, server_url: &str) -> Result<Answered, ToolSignInError> {
    let reply = client.agents.send(
        ("POST", server_url, "the server"),
        &[
            ("Accept", "application/json, text/event-stream"),
            ("MCP-Protocol-Version", "2025-06-18"),
        ],
        SendBody::Json(INITIALIZE),
        client.timeout,
        None,
    )?;
    Ok(if reply.status == 401 {
        Answered::Unauthorized(challenge(reply.www_authenticate.as_deref().unwrap_or("")))
    } else {
        Answered::Other(reply.status)
    })
}

/// Steps 1 to 3 for the server at `server_url`.
pub(crate) fn discover(client: &ToolSignIn, server_url: &str) -> Result<Found, ToolSignInError> {
    let server = client.agents.guard().check(server_url, "the server")?;
    let challenge = match probe(client, server_url)? {
        Answered::Unauthorized(challenge) => challenge,
        Answered::Other(_) => Challenge::default(),
    };
    let what = "protected resource metadata";
    let prm = match &challenge.resource_metadata {
        Some(url) => get_json(client, url, what)?,
        None => first_json(
            client,
            &well_known(&server, "oauth-protected-resource"),
            what,
        )?,
    };
    let resource = text(&prm, "resource", what)?;
    if !same_resource(&resource, &server) {
        return Err(refused(what, "resource is not the server's URL"));
    }
    let issuer = prm
        .get("authorization_servers")
        .and_then(Value::as_array)
        .and_then(|list| list.first())
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| refused(what, "authorization_servers is empty"))?;
    let issuer_url = client.agents.guard().check(&issuer, "the issuer")?;
    let what = "authorization server metadata";
    let mut candidates = well_known(&issuer_url, "oauth-authorization-server");
    candidates.extend(well_known(&issuer_url, "openid-configuration"));
    if let Some(appended) = openid_appended(&issuer_url) {
        candidates.push(appended);
    }
    candidates.dedup();
    let asm = first_json(client, &candidates, what)?;
    let named = text(&asm, "issuer", what)?;
    if !same_issuer(&named, &issuer) {
        return Err(ToolSignInError::IssuerMismatch);
    }
    let issuer = named;
    if !list_has(&asm, "code_challenge_methods_supported", "S256") {
        return Err(ToolSignInError::Unsupported(
            "the service does not offer PKCE S256".to_owned(),
        ));
    }
    let Some(registration) = asm.get("registration_endpoint").and_then(Value::as_str) else {
        return Err(ToolSignInError::Unsupported(
            "the service lets no new app register".to_owned(),
        ));
    };
    let guard = client.agents.guard();
    let endpoint = |name: &str| -> Result<Url, ToolSignInError> {
        guard.check(&text(&asm, name, what)?, name)
    };
    let scope = challenge.scope.or_else(|| {
        let list = prm.get("scopes_supported")?.as_array()?;
        let scopes: Vec<&str> = list.iter().filter_map(Value::as_str).collect();
        (!scopes.is_empty()).then(|| scopes.join(" "))
    });
    Ok(Found {
        server,
        resource,
        issuer,
        authorization_endpoint: endpoint("authorization_endpoint")?,
        token_endpoint: endpoint("token_endpoint")?,
        registration_endpoint: guard.check(registration, "registration_endpoint")?,
        sends_iss: asm
            .get("authorization_response_iss_parameter_supported")
            .and_then(Value::as_bool)
            == Some(true),
        scope,
    })
}

/// A challenge's `resource_metadata` and `scope`: every `name=value` or `name="value"` pair of
/// the header, whichever scheme it follows (only Bearer's carry these names).
pub(crate) fn challenge(header: &str) -> Challenge {
    let mut found = Challenge::default();
    let bytes = header.as_bytes();
    let mut at = 0;
    while at < bytes.len() {
        let Some(eq) = header[at..].find('=').map(|eq| at + eq) else {
            break;
        };
        let name = header[at..eq]
            .rsplit(|c: char| c == ',' || c.is_ascii_whitespace())
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase();
        let (value, next) = value_at(header, eq + 1);
        match name.as_str() {
            "resource_metadata" if found.resource_metadata.is_none() => {
                found.resource_metadata = Some(value);
            }
            "scope" if found.scope.is_none() && !value.is_empty() => found.scope = Some(value),
            _ => {}
        }
        at = next.max(eq + 1);
    }
    found
}

/// The value starting at `from` (a quoted string, `\` escapes undone, or a token up to `,`),
/// and where the text after it starts.
fn value_at(header: &str, from: usize) -> (String, usize) {
    let rest = &header[from..];
    let trimmed = rest.trim_start();
    let start = from + (rest.len() - trimmed.len());
    if let Some(quoted) = trimmed.strip_prefix('"') {
        let mut value = String::new();
        let mut chars = quoted.char_indices();
        while let Some((index, c)) = chars.next() {
            match c {
                '"' => return (value, start + 1 + index + 1),
                '\\' => {
                    if let Some((_, escaped)) = chars.next() {
                        value.push(escaped);
                    }
                }
                other => value.push(other),
            }
        }
        (value, header.len())
    } else {
        let end = trimmed.find(',').unwrap_or(trimmed.len());
        (trimmed[..end].trim().to_owned(), start + end)
    }
}

/// `/.well-known/<name>` with `url`'s path inserted after it (a trailing `/` dropped), then at
/// the root when the path is not empty (RFC 8414 §3.1, RFC 9728 §3.1).
fn well_known(url: &Url, name: &str) -> Vec<String> {
    let origin = url.origin().ascii_serialization();
    let path = url.path().trim_end_matches('/');
    let mut urls = vec![format!("{origin}/.well-known/{name}{path}")];
    if !path.is_empty() {
        urls.push(format!("{origin}/.well-known/{name}"));
    }
    urls
}

/// `OpenID` Connect Discovery's own form for an issuer with a path: the path, then
/// `/.well-known/openid-configuration`.
fn openid_appended(issuer: &Url) -> Option<String> {
    let path = issuer.path().trim_end_matches('/');
    (!path.is_empty()).then(|| {
        format!(
            "{}{path}/.well-known/openid-configuration",
            issuer.origin().ascii_serialization()
        )
    })
}

/// Whether `resource` names the server at `server`: the same origin and path, a trailing `/`
/// aside, no query or fragment of its own beyond the server's.
pub(crate) fn same_resource(resource: &str, server: &Url) -> bool {
    let Ok(named) = Url::parse(resource) else {
        return false;
    };
    named.origin() == server.origin()
        && named.path().trim_end_matches('/') == server.path().trim_end_matches('/')
        && named.fragment().is_none()
}

/// Whether the metadata's `issuer` is the one asked for: identical, or the same URL once parsed
/// (`https://a` and `https://a/`).
fn same_issuer(named: &str, asked: &str) -> bool {
    named == asked || matches!((Url::parse(named), Url::parse(asked)), (Ok(a), Ok(b)) if a == b)
}

/// The first of `urls` that answers a metadata document; the last failure otherwise.
fn first_json(client: &ToolSignIn, urls: &[String], what: &str) -> Result<Value, ToolSignInError> {
    let mut last = refused(what, "no address to ask");
    for url in urls {
        match get_json(client, url, what) {
            Ok(value) => return Ok(value),
            // A refused address is refused for good: the next candidate is on the same host.
            Err(error @ ToolSignInError::Refused(_)) => return Err(error),
            Err(error) => last = error,
        }
    }
    Err(last)
}

/// A metadata document: 200 and a JSON object of at most [`MAX_METADATA`] bytes.
fn get_json(client: &ToolSignIn, url: &str, what: &str) -> Result<Value, ToolSignInError> {
    let reply = client.agents.send(
        ("GET", url, what),
        &[("Accept", "application/json")],
        SendBody::None,
        client.timeout,
        Some(MAX_METADATA),
    )?;
    if reply.status != 200 {
        return Err(ToolSignInError::Discovery(format!(
            "{what}: HTTP {}",
            reply.status
        )));
    }
    match serde_json::from_slice::<Value>(&reply.body) {
        Ok(value) if value.is_object() => Ok(value),
        _ => Err(ToolSignInError::Discovery(format!(
            "{what}: not a JSON object"
        ))),
    }
}

/// `value[name]` as text, or why not.
fn text(value: &Value, name: &str, what: &str) -> Result<String, ToolSignInError> {
    value
        .get(name)
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| refused(what, &format!("{name} missing")))
}

/// Whether `value[name]` is an array holding the string `item`.
fn list_has(value: &Value, name: &str, item: &str) -> bool {
    value
        .get(name)
        .and_then(Value::as_array)
        .is_some_and(|list| list.iter().any(|entry| entry.as_str() == Some(item)))
}

fn refused(what: &str, why: &str) -> ToolSignInError {
    ToolSignInError::Discovery(format!("{what}: {why}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_challenge_gives_its_resource_metadata_and_scope() {
        let found = challenge(
            r#"Bearer error="invalid_token", resource_metadata="https://x.example/.well-known/oauth-protected-resource/mcp", scope="read write""#,
        );
        assert_eq!(
            found.resource_metadata.as_deref(),
            Some("https://x.example/.well-known/oauth-protected-resource/mcp")
        );
        assert_eq!(found.scope.as_deref(), Some("read write"));
        let bare = challenge("Bearer realm=mcp, resource_metadata=https://x.example/prm");
        assert_eq!(
            bare.resource_metadata.as_deref(),
            Some("https://x.example/prm")
        );
        assert_eq!(bare.scope, None);
        assert_eq!(challenge("Basic"), Challenge::default());
        assert_eq!(
            challenge(r#"Bearer scope="a\"b"#).scope.as_deref(),
            Some("a\"b")
        );
    }

    #[test]
    fn well_known_inserts_the_path_then_tries_the_root() {
        let url = Url::parse("https://mcp.example.com/mcp/").unwrap();
        assert_eq!(
            well_known(&url, "oauth-protected-resource"),
            [
                "https://mcp.example.com/.well-known/oauth-protected-resource/mcp",
                "https://mcp.example.com/.well-known/oauth-protected-resource",
            ]
        );
        let root = Url::parse("https://mcp.courtlistener.com/").unwrap();
        assert_eq!(
            well_known(&root, "oauth-authorization-server"),
            ["https://mcp.courtlistener.com/.well-known/oauth-authorization-server"]
        );
        assert_eq!(openid_appended(&root), None);
        let tenant = Url::parse("https://as.example.com/t1").unwrap();
        assert_eq!(
            openid_appended(&tenant).as_deref(),
            Some("https://as.example.com/t1/.well-known/openid-configuration")
        );
    }

    #[test]
    fn a_resource_and_an_issuer_match_a_trailing_slash_aside() {
        let server = Url::parse("https://mcp.courtlistener.com").unwrap();
        assert!(same_resource("https://mcp.courtlistener.com/", &server));
        let server = Url::parse("https://mcp.notion.com/mcp").unwrap();
        assert!(same_resource("https://mcp.notion.com/mcp", &server));
        assert!(!same_resource("https://mcp.notion.com/other", &server));
        assert!(!same_resource("https://evil.example/mcp", &server));
        assert!(same_issuer("https://indiacos.com", "https://indiacos.com/"));
        assert!(!same_issuer(
            "https://other.example",
            "https://indiacos.com"
        ));
    }
}
