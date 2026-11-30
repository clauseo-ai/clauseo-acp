//! The browser sign-in (OAuth) of a lawyer's remote MCP server, as Claude Code and the Claude
//! desktop app do it: any server that asks, not only Clauseo's own connector.
//!
//! - [`ToolSignIn::asks`]: whether a server asks for one (a 401 to an unauthenticated
//!   `initialize` naming `resource_metadata`).
//! - [`ToolSignIn::begin`]: discovery (`discover.rs`), Clauseo's registration (RFC 7591, as
//!   `Clauseo`, a public client), the loopback listener on `http://127.0.0.1:<port>/callback`,
//!   PKCE S256 and `state`, and the authorize URL with `resource` (RFC 8707) and `scope`.
//!   [`PendingToolSignIn::service`] says where the browser will go, and whether that is on
//!   another site than the tool (`site.rs`), for the caller's confirm before it opens the page.
//!   [`PendingToolSignIn::finish`] waits for the callback, checks `state` (and `iss` when the
//!   service sends it), exchanges the code and saves the sign-in.
//! - [`ToolSignIn::bearer`]: the saved access token, refreshed first when it ends within 5
//!   minutes (a new refresh token replaces the old). Only a refresh the service refuses with
//!   `invalid_grant` forgets the sign-in ([`ToolAuthError::SignInNeeded`]); any other failure
//!   keeps it, and the access token is used while it has not ended. A sign-in with no refresh
//!   token is used until its access token ends, then forgotten.
//! - [`ToolSignIn::forget`]: the keychain item deleted.
//!
//! One keychain item per server, account [`oauth_account`] (`<server>/oauth`), in the store the
//! caller passes (the app's MCP service, `ai.clauseo.desktop.mcp`), holding `saved.rs`'s JSON.
//! Each server's item is read and written under its own lock, so a refresh never writes back an
//! item a sign-out or a new sign-in replaced meanwhile. Every request keeps to the
//! [`AddressGuard`] (`guard.rs`). No token, code, verifier or secret reaches a log, an error or
//! a `Debug`.

mod discover;
mod exchange;
mod guard;
mod saved;
mod site;

use std::collections::BTreeMap;
use std::fmt;
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::RngCore as _;
use url::Url;
use zeroize::Zeroizing;

use crate::cancel::CancelFlag;
use crate::config::{Clock, ProxyChoice, SIGNIN_TIMEOUT, SystemClock};
use crate::connectors::lock;
use crate::error::{SignInError, StoreError};
use crate::net::bind_loopback_exclusive;
use crate::oauth::listener::{self, Expect, Iss, ListenerStats};
use crate::pkce::s256_challenge;
use crate::secret::{Bearer, Secret};
use crate::store::SecretStore;

pub use guard::AddressGuard;
pub(crate) use guard::PrivateAddress;
use guard::ToolAgents;
use saved::Saved;
pub use site::ToolSignInService;

/// The redirect URI's path.
const CALLBACK_PATH: &str = "/callback";
/// How long before its end an access token is refreshed.
const REFRESH_MARGIN_SECS: u64 = 5 * 60;
/// How long one request may take (a session start waits on a refresh).
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

/// The keychain account of `server`'s sign-in: `<server>/oauth`.
pub fn oauth_account(server: &str) -> String {
    format!("{server}/oauth")
}

/// How a tool's sign-in reaches the network.
#[derive(Clone)]
pub struct ToolSignInConfig {
    /// `Clauseo/<app version>`, sent on every request.
    pub user_agent: String,
    /// The proxy every request goes through, as for the connector.
    pub proxy: ProxyChoice,
    /// The one source of wall time: token ends.
    pub clock: Arc<dyn Clock>,
    /// How long [`PendingToolSignIn::finish`] waits for the browser.
    pub signin_timeout: Duration,
    /// How long each request may take.
    pub request_timeout: Duration,
    /// Where requests may go.
    pub guard: AddressGuard,
}

impl ToolSignInConfig {
    /// Public addresses only, the system clock, 5 minutes in the browser, 20 s a request.
    pub fn new(user_agent: String, proxy: ProxyChoice) -> Self {
        Self {
            user_agent,
            proxy,
            clock: Arc::new(SystemClock),
            signin_timeout: SIGNIN_TIMEOUT,
            request_timeout: REQUEST_TIMEOUT,
            guard: AddressGuard::Public,
        }
    }
}

