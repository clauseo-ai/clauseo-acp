//! Tracked changes and comments in a matter's Word file, the matter thread's side:
//! `ListRevisions`, `DecideRevisions` and `WriteComment` run here as one [`RevisionsJob`] each,
//! so the actor never waits on stetdoc and a decision holds the matter (and the host's writer)
//! for its whole length.
//!
//! stetdoc only ever works on private copies in `<data>/revisions/<matter id>/`, never in the
//! matter folder: the file is read once into `read.docx` (hashed: the [`DocVersion`]), stetdoc
//! reads that copy and writes `out.docx` there (Accept all of a long list: in chunks, each on the
//! one before's output), and `Matter::replace_file` writes the result into
//! the folder between two checkpoints. The folder belongs to this matter's thread, which runs one
//! job at a time: each job empties it first (a crash's leftovers go then) and removes it after,
//! whatever happened.
//!
//! stetdoc starts through a passthrough launcher with a clean environment (on Windows only
//! `SystemRoot`, and `TEMP` and `TMP` pointing into the job's folder), not the agents'
//! launcher: that one may be the sandbox's, which would keep stetdoc from the data folder.

mod checks;
mod comment;
mod marks;
mod parse;
mod shown;
mod stetdoc;

use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_matters::{CheckpointOutcome, Matter, ReplaceFile, Replaced, TimelineEntry};
use clauseo_protocol::{
    CheckpointId, CheckpointKind, CommentAct, DocVersion, ErrorCode, MAX_REVISIONS, MatterPath,
    RevisionDecision, RevisionList, ShownChange, ShownThread, Timestamp, WholeSet,
};
use sha2::{Digest as _, Sha256};

use crate::clock::Clock;
use crate::error::Error;
use crate::log_file::Cause;
use crate::write;

#[cfg(test)]
pub(crate) use marks::hooks;
pub(crate) use marks::{Kept, check};
pub(crate) use parse::is_docx;

/// The folder under the data folder that holds each matter's private copies.
pub(crate) const WORK_FOLDER: &str = "revisions";

/// One tracked-changes job for a matter's thread.
pub(crate) struct RevisionsJob {
    /// The Word file.
    pub(crate) path: MatterPath,
    /// The stetdoc program.
    pub(crate) stetdoc: PathBuf,
    /// The matter's private folder, `<data>/revisions/<matter id>`.
    pub(crate) work: PathBuf,
    /// For stetdoc's deadline.
    pub(crate) clock: Arc<dyn Clock>,
    /// List, or decide.
    pub(crate) act: Act,
}

impl std::fmt::Debug for RevisionsJob {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RevisionsJob")
            .field("act", &self.act)
            .finish_non_exhaustive()
    }
}

/// What a [`RevisionsJob`] does.
#[derive(Debug, Clone)]
pub(crate) enum Act {
    /// Read the file's tracked changes.
    List,
    /// Accept or reject the changes `shown` in the file whose bytes are `version`, and write it,
    /// only where stetdoc lists them as shown (`shown.rs`).
    Decide {
        version: DocVersion,
        /// The changes, as the page showed them.
        shown: Vec<ShownChange>,
        /// Set for Accept all: `shown` must be the whole set.
        whole: Option<WholeSet>,
        decision: RevisionDecision,
        /// The `outside-edits` checkpoint's id, used if the folder changed.
        outside_edits: CheckpointId,
        /// The `revisions` checkpoint's id.
        checkpoint: CheckpointId,
        at: Timestamp,
    },
    /// Reply to, resolve or reopen comment `comment` (Word's id) in the file whose bytes are
    /// `version`, a reply under `author`, and write it (`comment.rs`), only where stetdoc lists
    /// the thread as `shown`.
    Comment {
        version: DocVersion,
        comment: u32,
        act: CommentAct,
        shown: ShownThread,
        author: String,
        outside_edits: CheckpointId,
        checkpoint: CheckpointId,
        at: Timestamp,
    },
}

/// A [`RevisionsJob`]'s answer.
#[derive(Debug)]
pub(crate) enum RevisionsDone {
    Listed(Result<RevisionList, Error>),
    Decided(Result<Box<Decided>, Error>),
}

