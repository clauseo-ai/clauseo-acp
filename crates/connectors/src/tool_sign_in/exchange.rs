//! A tool's sign-in at the service: Clauseo's registration (RFC 7591), the code's exchange and
//! the refresh (RFC 6749 §4.1.3, §6), each with `resource` (RFC 8707). Every answer is capped
//! at [`MAX_ANSWER`] bytes and zeroed on drop; an error names the step and, from the service,
//! only an RFC 6749 error code, never its text or a token.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use serde_json::Value;
use url::Url;
use zeroize::Zeroizing;

use super::saved::{ClientAuth, Saved};
use super::{ToolSignIn, ToolSignInError};
use crate::credential::WireSecret;
use crate::http::SendBody;
use crate::oauth::{encode_form, oauth_error_code};
use crate::secret::Secret;

/// The most of a registration or token answer read.
pub(crate) const MAX_ANSWER: u64 = 64 * 1024;

/// Who Clauseo is at the service, from its registration.
#[derive(Clone)]
pub(crate) struct Client {
    pub(crate) id: String,
    pub(crate) secret: Option<Secret>,
    pub(crate) auth: ClientAuth,
}

#[derive(Deserialize)]
struct Registered {
    client_id: Option<String>,
    client_secret: Option<WireSecret>,
    token_endpoint_auth_method: Option<String>,
}

/// Registers Clauseo with `redirect_uri`: a public client (`none`), keeping a secret the
/// service gives anyway, and the method it says to use with it.
pub(crate) fn register(
    client: &ToolSignIn,
    endpoint: &Url,
    redirect_uri: &str,
) -> Result<Client, ToolSignInError> {
    let body = serde_json::json!({
        "client_name": "Clauseo",
        "redirect_uris": [redirect_uri],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    });
    let body = serde_json::to_vec(&body)
        .map_err(|_unsaid| ToolSignInError::Registration("not encoded".to_owned()))?;
    let reply = client.agents.send(
        ("POST", endpoint.as_str(), "registration_endpoint"),
        &[("Accept", "application/json")],
        SendBody::Json(&body),
        client.timeout,
        Some(MAX_ANSWER),
    )?;
    if !matches!(reply.status, 200 | 201) {
        return Err(ToolSignInError::Registration(format!(
            "HTTP {} ({})",
            reply.status,
            oauth_error_code(&reply.body)
        )));
    }
    let answer: Registered = serde_json::from_slice(&reply.body)
        .map_err(|_unsaid| ToolSignInError::Registration("the answer did not parse".to_owned()))?;
    let id = answer
        .client_id
        .filter(|id| !id.is_empty())
        .ok_or_else(|| ToolSignInError::Registration("no client_id".to_owned()))?;
    let secret = answer
        .client_secret
        .map(|secret| secret.0)
        .filter(|secret| !secret.is_empty());
    let auth = match (&secret, answer.token_endpoint_auth_method.as_deref()) {
        (None, _) | (Some(_), Some("none")) => ClientAuth::None,
        (Some(_), Some("client_secret_basic")) => ClientAuth::ClientSecretBasic,
        (Some(_), _) => ClientAuth::ClientSecretPost,
    };
    Ok(Client { id, secret, auth })
}

/// What the code's exchange sends besides the client.
pub(crate) struct Grant<'a> {
    pub(crate) code: &'a Secret,
    pub(crate) redirect_uri: &'a str,
    pub(crate) verifier: &'a Secret,
}

/// Tokens a token endpoint answered.
pub(crate) struct Tokens {
    pub(crate) access_token: Secret,
    pub(crate) refresh_token: Option<Secret>,
    pub(crate) expires_at: Option<u64>,
    pub(crate) scope: Option<String>,
}

#[derive(Deserialize)]
struct TokenIn {
    access_token: Option<WireSecret>,
    token_type: Option<String>,
    expires_in: Option<Value>,
    refresh_token: Option<WireSecret>,
    scope: Option<String>,
}

/// Why a token request failed.
pub(crate) enum TokenFailed {
    /// The service answered 400 or 401 with `invalid_grant` (RFC 6749 §5.2): the code, or the
    /// refresh token, is no longer good.
    Refused(String),
    /// Anything else: the network, a 5xx, another error code (`invalid_client`,
    /// `invalid_request`, …, which a service also answers while it is misconfigured or busy),
    /// an answer that did not parse.
    Other(ToolSignInError),
}

/// The code for tokens.
pub(crate) fn exchange(
    client: &ToolSignIn,
    (endpoint, resource): (&str, &str),
    who: &Client,
    code: &Grant<'_>,
) -> Result<Tokens, TokenFailed> {
    let pairs = [
        ("grant_type", "authorization_code"),
        ("code", code.code.expose()),
        ("redirect_uri", code.redirect_uri),
        ("code_verifier", code.verifier.expose()),
        ("resource", resource),
    ];
    token_request(client, endpoint, who, &pairs)
}

