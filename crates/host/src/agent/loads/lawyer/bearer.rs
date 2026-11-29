//! The sign-in's token of a remote server that asks for a browser sign-in (OAuth), for one
//! session: read on the launch-prep thread ([`bearers`]), then added to the server's headers as
//! `Authorization` ([`with_bearer`]) unless the lawyer's own headers set one.

use std::collections::BTreeMap;

use clauseo_connectors::{SecretStore, ToolAuthError, ToolSignIn};
use clauseo_settings::McpValue;
use zeroize::Zeroizing;

use super::{McpSecrets, Unfilled, header_value_ok};

/// Each server's token from `sign_in` (refreshed when near its end), as `Bearer <token>`. A
/// server with no sign-in saved, or whose refresh the service refused, needs one; one whose
/// refresh did not get through (or with no keychain or sign-in wired) is only left out.
pub(super) fn bearers(
    secrets: &mut McpSecrets,
    sign_in: Option<&ToolSignIn>,
    store: Option<&dyn SecretStore>,
    wanted: Vec<(String, String)>,
) {
    let (Some(sign_in), Some(store)) = (sign_in, store) else {
        return;
    };
    for (name, url) in wanted {
        match sign_in.bearer(store, (&name, &url)) {
            Ok(bearer) => {
                let value = Zeroizing::new(format!("Bearer {}", bearer.0.expose()));
                secrets.bearers.insert(name.clone(), value);
                secrets.sign_ins.insert(name, true);
            }
            Err(ToolAuthError::NotSignedIn | ToolAuthError::SignInNeeded) => {
                secrets.sign_ins.insert(name, false);
            }
            Err(error) => {
                tracing::warn!(server = name.as_str(), %error, "an MCP server's sign-in token was not read");
            }
        }
    }
}

/// Whether `headers` set `Authorization` (in any case).
pub(super) fn has_authorization(headers: &BTreeMap<String, McpValue>) -> bool {
    headers
        .keys()
        .any(|name| name.eq_ignore_ascii_case("authorization"))
}

/// `headers` with the sign-in's `Authorization`, or `None` (logged) when the prep got no token.
pub(super) fn with_bearer(
    name: &str,
    mut headers: Vec<(String, String)>,
    secrets: &McpSecrets,
) -> Result<Option<Vec<(String, String)>>, Unfilled> {
    match secrets.bearers.get(name) {
        Some(value) if header_value_ok(value) => {
            headers.push(("Authorization".to_owned(), value.as_str().to_owned()));
            Ok(Some(headers))
        }
        Some(_) => Err(Unfilled::Missing("Authorization".to_owned())),
        None => {
            let why = match secrets.sign_ins.get(name) {
                Some(false) => "it needs a browser sign-in",
                _ => "its sign-in's token was not read",
            };
            tracing::warn!(
                server = name,
                why,
                "an MCP server that asks for a sign-in has no token; it is left out of this session"
            );
            Ok(None)
        }
    }
}

/// Whether the filled headers already set `Authorization` (in any case).
pub(super) fn has_authorization_sent(headers: &[(String, String)]) -> bool {
    headers
        .iter()
        .any(|(name, _)| name.eq_ignore_ascii_case("authorization"))
}
