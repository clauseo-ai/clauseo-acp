//! One tool's install steps and its launch, over a [`StepRunner`] so tests run them on a scratch
//! folder with no child at all.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::run::{Step, StepError, StepRunner};
use super::{
    PYPI, RECEIPT, Receipt, SCHEMA, ToolCancel, ToolFailure, ToolFailureKind, ToolKind, ToolLaunch,
    ToolPins, tool_root, venv_bin, venv_script,
};
use crate::config::AgentsConfig;
use crate::platform::Os;
use crate::write;

/// The longest `npm ci` or `pip install` may take.
const INSTALL_LIMIT: Duration = Duration::from_mins(10);
/// The longest the venv's creation may take.
const VENV_LIMIT: Duration = Duration::from_mins(2);

/// The runtime a tool installs and runs with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Runtime {
    /// Clauseo's Node: its program and npm's `npm-cli.js`.
    Node { program: PathBuf, npm_cli: PathBuf },
    /// Clauseo's Python: its folder (whose name the receipt keeps) and its interpreter.
    Python { dir: PathBuf, program: PathBuf },
}

/// What one tool's install takes, found before any step.
#[derive(Debug, Clone)]
pub(crate) struct Setup {
    pub(crate) data_dir: PathBuf,
    pub(crate) os: Os,
    pub(crate) runtime: Runtime,
    /// npm's registry: the firm's mirror, else the snapshot's.
    pub(crate) registry: String,
    /// The install proxy, given to npm and pip in their own variables.
    pub(crate) proxy: Option<String>,
    /// The variables every step starts from ([`super::env::kept`]): the launcher clears the
    /// inherited environment, so a step gets these and its own, nothing else.
    pub(crate) env: BTreeMap<OsString, OsString>,
}

impl Setup {
    /// The setup for `pins` from `config`: Clauseo's own runtime of the tool's kind, installed
    /// and complete, or [`ToolFailureKind::RuntimeMissing`].
    pub(crate) fn of(config: &AgentsConfig, pins: &ToolPins) -> Result<Setup, ToolFailure> {
        let os = config.platform.os;
        let missing = |what: &str| {
            ToolFailure::new(
                ToolFailureKind::RuntimeMissing,
                format!("Clauseo's {what} is not installed on this computer"),
            )
        };
        let runtime = match pins.kind {
            ToolKind::Npm { .. } => {
                let archive = config
                    .snapshot
                    .node_archive(config.platform)
                    .ok_or_else(|| missing("Node"))?;
                let dir = crate::node::runtime_dir(
                    &config.data_dir,
                    config.snapshot.node(),
                    config.platform,
                );
                if !crate::node::runtime_valid(&dir, archive, os) {
                    return Err(missing("Node"));
                }
                Runtime::Node {
                    program: crate::node::runtime_program(&dir, os),
                    npm_cli: crate::node::runtime_npm_cli(&dir, os),
                }
            }
            ToolKind::Python { .. } => {
                let archive = config
                    .snapshot
                    .python_archive(config.platform)
                    .ok_or_else(|| missing("Python"))?;
                let dir = crate::python::runtime_dir(&config.data_dir, archive);
                if !crate::python::python_runtime_valid(&dir, archive, os) {
                    return Err(missing("Python"));
                }
                Runtime::Python {
                    program: crate::python::runtime_program(&dir, os),
                    dir,
                }
            }
        };
        Ok(Setup {
            data_dir: config.data_dir.clone(),
            os,
            runtime,
            registry: config
                .install
                .registry
                .clone()
                .unwrap_or_else(|| crate::snapshot::NPM_REGISTRY.to_owned()),
            proxy: config.install.proxy.clone(),
            env: super::env::kept(&config.signin.base_env, os),
        })
    }

    /// The Python runtime folder's name, for a Python tool's receipt.
    fn python_name(&self) -> Option<String> {
        match &self.runtime {
            Runtime::Python { dir, .. } => dir
                .file_name()
                .map(|name| name.to_string_lossy().into_owned()),
            Runtime::Node { .. } => None,
        }
    }
}

/// `<root>/<lock hash>`: the tool's install folder.
pub(crate) fn install_folder(setup: &Setup, pins: &ToolPins) -> PathBuf {
    tool_root(&setup.data_dir, pins.id).join(pins.lock_hash())
}

/// Installs `pins` unless its receipt is there: the folder, the pinned files, the steps, the
/// checks, then the receipt. Anything that fails, a cancel too, removes the folder.
pub(crate) fn install(
    setup: &Setup,
    pins: &ToolPins,
    runner: &dyn StepRunner,
    cancel: &ToolCancel,
) -> Result<(), ToolFailure> {
    let folder = install_folder(setup, pins);
    if !receipt_holds(setup, pins, &folder) {
        let result = steps(setup, pins, &folder, runner, cancel);
        if result.is_err() {
            drop(write::remove_any(&folder));
            return result;
        }
    }
    remove_stale(setup, pins);
    Ok(())
}

