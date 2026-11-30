//! A remote MCP server's browser sign-in (OAuth) through the host, against the connectors
//! crate's fake tool server and an opener stand-in that plays the browser: `SignIn` to
//! `SignedIn`, the session's `Authorization: Bearer`, `CancelSignIn`, `SignOut` and
//! `RemoveServer` forgetting the token, a refused refresh leaving the server out and showing
//! `Needed`, a sign-in started over while one waits, the save's probe, and the refusals. No
//! token reaches a log. The confirm before the page opens, a rename, a sign-in that ends once
//! replaced, and a lost sign-out are in [`ends`].
//!
//! The test installs the log file, the process's global subscriber: nextest runs each test in
//! a process of its own.

use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use clauseo_connectors::ToolSignInService;
use clauseo_connectors::fake::{FakeTool, FakeToolServer};
use clauseo_connectors::{MemoryStore, SystemClock, ToolSignIn, oauth_account};
use clauseo_host::connectors::ConnectorOpener;
use clauseo_host::{HostConfig, McpLaunchAsk, McpLaunchConfirm, log_file};
use clauseo_protocol::{
    CommandEnvelope, ErrorCode, HostCommand, HostError, McpCommand, McpServerEdit, McpServerKind,
    McpSignIn, McpToolsView,
};
use clauseo_settings::Locations;
use serde_json::{Value, json};
use url::Url;

use crate::browser_install::subscribe;
use crate::mcp_tools::{finds_npx, npx, read_logs, remove, save, store, view_until, wired};
use crate::profile_rig::{agent_lines, template, turn};
use crate::support::{Dir, FAKE, Running, Scenario, command_id, wait};
use crate::write;

#[path = "mcp_sign_in/ends.rs"]
mod ends;

/// The server's name.
const DOCS: &str = "docs";

/// How the opener stand-in plays the browser.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Browser {
    /// Goes through the fake's sign-in at once, on a thread of its own.
    SignsIn,
    /// Opens the page and does nothing more.
    Waits,
    /// Goes through the first page opened, as `SignsIn`, and waits on every later one.
    SignsInFirst,
    /// Waits on the first page opened (a maker's sign-up lost its request), and goes through
    /// every later one, as `SignsIn`.
    SignsInLater,
}

/// The opener stand-in: each page goes to `opened`; with [`Browser::SignsIn`] it is also
/// driven through the fake.
struct Pages {
    fake: Arc<FakeTool>,
    browser: Browser,
    opened: Mutex<mpsc::Sender<String>>,
    /// How many pages opened so far.
    count: Mutex<usize>,
}

impl ConnectorOpener for Pages {
    fn open(&self, url: &str) -> Result<(), String> {
        self.opened.lock().unwrap().send(url.to_owned()).unwrap();
        let first = {
            let mut count = self.count.lock().unwrap();
            *count += 1;
            *count == 1
        };
        let drives = match self.browser {
            Browser::SignsIn => true,
            Browser::Waits => false,
            Browser::SignsInFirst => first,
            Browser::SignsInLater => !first,
        };
        if drives {
            let fake = Arc::clone(&self.fake);
            let url = Url::parse(url).unwrap();
            std::thread::spawn(move || fake.drive_authorize(&url).unwrap());
        }
        Ok(())
    }

    fn open_confirmed(&self, _url: &str) -> Result<(), HostError> {
        panic!("a tool's sign-in opens no confirmed link");
    }
}

struct Rig {
    fake: Arc<FakeTool>,
    store: Arc<MemoryStore>,
    opened: mpsc::Receiver<String>,
}

/// The fake tool server and the host's keychain double.
pub(crate) fn fake() -> (Arc<FakeTool>, Arc<MemoryStore>) {
    let fake = Arc::new(FakeToolServer::start(Arc::new(SystemClock)).unwrap());
    (fake, store(&[]))
}

/// A confirm that allows every save and every sign-in, and keeps each sign-in's ask.
#[derive(Default)]
pub(crate) struct Allowing {
    /// Each sign-in asked about: the server and where its browser goes.
    pub(crate) sign_ins: Mutex<Vec<(String, ToolSignInService)>>,
    /// Whether a sign-in is declined instead.
    pub(crate) decline_sign_ins: std::sync::atomic::AtomicBool,
}

impl McpLaunchConfirm for Allowing {
    fn confirm(&self, _ask: &McpLaunchAsk) -> bool {
        true
    }