impl fmt::Debug for ToolSignInConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ToolSignInConfig")
            .field("proxy", &self.proxy)
            .field("signin_timeout", &self.signin_timeout)
            .field("request_timeout", &self.request_timeout)
            .field("guard", &self.guard)
            .finish_non_exhaustive()
    }
}

/// Why a tool's sign-in did not finish. No variant holds a URL, a token or the service's text.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ToolSignInError {
    /// The service cannot take Clauseo: no `registration_endpoint`, or no PKCE S256.
    #[error("the sign-in service is not supported: {0}")]
    Unsupported(String),
    /// An address the guard refuses: not https, or local or private.
    #[error("refused: {0}")]
    Refused(String),
    /// The metadata could not be read or failed a check.
    #[error("discovery failed: {0}")]
    Discovery(String),
    /// The authorization server's metadata names another issuer, or the callback's `iss` did.
    #[error("the issuer did not match")]
    IssuerMismatch,
    /// The registration failed.
    #[error("registration failed: {0}")]
    Registration(String),
    /// A request did not get through.
    #[error("network: {0}")]
    Network(String),
    /// The lawyer cancelled, in the browser or in the app.
    #[error("sign-in cancelled")]
    Cancelled,
    /// No callback came in time.
    #[error("sign-in timed out")]
    TimedOut,
    /// The service answered an error, or the exchange failed.
    #[error("token exchange failed: {0}")]
    Exchange(String),
    /// The sign-in could not be saved.
    #[error(transparent)]
    Store(StoreError),
}

impl From<SignInError> for ToolSignInError {
    fn from(error: SignInError) -> Self {
        match error {
            SignInError::Cancelled => Self::Cancelled,
            SignInError::TimedOut => Self::TimedOut,
            SignInError::IssuerMismatch => Self::IssuerMismatch,
            SignInError::Store(error) => Self::Store(error),
            SignInError::Discovery(why) => Self::Discovery(why),
            SignInError::StateMismatch => Self::Exchange("the callback's state".to_owned()),
            SignInError::Exchange(why) => Self::Exchange(why),
            SignInError::Busy => Self::Exchange("another sign-in is running".to_owned()),
        }
    }
}

/// Why no token can be given for a server.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ToolAuthError {
    /// No sign-in is saved for it (or it is for another address).
    #[error("not signed in")]
    NotSignedIn,
    /// The service refused the refresh (`invalid_grant`), or the access token ended with no
    /// refresh token: the sign-in was forgotten and is needed again.
    #[error("the sign-in has ended")]
    SignInNeeded,
    /// The refresh did not get through, or the service answered another error; the sign-in is
    /// kept.
    #[error("network: {0}")]
    Network(String),
    /// The keychain failed.
    #[error(transparent)]
    Store(StoreError),
}

/// Tool sign-ins: their HTTP client, their guard, and a lock per server. Cheap to clone.
#[derive(Clone)]
pub struct ToolSignIn {
    agents: Arc<ToolAgents>,
    clock: Arc<dyn Clock>,
    signin_timeout: Duration,
    timeout: Duration,
    /// One lock per server name, around each read-then-write of its item.
    locks: Arc<Mutex<BTreeMap<String, Arc<Mutex<()>>>>>,
}

impl fmt::Debug for ToolSignIn {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ToolSignIn")
            .field("guard", self.agents.guard())
            .finish_non_exhaustive()
    }
}

impl ToolSignIn {
    /// A client over `config`; no request is made.
    pub fn new(config: ToolSignInConfig) -> Self {
        Self {
            agents: Arc::new(ToolAgents::new(
                config.proxy,
                config.user_agent,
                config.guard,
            )),
            clock: config.clock,
            signin_timeout: config.signin_timeout,
            timeout: config.request_timeout,
            locks: Arc::new(Mutex::new(BTreeMap::new())),
        }
    }

    /// Whether the server at `url` asks for a browser sign-in: it answers an unauthenticated
    /// `initialize` with 401 and a `WWW-Authenticate` naming `resource_metadata`.
    pub fn asks(&self, url: &str) -> Result<bool, ToolSignInError> {
        Ok(matches!(
            discover::probe(self, url)?,
            discover::Answered::Unauthorized(challenge) if challenge.resource_metadata.is_some()
        ))
    }

