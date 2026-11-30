//! A program tool's install after the first add (decision record 0063's amendment), through a
//! stand-in for the `ProgramTools` seam whose launch reads its own receipt (no package runs): a
//! receipt from another Python shows the entry `missing` after a launch, and Reinstall installs
//! again keeping the saved server and its key, with no confirm; an add waits for its tool's
//! removal; an install thread that panics answers `mcp.install_failed`; and a cancelled or
//! declined add leaves no files.

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use clauseo_host::{
    McpLaunchAsk, McpLaunchConfirm, ProgramCancel, ProgramFailure, ProgramLaunch, ProgramTools,
};
use clauseo_protocol::{
    CommandEnvelope, CommandOutcome, ErrorCode, HostCommand, McpCommand, McpInstall,
    McpSuggestionId, McpToolsView, RedactedString,
};
use serde_json::json;
use zeroize::Zeroizing;

use crate::browser_install::subscribe;
use crate::mcp_tools::{account, one_turn, scenario, settings, store, view_until};
use crate::support::{Dir, command_id, wait};
use crate::write;

const EUR_LEX: &str = "eur-lex-mcp-server";
const HOUSE: &str = "companies-house-mcp";
/// The Python this build's installs are made from, as a receipt names it.
const PYTHON: &str = "clauseo-python-3.13.19";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Installs,
    Panics,
    WaitsForCancel,
}

/// The seam's stand-in: an install writes `<tool>/h/receipt` naming [`PYTHON`], and a launch
/// finds the tool only while its receipt names it, as `clauseo_agents` checks a venv's Python.
struct Tools {
    mode: Mode,
    data: PathBuf,
    node: PathBuf,
    /// Each call, in order: `install`, `remove start`, `remove end`.
    log: Mutex<Vec<&'static str>>,
    /// A removal waits for this, when set, once it has said it started.
    hold: Mutex<Option<Receiver<()>>>,
    started: Mutex<Sender<()>>,
    removed: Mutex<Sender<String>>,
}

impl Tools {
    fn new(dir: &Dir, mode: Mode) -> (Arc<Tools>, Receiver<()>, Receiver<String>) {
        let (started, started_rx) = channel();
        let (removed, removed_rx) = channel();
        let tools = Tools {
            mode,
            data: dir.data().join("agents").join("tools"),
            node: dir.folder("runtime", &[("node", "")]).join("node"),
            log: Mutex::new(Vec::new()),
            hold: Mutex::new(None),
            started: Mutex::new(started),
            removed: Mutex::new(removed),
        };
        (Arc::new(tools), started_rx, removed_rx)
    }

    fn receipt(&self, tool: &str) -> PathBuf {
        self.data.join(tool).join("h").join("receipt")
    }

    fn write_receipt(&self, tool: &str, python: &str) {
        write::create_dir_all(self.receipt(tool).parent().unwrap());
        write::write(&self.receipt(tool), python.as_bytes());
    }

    fn log(&self) -> Vec<&'static str> {
        self.log.lock().unwrap().clone()
    }
}

impl ProgramTools for Tools {
    fn install(&self, tool: &str, cancel: &ProgramCancel) -> Result<(), ProgramFailure> {
        self.log.lock().unwrap().push("install");
        match self.mode {
            Mode::Installs => {
                self.write_receipt(tool, PYTHON);
                Ok(())
            }
            Mode::Panics => panic!("the stand-in's install panics"),
            Mode::WaitsForCancel => {
                let (tx, rx) = channel();
                cancel.on_cancel(Box::new(move || {
                    let _sent = tx.send(());
                }));
                rx.recv_timeout(Duration::from_secs(60)).unwrap();
                Err(ProgramFailure::Cancelled)
            }
        }
    }

    fn launch(&self, tool: &str) -> Option<ProgramLaunch> {
        let python = std::fs::read_to_string(self.receipt(tool)).ok()?;
        (python == PYTHON).then(|| ProgramLaunch {
            program: self.node.clone(),
            args: vec![self.data.join(tool).join("h").join("index.js")],
        })
    }

    fn data_dir(&self, tool: &str) -> PathBuf {
        self.data.join(tool).join("data")
    }

    fn remove(&self, tool: &str) -> std::io::Result<()> {
        self.log.lock().unwrap().push("remove start");
        let _sent = self.started.lock().unwrap().send(());
        let hold = self.hold.lock().unwrap().take();
        if let Some(hold) = hold {
            hold.recv_timeout(Duration::from_secs(60)).unwrap();
        }
        let _gone = write::remove_dir_all(&self.data.join(tool));
        self.log.lock().unwrap().push("remove end");
        drop(self.removed.lock().unwrap().send(tool.to_owned()));
        Ok(())
    }
}

