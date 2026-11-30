//! Program tools: the community MCP servers Settings › Tools suggests that run on the lawyer's
//! computer (decision record 0063's amendment of 2026-11-30), each installed only when the
//! lawyer presses Add, at the version pinned here, with Clauseo's own Node or Python.
//!
//! - The pinned files live in `crates/agents/tools/<id>/`, their one home: `package.json` and
//!   `package-lock.json` for an npm tool (every entry with a `sha512` integrity), or
//!   `requirements.txt` for a Python tool (every pin `==` with its `--hash`es). [`TOOLS`] names
//!   each with its root package, how it starts, and the SHA-256 of its files as reviewed, which
//!   `tools/pins_tests.rs` checks, so a changed file fails until it is reviewed again.
//! - The layout: `<data_dir>/agents/tools/<id>/<lock hash>/` holds one install, complete only
//!   once its `clauseo-tool.json` receipt is there (written last); `<id>/data/` is the tool's
//!   own cache, audit and log folder, which the host's list points the tool's variables at.
//!   npm runs with its own cache (`agents/npm-cache/tools`) and empty config files
//!   (`agents/npmrc-tools`, `agents/npmrc-global-tools`).
//! - An npm tool: `node --single-threaded <npm-cli.js> ci --ignore-scripts --no-bin-links
//!   --omit=dev` in the install folder, with Clauseo's downloaded Node (never the user's: the
//!   tools ask for Node 24), the firm's mirror in `npm_config_registry` when one is set, else
//!   the snapshot's, and the install proxy in npm's own variables (neither on a command line).
//!   npm checks each tarball against the lock's `integrity`. It starts as `node <script>`.
//! - A Python tool: a venv from Clauseo's Python (`python -I -m venv`), then the venv's
//!   `python -I -m pip install --require-hashes --no-deps --only-binary=:all:` from `PyPI`, with
//!   no pip config file read, `PYTHONNOUSERSITE=1` and the proxy in `PIP_PROXY`. pip checks
//!   each file against the pins' hashes and builds nothing. It starts by its console script in
//!   the venv. The venv is built in its final folder, since pip writes that folder's path into
//!   the script.
//! - No install folder holds a link, but a Python venv's `bin/python*` on Unix, which point
//!   into Clauseo's Python runtime.
//! - Each step's environment is whole ([`env`]): the app's `PATH`, home, temporary folder,
//!   locale and proxy variables, then the step's own; the launcher clears the inherited one, so
//!   no `PIP_*`, `npm_config_*` or `NODE_OPTIONS` of the lawyer's reaches npm or pip.
//! - A failed or cancelled install removes its folder and writes no receipt. An install whose
//!   receipt is there runs nothing ([`install_tool`] answers at once). A good one removes the
//!   tool's installs for other pins (`<id>/<old hash>/`), keeping its data folder.
//! - [`remove_tool`] deletes each receipt before anything else, so a removal cut short never
//!   leaves an install that looks complete.
//! - Each step is a child through the [`Launcher`] given (`clauseo-process`: its own tree,
//!   killed whole when the step ends, fails, runs past its limit or is cancelled). Nothing of a
//!   step's output is kept or logged but its exit code.
//! - [`tool_launch`] reads the receipt again at each session's launch, so the host's saved
//!   server names the tool, never a path: an app update that moves Node or Python, or pins a new
//!   version, finds the tool not installed (the host shows it missing, with Reinstall) until it
//!   is installed again, never a dangling path.
//!
//! The work blocks: the host calls it on a thread of its own, never its actor.

mod env;
mod install;
mod run;

#[cfg(test)]
mod env_tests;
#[cfg(test)]
mod pins_tests;
#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_process::Launcher;
use serde::{Deserialize, Serialize};

use crate::cancel::Cancel;
use crate::config::AgentsConfig;
use crate::integrity::short_hash;
use crate::platform::Os;

pub(crate) use install::Setup;

/// The receipt's file name in an install folder.
const RECEIPT: &str = "clauseo-tool.json";
/// The receipt's schema.
const SCHEMA: u32 = 1;
/// The index pip reads, over https alone.
const PYPI: &str = "https://pypi.org/simple";

/// How a tool installs and starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ToolKind {
    /// An npm package: `package` is the lock's one root dependency, `script` its entry file,
    /// relative to the package's folder.
    Npm {
        package: &'static str,
        script: &'static str,
    },
    /// A `PyPI` project: `project` is the pinned root, `script` its console script.
    Python {
        project: &'static str,
        script: &'static str,
    },
}

/// One tool's pins.
#[derive(Debug, Clone, Copy)]
pub(crate) struct ToolPins {
    /// Its id: the folder name here and under `agents/tools`.
    pub(crate) id: &'static str,
    pub(crate) kind: ToolKind,
    /// Its pinned files, by name, in the order hashed.
    pub(crate) files: &'static [(&'static str, &'static str)],
    /// The SHA-256 (lowercase hex) of `files` as reviewed ([`ToolPins::digest`]).
    pub(crate) reviewed: &'static str,
}

