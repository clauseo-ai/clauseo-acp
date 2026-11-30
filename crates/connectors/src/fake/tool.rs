//! The fake tool server (feature `test-support`): a lawyer's remote MCP server that asks for a
//! browser sign-in, with its own sign-in service, on `127.0.0.1:0`, for the tool sign-in's tests
//! and the host's. Plain HTTP/1.1, one request per connection, every request recorded.
//!
//! Endpoints: `POST /mcp` (200 with a token it issued and that has not ended, else 401 with
//! `WWW-Authenticate: Bearer resource_metadata=..., scope=...`), the protected resource metadata
//! at `/.well-known/oauth-protected-resource/mcp`, the authorization server metadata at
//! `/.well-known/oauth-authorization-server`, `POST /register` (RFC 7591), `GET /authorize`
//! (no page: it checks the parameters and answers 302 to the `redirect_uri` with `code`, `state`
//! and `iss`) and `POST /token` (both grants; each refresh rotates the refresh token).

use std::collections::HashMap;
use std::fmt;
use std::io::{self, BufReader};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, SystemTime};

use serde_json::{Value, json};
use url::Url;

use super::client::{RawResponse, http};
use super::server::{Response, read_request, write_response};
use super::{RecordedRequest, random_token};
use crate::cancel::CancelFlag;
use crate::config::Clock;
use crate::pkce::s256_challenge;
use crate::tool_sign_in::{AddressGuard, ToolSignInConfig};

/// Starts fake tool servers.
#[derive(Debug)]
pub struct FakeToolServer;

impl FakeToolServer {
    /// Binds `127.0.0.1:0` and serves until the handle drops; `clock` is its time.
    pub fn start(clock: Arc<dyn Clock>) -> io::Result<FakeTool> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let port = listener.local_addr()?.port();
        let base = format!("http://127.0.0.1:{port}");
        let base_url = Url::parse(&base).map_err(io::Error::other)?;
        let shared = Arc::new(Shared {
            state: Mutex::new(State::new(&base)),
            base,
            base_url,
            clock,
            stop: CancelFlag::new(),
        });
        let serving = Arc::clone(&shared);
        let accept = std::thread::Builder::new()
            .name("fake-tool".to_owned())
            .spawn(move || {
                for stream in listener.incoming() {
                    if serving.stop.is_cancelled() {
                        break;
                    }
                    let Ok(stream) = stream else { continue };
                    let shared = Arc::clone(&serving);
                    let spawned = std::thread::Builder::new()
                        .name("fake-tool-connection".to_owned())
                        .spawn(move || serve(&stream, &shared));
                    if let Err(err) = spawned {
                        tracing::warn!(error = %err, "fake tool: no thread for a connection");
                    }
                }
            })?;
        Ok(FakeTool {
            shared,
            port,
            accept: Some(accept),
        })
    }
}

struct Shared {
    base: String,
    base_url: Url,
    clock: Arc<dyn Clock>,
    state: Mutex<State>,
    stop: CancelFlag,
}

impl Shared {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

struct Client {
    redirect_uri: String,
    secret: Option<String>,
}

struct Code {
    client_id: String,
    redirect_uri: String,
    challenge: String,
}

/// How the fake's token endpoint treats refreshes.
enum Refreshing {
    /// Every token answer carries a refresh token, and a refresh with one is answered.
    Usual,
    /// No token answer carries a refresh token.
    NoToken,
    /// Every refresh is answered with this status and OAuth error code.
    Refused(u16, String),
}

struct State {
    requests: Vec<RecordedRequest>,
    prm: Value,
    as_metadata: Value,
    challenge: bool,
    other_state_back: bool,
    issue_secret: bool,
    access_ttl: Duration,
    /// How refreshes go.
    refreshing: Refreshing,
    clients: HashMap<String, Client>,
    codes: HashMap<String, Code>,
    /// Access token to when it ends.
    access: HashMap<String, SystemTime>,
    /// Refresh token to its client.
    refresh: HashMap<String, String>,
}

impl State {
    fn new(base: &str) -> State {
        State {
            requests: Vec::new(),
            prm: json!({
                "resource": format!("{base}/mcp"),
                "authorization_servers": [base],
                "scopes_supported": ["tools.read"],
            }),
            as_metadata: json!({
                "issuer": base,
                "authorization_endpoint": format!("{base}/authorize"),
                "token_endpoint": format!("{base}/token"),
                "registration_endpoint": format!("{base}/register"),
                "response_types_supported": ["code"],
                "grant_types_supported": ["authorization_code", "refresh_token"],
                "code_challenge_methods_supported": ["S256"],
                "token_endpoint_auth_methods_supported": ["none", "client_secret_post"],
                "authorization_response_iss_parameter_supported": true,
            }),
            challenge: true,
            other_state_back: false,
            issue_secret: false,
            access_ttl: Duration::from_secs(3600),
            refreshing: Refreshing::Usual,
            clients: HashMap::new(),
            codes: HashMap::new(),
            access: HashMap::new(),
            refresh: HashMap::new(),
        }
    }
}

/// A running fake tool server; it stops when this drops.
pub struct FakeTool {
    shared: Arc<Shared>,
    port: u16,
    accept: Option<JoinHandle<()>>,
}

impl fmt::Debug for FakeTool {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("FakeTool")
            .field("base", &self.shared.base)
            .finish_non_exhaustive()
    }
}

