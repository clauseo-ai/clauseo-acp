//! The program tools' seam ([`ProgramTools`], decision record 0063's amendment of 2026-11-30):
//! how the host installs, starts and removes a suggested tool that runs on this computer.
//! Desktop's is `clauseo_agents`' pinned installs; the host never depends on that crate. Kept
//! apart from `config.rs`, whose `HostConfig` holds it.
//!
//! A saved program tool's command is the reference `clauseo-tool:<tool>` ([`reference`]), not a
//! path: each launch asks [`ProgramTools::launch`] for the program the install's receipt names,
//! so an app update that moves Clauseo's Node or Python, or pins a new version, never leaves a
//! settings entry pointing at a file that is gone. The tool is then left out of the session
//! (logged, as a program not found is), and the launch reports it back, so Settings › Tools
//! shows it missing with Reinstall, which installs it again.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use super::HostConfig;

/// The prefix of a program tool's command. No program is named so: a `:` is no file name on
/// Windows, and the host resolves it before any search.
const REFERENCE: &str = "clauseo-tool:";

/// The command a program tool's server is saved with.
pub(crate) fn reference(tool: &str) -> String {
    format!("{REFERENCE}{tool}")
}

/// The tool a command names, when it is a program tool's [`reference`].
pub(crate) fn referenced(command: &str) -> Option<&str> {
    command
        .strip_prefix(REFERENCE)
        .filter(|tool| !tool.is_empty())
}

/// An installed tool's start: the program and the arguments before the server's own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProgramLaunch {
    /// An absolute path.
    pub program: PathBuf,
    /// Absolute paths: the script Node runs, for an npm tool.
    pub args: Vec<PathBuf>,
}

/// Why an install did not finish.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProgramFailure {
    /// Clauseo's Node or Python is not installed here (`mcp.runtime_missing`).
    RuntimeMissing,
    /// A step failed, or the tool is not one the installer knows (`mcp.install_failed`).
    Failed,
    /// Cancelled ([`ProgramCancel::cancel`]): nothing is saved, and no failure shows.
    Cancelled,
}

/// Cancels one install. [`ProgramCancel::on_cancel`] lets the installer stop its child at once.
#[derive(Clone, Default)]
pub struct ProgramCancel(Arc<Mutex<CancelState>>);

#[derive(Default)]
struct CancelState {
    cancelled: bool,
    hooks: Vec<Box<dyn FnOnce() + Send>>,
}

impl std::fmt::Debug for ProgramCancel {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_tuple("ProgramCancel")
            .field(&self.is_cancelled())
            .finish()
    }
}

impl ProgramCancel {
    /// One not cancelled.
    pub fn new() -> ProgramCancel {
        ProgramCancel::default()
    }

    /// Cancels, and runs each hook once.
    pub fn cancel(&self) {
        let hooks = {
            let mut state = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            state.cancelled = true;
            std::mem::take(&mut state.hooks)
        };
        for hook in hooks {
            hook();
        }
    }

    /// Whether it was cancelled.
    pub fn is_cancelled(&self) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .cancelled
    }

    /// Runs `hook` at the cancel, or now when it came already.
    pub fn on_cancel(&self, hook: Box<dyn FnOnce() + Send>) {
        let now = {
            let mut state = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            if state.cancelled {
                Some(hook)
            } else {
                state.hooks.push(hook);
                None
            }
        };
        if let Some(hook) = now {
            hook();
        }
    }
}

/// Installs, starts and removes the program tools. `install`, `launch` and `remove` block on the
/// disk or children; the host calls them off its actor only (`install` on a thread of its own,
/// `launch` on the launch-prep thread). `data_dir` is a path's join and reads nothing.
pub trait ProgramTools: Send + Sync {
    /// Installs `tool` at its pinned version unless its receipt is there, every child in a tree
    /// of its own, killed at a cancel.
    ///
    /// # Errors
    ///
    /// [`ProgramFailure`].
    fn install(&self, tool: &str, cancel: &ProgramCancel) -> Result<(), ProgramFailure>;
    /// The installed `tool`'s start, from its receipt; `None` when it is not installed for this
    /// build.
    fn launch(&self, tool: &str) -> Option<ProgramLaunch>;
    /// The tool's own data folder (its cache, audit and logs).
    fn data_dir(&self, tool: &str) -> PathBuf;
    /// Removes the tool's installs and data, each install's receipt first. The host never runs
    /// it beside an install of the same tool.
    ///
    /// # Errors
    ///
    /// The removal's I/O error.
    fn remove(&self, tool: &str) -> std::io::Result<()>;
}

#[expect(
    clippy::multiple_inherent_impl,
    reason = "config.rs is at its 600-line limit; each seam group lives in its own file"
)]
impl HostConfig {
    /// The program tools' installer (`McpCommand::AddSuggestedProgram`) and their launches.
    /// Unset (the default), an add is `mcp.runtime_missing` and a saved program tool is left out
    /// of every session.
    #[must_use]
    pub fn with_program_tools(mut self, tools: Arc<dyn ProgramTools>) -> Self {
        self.wiring.program_tools = Some(tools);
        self
    }
}
