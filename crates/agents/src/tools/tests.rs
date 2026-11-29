//! A tool's install through a recording runner on a scratch folder: the steps exactly, the
//! receipt last, a failed or cancelled install leaving no receipt and no folder, the launch.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};

use super::install::{self, Runtime, install_folder};
use super::run::{Step, StepError, StepRunner};
use super::{RECEIPT, Setup, ToolCancel, ToolFailureKind, ToolLaunch, ToolPins};
use crate::platform::Os;
use crate::write::TestDir;

/// What a step does in a test.
enum Act {
    /// Writes these files (relative to the step's folder), then succeeds.
    Make(&'static [&'static str]),
    /// Fails.
    Fail,
    /// Cancels the install, then answers as a cancelled child does.
    Cancel,
}

/// Records each step, checks no receipt is there yet, and acts.
struct Fake<'a> {
    acts: RefCell<Vec<Act>>,
    seen: RefCell<Vec<Step>>,
    cancel: &'a ToolCancel,
}

impl<'a> Fake<'a> {
    fn new(acts: Vec<Act>, cancel: &'a ToolCancel) -> Self {
        Fake {
            acts: RefCell::new(acts),
            seen: RefCell::new(Vec::new()),
            cancel,
        }
    }
}

impl StepRunner for Fake<'_> {
    fn run(&self, step: &Step) -> Result<(), StepError> {
        assert!(
            !step.cwd.join(RECEIPT).exists(),
            "the receipt is there before {}",
            step.what
        );
        self.seen.borrow_mut().push(step.clone());
        let act = self.acts.borrow_mut().remove(0);
        match act {
            Act::Make(files) => {
                for rel in files {
                    let path = rel
                        .split('/')
                        .fold(step.cwd.clone(), |p, part| p.join(part));
                    crate::write::create_dir_all(path.parent().unwrap()).unwrap();
                    crate::write::write_atomic(&path, b"x").unwrap();
                }
                Ok(())
            }
            Act::Fail => Err(StepError::Failed("exited with code 1".to_owned())),
            Act::Cancel => {
                self.cancel.cancel();
                Err(StepError::Cancelled)
            }
        }
    }
}

fn os() -> Os {
    if cfg!(windows) { Os::Win32 } else { Os::Darwin }
}

fn node_setup(dir: &TestDir) -> Setup {
    Setup {
        data_dir: dir.0.clone(),
        os: os(),
        runtime: Runtime::Node {
            program: dir.file("rt/node", b"node"),
            npm_cli: dir.file("rt/npm-cli.js", b"npm"),
        },
        registry: crate::snapshot::NPM_REGISTRY.to_owned(),
        proxy: Some("http://proxy.example:3128".to_owned()),
    }
}

fn python_setup(dir: &TestDir) -> Setup {
    let program = dir.file("agents/runtime/clauseo-python-3.13.18-x/bin/python3", b"py");
    Setup {
        data_dir: dir.0.clone(),
        os: os(),
        runtime: Runtime::Python {
            dir: program.parent().unwrap().parent().unwrap().to_path_buf(),
            program,
        },
        registry: crate::snapshot::NPM_REGISTRY.to_owned(),
        proxy: None,
    }
}

fn os_strings(items: &[&str]) -> Vec<OsString> {
    items.iter().map(OsString::from).collect()
}

fn path_str(path: &Path) -> &str {
    path.to_str().unwrap()
}

/// The console script and interpreter a fake venv and pip make, for this OS.
fn venv_files() -> (&'static [&'static str], &'static [&'static str]) {
    if cfg!(windows) {
        (
            &["venv/Scripts/python.exe"],
            &["venv/Scripts/sg-eli-mcp.exe"],
        )
    } else {
        (&["venv/bin/python"], &["venv/bin/sg-eli-mcp"])
    }
}