    /// Starts `server`'s sign-in at `url`: discovery, registration, the listener and the
    /// authorize URL. `cancel` ends it, here or in [`PendingToolSignIn::finish`].
    pub fn begin(
        &self,
        store: Arc<dyn SecretStore>,
        (server, url): (&str, &str),
        cancel: CancelFlag,
    ) -> Result<PendingToolSignIn, ToolSignInError> {
        let found = discover::discover(self, url)?;
        let service = site::service(&found.server, &found.issuer, &found.authorization_endpoint);
        if cancel.is_cancelled() {
            return Err(ToolSignInError::Cancelled);
        }
        let listener_failed = |error: std::io::Error| {
            ToolSignInError::Exchange(format!("loopback listener: {:?}", error.kind()))
        };
        let listener = bind_loopback_exclusive(0).map_err(listener_failed)?;
        listener.set_nonblocking(true).map_err(listener_failed)?;
        let port = listener.local_addr().map_err(listener_failed)?.port();
        let redirect_uri = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");
        let client = exchange::register(self, &found.registration_endpoint, &redirect_uri)?;
        let verifier = Secret::new(URL_SAFE_NO_PAD.encode(*random::<32>()));
        let state = Secret::new(URL_SAFE_NO_PAD.encode(*random::<16>()));
        let mut authorize_url = found.authorization_endpoint.clone();
        {
            let mut query = authorize_url.query_pairs_mut();
            query
                .append_pair("response_type", "code")
                .append_pair("client_id", &client.id)
                .append_pair("redirect_uri", &redirect_uri)
                .append_pair("state", state.expose())
                .append_pair("code_challenge", &s256_challenge(verifier.expose()))
                .append_pair("code_challenge_method", "S256")
                .append_pair("resource", &found.resource);
            if let Some(scope) = &found.scope {
                query.append_pair("scope", scope);
            }
        }
        Ok(PendingToolSignIn {
            sign_in: self.clone(),
            store,
            server: server.to_owned(),
            found,
            service,
            client,
            listener: Some(listener),
            authorize_url,
            redirect_uri,
            verifier,
            state,
            cancel,
        })
    }

    /// A fresh access token for `server` at `url`, as `Bearer`: the saved one, or one refreshed
    /// first when it ends within 5 minutes. Blocking: keychain and HTTPS.
    pub fn bearer(
        &self,
        store: &dyn SecretStore,
        (server, url): (&str, &str),
    ) -> Result<Bearer, ToolAuthError> {
        let lock = self.lock_for(server);
        let _held = crate::connectors::lock(&lock);
        let account = oauth_account(server);
        let saved = read(store, &account)?.ok_or(ToolAuthError::NotSignedIn)?;
        if !Url::parse(url).is_ok_and(|url| discover::same_resource(&saved.resource, &url)) {
            return Err(ToolAuthError::NotSignedIn);
        }
        let now = self.unix_now();
        if saved.fresh_at(now, REFRESH_MARGIN_SECS) {
            return Ok(Bearer(saved.access_token));
        }
        if saved.refresh_token.is_none() {
            // Nothing to renew it with: used until it ends, then a new sign-in is needed.
            if saved.fresh_at(now, 0) {
                return Ok(Bearer(saved.access_token));
            }
            store.delete(&account).map_err(ToolAuthError::Store)?;
            return Err(ToolAuthError::SignInNeeded);
        }
        if self
            .agents
            .guard()
            .check(&saved.token_endpoint, "token_endpoint")
            .is_err()
        {
            return Err(ToolAuthError::NotSignedIn);
        }
        let refreshed = exchange::refresh(self, &saved);
        // A server removed or renamed meanwhile (its items deleted without this lock): nothing
        // is written back, and its sign-in is gone.
        if read(store, &account)?.as_ref() != Some(&saved) {
            return Err(ToolAuthError::NotSignedIn);
        }
        match refreshed {
            Ok(tokens) => {
                let renewed = Saved {
                    access_token: tokens.access_token,
                    refresh_token: tokens.refresh_token,
                    expires_at: tokens.expires_at,
                    scope: tokens.scope.or(saved.scope.clone()),
                    ..saved
                };
                store
                    .set(&account, &renewed.encode().map_err(ToolAuthError::Store)?)
                    .map_err(ToolAuthError::Store)?;
                Ok(Bearer(renewed.access_token))
            }
            Err(exchange::TokenFailed::Refused(why)) => {
                tracing::info!(
                    why = why.as_str(),
                    "a tool's sign-in was refused at its refresh; forgotten"
                );
                store.delete(&account).map_err(ToolAuthError::Store)?;
                Err(ToolAuthError::SignInNeeded)
            }
            // Still good for a while: this session uses it, the next one refreshes.
            Err(exchange::TokenFailed::Other(_)) if saved.fresh_at(now, 0) => {
                Ok(Bearer(saved.access_token))
            }
            Err(exchange::TokenFailed::Other(error)) => {
                Err(ToolAuthError::Network(error.to_string()))
            }
        }
    }

