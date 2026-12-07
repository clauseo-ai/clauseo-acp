//! stetdoc's `check` of a Word file's bytes, and its ledger of their changes (`view
//! --revisions --full --all`), kept by those bytes: the list read runs both, and a decision on
//! the same bytes (named by the same [`DocVersion`], their SHA-256) reuses them for the shared-id
//! test, the check of what the page showed (`shown.rs`) and the edit's chunks instead of running
//! stetdoc again. Each depends only on the bytes and the stetdoc program, so both are the key;
//! the last [`KEPT`] are kept, across matters, in memory only. Measured on the kit's 143-change
//! Credit Agreement: a check alone takes 20 to 50 ms (five runs: 0.02, 0.03, 0.03, 0.03, 0.05 s),
//! the time each decision saves; the ledger's time is in the pull request's Performance.

use std::collections::VecDeque;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use clauseo_protocol::DocVersion;

use super::stetdoc::Runner;
use crate::error::Error;

/// How many answers are kept: a few files' worth of each, a decision following its list.
const KEPT: usize = 16;

/// Which of stetdoc's answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum What {
    Check,
    Ledger,
}

type Kept = VecDeque<(PathBuf, DocVersion, What, Arc<serde_json::Value>)>;

/// The answers kept, the latest last.
static KEPT_ANSWERS: Mutex<Kept> = Mutex::new(VecDeque::new());

/// The check of the copy at `read`, whose bytes are `version`: the one kept for that program
/// and those bytes, else stetdoc's, kept.
pub(super) fn check(
    run: &Runner<'_>,
    stetdoc: &Path,
    read: &Path,
    version: &DocVersion,
) -> Result<Arc<serde_json::Value>, Error> {
    let args = vec!["check".into(), "--json".into(), read.to_path_buf().into()];
    kept(run, stetdoc, version, What::Check, &args)
}

/// The ledger of the copy at `read`'s changes, kept as [`check`] is.
pub(super) fn ledger(
    run: &Runner<'_>,
    stetdoc: &Path,
    read: &Path,
    version: &DocVersion,
) -> Result<Arc<serde_json::Value>, Error> {
    let args = vec![
        "view".into(),
        read.to_path_buf().into(),
        "--revisions".into(),
        "--full".into(),
        "--all".into(),
        "--json".into(),
    ];
    kept(run, stetdoc, version, What::Ledger, &args)
}

fn kept(
    run: &Runner<'_>,
    stetdoc: &Path,
    version: &DocVersion,
    what: What,
    args: &[OsString],
) -> Result<Arc<serde_json::Value>, Error> {
    let find = |answers: &Kept| {
        answers
            .iter()
            .find(|(program, bytes, which, _)| {
                program == stetdoc && bytes == version && *which == what
            })
            .map(|(_, _, _, answer)| Arc::clone(answer))
    };
    if let Some(answer) = find(&KEPT_ANSWERS.lock().unwrap_or_else(PoisonError::into_inner)) {
        return Ok(answer);
    }
    let answer = Arc::new(run.json(args, false)?);
    let mut answers = KEPT_ANSWERS.lock().unwrap_or_else(PoisonError::into_inner);
    if find(&answers).is_none() {
        if answers.len() == KEPT {
            answers.pop_front();
        }
        answers.push_back((stetdoc.to_owned(), *version, what, Arc::clone(&answer)));
    }
    Ok(answer)
}