impl FakeTool {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.shared.lock()
    }

    /// `http://127.0.0.1:<port>`, without a trailing `/`.
    pub fn base(&self) -> &str {
        &self.shared.base
    }

    /// The MCP server's URL: `<base>/mcp`.
    pub fn mcp_url(&self) -> String {
        format!("{}/mcp", self.shared.base)
    }

    /// A [`ToolSignInConfig`] for this fake: its guard ([`AddressGuard::Fake`]), no proxy, the
    /// fake's clock, 5 s a request and 30 s in the browser. Change any field after.
    pub fn config(&self) -> ToolSignInConfig {
        let mut config = ToolSignInConfig::new(
            "Clauseo/0.0.0-test".to_owned(),
            crate::config::ProxyChoice::Direct,
        );
        config.clock = Arc::clone(&self.shared.clock);
        config.signin_timeout = Duration::from_secs(30);
        config.request_timeout = Duration::from_secs(5);
        config.guard = self.guard();
        config
    }

    /// The guard that lets this fake's origin through.
    pub fn guard(&self) -> AddressGuard {
        AddressGuard::Fake(self.shared.base_url.clone())
    }

    /// Every request so far, oldest first.
    pub fn requests(&self) -> Vec<RecordedRequest> {
        self.lock().requests.clone()
    }

    /// The requests to `path` so far.
    pub fn requests_to(&self, path: &str) -> Vec<RecordedRequest> {
        self.lock()
            .requests
            .iter()
            .filter(|request| request.path == path)
            .cloned()
            .collect()
    }

    /// The protected resource metadata it serves.
    pub fn prm(&self) -> Value {
        self.lock().prm.clone()
    }

    /// Serves `value` as the protected resource metadata.
    pub fn set_prm(&self, value: Value) {
        self.lock().prm = value;
    }

    /// The authorization server metadata it serves.
    pub fn as_metadata(&self) -> Value {
        self.lock().as_metadata.clone()
    }

    /// Serves `value` as the authorization server metadata.
    pub fn set_as_metadata(&self, value: Value) {
        self.lock().as_metadata = value;
    }

    /// Whether a 401 names `resource_metadata` and `scope` (on at start); off, it says only
    /// `Bearer realm="fake"`.
    pub fn set_challenge(&self, on: bool) {
        self.lock().challenge = on;
    }

    /// Whether `/authorize` sends back another `state` than it was given.
    pub fn set_wrong_state(&self, on: bool) {
        self.lock().other_state_back = on;
    }

    /// Whether a registration gets a `client_secret` (`client_secret_post`), which the token
    /// endpoint then requires.
    pub fn set_issue_secret(&self, on: bool) {
        self.lock().issue_secret = on;
    }

    /// The lifetime of the access tokens it issues from now on.
    pub fn set_access_ttl(&self, ttl: Duration) {
        self.lock().access_ttl = ttl;
    }

    /// Every refresh token it issued stops working (`invalid_grant`).
    pub fn refuse_refresh(&self) {
        self.lock().refresh.clear();
    }

    /// Every refresh from now on is answered `status` with the OAuth error `code` (`None`: as
    /// usual again), the refresh token kept.
    pub fn set_refresh_error(&self, error: Option<(u16, &str)>) {
        self.lock().refreshing = match error {
            Some((status, code)) => Refreshing::Refused(status, code.to_owned()),
            None => Refreshing::Usual,
        };
    }

    /// Whether its token answers carry a refresh token (on at start; on again as usual).
    pub fn set_issue_refresh(&self, on: bool) {
        self.lock().refreshing = if on {
            Refreshing::Usual
        } else {
            Refreshing::NoToken
        };
    }

    /// Whether `token` is an access token it issued that has not ended.
    pub fn token_ok(&self, token: &str) -> bool {
        let now = self.shared.clock.now();
        self.lock().access.get(token).is_some_and(|end| now < *end)
    }

    /// How many clients registered.
    pub fn registrations(&self) -> usize {
        self.lock().clients.len()
    }

    /// Drives the browser's part: `GET authorize_url` at the fake, then its 302's `Location`
    /// (the loopback callback). Returns the callback's answer, or the fake's when it did not
    /// redirect. An authorize URL on another origin is refused.
    pub fn drive_authorize(&self, authorize_url: &Url) -> io::Result<RawResponse> {
        if authorize_url.origin() != self.shared.base_url.origin() {
            return Err(io::Error::other("the authorize URL is not this fake's"));
        }
        let first = http("GET", authorize_url, &[], &[])?;
        if first.status != 302 {
            return Ok(first);
        }
        let location = first
            .header("location")
            .ok_or_else(|| io::Error::other("302 without Location"))?;
        let callback = Url::parse(location).map_err(io::Error::other)?;
        http("GET", &callback, &[], &[])
    }
}

