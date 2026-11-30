//! A tool's sign-in at its edges: the confirm of where the browser goes (the sign-in page's host,
//! and the warning when it is on another site than the tool), a rename that keeps the sign-in,
//! a sign-in that saves after its server was removed and added again, and a sign-out whose
//! thread is lost.

use std::sync::atomic::Ordering;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use clauseo_connectors::{MemoryStore, SecretStore, StoreError, ToolSignInService, oauth_account};
use clauseo_host::HostHandle;
use clauseo_protocol::{
    CommandEnvelope, CommandOutcome, ErrorCode, HostCommand, HostError, McpCommand, McpServerEdit,
    McpServerKind, McpSignIn, McpSuggestionId, McpToolsView, SuggestedToolCommand,
};
use serde_json::json;

use super::{
    Allowing, Browser, DOCS, fake, mcp, saved_token, sign_in, signing_with, start, start_with,
    state,
};
use crate::browser_install::subscribe;
use crate::mcp_tools::{remove, save, view_until};
use crate::support::{Dir, command_id, wait};

/// Vaquill's name in the built-in list: a sign-in tool at `/mcp`, the fake's path.
const VAQUILL: &str = "vaquill-us";

/// `name`'s sign-in as `view` shows it.
fn state_of(view: &McpToolsView, name: &str) -> Option<McpSignIn> {
    view.servers
        .iter()
        .find(|server| server.name == name)
        .map(|server| server.sign_in)
}

/// Dispatches `command` from a thread of its own.
fn dispatch_on_thread(
    handle: &HostHandle,
    command: HostCommand,
) -> JoinHandle<Result<CommandOutcome, HostError>> {
    let handle = handle.clone();
    std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command,
        };
        wait("the command", handle.dispatch(envelope))
    })
}

/// The host's keychain double, over `store`: the first write of `server`'s sign-in tells
/// `entered` and waits for `release`; with `fails_delete`, deleting that item panics.
struct Gate {
    store: Arc<MemoryStore>,
    server: &'static str,
    entered: Mutex<Option<mpsc::Sender<()>>>,
    release: Mutex<Option<mpsc::Receiver<()>>>,
    fails_delete: bool,
}

impl Gate {
    fn new(
        store: &Arc<MemoryStore>,
        server: &'static str,
    ) -> (Self, mpsc::Receiver<()>, mpsc::Sender<()>) {
        let (entered, entered_rx) = mpsc::channel();
        let (release_tx, release) = mpsc::channel();
        let gate = Gate {
            store: Arc::clone(store),
            server,
            entered: Mutex::new(Some(entered)),
            release: Mutex::new(Some(release)),
            fails_delete: false,
        };
        (gate, entered_rx, release_tx)
    }
}

impl SecretStore for Gate {
    fn get(&self, account: &str) -> Result<Option<Vec<u8>>, StoreError> {
        self.store.get(account)
    }

    fn set(&self, account: &str, secret: &[u8]) -> Result<(), StoreError> {
        if account == oauth_account(self.server) {
            let entered = self.entered.lock().unwrap().take();
            if let Some(entered) = entered {
                entered.send(()).unwrap();
                let release = self.release.lock().unwrap().take().unwrap();
                release.recv().unwrap();
            }
        }
        self.store.set(account, secret)
    }

    fn delete(&self, account: &str) -> Result<(), StoreError> {
        assert!(
            !(self.fails_delete && account == oauth_account(self.server)),
            "the keychain double's delete fails"
        );
        self.store.delete(account)
    }
}

/// Every sign-in asks first, naming the sign-in page's host and the tool's: the fake's own
/// service is the same site and is allowed. A service on another site is said so; declined,
/// the sign-in answers `Done` with no page opened and nothing saved.
#[test]
fn mcp_sign_in_asks_where_the_browser_goes_and_warns_of_another_site() {
    let dir = Dir::new("mcp_sign_in_confirm", &[]);
    let confirm = Arc::new(Allowing::default());
    let browser = (Browser::SignsIn, Arc::clone(&confirm));
    let (host, rig) = start_with(&dir, browser, "mcp-sign-in-confirm", |config, _| config);
    let mut sub = subscribe(&host);
    host.ok(sign_in());
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    let same = ToolSignInService {
        tool_host: "127.0.0.1".to_owned(),
        service_host: "127.0.0.1".to_owned(),
        other_site: false,
    };
    assert_eq!(*confirm.sign_ins.lock().unwrap(), [(DOCS.to_owned(), same)]);
    rig.opened.try_recv().unwrap();
    host.ok(mcp(McpCommand::SignOut {
        name: DOCS.to_owned(),
    }));
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    let mut asm = rig.fake.as_metadata();
    asm["authorization_endpoint"] = json!("https://login.example.net/authorize");
    rig.fake.set_as_metadata(asm);
    confirm.decline_sign_ins.store(true, Ordering::SeqCst);
    assert_eq!(host.ok(sign_in()), CommandOutcome::Done);
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::Needed));
    let other = ToolSignInService {
        tool_host: "127.0.0.1".to_owned(),
        service_host: "login.example.net".to_owned(),
        other_site: true,
    };
    assert_eq!(
        confirm.sign_ins.lock().unwrap().last(),
        Some(&(DOCS.to_owned(), other))
    );
    assert!(rig.opened.try_recv().is_err(), "a page opened");
    assert!(saved_token(&rig.store).is_none());
    host.shutdown();
}