    fn confirm_sign_in(&self, server: &str, service: &ToolSignInService) -> bool {
        let asked = (server.to_owned(), service.clone());
        self.sign_ins.lock().unwrap().push(asked);
        !self
            .decline_sign_ins
            .load(std::sync::atomic::Ordering::SeqCst)
    }
}

/// `config` with the keychain, the resolver and the sign-in over `fake`, played by `browser`,
/// and a confirm that allows every save and sign-in.
pub(crate) fn signing(
    config: HostConfig,
    dir: &Dir,
    (fake, store): (&Arc<FakeTool>, &Arc<MemoryStore>),
    browser: Browser,
) -> (HostConfig, mpsc::Receiver<String>) {
    signing_with(config, dir, (fake, store), browser, Arc::default())
}

/// As [`signing`], answered by `confirm`.
fn signing_with(
    config: HostConfig,
    dir: &Dir,
    (fake, store): (&Arc<FakeTool>, &Arc<MemoryStore>),
    browser: Browser,
    confirm: Arc<Allowing>,
) -> (HostConfig, mpsc::Receiver<String>) {
    let (sender, opened) = mpsc::channel();
    let pages = Pages {
        fake: Arc::clone(fake),
        browser,
        opened: Mutex::new(sender),
        count: Mutex::new(0),
    };
    let config = wired(config, store, finds_npx(&npx(dir)))
        .with_tool_sign_in(ToolSignIn::new(fake.config()), Arc::new(pages))
        .with_mcp_confirm(confirm);
    (config, opened)
}

/// The settings' `docs`, at the fake, turned on.
fn servers(fake: &FakeTool) -> Value {
    json!({DOCS: {"url": fake.mcp_url(), "enabled": true}})
}

/// A one-agent scenario whose `initialize` takes http servers and whose `session/new` carries
/// exactly `servers`.
fn scenario(dir: &Dir, name: &str, servers: &Value) -> Scenario {
    let params = json!({"cwd": "{{any}}", "mcpServers": servers});
    let plain = r#""agentCapabilities":{"loadSession":true}"#;
    let lines = agent_lines(name, "session/new", &params, &[]);
    assert!(lines.contains(plain), "the rig's initialize answer changed");
    let lines = lines.replace(
        plain,
        r#""agentCapabilities":{"loadSession":true,"mcpCapabilities":{"http":true}}"#,
    );
    template(dir, name, &lines)
}

fn start(dir: &Dir, browser: Browser, name: &str) -> (Running, Rig) {
    start_with(dir, (browser, Arc::default()), name, |config, _| config)
}

/// As [`start`], with `confirm`, and `config` changed last by `tweak`, given the keychain
/// double.
fn start_with(
    dir: &Dir,
    (browser, confirm): (Browser, Arc<Allowing>),
    name: &str,
    tweak: impl FnOnce(HostConfig, &Arc<MemoryStore>) -> HostConfig,
) -> (Running, Rig) {
    let (fake, store) = fake();
    dir.set_settings(
        &[(FAKE, scenario(dir, name, &json!([])))],
        json!({"mcp": {"servers": servers(&fake)}}),
    );
    let mut opened = None;
    let host = dir.start_with(0, |config| {
        let (config, rx) = signing_with(config, dir, (&fake, &store), browser, confirm);
        opened = Some(rx);
        tweak(config, &store)
    });
    let rig = Rig {
        fake,
        store,
        opened: opened.unwrap(),
    };
    (host, rig)
}

fn mcp(command: McpCommand) -> HostCommand {
    HostCommand::Mcp(command)
}

fn sign_in() -> HostCommand {
    mcp(McpCommand::SignIn {
        name: DOCS.to_owned(),
    })
}

/// `docs`'s sign-in as `view` shows it.
fn state(view: &McpToolsView) -> Option<McpSignIn> {
    view.servers
        .iter()
        .find(|server| server.name == DOCS)
        .map(|server| server.sign_in)
}

/// When `docs`'s waiting sign-in started.
fn since(view: &McpToolsView) -> Option<clauseo_protocol::Timestamp> {
    view.servers
        .iter()
        .find(|server| server.name == DOCS)
        .and_then(|server| server.sign_in_since)
}

