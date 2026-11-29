//! A tool's sign-in as its keychain item holds it ([`Saved`]): one small JSON per server,
//! `{"v":1,"client_id":..,"client_secret":..,"auth":"none","token_endpoint":..,"issuer":..,
//! "resource":..,"access_token":..,"refresh_token":..,"expires_at":<unix s>,"scope":..}`.
//! The secrets are [`Secret`]s, read straight from the JSON and written from a buffer zeroed on
//! drop; `Debug` prints none of them. An item that does not parse reads as none.

use std::fmt;

use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::credential::WireSecret;
use crate::error::StoreError;
use crate::secret::Secret;
use crate::store::{MAX_SECRET_BYTES, check_size};

/// The item format's version.
const VERSION: u32 = 1;

/// How the token endpoint learns who the client is (RFC 7591 `token_endpoint_auth_method`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ClientAuth {
    /// `client_id` in the form only: a public client.
    None,
    /// `client_id` and `client_secret` in the form.
    ClientSecretPost,
    /// HTTP Basic with the id and the secret.
    ClientSecretBasic,
}

/// What the item holds.
#[derive(Clone, PartialEq, Eq)]
pub(crate) struct Saved {
    pub(crate) client_id: String,
    pub(crate) client_secret: Option<Secret>,
    pub(crate) auth: ClientAuth,
    pub(crate) token_endpoint: String,
    pub(crate) issuer: String,
    /// The RFC 8707 `resource`: the server's URL as its metadata names it.
    pub(crate) resource: String,
    pub(crate) access_token: Secret,
    pub(crate) refresh_token: Option<Secret>,
    /// Unix seconds; `None` when the service gave no `expires_in`.
    pub(crate) expires_at: Option<u64>,
    pub(crate) scope: Option<String>,
}

impl fmt::Debug for Saved {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Saved")
            .field("auth", &self.auth)
            .field("expires_at", &self.expires_at)
            .field("refresh_token", &self.refresh_token.is_some())
            .finish_non_exhaustive()
    }
}

#[derive(Serialize)]
struct Out<'a> {
    v: u32,
    client_id: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    client_secret: Option<&'a str>,
    auth: ClientAuth,
    token_endpoint: &'a str,
    issuer: &'a str,
    resource: &'a str,
    access_token: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    refresh_token: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    expires_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    scope: Option<&'a str>,
}

#[derive(Deserialize)]
struct In {
    v: Option<u32>,
    client_id: Option<String>,
    client_secret: Option<WireSecret>,
    auth: Option<ClientAuth>,
    token_endpoint: Option<String>,
    issuer: Option<String>,
    resource: Option<String>,
    access_token: Option<WireSecret>,
    refresh_token: Option<WireSecret>,
    expires_at: Option<u64>,
    scope: Option<String>,
}

impl Saved {
    /// The item's bytes, in a buffer zeroed on drop; over [`MAX_SECRET_BYTES`] is
    /// `StoreError::TooLarge`.
    pub(crate) fn encode(&self) -> Result<Zeroizing<Vec<u8>>, StoreError> {
        let text = |secret: &Option<Secret>| secret.as_ref().map_or(0, Secret::len);
        let size = self.access_token.len()
            + text(&self.refresh_token)
            + text(&self.client_secret)
            + self.client_id.len()
            + self.token_endpoint.len()
            + self.issuer.len()
            + self.resource.len()
            + self.scope.as_ref().map_or(0, String::len);
        // JSON escapes at most six bytes per input byte, so the buffer never grows (a regrowth
        // would free a copy unzeroed).
        let mut out = Zeroizing::new(Vec::with_capacity(size.saturating_mul(6) + 256));
        serde_json::to_writer(
            &mut *out,
            &Out {
                v: VERSION,
                client_id: &self.client_id,
                client_secret: self.client_secret.as_ref().map(Secret::expose),
                auth: self.auth,
                token_endpoint: &self.token_endpoint,
                issuer: &self.issuer,
                resource: &self.resource,
                access_token: self.access_token.expose(),
                refresh_token: self.refresh_token.as_ref().map(Secret::expose),
                expires_at: self.expires_at,
                scope: self.scope.as_deref(),
            },
        )
        .map_err(|err| StoreError::Platform(format!("encoding failed ({:?})", err.classify())))?;
        check_size(&out)?;
        Ok(out)
    }

    /// The item read back, or `None` when it does not parse, has another version or lacks a
    /// part.
    pub(crate) fn decode(bytes: &[u8]) -> Option<Saved> {
        if bytes.len() > MAX_SECRET_BYTES {
            return None;
        }
        let item: In = serde_json::from_slice(bytes).ok()?;
        if item.v != Some(VERSION) {
            return None;
        }
        let access_token = item.access_token?.0;
        let client_id = item.client_id?;
        if access_token.is_empty() || client_id.is_empty() {
            return None;
        }
        Some(Saved {
            client_id,
            client_secret: item.client_secret.map(|secret| secret.0),
            auth: item.auth?,
            token_endpoint: item.token_endpoint?,
            issuer: item.issuer?,
            resource: item.resource?,
            access_token,
            refresh_token: item
                .refresh_token
                .map(|token| token.0)
                .filter(|token| !token.is_empty()),
            expires_at: item.expires_at,
            scope: item.scope,
        })
    }

    /// Whether the access token is good for at least `margin` more seconds at `now`; one with
    /// no known end always is.
    pub(crate) fn fresh_at(&self, now: u64, margin: u64) -> bool {
        self.expires_at
            .is_none_or(|end| now.saturating_add(margin) < end)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saved() -> Saved {
        Saved {
            client_id: "client-1".to_owned(),
            client_secret: Some(Secret::from("secret-cs")),
            auth: ClientAuth::ClientSecretPost,
            token_endpoint: "https://as.example.com/token".to_owned(),
            issuer: "https://as.example.com".to_owned(),
            resource: "https://mcp.example.com/mcp".to_owned(),
            access_token: Secret::from("secret-at"),
            refresh_token: Some(Secret::from("secret-rt")),
            expires_at: Some(1_000),
            scope: Some("read write".to_owned()),
        }
    }

    #[test]
    fn an_item_reads_back_as_it_was_written() {
        let item = saved();
        let bytes = item.encode().unwrap();
        assert_eq!(Saved::decode(&bytes), Some(item));
    }

    #[test]
    fn an_item_of_another_version_or_without_a_token_reads_as_none() {
        assert_eq!(Saved::decode(b"{}"), None);
        assert_eq!(Saved::decode(b"not json"), None);
        let bytes = saved().encode().unwrap();
        let text = std::str::from_utf8(&bytes).unwrap();
        assert_eq!(
            Saved::decode(text.replace("\"v\":1", "\"v\":2").as_bytes()),
            None
        );
        let empty = text.replace("secret-at", "");
        assert_eq!(Saved::decode(empty.as_bytes()), None);
    }

    #[test]
    fn debug_prints_no_secret() {
        let shown = format!("{:?}", saved());
        assert!(!shown.contains("secret"), "{shown}");
    }

    #[test]
    fn a_token_is_fresh_until_five_minutes_before_its_end() {
        let item = saved();
        assert!(item.fresh_at(600, 300));
        assert!(!item.fresh_at(700, 300));
        let endless = Saved {
            expires_at: None,
            ..saved()
        };
        assert!(endless.fresh_at(u64::MAX, 300));
    }
}
