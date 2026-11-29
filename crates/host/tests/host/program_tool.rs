//! `McpCommand::AddSuggestedProgram` and `CancelSuggestedProgram` (decision record 0063's
//! amendment): a program tool installed through a stand-in for the `ProgramTools` seam (no
//! package runs), then saved as a local server whose command is the tool's reference, with its
//! fixed variables and the key in the keychain; its install's states in the view; a failure, a
//! missing runtime and a cancel saving nothing; a removal removing the tool's folder; a launch
//! starting the installed program; and first start's `SuggestedTool::Add` refusing a program.

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use clauseo_connectors::MemoryStore;
use clauseo_host::{ProgramCancel, ProgramFailure, ProgramLaunch, ProgramTools};
use clauseo_protocol::{
    CommandEnvelope, CommandOutcome, ErrorCode, HostCommand, McpCommand, McpInstall,
    McpSuggestionId, McpToolsView, RedactedString, SuggestedToolCommand,
};
use serde_json::{Value, json};
use zeroize::Zeroizing;

use crate::browser_install::subscribe;
use crate::mcp_tools::{account, one_turn, scenario, server_env, settings, store, view_until};
use crate::support::{Dir, command_id, wait};

const EUR_LEX: &str = "eur-lex-mcp-server";
const HOUSE: &str = "companies-house-mcp";

/// What the stand-in's `install` does.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Installs,
    Fails,
    NoRuntime,
    /// Waits for the cancel, then answers as a cancelled install does.
    WaitsForCancel,
}

/// The seam's stand-in: records each call, installs nothing real.
struct Tools {
    mode: Mode,
    data: PathBuf,
    node: PathBuf,
    installs: Mutex<Vec<String>>,
    installed: Mutex<BTreeSet<String>>,
    removed: Mutex<Sender<String>>,
}

impl Tools {
    fn new(dir: &Dir, mode: Mode) -> (Arc<Tools>, Receiver<String>) {
        let (removed, rx) = channel();
        let node = dir.folder("runtime", &[("node", "")]).join("node");
        let tools = Tools {
            mode,
            data: dir.data().join("agents").join("tools"),
            node,
            installs: Mutex::new(Vec::new()),
            installed: Mutex::new(BTreeSet::new()),
            removed: Mutex::new(removed),
        };
        (Arc::new(tools), rx)
    }

    fn script(&self, tool: &str) -> PathBuf {
        self.data.join(tool).join("h").join("index.js")
    }

    fn installs(&self) -> Vec<String> {
        self.installs.lock().unwrap().clone()
    }
}