/// The access token the keychain double holds for `docs`.
fn saved_token(store: &MemoryStore) -> Option<String> {
    let item: Value = serde_json::from_slice(&store.peek(&oauth_account(DOCS))?).unwrap();
    Some(item["access_token"].as_str()?.to_owned())
}

/// `SignIn` answers `Done` once the browser went through; the view shows `SignedIn`, the
/// settings mark the server, and the next session sends `Authorization: Bearer <token>`. The
/// token reaches no log.
#[test]
fn mcp_sign_in_signs_in_and_the_session_sends_the_token() {
    let dir = Dir::new("mcp_sign_in", &[]);
    let logs = dir.data().join("logs-under-test");
    write::create_dir_all(&logs);
    let locations = Locations::under_root(&logs);
    let guard = log_file::install(&locations);
    let (host, rig) = start(&dir, Browser::SignsIn, "mcp-sign-in");
    let mut sub = subscribe(&host);
    host.ok(sign_in());
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    let opened = rig.opened.try_recv().unwrap();
    assert!(opened.starts_with(&format!("{}/authorize?", rig.fake.base())));
    let settings: Value = serde_json::from_str(&dir.settings_json()).unwrap();
    assert_eq!(settings["mcp"]["servers"][DOCS]["sign_in"], json!(true));
    let token = saved_token(&rig.store).unwrap();
    let sent = json!([{"type": "http", "name": DOCS, "url": rig.fake.mcp_url(),
        "headers": [{"name": "Authorization", "value": format!("Bearer {token}")}]}]);
    scenario(&dir, "mcp-sign-in", &sent);
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    turn(&host, host.create_thread(matter, FAKE));
    host.shutdown();
    drop(guard);
    let log = read_logs(&locations.log_dir());
    assert!(log.contains("session attached"), "no launch:\n{log}");
    assert!(!log.contains(&token), "the log holds the token");
}

/// A sign-in waiting in the browser shows `Waiting`, with when it started on the host's clock
/// (`sign_in_since`, which every window counts its wait from); `CancelSignIn` answers `Done`,
/// the `SignIn` then answers `Done` too, nothing is saved and the view shows `Needed`, with no
/// start.
#[test]
fn mcp_cancel_sign_in_stops_a_waiting_sign_in() {
    let dir = Dir::new("mcp_sign_in_cancel", &[]);
    let (host, rig) = start(&dir, Browser::Waits, "mcp-sign-in-cancel");
    let mut sub = subscribe(&host);
    let handle = host.handle.clone();
    let waiting = std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command: sign_in(),
        };
        wait("the sign-in", handle.dispatch(envelope))
    });
    let seen = view_until(&mut sub, |view| state(view) == Some(McpSignIn::Waiting));
    {
        use clauseo_host::Clock as _;
        assert_eq!(since(&seen), Some(host.clock.now().wall));
    }
    rig.opened.recv_timeout(Duration::from_secs(30)).unwrap();
    host.ok(mcp(McpCommand::CancelSignIn {
        name: DOCS.to_owned(),
    }));
    waiting.join().unwrap().unwrap();
    let ended = view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    assert_eq!(since(&ended), None);
    assert!(saved_token(&rig.store).is_none());
    assert_eq!(rig.fake.requests_to("/token"), []);
    host.shutdown();
}

/// A sign-in started over while one waits (Open sign-in again, after a maker's sign-up lost the
/// first request): the waiting one answers `Done` and saves nothing, and the new one opens a
/// page of its own, with a new `state` and PKCE challenge, and signs in. No Cancel first.
#[test]
fn mcp_a_sign_in_started_over_ends_the_waiting_one_and_signs_in_afresh() {
    let dir = Dir::new("mcp_sign_in_again", &[]);
    let (host, rig) = start(&dir, Browser::SignsInLater, "mcp-sign-in-again");
    let mut sub = subscribe(&host);
    let handle = host.handle.clone();
    let first = std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command: sign_in(),
        };
        wait("the first sign-in", handle.dispatch(envelope))
    });
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Waiting));
    let lost = rig.opened.recv_timeout(Duration::from_secs(30)).unwrap();
    host.ok(sign_in());
    first.join().unwrap().unwrap();
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    let again = rig.opened.recv_timeout(Duration::from_secs(30)).unwrap();
    let param = |url: &str, key: &str| {
        Url::parse(url)
            .unwrap()
            .query_pairs()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.into_owned())
    };
    for key in ["state", "code_challenge"] {
        assert!(param(&again, key).is_some(), "{key}");
        assert_ne!(param(&lost, key), param(&again, key), "{key}");
    }
    assert!(saved_token(&rig.store).is_some());
    assert_eq!(rig.fake.requests_to("/token").len(), 1);
    host.shutdown();
}