/// The tools, in the host's list's order.
pub(crate) const TOOLS: [ToolPins; 6] = [
    ToolPins {
        id: "sg-eli-mcp",
        kind: ToolKind::Python {
            project: "sg-eli-mcp",
            script: "sg-eli-mcp",
        },
        files: &[(
            "requirements.txt",
            include_str!("../tools/sg-eli-mcp/requirements.txt"),
        )],
        reviewed: "2046e3ad5f867fd79b2a88a50ad91588916c2d6c3c8efc88c927137e62ee229f",
    },
    ToolPins {
        id: "my-eli-mcp",
        kind: ToolKind::Python {
            project: "my-eli-mcp",
            script: "my-eli-mcp",
        },
        files: &[(
            "requirements.txt",
            include_str!("../tools/my-eli-mcp/requirements.txt"),
        )],
        reviewed: "8d7f485213ecd39b2ea1f4b407c97e55509c409ba9b0f9ad5dce721ee89669de",
    },
    ToolPins {
        id: "de-eli-mcp",
        kind: ToolKind::Python {
            project: "de-eli-mcp",
            script: "de-eli-mcp",
        },
        files: &[(
            "requirements.txt",
            include_str!("../tools/de-eli-mcp/requirements.txt"),
        )],
        reviewed: "a763134219d7e867d358a1325626cd8f75fa43a31a62c2fb6efdf524865272a4",
    },
    ToolPins {
        id: "uk-legal-mcp",
        // Its console script, never `python -m src.gateway` (that starts HTTP on port 8080);
        // its top-level package is `src`, so it has a venv of its own like every tool here.
        kind: ToolKind::Python {
            project: "uk-legal-mcp",
            script: "uk-legal-mcp",
        },
        files: &[(
            "requirements.txt",
            include_str!("../tools/uk-legal-mcp/requirements.txt"),
        )],
        reviewed: "a62a9163a25ed849d789989b1078a51527bb057b74d44fd4c9e85792d9c34b5d",
    },
    ToolPins {
        id: "eur-lex-mcp-server",
        kind: ToolKind::Npm {
            package: "@cyanheads/eur-lex-mcp-server",
            script: "dist/index.js",
        },
        files: &[
            (
                "package.json",
                include_str!("../tools/eur-lex-mcp-server/package.json"),
            ),
            (
                "package-lock.json",
                include_str!("../tools/eur-lex-mcp-server/package-lock.json"),
            ),
        ],
        reviewed: "ec1a985330e14212d452a4015f72906904936d0a9562fbd3f4231d24f643e851",
    },
    ToolPins {
        id: "companies-house-mcp",
        kind: ToolKind::Npm {
            package: "companies-house-mcp",
            script: "dist/index.js",
        },
        files: &[
            (
                "package.json",
                include_str!("../tools/companies-house-mcp/package.json"),
            ),
            (
                "package-lock.json",
                include_str!("../tools/companies-house-mcp/package-lock.json"),
            ),
        ],
        reviewed: "0cfe3f1b76e26a2151ceb054edf2b0ebe55047b27e66b5478dc11794a1a5cbd8",
    },
];

impl ToolPins {
    /// The tool `id`, if it is one.
    pub(crate) fn of(id: &str) -> Option<&'static ToolPins> {
        TOOLS.iter().find(|pins| pins.id == id)
    }

    /// The SHA-256 of its files ([`files_digest`]).
    pub(crate) fn digest(&self) -> String {
        files_digest(self.files)
    }

    /// The install folder's name: 16 hex digits of the tool's id and files.
    pub(crate) fn lock_hash(&self) -> String {
        let mut parts: Vec<&[u8]> = vec![self.id.as_bytes()];
        for (name, body) in self.files {
            parts.push(name.as_bytes());
            parts.push(body.as_bytes());
        }
        short_hash(&parts)
    }
}

/// The SHA-256 of `files`, each name and body prefixed by its length, as lowercase hex.
pub(crate) fn files_digest(files: &[(&str, &str)]) -> String {
    use sha2::{Digest as _, Sha256};
    let mut hasher = Sha256::new();
    for (name, body) in files {
        for part in [name.as_bytes(), body.as_bytes()] {
            hasher.update(u64::try_from(part.len()).unwrap_or(u64::MAX).to_le_bytes());
            hasher.update(part);
        }
    }
    crate::integrity::to_hex(&hasher.finalize())
}

/// The ids of every program tool, in the host's list's order.
pub fn tool_ids() -> impl Iterator<Item = &'static str> {
    TOOLS.iter().map(|pins| pins.id)
}

/// `<data_dir>/agents/tools/<id>`: every file of the tool, its installs and its data.
pub fn tool_root(data_dir: &Path, id: &str) -> PathBuf {
    data_dir.join("agents").join("tools").join(id)
}

/// `<data_dir>/agents/tools/<id>/data`: the tool's own cache, audit and log folder.
pub fn tool_data_dir(data_dir: &Path, id: &str) -> PathBuf {
    tool_root(data_dir, id).join("data")
}