#[test]
fn an_npm_tool_runs_npm_ci_with_its_flags_then_writes_its_receipt() {
    let dir = TestDir::new("tool-npm");
    let setup = node_setup(&dir);
    let pins = ToolPins::of("eur-lex-mcp-server").unwrap();
    let cancel = ToolCancel::new();
    let fake = Fake::new(
        vec![Act::Make(&[
            "node_modules/@cyanheads/eur-lex-mcp-server/dist/index.js",
        ])],
        &cancel,
    );
    install::install(&setup, pins, &fake, &cancel).unwrap();

    let folder = install_folder(&setup, pins);
    assert_eq!(
        folder,
        dir.0
            .join("agents/tools/eur-lex-mcp-server")
            .join(pins.lock_hash())
    );
    let Runtime::Node { program, npm_cli } = &setup.runtime else {
        unreachable!()
    };
    let agents = dir.0.join("agents");
    let cache = agents.join("npm-cache").join("tools");
    let npmrc = agents.join("npmrc-tools");
    let global = agents.join("npmrc-global-tools");
    let want = Step {
        what: "npm ci",
        program: program.clone(),
        args: os_strings(&[
            "--single-threaded",
            path_str(npm_cli),
            "ci",
            "--ignore-scripts",
            "--no-bin-links",
            "--omit=dev",
            "--no-audit",
            "--no-fund",
            "--update-notifier=false",
            "--logs-max=0",
            "--registry=https://registry.npmjs.org/",
            "--cache",
            path_str(&cache),
            "--userconfig",
            path_str(&npmrc),
            "--globalconfig",
            path_str(&global),
        ]),
        env: BTreeMap::from([
            (
                "npm_config_https_proxy".into(),
                "http://proxy.example:3128".into(),
            ),
            (
                "npm_config_proxy".into(),
                "http://proxy.example:3128".into(),
            ),
        ]),
        cwd: folder.clone(),
        limit: std::time::Duration::from_mins(10),
    };
    assert_eq!(*fake.seen.borrow(), vec![want]);
    // The pinned files are the lock npm ci read, byte for byte.
    for (name, body) in pins.files {
        assert_eq!(std::fs::read_to_string(folder.join(name)).unwrap(), *body);
    }
    let receipt: serde_json::Value =
        serde_json::from_slice(&std::fs::read(folder.join(RECEIPT)).unwrap()).unwrap();
    assert_eq!(
        receipt,
        serde_json::json!({"schema": 1, "tool": "eur-lex-mcp-server", "lock_hash": pins.lock_hash()})
    );
    assert_eq!(
        install::launch(&setup, pins),
        Some(ToolLaunch {
            program: program.clone(),
            args: vec![folder.join("node_modules/@cyanheads/eur-lex-mcp-server/dist/index.js")],
        })
    );

    // Added again: the receipt is found and nothing runs.
    let again = Fake::new(Vec::new(), &cancel);
    install::install(&setup, pins, &again, &cancel).unwrap();
    assert!(again.seen.borrow().is_empty());
}

#[test]
fn a_python_tool_makes_a_venv_then_pip_installs_by_hash_only() {
    let dir = TestDir::new("tool-python");
    let setup = python_setup(&dir);
    let pins = ToolPins::of("sg-eli-mcp").unwrap();
    let cancel = ToolCancel::new();
    let (python, script) = venv_files();
    let fake = Fake::new(vec![Act::Make(python), Act::Make(script)], &cancel);
    install::install(&setup, pins, &fake, &cancel).unwrap();

    let folder = install_folder(&setup, pins);
    let venv = folder.join("venv");
    let Runtime::Python { program, .. } = &setup.runtime else {
        unreachable!()
    };
    let venv_python = if cfg!(windows) {
        venv.join("Scripts").join("python.exe")
    } else {
        venv.join("bin").join("python")
    };
    let seen = fake.seen.borrow();
    assert_eq!(seen.len(), 2);
    assert_eq!(seen[0].program, *program);
    assert_eq!(
        seen[0].args,
        os_strings(&["-I", "-m", "venv", path_str(&venv)])
    );
    assert!(seen[0].env.is_empty());
    assert_eq!(seen[1].program, venv_python);
    assert_eq!(
        seen[1].args,
        os_strings(&[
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
            "https://pypi.org/simple",
            "-r",
            path_str(&folder.join("requirements.txt")),
        ])
    );
    let null = if cfg!(windows) { "nul" } else { "/dev/null" };
    assert_eq!(
        seen[1].env,
        BTreeMap::from([("PIP_CONFIG_FILE".into(), null.into())])
    );
    assert!(seen.iter().all(|step| step.cwd == folder));
    let receipt: serde_json::Value =
        serde_json::from_slice(&std::fs::read(folder.join(RECEIPT)).unwrap()).unwrap();
    assert_eq!(receipt["python"], "clauseo-python-3.13.18-x");
    let launch = install::launch(&setup, pins).unwrap();
    assert_eq!(
        launch.program,
        script[0].split('/').fold(folder, |p, part| p.join(part))
    );
    assert_eq!(launch.args, Vec::<PathBuf>::new());
}

#[test]
fn a_venv_made_from_another_python_is_not_installed() {
    let dir = TestDir::new("tool-python-moved");
    let setup = python_setup(&dir);
    let pins = ToolPins::of("uk-legal-mcp").unwrap();
    let cancel = ToolCancel::new();
    let script: &'static [&'static str] = if cfg!(windows) {
        &["venv/Scripts/uk-legal-mcp.exe"]
    } else {
        &["venv/bin/uk-legal-mcp"]
    };
    let fake = Fake::new(vec![Act::Make(venv_files().0), Act::Make(script)], &cancel);
    install::install(&setup, pins, &fake, &cancel).unwrap();
    assert!(install::launch(&setup, pins).is_some());
    // An app update brings another Python: the venv's interpreter is gone with the old one.
    let mut updated = setup;
    let program = dir.file("agents/runtime/clauseo-python-3.13.19-x/bin/python3", b"py");
    updated.runtime = Runtime::Python {
        dir: program.parent().unwrap().parent().unwrap().to_path_buf(),
        program,
    };
    assert_eq!(install::launch(&updated, pins), None);
}