    /// Whether a sign-in is saved for `server` that can give a token now (not ended, or with a
    /// refresh token). No request.
    pub fn saved(&self, store: &dyn SecretStore, server: &str) -> Result<bool, StoreError> {
        let lock = self.lock_for(server);
        let _held = crate::connectors::lock(&lock);
        let now = self.unix_now();
        let saved = read(store, &oauth_account(server)).map_err(|error| match error {
            ToolAuthError::Store(error) => error,
            other => StoreError::Platform(other.to_string()),
        })?;
        Ok(saved.is_some_and(|saved| saved.refresh_token.is_some() || saved.fresh_at(now, 0)))
    }

    /// Deletes `server`'s sign-in; `Ok` when there is none.
    pub fn forget(&self, store: &dyn SecretStore, server: &str) -> Result<(), StoreError> {
        let lock = self.lock_for(server);
        let _held = crate::connectors::lock(&lock);
        store.delete(&oauth_account(server))
    }

    /// Runs `job` holding the item locks of `servers` (each once, taken in name order), as a
    /// refresh holds its server's: a copy of one server's item to another made in `job` never
    /// reads a refresh token that a refresh under way is replacing.
    pub fn with_items_locked<T>(&self, servers: &[&str], job: impl FnOnce() -> T) -> T {
        let mut names = servers.to_vec();
        names.sort_unstable();
        names.dedup();
        let locks: Vec<_> = names.iter().map(|name| self.lock_for(name)).collect();
        let _held: Vec<_> = locks
            .iter()
            .map(|one| crate::connectors::lock(one))
            .collect();
        job()
    }

    /// Whether `server`'s item lock is held now (feature `test-support`).
    #[cfg(feature = "test-support")]
    pub fn item_locked(&self, server: &str) -> bool {
        self.lock_for(server).try_lock().is_err()
    }

    fn lock_for(&self, server: &str) -> Arc<Mutex<()>> {
        Arc::clone(
            lock(&self.locks)
                .entry(server.to_owned())
                .or_insert_with(|| Arc::new(Mutex::new(()))),
        )
    }

    fn unix_now(&self) -> u64 {
        self.clock
            .now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_secs())
    }
}

/// The item at `account`, or `None` (none, or one that does not parse).
fn read(store: &dyn SecretStore, account: &str) -> Result<Option<Saved>, ToolAuthError> {
    let bytes = store.get(account).map_err(ToolAuthError::Store)?;
    Ok(bytes.and_then(|bytes| Saved::decode(&Zeroizing::new(bytes))))
}

/// `N` random bytes from the OS-seeded generator, zeroed on drop.
fn random<const N: usize>() -> Zeroizing<[u8; N]> {
    let mut bytes = Zeroizing::new([0u8; N]);
    rand::rng().fill_bytes(&mut *bytes);
    bytes
}

/// A tool's sign-in waiting for the browser: give [`PendingToolSignIn::authorize_url`] to the
/// system browser, then call [`PendingToolSignIn::finish`]. Dropping it closes the listener.
pub struct PendingToolSignIn {
    sign_in: ToolSignIn,
    store: Arc<dyn SecretStore>,
    server: String,
    found: discover::Found,
    service: ToolSignInService,
    client: exchange::Client,
    /// Taken by `finish_while`, which closes it once the callback is answered.
    listener: Option<TcpListener>,
    authorize_url: Url,
    redirect_uri: String,
    verifier: Secret,
    state: Secret,
    cancel: CancelFlag,
}