/// A decision written, with the timeline entries of the checkpoints it names that it did not
/// create (`before` when no outside-edits checkpoint was taken, a reused `revisions` id): an
/// earlier attempt may have committed one that the matter's log never recorded, which the
/// actor then records late, as a restore's reused id.
#[derive(Debug)]
pub(crate) struct Decided {
    pub(crate) replaced: Replaced,
    /// The version of the bytes written.
    pub(crate) left: DocVersion,
    /// `before`'s entry, `None` if the timeline does not hold it.
    pub(crate) before: Option<TimelineEntry>,
    /// The reused `revisions` id's entry; `None` when it was created.
    pub(crate) reused: Option<TimelineEntry>,
}

/// [`run`] as the matter thread's reply to a `MatterJob::Revisions`.
pub(crate) fn reply(
    matter: Result<&mut Matter, Error>,
    job: &RevisionsJob,
) -> crate::matter_worker::MatterReply {
    crate::matter_worker::MatterReply::Revisions(Box::new(run(matter, job)))
}

/// Runs `job` against the open `matter` (or the error opening it), then removes the job's
/// private folder.
pub(crate) fn run(matter: Result<&mut Matter, Error>, job: &RevisionsJob) -> RevisionsDone {
    let done = match job.act {
        Act::List => RevisionsDone::Listed(matter.and_then(|matter| list(matter, job))),
        Act::Decide { .. } => {
            RevisionsDone::Decided(matter.and_then(|matter| decide(matter, job).map(Box::new)))
        }
        Act::Comment { .. } => RevisionsDone::Decided(
            matter.and_then(|matter| comment::write_comment(matter, job).map(Box::new)),
        ),
    };
    if let Err(err) = write::remove_tree(&job.work) {
        tracing::warn!(error = %Cause(&err), "a tracked-changes work folder was left behind");
    }
    done
}

/// The file's tracked changes, read with stetdoc from a private copy.
fn list(matter: &Matter, job: &RevisionsJob) -> Result<RevisionList, Error> {
    let copy = Copy::take(matter, job, ErrorCode::CommandInvalid)?;
    let run = stetdoc::Runner::new(&job.stetdoc, &job.clock, &job.work);
    let check = checks::check(&run, &job.stetdoc, &copy.read, &copy.version)?;
    let view = checks::ledger(&run, &job.stetdoc, &copy.read, &copy.version)?;
    let (revisions, truncated, total) = parse::revisions(&check, &view)?;
    Ok(RevisionList {
        path: job.path.clone(),
        version: copy.version,
        revisions,
        truncated,
        total,
    })
}

/// Accepts or rejects the ids on a private copy, then writes the result into the folder.
fn decide(matter: &mut Matter, job: &RevisionsJob) -> Result<Decided, Error> {
    let Act::Decide {
        version,
        ref shown,
        ref whole,
        decision,
        outside_edits,
        checkpoint,
        at,
    } = job.act
    else {
        return Err(Error::Internal("another job reached decide".to_owned()));
    };
    let copy = Copy::take(matter, job, ErrorCode::WordRevisionsStale)?;
    if copy.version != version {
        return Err(Error::refused(
            ErrorCode::WordRevisionsStale,
            "the file changed since its tracked changes were listed",
        ));
    }
    if clauseo_matters::held_open(matter.folder(), &job.path).is_some() {
        return Err(Error::Matters(clauseo_matters::Error::FileLocked {
            paths: vec![job.path.clone()],
        }));
    }
    let run = stetdoc::Runner::new(&job.stetdoc, &job.clock, &job.work);
    // the changes named, as many as one person's, given to stetdoc at most MAX_REVISIONS an
    // edit, each change's ids in one; an id the file gives to two changes (in two parts) would
    // decide both, so it is refused. The check and the ledger are the list read's, kept by the
    // bytes' version (`checks.rs`), so a decision runs stetdoc again only when the list did not.
    let check = checks::check(&run, &job.stetdoc, &copy.read, &copy.version)?;
    let ids: Vec<u32> = shown.iter().flat_map(|s| s.ids.iter().copied()).collect();
    let shared = parse::shared_ids(&check)?;
    if let Some(id) = ids.iter().find(|id| shared.contains(id)) {
        return Err(Error::refused(
            ErrorCode::WordChangeIdShared,
            format!("two changes in the file share the id {id}; decide them in Word"),
        ));
    }
    // what the page showed must be what stetdoc lists for those ids in these bytes, and no more
    let ledger = checks::ledger(&run, &job.stetdoc, &copy.read, &copy.version)?;
    shown::changes_as_shown(&parse::listed(&check, &ledger)?, shown, whole.as_ref())?;
    let chunks = parse::named_chunks(&check, &ids, MAX_REVISIONS)?;
    let out = edit_in_chunks(&run, job, &copy.read, decision, &chunks)?;
    // the bytes about to be written, by their version: what an Undo of this write must still find
    let left = left_of(&out, clauseo_matters::FILE_CAP_BYTES)?;
    // what the edit left must be every change it was not named and nothing else: stetdoc takes a
    // change inside a rejected insertion with it (another's deletion in it), and a note's changes
    // with its reference; the check of the edited copy is kept by its version, for the list after
    let after = match left {
        Some(version) => checks::check(&run, &job.stetdoc, &out, &version)?,
        None => Arc::new(run.json(
            &["check".into(), "--json".into(), out.clone().into()],
            false,
        )?),
    };
    shown::left_as_named(&check, &after, &ids)?;
    let request = ReplaceFile {
        path: &job.path,
        expected: &copy.read,
        new: &out,
        outside_edits,
        checkpoint,
        kind: CheckpointKind::Revisions,
        at,
    };
    let replaced = matter.replace_file(&request)?;
    let left = written_left(left, &out)?;
    let entry = |id: CheckpointId| matter.timeline().iter().rev().find(|e| e.id == id).copied();
    let before = entry(replaced.before);
    let reused = match replaced.checkpoint.as_ref().map(|taken| taken.outcome) {
        Some(CheckpointOutcome::Reused(id)) => entry(id),
        Some(CheckpointOutcome::Created(_)) | None => None,
    };
    Ok(Decided {
        replaced,
        left,
        before,
        reused,
    })
}