/// `SignOut` forgets the token and the view shows `Needed`; after a new sign-in,
/// `RemoveServer` forgets it too.
#[test]
fn mcp_sign_out_and_remove_forget_the_token() {
    let dir = Dir::new("mcp_sign_out", &[]);
    let (host, rig) = start(&dir, Browser::SignsIn, "mcp-sign-out");
    let mut sub = subscribe(&host);
    host.ok(sign_in());
    assert!(saved_token(&rig.store).is_some());
    host.ok(mcp(McpCommand::SignOut {
        name: DOCS.to_owned(),
    }));
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    assert!(saved_token(&rig.store).is_none());
    host.ok(sign_in());
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    assert!(saved_token(&rig.store).is_some());
    host.ok(remove(DOCS));
    view_until(&mut sub, |view| state(view).is_none());
    // The keychain clean-up runs off the actor; a command after it waits its turn.
    let _after_the_clean_up = host.dispatch(mcp(McpCommand::SetServerEnabled {
        name: "none".to_owned(),
        enabled: false,
    }));
    assert!(saved_token(&rig.store).is_none());
    host.shutdown();
}

/// A token whose refresh the service refuses: the session leaves the server out, the sign-in is
/// forgotten, and the view shows `Needed`.
#[test]
fn mcp_a_refused_refresh_leaves_the_server_out_and_shows_needed() {
    let dir = Dir::new("mcp_sign_in_refused", &[]);
    let (host, rig) = start(&dir, Browser::SignsIn, "mcp-sign-in-refused");
    rig.fake.set_access_ttl(Duration::ZERO);
    let mut sub = subscribe(&host);
    host.ok(sign_in());
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    rig.fake.refuse_refresh();
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    turn(&host, host.create_thread(matter, FAKE));
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    assert!(saved_token(&rig.store).is_none());
    assert_eq!(
        rig.fake.requests_to("/token").len(),
        2,
        "the code, then the refresh"
    );
    host.shutdown();
}

/// A remote server saved with no headers is probed: one that answers 401 naming its metadata
/// is marked as asking, and shows `Needed`.
#[test]
fn mcp_a_saved_server_that_asks_shows_needed() {
    let dir = Dir::new("mcp_sign_in_probe", &[]);
    let (fake, store) = fake();
    dir.set_settings(
        &[(FAKE, scenario(&dir, "mcp-sign-in-probe", &json!([])))],
        json!({}),
    );
    let host = dir.start_with(0, |config| {
        signing(config, &dir, (&fake, &store), Browser::SignsIn).0
    });
    let mut sub = subscribe(&host);
    let edit = McpServerEdit {
        name: DOCS.to_owned(),
        kind: McpServerKind::Remote,
        command: None,
        args: Vec::new(),
        url: Some(fake.mcp_url()),
        env: Vec::new(),
        headers: Vec::new(),
        enabled: true,
        scope: None,
    };
    host.ok(save(None, edit));
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    let settings: Value = serde_json::from_str(&dir.settings_json()).unwrap();
    assert_eq!(settings["mcp"]["servers"][DOCS]["sign_in"], json!(true));
    assert_eq!(fake.requests_to("/mcp").len(), 1);
    host.shutdown();
}

/// A server that is not there, and a service that lets no new app register, are refused.
#[test]
fn mcp_sign_in_refuses_an_unknown_server_and_an_unsupported_service() {
    let dir = Dir::new("mcp_sign_in_refusals", &[]);
    let (host, rig) = start(&dir, Browser::SignsIn, "mcp-sign-in-refusals");
    host.refused(
        mcp(McpCommand::SignIn {
            name: "nobody".to_owned(),
        }),
        ErrorCode::McpServerUnknown,
    );
    let mut asm = rig.fake.as_metadata();
    asm.as_object_mut().unwrap().remove("registration_endpoint");
    rig.fake.set_as_metadata(asm);
    host.refused(sign_in(), ErrorCode::McpSignInUnsupported);
    assert!(rig.opened.try_recv().is_err(), "no page opened");
    assert!(saved_token(&rig.store).is_none());
    host.shutdown();
}