/// Removes the tool's installs for other pins (`<id>/<old hash>/`, an app update's leftovers),
/// keeping this one and the tool's data folder. Best effort: what stays is never launched.
fn remove_stale(setup: &Setup, pins: &ToolPins) {
    let root = tool_root(&setup.data_dir, pins.id);
    let Ok(entries) = std::fs::read_dir(&root) else {
        return;
    };
    let keep = [pins.lock_hash(), "data".to_owned()];
    for entry in entries.flatten() {
        let name = entry.file_name();
        if !keep.iter().any(|kept| name.to_str() == Some(kept.as_str())) {
            drop(write::remove_any(&entry.path()));
        }
    }
}

fn steps(
    setup: &Setup,
    pins: &ToolPins,
    folder: &Path,
    runner: &dyn StepRunner,
    cancel: &ToolCancel,
) -> Result<(), ToolFailure> {
    let io = |what: &str| {
        let what = what.to_owned();
        move |err: std::io::Error| {
            ToolFailure::new(ToolFailureKind::Failed, format!("{what}: {}", err.kind()))
        }
    };
    if cancel.is_cancelled() {
        return Err(cancelled());
    }
    // A folder with no valid receipt is an earlier install cut short: start it over.
    write::remove_any(folder).map_err(io("the old install folder could not be removed"))?;
    write::create_private_dirs_under(&setup.data_dir, folder)
        .map_err(io("the install folder could not be made"))?;
    for (name, body) in pins.files {
        write::write_atomic(&folder.join(name), body.as_bytes())
            .map_err(io("a pinned file could not be written"))?;
    }
    for step in plan(setup, pins, folder)? {
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        runner.run(&step).map_err(|err| match err {
            StepError::Cancelled => cancelled(),
            StepError::Failed(detail) => {
                ToolFailure::new(ToolFailureKind::Failed, format!("{}: {detail}", step.what))
            }
        })?;
    }
    let launch = launch_in(setup, pins, folder).ok_or_else(|| {
        ToolFailure::new(
            ToolFailureKind::Failed,
            "the installed program is not there",
        )
    })?;
    if !launch.program.is_file() || launch.args.iter().any(|arg| !arg.is_file()) {
        return Err(ToolFailure::new(
            ToolFailureKind::Failed,
            "the installed program is not a file",
        ));
    }
    if let Some(link) = stray_link(setup, folder) {
        let shown = link.strip_prefix(&setup.data_dir).unwrap_or(&link);
        return Err(ToolFailure::new(
            ToolFailureKind::Failed,
            format!("the install holds a link: {}", shown.display()),
        ));
    }
    if cancel.is_cancelled() {
        return Err(cancelled());
    }
    let receipt = Receipt {
        schema: SCHEMA,
        tool: pins.id.to_owned(),
        lock_hash: pins.lock_hash(),
        python: setup.python_name(),
    };
    let bytes = serde_json::to_vec_pretty(&receipt).map_err(|_err| {
        ToolFailure::new(ToolFailureKind::Failed, "the receipt could not be encoded")
    })?;
    write::write_atomic(&folder.join(RECEIPT), &bytes)
        .map_err(io("the receipt could not be written"))
}

fn cancelled() -> ToolFailure {
    ToolFailure::new(ToolFailureKind::Cancelled, "cancelled")
}

/// The steps that install `pins` into `folder`, in order.
pub(crate) fn plan(
    setup: &Setup,
    pins: &ToolPins,
    folder: &Path,
) -> Result<Vec<Step>, ToolFailure> {
    let os_str = |path: &Path| path.as_os_str().to_owned();
    match (pins.kind, &setup.runtime) {
        (ToolKind::Npm { .. }, Runtime::Node { program, npm_cli }) => {
            let agents = setup.data_dir.join("agents");
            let mut args: Vec<OsString> = vec!["--single-threaded".into(), os_str(npm_cli)];
            args.extend(
                [
                    "ci",
                    "--ignore-scripts",
                    "--no-bin-links",
                    "--omit=dev",
                    "--no-audit",
                    "--no-fund",
                    "--update-notifier=false",
                    "--logs-max=0",
                ]
                .map(OsString::from),
            );
            for (flag, path) in [
                ("--cache", agents.join("npm-cache").join("tools")),
                ("--userconfig", agents.join("npmrc-tools")),
                ("--globalconfig", agents.join("npmrc-global-tools")),
            ] {
                args.push(flag.into());
                args.push(os_str(&path));
            }
            let mut env = setup.env.clone();
            // The registry by variable, never on a command line, as the proxy.
            env.insert("npm_config_registry".into(), setup.registry.clone().into());
            if let Some(proxy) = &setup.proxy {
                env.insert("npm_config_https_proxy".into(), proxy.into());
                env.insert("npm_config_proxy".into(), proxy.into());
            }
            Ok(vec![Step {
                what: "npm ci",
                program: program.clone(),
                args,
                env,
                cwd: folder.to_path_buf(),
                limit: INSTALL_LIMIT,
            }])
        }
        (ToolKind::Python { .. }, Runtime::Python { program, .. }) => {
            let venv = folder.join("venv");
            let python = venv_python(&venv, setup.os);
            let mut pip: Vec<OsString> = [
                "-I",
                "-m",
                "pip",
                "install",
                "--require-hashes",
                "--no-deps",
                "--only-binary=:all:",
                "--no-input",
                "--disable-pip-version-check",
                "--no-cache-dir",
                "--index-url",
                PYPI,
                "-r",
            ]
            .map(OsString::from)
            .to_vec();
            pip.push(os_str(&folder.join("requirements.txt")));
            let mut venv_env = setup.env.clone();
            venv_env.insert("PYTHONNOUSERSITE".into(), "1".into());
            let mut env = venv_env.clone();
            env.insert("PIP_CONFIG_FILE".into(), dev_null(setup.os).into());
            if let Some(proxy) = &setup.proxy {
                env.insert("PIP_PROXY".into(), proxy.into());
            }
            Ok(vec![
                Step {
                    what: "the venv",
                    program: program.clone(),
                    args: vec!["-I".into(), "-m".into(), "venv".into(), os_str(&venv)],
                    env: venv_env,
                    cwd: folder.to_path_buf(),
                    limit: VENV_LIMIT,
                },
                Step {
                    what: "pip install",
                    program: python,
                    args: pip,
                    env,
                    cwd: folder.to_path_buf(),
                    limit: INSTALL_LIMIT,
                },
            ])
        }
        _ => Err(ToolFailure::new(
            ToolFailureKind::RuntimeMissing,
            "the runtime is not the tool's",
        )),
    }
}