/// A confirm that counts its asks and answers `allow`.
struct Confirm {
    allow: bool,
    asked: AtomicUsize,
}

impl McpLaunchConfirm for Confirm {
    fn confirm(&self, _ask: &McpLaunchAsk) -> bool {
        self.asked.fetch_add(1, Ordering::SeqCst);
        self.allow
    }
}

fn confirm(allow: bool) -> Arc<Confirm> {
    Arc::new(Confirm {
        allow,
        asked: AtomicUsize::new(0),
    })
}

fn add(id: McpSuggestionId, key: Option<&str>) -> HostCommand {
    let key = key.map(|key| RedactedString::new(Zeroizing::new(key.to_owned())).unwrap());
    HostCommand::Mcp(McpCommand::AddSuggestedProgram { id, key })
}

fn install(view: &McpToolsView, id: McpSuggestionId) -> Option<McpInstall> {
    view.suggested
        .iter()
        .find(|s| s.id == id)
        .map(|s| s.install)
}

fn added(view: &McpToolsView, id: McpSuggestionId) -> Option<String> {
    view.suggested
        .iter()
        .find(|s| s.id == id)
        .and_then(|s| s.added.clone())
}

/// Companies House saved with its key, its install's receipt from another Python (an app
/// update replaced it): a launch leaves it out and the view says `missing`. Reinstall (the add
/// again, with no key) installs it once more and saves nothing: the server, its key and the
/// settings are as they were, no confirm is asked, and the view is `idle` again.
#[test]
fn program_tool_from_another_python_shows_missing_then_reinstall_keeps_its_server_and_key() {
    let dir = Dir::new("program_tool_missing", &[]);
    let (tools, _started, _removed) = Tools::new(&dir, Mode::Installs);
    tools.write_receipt(HOUSE, "clauseo-python-3.13.18");
    let key = account("companies-house", "COMPANIES_HOUSE_API_KEY");
    let keychain = store(&[(&key, "ch-key-0123")]);
    let asks = confirm(true);
    let scenario = scenario(&dir, "program-tool-missing", &json!([]));
    settings(
        &dir,
        scenario,
        &json!({"companies-house": {"command": "clauseo-tool:companies-house-mcp",
            "env": {"COMPANIES_HOUSE_API_KEY": {"keychain": true}, "NODE_USE_ENV_PROXY": "1"},
            "enabled": true}}),
    );
    let (seam, secrets, confirms) = (Arc::clone(&tools), Arc::clone(&keychain), Arc::clone(&asks));
    let host = dir.start_with(0, |config| {
        config
            .with_program_tools(seam)
            .with_mcp_secrets(secrets)
            .with_mcp_confirm(confirms)
    });
    let mut sub = subscribe(&host);
    let before = dir.settings_json();
    one_turn(&dir, &host);
    let view = view_until(&mut sub, |view| {
        install(view, McpSuggestionId::CompaniesHouse) == Some(McpInstall::Missing)
    });
    assert_eq!(
        added(&view, McpSuggestionId::CompaniesHouse).as_deref(),
        Some("companies-house")
    );
    assert_eq!(
        host.ok(add(McpSuggestionId::CompaniesHouse, None)),
        CommandOutcome::Done
    );
    let view = view_until(&mut sub, |view| {
        install(view, McpSuggestionId::CompaniesHouse) == Some(McpInstall::Idle)
    });
    assert!(added(&view, McpSuggestionId::CompaniesHouse).is_some());
    assert_eq!(tools.log(), ["install"]);
    assert!(tools.launch(HOUSE).is_some());
    assert_eq!(dir.settings_json(), before);
    assert_eq!(
        keychain.peek(&key).as_deref(),
        Some("ch-key-0123".as_bytes())
    );
    assert_eq!(asks.asked.load(Ordering::SeqCst), 0);
    // A key with the reinstall of a tool already added is refused: the saved one stays.
    host.refused(
        add(McpSuggestionId::CompaniesHouse, Some("other")),
        ErrorCode::CommandInvalid,
    );
    host.shutdown();
}