impl ProgramTools for Tools {
    fn install(&self, tool: &str, cancel: &ProgramCancel) -> Result<(), ProgramFailure> {
        self.installs.lock().unwrap().push(tool.to_owned());
        match self.mode {
            Mode::Installs => {
                self.installed.lock().unwrap().insert(tool.to_owned());
                Ok(())
            }
            Mode::Fails => Err(ProgramFailure::Failed),
            Mode::NoRuntime => Err(ProgramFailure::RuntimeMissing),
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
        self.installed
            .lock()
            .unwrap()
            .contains(tool)
            .then(|| ProgramLaunch {
                program: self.node.clone(),
                args: vec![self.script(tool)],
            })
    }

    fn data_dir(&self, tool: &str) -> PathBuf {
        self.data.join(tool).join("data")
    }

    fn remove(&self, tool: &str) -> std::io::Result<()> {
        self.installed.lock().unwrap().remove(tool);
        drop(self.removed.lock().unwrap().send(tool.to_owned()));
        Ok(())
    }
}

fn add(id: McpSuggestionId, key: Option<&str>) -> HostCommand {
    let key = key.map(|key| RedactedString::new(Zeroizing::new(key.to_owned())).unwrap());
    HostCommand::Mcp(McpCommand::AddSuggestedProgram { id, key })
}

fn saved(dir: &Dir) -> Value {
    serde_json::from_str::<Value>(&dir.settings_json()).unwrap()["mcp"]["servers"].clone()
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

/// EUR-Lex installs, then saves as a local server: its reference, no argument, its fixed
/// variables (both endpoints over https, its logs in its own data folder), switched on. Added
/// again, its install answers at once (the receipt) and nothing is saved again.
#[test]
fn program_tool_add_installs_then_saves_its_reference_and_fixed_variables() {
    let dir = Dir::new("program_tool_add", &[]);
    let (tools, _removed) = Tools::new(&dir, Mode::Installs);
    let seam = Arc::clone(&tools);
    let host = dir.start_with(0, |config| config.with_program_tools(seam));
    let mut sub = subscribe(&host);
    assert_eq!(
        host.ok(add(McpSuggestionId::EurLex, None)),
        CommandOutcome::Done
    );
    let view = view_until(&mut sub, |view| {
        added(view, McpSuggestionId::EurLex).is_some()
    });
    assert_eq!(
        added(&view, McpSuggestionId::EurLex).as_deref(),
        Some("eur-lex")
    );
    assert_eq!(
        install(&view, McpSuggestionId::EurLex),
        Some(McpInstall::Idle)
    );
    assert_eq!(tools.installs(), [EUR_LEX]);
    let logs = tools.data_dir(EUR_LEX).join("logs").display().to_string();
    assert_eq!(
        saved(&dir)["eur-lex"],
        json!({
            "command": "clauseo-tool:eur-lex-mcp-server",
            "env": {
                "CELLAR_SPARQL_ENDPOINT": "https://publications.europa.eu/webapi/rdf/sparql",
                "EURLEX_CONTENT_BASE_URL": "https://publications.europa.eu",
                "LOGS_DIR": logs,
                "MCP_TRANSPORT_TYPE": "stdio",
                "NODE_USE_ENV_PROXY": "1",
            },
            "enabled": true,
        })
    );
    let before = dir.settings_json();
    assert_eq!(
        host.ok(add(McpSuggestionId::EurLex, None)),
        CommandOutcome::Done
    );
    assert_eq!(dir.settings_json(), before);
    assert_eq!(tools.installs(), [EUR_LEX, EUR_LEX]);
    host.shutdown();
}

/// Companies House takes its key, which goes to the keychain in `COMPANIES_HOUSE_API_KEY`; a
/// missing key, or a key for a tool that takes none, is `command.invalid` with nothing run.
#[test]
fn program_tool_add_keeps_the_key_in_the_keychain_and_refuses_a_wrong_key() {
    let dir = Dir::new("program_tool_key", &[]);
    let (tools, _removed) = Tools::new(&dir, Mode::Installs);
    let store: Arc<MemoryStore> = store(&[]);
    let (seam, keychain) = (Arc::clone(&tools), Arc::clone(&store));
    let host = dir.start_with(0, |config| {
        config.with_program_tools(seam).with_mcp_secrets(keychain)
    });
    host.refused(
        add(McpSuggestionId::CompaniesHouse, None),
        ErrorCode::CommandInvalid,
    );
    host.refused(
        add(McpSuggestionId::EurLex, Some("k")),
        ErrorCode::CommandInvalid,
    );
    assert_eq!(tools.installs(), Vec::<String>::new());
    assert_eq!(
        host.ok(add(McpSuggestionId::CompaniesHouse, Some("ch-key-0123"))),
        CommandOutcome::Done
    );
    assert_eq!(tools.installs(), [HOUSE]);
    let server = &saved(&dir)["companies-house"];
    assert_eq!(server["command"], json!("clauseo-tool:companies-house-mcp"));
    assert_eq!(
        server["env"],
        json!({"COMPANIES_HOUSE_API_KEY": {"keychain": true}, "NODE_USE_ENV_PROXY": "1"})
    );
    assert_eq!(
        store
            .peek(&account("companies-house", "COMPANIES_HOUSE_API_KEY"))
            .as_deref(),
        Some("ch-key-0123".as_bytes())
    );
    assert!(!dir.settings_json().contains("ch-key-0123"));
    host.shutdown();
}

/// A failed install and a missing runtime answer their codes, the view shows the failure, and
/// nothing is saved; the next add clears it.
#[test]
fn program_tool_add_that_fails_saves_nothing_and_shows_its_code() {
    for (mode, code) in [
        (Mode::Fails, ErrorCode::McpInstallFailed),
        (Mode::NoRuntime, ErrorCode::McpRuntimeMissing),
    ] {
        let dir = Dir::new(&format!("program_tool_fails_{}", code.as_str()), &[]);
        let (tools, _removed) = Tools::new(&dir, mode);
        let host = dir.start_with(0, |config| config.with_program_tools(tools));
        let mut sub = subscribe(&host);
        let before = dir.settings_json();
        host.refused(add(McpSuggestionId::EurLex, None), code);
        let view = view_until(&mut sub, |view| {
            install(view, McpSuggestionId::EurLex) == Some(McpInstall::Failed { code })
        });
        assert_eq!(added(&view, McpSuggestionId::EurLex), None);
        assert_eq!(dir.settings_json(), before);
        host.shutdown();
    }
    // None wired: a missing runtime, before any install.
    let dir = Dir::new("program_tool_unwired", &[]);
    let host = dir.start(0);
    host.refused(
        add(McpSuggestionId::EurLex, None),
        ErrorCode::McpRuntimeMissing,
    );
    host.shutdown();
}

/// While the install runs the view says `installing`; a second add is refused; the cancel
/// answers `Done`, the add then answers `Done` with nothing saved, and the view is `idle`.
#[test]
fn program_tool_cancel_stops_the_install_and_saves_nothing() {
    let dir = Dir::new("program_tool_cancel", &[]);
    let (tools, _removed) = Tools::new(&dir, Mode::WaitsForCancel);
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
    host.refused(
        add(McpSuggestionId::EurLex, None),
        ErrorCode::CommandInvalid,
    );
    let cancel = McpCommand::CancelSuggestedProgram {
        id: McpSuggestionId::EurLex,
    };
    assert_eq!(host.ok(HostCommand::Mcp(cancel)), CommandOutcome::Done);
    assert_eq!(adding.join().unwrap().unwrap(), CommandOutcome::Done);
    let view = view_until(&mut sub, |view| {
        install(view, McpSuggestionId::EurLex) == Some(McpInstall::Idle)
    });
    assert_eq!(added(&view, McpSuggestionId::EurLex), None);
    assert_eq!(saved(&dir).get("eur-lex"), None);
    host.shutdown();
}

/// Removing the tool's server removes its folder through the seam.
#[test]
fn program_tool_remove_removes_its_install() {
    let dir = Dir::new("program_tool_remove", &[]);
    let (tools, removed) = Tools::new(&dir, Mode::Installs);
    let host = dir.start_with(0, |config| config.with_program_tools(tools));
    assert_eq!(
        host.ok(add(McpSuggestionId::EurLex, None)),
        CommandOutcome::Done
    );
    let remove = McpCommand::RemoveServer {
        name: "eur-lex".to_owned(),
    };
    assert_eq!(host.ok(HostCommand::Mcp(remove)), CommandOutcome::Done);
    assert_eq!(
        removed.recv_timeout(Duration::from_secs(30)).unwrap(),
        EUR_LEX
    );
    host.shutdown();
}

/// First start's add by id never installs a program: `command.invalid`, nothing run.
#[test]
fn suggested_tool_add_refuses_a_program_entry() {
    let dir = Dir::new("program_tool_first_start", &[]);
    let (tools, _removed) = Tools::new(&dir, Mode::Installs);
    let seam = Arc::clone(&tools);
    let host = dir.start_with(0, |config| config.with_program_tools(seam));
    let first_start = HostCommand::SuggestedTool(SuggestedToolCommand::Add {
        id: McpSuggestionId::EurLex,
    });
    host.refused(first_start, ErrorCode::CommandInvalid);
    assert_eq!(tools.installs(), Vec::<String>::new());
    host.shutdown();
}

/// A session starts the installed program: Clauseo's Node with the tool's script before the
/// server's arguments, and the entry's variables.
#[test]
fn program_tool_launch_starts_the_installed_program() {
    let dir = Dir::new("program_tool_launch", &[]);
    let (tools, _removed) = Tools::new(&dir, Mode::Installs);
    tools.installed.lock().unwrap().insert(EUR_LEX.to_owned());
    let own = vec![json!({"name": "MCP_TRANSPORT_TYPE", "value": "stdio"})];
    let servers = json!([{"name": "eur-lex", "command": tools.node.display().to_string(),
        "args": [tools.script(EUR_LEX).display().to_string()],
        "env": server_env(&tools.node, own)}]);
    let scenario = scenario(&dir, "program-tool-launch", &servers);
    settings(
        &dir,
        scenario,
        &json!({"eur-lex": {"command": "clauseo-tool:eur-lex-mcp-server",
            "env": {"MCP_TRANSPORT_TYPE": "stdio"}, "enabled": true}}),
    );
    let host = dir.start_with(0, |config| {
        crate::mcp_tools::with_fixed_path(config.with_program_tools(tools))
    });
    one_turn(&dir, &host);
    host.shutdown();
}