/// A refresh of `saved`'s tokens; a service that sends no new refresh token keeps the old one.
/// The caller asks only with a refresh token; without one this is `Other`, nothing refused.
pub(crate) fn refresh(client: &ToolSignIn, saved: &Saved) -> Result<Tokens, TokenFailed> {
    let Some(refresh_token) = &saved.refresh_token else {
        return Err(TokenFailed::Other(ToolSignInError::Exchange(
            "no refresh token".to_owned(),
        )));
    };
    let pairs = [
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh_token.expose()),
        ("resource", saved.resource.as_str()),
    ];
    let who = Client {
        id: saved.client_id.clone(),
        secret: saved.client_secret.clone(),
        auth: saved.auth,
    };
    let mut tokens = token_request(client, &saved.token_endpoint, &who, &pairs)?;
    if tokens.refresh_token.is_none() {
        tokens.refresh_token = Some(refresh_token.clone());
    }
    Ok(tokens)
}

/// One POST to the token endpoint, with the client's id (and secret, as it registered).
fn token_request(
    client: &ToolSignIn,
    endpoint: &str,
    who: &Client,
    pairs: &[(&str, &str)],
) -> Result<Tokens, TokenFailed> {
    let mut form: Vec<(&str, &str)> = pairs.to_vec();
    let mut basic = None;
    match (who.auth, &who.secret) {
        (ClientAuth::ClientSecretBasic, Some(secret)) => {
            let pair = Zeroizing::new(format!(
                "{}:{}",
                form_part(&who.id).as_str(),
                form_part(secret.expose()).as_str()
            ));
            basic = Some(Zeroizing::new(format!("Basic {}", STANDARD.encode(&*pair))));
        }
        (ClientAuth::ClientSecretPost, Some(secret)) => {
            form.push(("client_id", &who.id));
            form.push(("client_secret", secret.expose()));
        }
        _ => form.push(("client_id", &who.id)),
    }
    let body = encode_form(&form);
    let mut headers = vec![("Accept", "application/json")];
    if let Some(basic) = &basic {
        headers.push(("Authorization", basic.as_str()));
    }
    let reply = client
        .agents
        .send(
            ("POST", endpoint, "token_endpoint"),
            &headers,
            SendBody::Form(&body),
            client.timeout,
            Some(MAX_ANSWER),
        )
        .map_err(TokenFailed::Other)?;
    match reply.status {
        200 => parse(&reply.body, client.unix_now())
            .map_err(|why| TokenFailed::Other(ToolSignInError::Exchange(why))),
        400 | 401 => {
            let code = oauth_error_code(&reply.body);
            let why = format!("HTTP {} ({code})", reply.status);
            if code == "invalid_grant" {
                Err(TokenFailed::Refused(why))
            } else {
                Err(TokenFailed::Other(ToolSignInError::Exchange(why)))
            }
        }
        status => Err(TokenFailed::Other(ToolSignInError::Exchange(format!(
            "the token endpoint answered HTTP {status}"
        )))),
    }
}

/// RFC 6749 §2.3.1: the id and secret are form-encoded before Basic joins them.
fn form_part(text: &str) -> Zeroizing<String> {
    Zeroizing::new(url::form_urlencoded::byte_serialize(text.as_bytes()).collect())
}

/// A token answer: `access_token`, `token_type` `bearer` (any case), and when given
/// `expires_in` (a number or numeric text), `refresh_token` and `scope`. The error names the
/// missing part, never a value.
fn parse(body: &[u8], now_unix: u64) -> Result<Tokens, String> {
    let answer: TokenIn = serde_json::from_slice(body)
        .map_err(|err| format!("the token answer did not parse ({:?})", err.classify()))?;
    if !answer
        .token_type
        .is_some_and(|kind| kind.eq_ignore_ascii_case("bearer"))
    {
        return Err("the token type is not bearer".to_owned());
    }
    let access_token = answer
        .access_token
        .map(|token| token.0)
        .filter(|token| !token.is_empty())
        .ok_or_else(|| "the token answer has no access_token".to_owned())?;
    let expires_at = answer
        .expires_in
        .and_then(|value| {
            value
                .as_u64()
                .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
        })
        .map(|seconds| now_unix.saturating_add(seconds));
    Ok(Tokens {
        access_token,
        refresh_token: answer
            .refresh_token
            .map(|token| token.0)
            .filter(|token| !token.is_empty()),
        expires_at,
        scope: answer.scope,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_token_answer_needs_only_a_bearer_access_token() {
        let tokens = parse(br#"{"access_token":"at","token_type":"Bearer"}"#, 5).unwrap();
        assert_eq!(tokens.access_token.expose(), "at");
        assert!(tokens.refresh_token.is_none() && tokens.expires_at.is_none());
        let tokens = parse(
            br#"{"access_token":"at","token_type":"bearer","expires_in":"60","refresh_token":"rt","scope":"a"}"#,
            5,
        )
        .unwrap();
        assert_eq!(tokens.expires_at, Some(65));
        assert_eq!(tokens.scope.as_deref(), Some("a"));
        for refused in [
            &br#"{"access_token":"secret-at","token_type":"mac"}"#[..],
            br#"{"token_type":"Bearer","refresh_token":"secret-rt"}"#,
            b"secret-at",
        ] {
            let error = parse(refused, 0).err().unwrap();
            assert!(!error.contains("secret"), "{error}");
        }
    }
}