#[test]
fn a_failed_step_leaves_no_receipt_and_no_folder() {
    let dir = TestDir::new("tool-fail");
    let setup = python_setup(&dir);
    let pins = ToolPins::of("de-eli-mcp").unwrap();
    let cancel = ToolCancel::new();
    let fake = Fake::new(vec![Act::Make(venv_files().0), Act::Fail], &cancel);
    let err = install::install(&setup, pins, &fake, &cancel).unwrap_err();
    assert_eq!(err.kind, ToolFailureKind::Failed);
    assert_eq!(err.detail, "pip install: exited with code 1");
    assert!(!install_folder(&setup, pins).exists());
    assert_eq!(install::launch(&setup, pins), None);
}

#[test]
fn a_step_that_made_no_program_leaves_no_receipt() {
    let dir = TestDir::new("tool-no-program");
    let setup = node_setup(&dir);
    let pins = ToolPins::of("companies-house-mcp").unwrap();
    let cancel = ToolCancel::new();
    let fake = Fake::new(vec![Act::Make(&[])], &cancel);
    let err = install::install(&setup, pins, &fake, &cancel).unwrap_err();
    assert_eq!(err.kind, ToolFailureKind::Failed);
    assert!(!install_folder(&setup, pins).exists());
}

#[test]
fn a_cancel_during_a_step_removes_the_folder() {
    let dir = TestDir::new("tool-cancel");
    let setup = python_setup(&dir);
    let pins = ToolPins::of("my-eli-mcp").unwrap();
    let cancel = ToolCancel::new();
    let fake = Fake::new(vec![Act::Make(venv_files().0), Act::Cancel], &cancel);
    let err = install::install(&setup, pins, &fake, &cancel).unwrap_err();
    assert_eq!(err.kind, ToolFailureKind::Cancelled);
    assert!(!install_folder(&setup, pins).exists());

    // Cancelled before it starts: no step runs.
    let none = Fake::new(Vec::new(), &cancel);
    let err = install::install(&setup, pins, &none, &cancel).unwrap_err();
    assert_eq!(err.kind, ToolFailureKind::Cancelled);
    assert!(none.seen.borrow().is_empty());
}

#[test]
fn an_install_cut_short_before_is_started_over() {
    let dir = TestDir::new("tool-stale");
    let setup = node_setup(&dir);
    let pins = ToolPins::of("companies-house-mcp").unwrap();
    let folder = install_folder(&setup, pins);
    let stale = folder.join("node_modules/left-over.js");
    crate::write::create_dir_all(stale.parent().unwrap()).unwrap();
    crate::write::write_atomic(&stale, b"old").unwrap();
    let cancel = ToolCancel::new();
    let fake = Fake::new(
        vec![Act::Make(&[
            "node_modules/companies-house-mcp/dist/index.js",
        ])],
        &cancel,
    );
    install::install(&setup, pins, &fake, &cancel).unwrap();
    assert!(!stale.exists());
    assert!(folder.join(RECEIPT).is_file());
}

#[cfg(unix)]
#[test]
fn a_link_in_the_install_is_refused_but_the_venvs_interpreter() {
    let dir = TestDir::new("tool-link");
    let setup = python_setup(&dir);
    let pins = ToolPins::of("sg-eli-mcp").unwrap();
    let folder = install_folder(&setup, pins);
    let Runtime::Python { program, .. } = &setup.runtime else {
        unreachable!()
    };
    crate::write::create_dir_all(&folder.join("venv/bin")).unwrap();
    crate::write::symlink(program, &folder.join("venv/bin/python")).unwrap();
    assert_eq!(install::stray_link(&setup, &folder), None);
    let outside = dir.file("elsewhere", b"x");
    let planted: PathBuf = folder.join("venv/lib/planted");
    crate::write::create_dir_all(planted.parent().unwrap()).unwrap();
    crate::write::symlink(&outside, &planted).unwrap();
    assert_eq!(install::stray_link(&setup, &folder), Some(planted));
}

#[test]
fn remove_takes_every_file_of_the_tool() {
    let dir = TestDir::new("tool-remove");
    let installed = dir.file("agents/tools/sg-eli-mcp/abc/venv/bin/sg-eli-mcp", b"x");
    let data = dir.file("agents/tools/sg-eli-mcp/data/cache/c", b"x");
    let other = dir.file("agents/tools/my-eli-mcp/data/a", b"x");
    super::remove_tool(&dir.0, "sg-eli-mcp").unwrap();
    assert!(!installed.exists() && !data.exists());
    assert!(other.exists());
    // Not a tool: nothing is touched.
    super::remove_tool(&dir.0, "../agents").unwrap();
    assert!(other.exists());
}