/// How the host starts an installed tool: the program and the arguments before the server's
/// own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolLaunch {
    /// An absolute path: Clauseo's Node, or the tool's console script.
    pub program: PathBuf,
    /// The script Node runs, for an npm tool; none for a Python one.
    pub args: Vec<PathBuf>,
}

/// Why an install did not finish.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolFailureKind {
    /// No tool has the id.
    Unknown,
    /// Clauseo's Node or Python is not installed on this computer (or this platform has none).
    RuntimeMissing,
    /// A step failed, ran past its limit, or its files could not be written.
    Failed,
    /// The lawyer cancelled it.
    Cancelled,
}

/// A failed install: its kind and a line for the log, which names no path outside the data
/// folder and none of a step's output.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolFailure {
    /// What kind of failure.
    pub kind: ToolFailureKind,
    /// The log's line.
    pub detail: String,
}

impl ToolFailure {
    pub(crate) fn new(kind: ToolFailureKind, detail: impl Into<String>) -> ToolFailure {
        ToolFailure {
            kind,
            detail: detail.into(),
        }
    }
}

/// Cancels one install: each step's child tree is killed, and the install removes its folder.
#[derive(Debug, Clone)]
pub struct ToolCancel(Arc<Cancel>);

impl Default for ToolCancel {
    fn default() -> Self {
        Self::new()
    }
}

impl ToolCancel {
    /// One not yet cancelled.
    pub fn new() -> ToolCancel {
        ToolCancel(Arc::new(Cancel::new()))
    }

    /// Cancels: the step running is killed, and none starts after.
    pub fn cancel(&self) {
        self.0.cancel();
    }

    /// Whether it was cancelled.
    pub fn is_cancelled(&self) -> bool {
        self.0.is_cancelled()
    }

    pub(crate) fn inner(&self) -> &Cancel {
        &self.0
    }
}

/// What `clauseo-tool.json` holds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Receipt {
    /// [`SCHEMA`].
    schema: u32,
    /// The tool's id.
    tool: String,
    /// The install folder's name ([`ToolPins::lock_hash`]).
    lock_hash: String,
    /// The Python runtime folder's name a venv was made from; none for an npm tool, which runs
    /// with whatever Node Clauseo has at each launch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    python: Option<String>,
}

/// Installs the tool `id` (blocking: call it off any thread that must stay responsive), unless
/// its receipt is there already. `launcher` must clear the inherited environment
/// (`SpawnOptions::clear_env`): each step's environment is whole.
///
/// # Errors
///
/// [`ToolFailure`]: no such tool, no runtime, a step that failed, or a cancel.
pub fn install_tool(
    config: &AgentsConfig,
    id: &str,
    launcher: Arc<dyn Launcher>,
    cancel: &ToolCancel,
) -> Result<(), ToolFailure> {
    let pins = ToolPins::of(id)
        .ok_or_else(|| ToolFailure::new(ToolFailureKind::Unknown, "no tool has this id"))?;
    if pins.digest() != pins.reviewed {
        return Err(ToolFailure::new(
            ToolFailureKind::Failed,
            "the pinned files are not the ones reviewed",
        ));
    }
    let setup = Setup::of(config, pins)?;
    let runner = run::ProcessRunner::new(launcher, cancel.clone());
    install::install(&setup, pins, &runner, cancel)
}

/// The installed tool `id`'s program and leading arguments, from its receipt: `None` when it is
/// not installed for this build's pins and runtimes. It reads the disk.
pub fn tool_launch(config: &AgentsConfig, id: &str) -> Option<ToolLaunch> {
    let pins = ToolPins::of(id)?;
    let setup = Setup::of(config, pins).ok()?;
    install::launch(&setup, pins)
}

/// Removes everything of the tool `id` (its installs and its data), each install's receipt
/// first, so a removal cut short leaves nothing that looks installed. A tool never installed is
/// fine.
///
/// # Errors
///
/// The removal's I/O error; a receipt not removed leaves everything else in place.
pub fn remove_tool(data_dir: &Path, id: &str) -> std::io::Result<()> {
    if ToolPins::of(id).is_none() {
        return Ok(());
    }
    let root = tool_root(data_dir, id);
    match std::fs::read_dir(&root) {
        Ok(entries) => {
            for entry in entries.flatten() {
                if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                    crate::write::remove_file(&entry.path().join(RECEIPT))?;
                }
            }
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err),
    }
    crate::write::remove_any(&root)
}

/// The venv's folder of commands: `Scripts` on Windows, `bin` elsewhere.
pub(crate) fn venv_bin(venv: &Path, os: Os) -> PathBuf {
    match os {
        Os::Win32 => venv.join("Scripts"),
        Os::Darwin | Os::Linux => venv.join("bin"),
    }
}

/// A console script's file in the venv: `<name>.exe` on Windows.
pub(crate) fn venv_script(venv: &Path, name: &str, os: Os) -> PathBuf {
    match os {
        Os::Win32 => venv_bin(venv, os).join(format!("{name}.exe")),
        Os::Darwin | Os::Linux => venv_bin(venv, os).join(name),
    }
}
