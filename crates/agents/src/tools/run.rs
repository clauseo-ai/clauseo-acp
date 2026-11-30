//! One install step as a child: the [`StepRunner`] seam, and the real one over
//! `clauseo_process`.
//!
//! [`ProcessRunner`] starts the step through its [`Launcher`] (a tree of its own), drives its
//! stdout and stderr to their end, and races its exit against the step's limit and the
//! install's cancel. However it ends, its handle is dropped, which kills the whole tree, and the
//! runner waits (up to 10 s) for the tree to be gone before the install touches the folder
//! again. Nothing of the output is kept: a failure names the exit code alone.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::PathBuf;
use std::pin::pin;
use std::sync::Arc;
use std::time::Duration;

use clauseo_process::{AsyncIoTimer, LaunchSpec, Launched, Launcher, Timer as _};
use futures::AsyncReadExt as _;
use futures::future::{Either, join3, select};

use super::ToolCancel;

/// How often, and how many times, an ended step's tree is checked for its end: 10 s in all.
const TREE_POLL: Duration = Duration::from_millis(50);
const TREE_POLLS: u32 = 200;

/// One child an install runs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Step {
    /// What it is, for a failure's line.
    pub(crate) what: &'static str,
    pub(crate) program: PathBuf,
    pub(crate) args: Vec<OsString>,
    /// The step's whole environment: the launcher clears the inherited one
    /// (`SpawnOptions::clear_env`), so the child gets these alone.
    pub(crate) env: BTreeMap<OsString, OsString>,
    pub(crate) cwd: PathBuf,
    /// The longest it may run.
    pub(crate) limit: Duration,
}

/// Why a step did not succeed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum StepError {
    /// The install was cancelled while it ran.
    Cancelled,
    /// It could not start, exited with a failure, or ran past its limit.
    Failed(String),
}

/// Runs install steps, blocking until each has ended.
pub(crate) trait StepRunner {
    /// Runs `step` to its end.
    fn run(&self, step: &Step) -> Result<(), StepError>;
}

/// The real runner.
pub(crate) struct ProcessRunner {
    launcher: Arc<dyn Launcher>,
    cancel: ToolCancel,
}

impl StepRunner for ProcessRunner {
    fn run(&self, step: &Step) -> Result<(), StepError> {
        futures::executor::block_on(self.run_async(step))
    }
}

impl ProcessRunner {
    pub(crate) fn new(launcher: Arc<dyn Launcher>, cancel: ToolCancel) -> ProcessRunner {
        ProcessRunner { launcher, cancel }
    }

    async fn run_async(&self, step: &Step) -> Result<(), StepError> {
        let refused =
            |err: clauseo_process::Error| StepError::Failed(format!("not started: {err}"));
        let spec = LaunchSpec::new(
            step.program.clone(),
            step.args.clone(),
            step.env.clone(),
            step.cwd.clone(),
        )
        .map_err(refused)?;
        let cancel = self.cancel.inner();
        let Some(launched) = cancel.unless_stopped(|| self.launcher.launch(&spec)) else {
            return Err(StepError::Cancelled);
        };
        let Launched {
            stdin,
            mut stdout,
            stderr,
            mut handle,
            ..
        } = launched.map_err(refused)?;
        drop(stdin);
        let timer = AsyncIoTimer;
        let ran = {
            let work = pin!(async {
                let read = async {
                    let mut chunk = [0_u8; 8192];
                    while let Ok(1..) = stdout.read(&mut chunk).await {}
                };
                let ((), drained, report) = join3(read, stderr.drain(), handle.exited()).await;
                drop(drained);
                report.code()
            });
            let cancelled = pin!(cancel.cancelled());
            let limit = pin!(timer.after(step.limit));
            match select(work, select(cancelled, limit)).await {
                Either::Left((code, _)) => Ok(code),
                Either::Right((Either::Left(_), _)) => Err(StepError::Cancelled),
                Either::Right((Either::Right(_), _)) => Err(StepError::Failed(format!(
                    "did not finish in {} minutes",
                    step.limit.as_secs() / 60
                ))),
            }
        };
        let tree = handle.tree_watch();
        drop(handle);
        for _ in 0..TREE_POLLS {
            if tree.gone() {
                break;
            }
            timer.after(TREE_POLL).await;
        }
        match ran? {
            Some(0) => Ok(()),
            Some(code) => Err(StepError::Failed(format!("exited with code {code}"))),
            None => Err(StepError::Failed("ended by a signal".to_owned())),
        }
    }
}
