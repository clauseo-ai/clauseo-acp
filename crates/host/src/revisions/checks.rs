//! stetdoc's `check` of a Word file's bytes, kept by those bytes: the list read runs it, and a
//! decision on the same bytes (named by the same [`DocVersion`], their SHA-256) reuses it for the
//! shared-id test and the edit's chunks instead of running stetdoc again. A check depends only
//! on the bytes and the stetdoc program, so both are the key; the last [`KEPT`] are kept, across
//! matters, in memory only. Measured on the kit's 143-change Credit Agreement: a check alone
//! takes 20 to 50 ms (five runs: 0.02, 0.03, 0.03, 0.03, 0.05 s), the time each decision saves.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use clauseo_protocol::DocVersion;

use super::stetdoc::Runner;
use crate::error::Error;

/// How many checks are kept: a few files' worth, a decision following its list.
const KEPT: usize = 8;

type Kept = VecDeque<(PathBuf, DocVersion, Arc<serde_json::Value>)>;

/// The checks kept, the latest last.
static CHECKS: Mutex<Kept> = Mutex::new(VecDeque::new());

/// The check of the copy at `read`, whose bytes are `version`: the one kept for that program
/// and those bytes, else stetdoc's, kept.
pub(super) fn check(
    run: &Runner<'_>,
    stetdoc: &Path,
    read: &Path,
    version: &DocVersion,
) -> Result<Arc<serde_json::Value>, Error> {
    let kept = |checks: &Kept| {
        checks
            .iter()
            .find(|(program, bytes, _)| program == stetdoc && bytes == version)
            .map(|(_, _, check)| Arc::clone(check))
    };
    if let Some(check) = kept(&CHECKS.lock().unwrap_or_else(PoisonError::into_inner)) {
        return Ok(check);
    }
    let check = Arc::new(run.json(
        &["check".into(), "--json".into(), read.to_path_buf().into()],
        false,
    )?);
    let mut checks = CHECKS.lock().unwrap_or_else(PoisonError::into_inner);
    if kept(&checks).is_none() {
        if checks.len() == KEPT {
            checks.pop_front();
        }
        checks.push_back((stetdoc.to_owned(), *version, Arc::clone(&check)));
    }
    Ok(check)
}