impl Drop for FakeTool {
    fn drop(&mut self) {
        self.shared.stop.cancel();
        drop(TcpStream::connect((Ipv4Addr::LOCALHOST, self.port)));
        if let Some(accept) = self.accept.take()
            && accept.join().is_err()
        {
            tracing::warn!("the fake tool server's accept thread panicked");
        }
    }
}

fn serve(stream: &TcpStream, shared: &Shared) {
    if let Err(err) = stream.set_read_timeout(Some(Duration::from_secs(5))) {
        tracing::warn!(error = %err, "fake tool: no read timeout");
    }
    let Ok(read) = stream.try_clone() else { return };
    let request = match read_request(&mut BufReader::new(read)) {
        Ok(Some(request)) => request,
        Ok(None) => return,
        Err(_) => {
            write_response(stream, &Response::text(400, "bad request"));
            return;
        }
    };
    shared.lock().requests.push(request.clone());
    write_response(stream, &route(shared, &request));
}

fn route(shared: &Shared, request: &RecordedRequest) -> Response {
    match (request.method.as_str(), request.path.as_str()) {
        ("POST", "/mcp") => mcp(shared, request),
        ("GET", "/.well-known/oauth-protected-resource/mcp") => {
            Response::json(200, &shared.lock().prm)
        }
        ("GET", "/.well-known/oauth-authorization-server") => {
            Response::json(200, &shared.lock().as_metadata)
        }
        ("POST", "/register") => register(shared, request),
        ("GET", "/authorize") => authorize(shared, request),
        ("POST", "/token") => token(shared, request),
        _ => Response::json(404, &json!({"error": "not_found"})),
    }
}

fn mcp(shared: &Shared, request: &RecordedRequest) -> Response {
    let token = request
        .header("authorization")
        .and_then(|value| value.split_once(' '))
        .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
        .map(|(_, token)| token.trim().to_owned());
    let now = shared.clock.now();
    let state = shared.lock();
    if token
        .as_ref()
        .and_then(|token| state.access.get(token))
        .is_some_and(|end| now < *end)
    {
        let result = json!({"jsonrpc": "2.0", "id": 1, "result": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "serverInfo": {"name": "fake-tool", "version": "1"}}});
        return Response::json(200, &result);
    }
    let challenge = if state.challenge {
        format!(
            "Bearer error=\"invalid_token\", resource_metadata=\"{}/.well-known/oauth-protected-\
             resource/mcp\", scope=\"tools.read\"",
            shared.base
        )
    } else {
        "Bearer realm=\"fake\"".to_owned()
    };
    Response::json(401, &json!({"error": "unauthorized"})).with("WWW-Authenticate", &challenge)
}

fn register(shared: &Shared, request: &RecordedRequest) -> Response {
    let Some(body) = request.json() else {
        return oauth_error(400, "invalid_client_metadata");
    };
    let redirect = body
        .get("redirect_uris")
        .and_then(Value::as_array)
        .and_then(|list| match list.as_slice() {
            [one] => one.as_str().map(str::to_owned),
            _ => None,
        });
    let well_formed = body.get("client_name").and_then(Value::as_str) == Some("Clauseo")
        && body
            .get("token_endpoint_auth_method")
            .and_then(Value::as_str)
            == Some("none")
        && redirect.as_deref().is_some_and(callback_ok);
    let Some(redirect_uri) = redirect.filter(|_| well_formed) else {
        return oauth_error(400, "invalid_redirect_uri");
    };
    let mut state = shared.lock();
    let id = random_token("fake_client_");
    let secret = state.issue_secret.then(|| random_token("fake_cs_"));
    let mut answer = json!({"client_id": id, "redirect_uris": [redirect_uri]});
    if let Some(secret) = &secret {
        answer["client_secret"] = json!(secret);
        answer["token_endpoint_auth_method"] = json!("client_secret_post");
    }
    state.clients.insert(
        id,
        Client {
            redirect_uri,
            secret,
        },
    );
    Response::json(201, &answer)
}