/// A signed-in server renamed with its URL kept shows `SignedIn` under its new name: its item
/// moved there, the old one gone.
#[test]
fn mcp_a_renamed_signed_in_server_stays_signed_in() {
    let dir = Dir::new("mcp_sign_in_rename", &[]);
    let (host, rig) = start(&dir, Browser::SignsIn, "mcp-sign-in-rename");
    let mut sub = subscribe(&host);
    host.ok(sign_in());
    view_until(&mut sub, |view| state(view) == Some(McpSignIn::SignedIn));
    let item = rig.store.peek(&oauth_account(DOCS)).unwrap();
    let edit = McpServerEdit {
        name: "notes".to_owned(),
        kind: McpServerKind::Remote,
        command: None,
        args: Vec::new(),
        url: Some(rig.fake.mcp_url()),
        env: Vec::new(),
        headers: Vec::new(),
        enabled: true,
        scope: None,
    };
    host.ok(save(Some(DOCS), edit));
    let view = view_until(&mut sub, |view| state_of(view, "notes").is_some());
    assert_eq!(state_of(&view, "notes"), Some(McpSignIn::SignedIn));
    assert_eq!(state(&view), None);
    // The old item goes in a clean-up off the actor; a command after it waits its turn.
    let _after_the_clean_up = host.dispatch(mcp(McpCommand::SetServerEnabled {
        name: "none".to_owned(),
        enabled: false,
    }));
    assert_eq!(rig.store.peek(&oauth_account("notes")), Some(item));
    assert!(rig.store.peek(&oauth_account(DOCS)).is_none());
    host.shutdown();
}

/// A sign-in that saves just as its server is removed changes nothing: when a server of the
/// same name is added again and its own sign-in is cancelled, it shows `Needed`, and no item
/// is left.
#[test]
fn mcp_a_sign_in_saved_after_its_server_was_removed_changes_nothing() {
    let dir = Dir::new("mcp_sign_in_removed", &[]);
    let (fake, store) = fake();
    let (gate, entered, release) = Gate::new(&store, VAQUILL);
    let mut opened = None;
    let host = dir.start_with(0, |config| {
        let browser = Browser::SignsInFirst;
        let (config, rx) = signing_with(config, &dir, (&fake, &store), browser, Arc::default());
        opened = Some(rx);
        config
            .with_suggested_origin(fake.base())
            .with_mcp_secrets(Arc::new(gate))
    });
    let opened = opened.unwrap();
    let mut sub = subscribe(&host);
    let add = || {
        HostCommand::SuggestedTool(SuggestedToolCommand::Add {
            id: McpSuggestionId::VaquillUs,
        })
    };
    let first = dispatch_on_thread(&host.handle, add());
    entered.recv_timeout(Duration::from_secs(30)).unwrap();
    // Its item is being written: the removal cancels it too late.
    host.ok(remove(VAQUILL));
    view_until(&mut sub, |view| state_of(view, VAQUILL).is_none());
    release.send(()).unwrap();
    assert_eq!(first.join().unwrap().unwrap(), CommandOutcome::Done);
    let second = dispatch_on_thread(&host.handle, add());
    view_until(&mut sub, |view| {
        state_of(view, VAQUILL) == Some(McpSignIn::Waiting)
    });
    // Both sign-ins' pages: the second waits in the browser.
    for _ in 0..2 {
        opened.recv_timeout(Duration::from_secs(30)).unwrap();
    }
    host.ok(mcp(McpCommand::CancelSignIn {
        name: VAQUILL.to_owned(),
    }));
    assert_eq!(second.join().unwrap().unwrap(), CommandOutcome::Done);
    let view = view_until(&mut sub, |view| {
        matches!(
            state_of(view, VAQUILL),
            Some(McpSignIn::Needed | McpSignIn::SignedIn)
        )
    });
    assert_eq!(state_of(&view, VAQUILL), Some(McpSignIn::Needed));
    assert!(store.peek(&oauth_account(VAQUILL)).is_none());
    host.shutdown();
}

/// A sign-out whose thread is lost (its keychain delete panics) answers
/// `mcp.secret_store_failed`, the keychain's code, not a sign-in's: the item is still there.
#[test]
fn mcp_a_lost_sign_out_answers_the_keychain_s_code() {
    let dir = Dir::new("mcp_sign_out_lost", &[]);
    let browser = (Browser::SignsIn, Arc::default());
    let (host, rig) = start_with(&dir, browser, "mcp-sign-out-lost", |config, store| {
        let (mut gate, _, _) = Gate::new(store, DOCS);
        *gate.entered.get_mut().unwrap() = None;
        gate.fails_delete = true;
        config.with_mcp_secrets(Arc::new(gate))
    });
    host.ok(sign_in());
    host.refused(
        mcp(McpCommand::SignOut {
            name: DOCS.to_owned(),
        }),
        ErrorCode::McpSecretStoreFailed,
    );
    assert!(saved_token(&rig.store).is_some());
    host.shutdown();
}