/// Runs stetdoc's `edit` once per chunk, each on the one before's output (the first on
/// `read`), and answers the last output, `out.docx`. stetdoc's edit time grows faster than its
/// batch (3,000 ids at once took 34 s and 1.5 GB), so Accept all of a long list goes in chunks of
/// at most [`MAX_REVISIONS`] ids, each within its own [`stetdoc::EDIT_LIMIT`]. stetdoc keeps
/// Word's change ids as they are when others are decided, so the ids read once from `read` name
/// the same changes in every chunk's input. Only `ops.txt`, `in.docx` (the chunk before's output)
/// and `out.docx` are written beside `read`; one chunk (a decision of named ids) is one edit of
/// `read` into `out.docx`, as before.
fn edit_in_chunks(
    run: &stetdoc::Runner<'_>,
    job: &RevisionsJob,
    read: &Path,
    decision: RevisionDecision,
    chunks: &[Vec<u32>],
) -> Result<PathBuf, Error> {
    let ops = job.work.join("ops.txt");
    let out = job.work.join("out.docx");
    let between = job.work.join("in.docx");
    let mut input = read.to_path_buf();
    for (n, ids) in chunks.iter().enumerate() {
        if n > 0 {
            write::rename_file(&out, &between)
                .map_err(|err| io_error("keep a chunk's output", &err))?;
            input.clone_from(&between);
        }
        write::replace_private_file(&ops, parse::batch(decision, ids).as_bytes())
            .map_err(|err| io_error("write the batch", &err))?;
        run.json(
            &[
                "edit".into(),
                input.clone().into(),
                "--ops".into(),
                ops.clone().into(),
                "-o".into(),
                out.clone().into(),
                "--author".into(),
                "Clauseo".into(),
                "--json".into(),
            ],
            true,
        )?;
    }
    Ok(out)
}

/// The file's bytes as read once, copied into the job's private folder, and their hash.
struct Copy {
    read: PathBuf,
    version: DocVersion,
}