/// The venv's interpreter.
fn venv_python(venv: &Path, os: Os) -> PathBuf {
    match os {
        Os::Win32 => venv_bin(venv, os).join("python.exe"),
        Os::Darwin | Os::Linux => venv_bin(venv, os).join("python"),
    }
}

/// The null device, for `PIP_CONFIG_FILE`: pip then reads no config file.
fn dev_null(os: Os) -> &'static str {
    match os {
        Os::Win32 => "nul",
        Os::Darwin | Os::Linux => "/dev/null",
    }
}

/// The installed tool's launch: `None` unless its receipt is there for these pins and, for a
/// Python tool, the runtime its venv was made from is the one this build has.
pub(crate) fn launch(setup: &Setup, pins: &ToolPins) -> Option<ToolLaunch> {
    let folder = install_folder(setup, pins);
    if !receipt_holds(setup, pins, &folder) {
        return None;
    }
    let launch = launch_in(setup, pins, &folder)?;
    let is_file = |path: &Path| std::fs::metadata(path).is_ok_and(|meta| meta.is_file());
    (is_file(&launch.program) && launch.args.iter().all(|arg| is_file(arg))).then_some(launch)
}

/// The launch of the install in `folder`.
fn launch_in(setup: &Setup, pins: &ToolPins, folder: &Path) -> Option<ToolLaunch> {
    match (pins.kind, &setup.runtime) {
        (ToolKind::Npm { package, script }, Runtime::Node { program, .. }) => {
            let path = std::iter::once("node_modules")
                .chain(package.split('/'))
                .chain(script.split('/'))
                .fold(folder.to_path_buf(), |path, part| path.join(part));
            Some(ToolLaunch {
                program: program.clone(),
                args: vec![path],
            })
        }
        (ToolKind::Python { script, .. }, Runtime::Python { .. }) => Some(ToolLaunch {
            program: venv_script(&folder.join("venv"), script, setup.os),
            args: Vec::new(),
        }),
        _ => None,
    }
}

/// Whether `folder`'s receipt is this tool's, for these pins and this runtime.
fn receipt_holds(setup: &Setup, pins: &ToolPins, folder: &Path) -> bool {
    let Ok(Some(text)) = write::read_small(&folder.join(RECEIPT), 64 * 1024) else {
        return false;
    };
    let Ok(receipt) = serde_json::from_str::<Receipt>(&text) else {
        return false;
    };
    receipt.schema == SCHEMA
        && receipt.tool == pins.id
        && receipt.lock_hash == pins.lock_hash()
        && receipt.python == setup.python_name()
}

/// The first link under `folder` that may not be there: any, but on Unix a Python venv's
/// `bin/python*` that points into the runtime it was made from.
pub(crate) fn stray_link(setup: &Setup, folder: &Path) -> Option<PathBuf> {
    let venv_bin = venv_bin(&folder.join("venv"), setup.os);
    let mut stack = vec![folder.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                if !allowed_link(setup, &venv_bin, &path) {
                    return Some(path);
                }
            } else if meta.is_dir() {
                stack.push(path);
            }
        }
    }
    None
}

/// Whether the link `path` is a venv's interpreter pointing into the Python runtime.
fn allowed_link(setup: &Setup, venv_bin: &Path, path: &Path) -> bool {
    let Runtime::Python { dir, .. } = &setup.runtime else {
        return false;
    };
    if setup.os == Os::Win32 || path.parent() != Some(venv_bin) {
        return false;
    }
    let named_python = path
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with("python"));
    let into_runtime = dunce::canonicalize(path)
        .ok()
        .zip(dunce::canonicalize(dir).ok())
        .is_some_and(|(target, runtime)| target.starts_with(runtime));
    named_python && into_runtime
}