/// Removing EUR-Lex's server starts its folder's removal; an add of it meanwhile says
/// `installing` but installs only once the removal has ended, then saves.
#[test]
fn program_tool_add_waits_for_its_tools_removal_to_end() {
    let dir = Dir::new("program_tool_remove_race", &[]);
    let (tools, started, _removed) = Tools::new(&dir, Mode::Installs);
    let (release, hold) = channel();
    *tools.hold.lock().unwrap() = Some(hold);
    let seam = Arc::clone(&tools);
    let host = dir.start_with(0, |config| config.with_program_tools(seam));
    let mut sub = subscribe(&host);
    assert_eq!(
        host.ok(add(McpSuggestionId::EurLex, None)),
        CommandOutcome::Done
    );
    let remove = McpCommand::RemoveServer {
        name: "eur-lex".to_owned(),
    };
    assert_eq!(host.ok(HostCommand::Mcp(remove)), CommandOutcome::Done);
    started.recv_timeout(Duration::from_secs(30)).unwrap();
    let handle = host.handle.clone();
    let adding = std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command: add(McpSuggestionId::EurLex, None),
        };
        wait("the add", handle.dispatch(envelope))
    });
    view_until(&mut sub, |view| {
        install(view, McpSuggestionId::EurLex) == Some(McpInstall::Installing)
    });
    host.refused(
        add(McpSuggestionId::EurLex, None),
        ErrorCode::CommandInvalid,
    );
    release.send(()).unwrap();
    assert_eq!(adding.join().unwrap().unwrap(), CommandOutcome::Done);
    assert_eq!(
        tools.log(),
        ["install", "remove start", "remove end", "install"]
    );
    assert!(tools.launch(EUR_LEX).is_some());
    let saved: serde_json::Value = serde_json::from_str(&dir.settings_json()).unwrap();
    assert_eq!(
        saved["mcp"]["servers"]["eur-lex"]["command"],
        json!("clauseo-tool:eur-lex-mcp-server")
    );
    host.shutdown();
}

/// An install thread that panics answers `mcp.install_failed`, and the view shows the failure,
/// never a stuck `installing`.
#[test]
fn program_tool_install_that_panics_answers_install_failed() {
    let dir = Dir::new("program_tool_panics", &[]);
    let (tools, _started, _removed) = Tools::new(&dir, Mode::Panics);
    let host = dir.start_with(0, |config| config.with_program_tools(tools));
    let mut sub = subscribe(&host);
    host.refused(
        add(McpSuggestionId::EurLex, None),
        ErrorCode::McpInstallFailed,
    );
    let code = ErrorCode::McpInstallFailed;
    view_until(&mut sub, |view| {
        install(view, McpSuggestionId::EurLex) == Some(McpInstall::Failed { code })
    });
    host.shutdown();
}

/// An install the lawyer then declines to save, and one cancelled, leave no files of the tool
/// when no server starts it.
#[test]
fn program_tool_add_declined_or_cancelled_removes_its_files() {
    let dir = Dir::new("program_tool_declined", &[]);
    let (tools, _started, removed) = Tools::new(&dir, Mode::Installs);
    let seam = Arc::clone(&tools);
    let host = dir.start_with(0, |config| {
        config
            .with_program_tools(seam)
            .with_mcp_confirm(confirm(false))
    });
    host.refused(
        add(McpSuggestionId::EurLex, None),
        ErrorCode::McpSaveDeclined,
    );
    assert_eq!(
        removed.recv_timeout(Duration::from_secs(30)).unwrap(),
        EUR_LEX
    );
    assert_eq!(tools.launch(EUR_LEX), None);
    host.shutdown();

    let dir = Dir::new("program_tool_cancelled_files", &[]);
    let (tools, _started, removed) = Tools::new(&dir, Mode::WaitsForCancel);
    let host = dir.start_with(0, |config| config.with_program_tools(tools));
    let mut sub = subscribe(&host);
    let handle = host.handle.clone();
    let adding = std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command: add(McpSuggestionId::EurLex, None),
        };
        wait("the add", handle.dispatch(envelope))
    });
    view_until(&mut sub, |view| {
        install(view, McpSuggestionId::EurLex) == Some(McpInstall::Installing)
    });
    let cancel = McpCommand::CancelSuggestedProgram {
        id: McpSuggestionId::EurLex,
    };
    assert_eq!(host.ok(HostCommand::Mcp(cancel)), CommandOutcome::Done);
    assert_eq!(adding.join().unwrap().unwrap(), CommandOutcome::Done);
    assert_eq!(
        removed.recv_timeout(Duration::from_secs(30)).unwrap(),
        EUR_LEX
    );
    host.shutdown();
}