impl Copy {
    /// Empties the job's folder, then copies the matter's file into it. A path missing or
    /// reached through a link out of the folder is `missing`; one that is there but not a
    /// regular file (a folder) is `word.not_docx`. The file is read with downloads off: one that
    /// is cloud-only or over the size cap is never opened (`Matter::read_local`), as no write of
    /// it could be checkpointed: over the cap it is `word.too_large`, cloud-only
    /// `word.edit_failed`.
    fn take(matter: &Matter, job: &RevisionsJob, missing: ErrorCode) -> Result<Self, Error> {
        let no_such = || Error::refused(missing, "the matter has no such file");
        match inside(matter.folder(), &job.path) {
            Inside::File => {}
            Inside::Missing => return Err(no_such()),
            Inside::NotAFile => {
                return Err(Error::refused(
                    ErrorCode::WordNotDocx,
                    "the path is not a file",
                ));
            }
        }
        let bytes = matter.read_local(&job.path).map_err(|err| {
            if let clauseo_matters::Error::Io { source, .. } = &err {
                if source.kind() == std::io::ErrorKind::NotFound {
                    return no_such();
                }
                return io_error("read the file", source);
            }
            if matches!(err, clauseo_matters::Error::NotVersioned { .. })
                && over_cap(&matter.folder().join(job.path.as_str()))
            {
                return Error::refused(ErrorCode::WordTooLarge, "the file is over the size cap");
            }
            Error::Matters(err)
        })?;
        write::remove_tree(&job.work).map_err(|err| io_error("empty the work folder", &err))?;
        if let Some(parent) = job.work.parent() {
            write::create_dir_all(parent).map_err(|err| io_error("make the folder", &err))?;
        }
        write::create_private_dir(&job.work).map_err(|err| io_error("make the folder", &err))?;
        let read = job.work.join("read.docx");
        write::replace_private_file(&read, &bytes)
            .map_err(|err| io_error("copy the file", &err))?;
        let version = DocVersion::from_bytes(Sha256::digest(&bytes).into());
        Ok(Self { read, version })
    }
}

/// The version of the edited copy at `out`, the bytes a write is about to put in the matter;
/// `None`, unread, past `cap` bytes: the replacement refuses a copy over the matters' cap, so
/// one is never read whole into memory only to be refused (512 MB, and on Windows a file that
/// size is filled and scanned as it is read).
pub(crate) fn left_of(out: &Path, cap: u64) -> Result<Option<DocVersion>, Error> {
    let len = std::fs::metadata(out)
        .map_err(|err| io_error("read the edited copy", &err))?
        .len();
    if len > cap {
        return Ok(None);
    }
    std::fs::read(out)
        .map(|bytes| Some(DocVersion::from_bytes(Sha256::digest(&bytes).into())))
        .map_err(|err| io_error("read the edited copy", &err))
}

/// The version of what a replacement that went through wrote: `left`, or, should a copy past
/// the cap have been taken (a matter whose cap is set higher), the copy read now.
pub(crate) fn written_left(left: Option<DocVersion>, out: &Path) -> Result<DocVersion, Error> {
    match left {
        Some(left) => Ok(left),
        None => left_of(out, u64::MAX)?
            .ok_or_else(|| Error::refused(ErrorCode::Internal, "the edited copy was not read")),
    }
}

/// Whether the file at `file` is over the matters' size cap (`clauseo_matters::FILE_CAP_BYTES`,
/// the cap the host's matters keep), so a refused read of it was the cap and not a cloud-only
/// file. Reads the length only, which downloads nothing.
fn over_cap(file: &Path) -> bool {
    std::fs::metadata(file).is_ok_and(|metadata| metadata.len() > clauseo_matters::FILE_CAP_BYTES)
}

/// What `folder`/`path` is.
#[derive(Debug, PartialEq, Eq)]
enum Inside {
    /// A regular file whose real path is inside the folder: no link on the way leads out.
    File,
    /// Not there, or reached through a link out of the matter.
    Missing,
    /// Inside the folder, but not a regular file.
    NotAFile,
}

fn inside(folder: &Path, path: &MatterPath) -> Inside {
    let abs = folder.join(path.as_str());
    let (Ok(real), Ok(root)) = (dunce::canonicalize(&abs), dunce::canonicalize(folder)) else {
        return Inside::Missing;
    };
    // Compared plain (`dunce` keeps `\\?\` past 260 characters); `real` opened as it is.
    if !crate::file_link::within(&real, &root) {
        return Inside::Missing;
    }
    match std::fs::metadata(&real) {
        Ok(metadata) if metadata.is_file() => Inside::File,
        Ok(_) => Inside::NotAFile,
        Err(_) => Inside::Missing,
    }
}

/// A failed read or write of the copies: `word.edit_failed`, retryable.
fn io_error(what: &str, err: &std::io::Error) -> Error {
    tracing::warn!(error = %Cause(err), what, "tracked changes: a file step failed");
    Error::refused(ErrorCode::WordEditFailed, format!("could not {what}"))
}

#[cfg(test)]
mod tests;