impl fmt::Debug for PendingToolSignIn {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PendingToolSignIn")
            .field("server", &self.server)
            .field("redirect_uri", &self.redirect_uri)
            .finish_non_exhaustive()
    }
}

impl PendingToolSignIn {
    /// The URL to open in the browser. It holds no secret: `state` and the PKCE challenge.
    pub fn authorize_url(&self) -> &Url {
        &self.authorize_url
    }

    /// Where the browser will go, for the confirm before [`authorize_url`](Self::authorize_url)
    /// is opened.
    pub fn service(&self) -> &ToolSignInService {
        &self.service
    }

    /// The flag that ends [`PendingToolSignIn::finish`] with `Cancelled`.
    pub fn cancel_flag(&self) -> CancelFlag {
        self.cancel.clone()
    }

    /// As [`finish_while`](Self::finish_while), saving whenever it is not cancelled.
    pub fn finish(self) -> Result<(), ToolSignInError> {
        self.finish_while(&|| true)
    }

    /// Waits for the callback, the timeout or the cancel flag; exchanges the code; saves the
    /// sign-in only when the flag is still clear and `still` answers `true` (asked under the
    /// server's lock, just before the write); then answers the browser.
    pub fn finish_while(mut self, still: &dyn Fn() -> bool) -> Result<(), ToolSignInError> {
        let listener = self
            .listener
            .take()
            .ok_or_else(|| ToolSignInError::Exchange("the listener is gone".to_owned()))?;
        let deadline = self
            .sign_in
            .clock
            .now()
            .checked_add(self.sign_in.signin_timeout)
            .ok_or_else(|| ToolSignInError::Exchange("the timeout is out of range".to_owned()))?;
        let expect = Expect {
            state: &self.state,
            issuer: if self.found.sends_iss {
                Iss::Required(&self.found.issuer)
            } else {
                Iss::IfSent(&self.found.issuer)
            },
            path: CALLBACK_PATH,
        };
        let stats = Arc::new(ListenerStats::default());
        let (code, browser) = listener::wait_for_code(
            listener,
            &expect,
            &self.cancel,
            &*self.sign_in.clock,
            deadline,
            &stats,
        )?;
        let saved = self.exchange_and_save(&code, still);
        match &saved {
            Ok(()) => browser.signed_in(),
            Err(_) => browser.failed(),
        }
        saved
    }

    fn exchange_and_save(
        &self,
        code: &Secret,
        still: &dyn Fn() -> bool,
    ) -> Result<(), ToolSignInError> {
        if self.cancel.is_cancelled() {
            return Err(ToolSignInError::Cancelled);
        }
        let found = &self.found;
        let code = exchange::Grant {
            code,
            redirect_uri: &self.redirect_uri,
            verifier: &self.verifier,
        };
        let endpoint = (found.token_endpoint.as_str(), found.resource.as_str());
        let tokens =
            exchange::exchange(&self.sign_in, endpoint, &self.client, &code).map_err(|failed| {
                match failed {
                    exchange::TokenFailed::Refused(why) => ToolSignInError::Exchange(why),
                    exchange::TokenFailed::Other(error) => error,
                }
            })?;
        let saved = Saved {
            client_id: self.client.id.clone(),
            client_secret: self.client.secret.clone(),
            auth: self.client.auth,
            token_endpoint: found.token_endpoint.to_string(),
            issuer: found.issuer.clone(),
            resource: found.resource.clone(),
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at: tokens.expires_at,
            scope: tokens.scope.or_else(|| found.scope.clone()),
        };
        let bytes = saved.encode().map_err(ToolSignInError::Store)?;
        let lock = self.sign_in.lock_for(&self.server);
        let _held = crate::connectors::lock(&lock);
        if self.cancel.is_cancelled() || !still() {
            return Err(ToolSignInError::Cancelled);
        }
        self.store
            .set(&oauth_account(&self.server), &bytes)
            .map_err(ToolSignInError::Store)
    }
}

#[cfg(test)]
mod tests;