/// `http://127.0.0.1:<port>/callback`.
fn callback_ok(redirect_uri: &str) -> bool {
    Url::parse(redirect_uri).is_ok_and(|url| {
        url.scheme() == "http"
            && url.host_str() == Some("127.0.0.1")
            && url.port().is_some()
            && url.path() == "/callback"
            && url.query().is_none()
    })
}

fn authorize(shared: &Shared, request: &RecordedRequest) -> Response {
    let pairs = request.query_pairs();
    let one = |name: &str| one(&pairs, name);
    let mut state = shared.lock();
    let Some(client_id) = one("client_id").filter(|id| state.clients.contains_key(*id)) else {
        return oauth_error(400, "invalid_client");
    };
    let redirect_uri = one("redirect_uri").unwrap_or_default();
    let resource = format!("{}/mcp", shared.base);
    let ok = state
        .clients
        .get(client_id)
        .is_some_and(|client| client.redirect_uri == redirect_uri)
        && one("response_type") == Some("code")
        && one("code_challenge_method") == Some("S256")
        && one("resource") == Some(resource.as_str());
    let (Some(challenge), Some(sent_state), true) = (one("code_challenge"), one("state"), ok)
    else {
        return oauth_error(400, "invalid_request");
    };
    let code = random_token("fake_code_");
    state.codes.insert(
        code.clone(),
        Code {
            client_id: client_id.to_owned(),
            redirect_uri: redirect_uri.to_owned(),
            challenge: challenge.to_owned(),
        },
    );
    let back_state = if state.other_state_back {
        "not-the-state"
    } else {
        sent_state
    };
    let Ok(mut location) = Url::parse(redirect_uri) else {
        return oauth_error(400, "invalid_request");
    };
    location
        .query_pairs_mut()
        .append_pair("code", &code)
        .append_pair("state", back_state)
        .append_pair("iss", &shared.base);
    Response::empty(302).with("Location", location.as_str())
}

fn token(shared: &Shared, request: &RecordedRequest) -> Response {
    let pairs = request.form();
    let one = |name: &str| one(&pairs, name);
    let resource = format!("{}/mcp", shared.base);
    if one("resource") != Some(resource.as_str()) {
        return oauth_error(400, "invalid_target");
    }
    let mut state = shared.lock();
    let client_id = one("client_id").unwrap_or_default().to_owned();
    let secret_ok = state
        .clients
        .get(&client_id)
        .is_some_and(|client| client.secret.as_deref() == one("client_secret"));
    if !secret_ok {
        return oauth_error(401, "invalid_client");
    }
    match one("grant_type") {
        Some("authorization_code") => {
            let Some(code) = one("code").and_then(|code| state.codes.remove(code)) else {
                return oauth_error(400, "invalid_grant");
            };
            let verifier_ok =
                one("code_verifier").is_some_and(|v| s256_challenge(v) == code.challenge);
            if code.client_id != client_id
                || Some(code.redirect_uri.as_str()) != one("redirect_uri")
                || !verifier_ok
            {
                return oauth_error(400, "invalid_grant");
            }
            issue(shared, &mut state, &client_id)
        }
        Some("refresh_token") => {
            if let Refreshing::Refused(status, code) = &state.refreshing {
                return oauth_error(*status, code);
            }
            let owner = one("refresh_token").and_then(|token| state.refresh.remove(token));
            if owner.as_deref() != Some(client_id.as_str()) {
                return oauth_error(400, "invalid_grant");
            }
            issue(shared, &mut state, &client_id)
        }
        _ => oauth_error(400, "unsupported_grant_type"),
    }
}

fn issue(shared: &Shared, state: &mut State, client_id: &str) -> Response {
    let access = random_token("fake_at_");
    let end = shared.clock.now() + state.access_ttl;
    state.access.insert(access.clone(), end);
    let mut answer = json!({
        "access_token": access,
        "token_type": "Bearer",
        "expires_in": state.access_ttl.as_secs(),
        "scope": "tools.read",
    });
    if !matches!(state.refreshing, Refreshing::NoToken) {
        let refresh = random_token("fake_rt_");
        state.refresh.insert(refresh.clone(), client_id.to_owned());
        answer["refresh_token"] = json!(refresh);
    }
    Response::json(200, &answer).with("Cache-Control", "no-store")
}

fn one<'a>(pairs: &'a [(String, String)], name: &str) -> Option<&'a str> {
    let mut values = pairs.iter().filter(|(key, _)| key == name);
    match (values.next(), values.next()) {
        (Some((_, value)), None) => Some(value.as_str()),
        _ => None,
    }
}

fn oauth_error(status: u16, error: &str) -> Response {
    Response::json(status, &json!({"error": error}))
}
