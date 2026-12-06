//! The undo and restore requests that cross to the matter thread, each owning what it names, and
//! a restore's two jobs as the matter thread runs them.

use std::collections::BTreeSet;

use clauseo_matters::{
    Card, Checkpoint, CheckpointOutcome, Matter, Restore, Restored, TimelineEntry, Unchanged,
};
use clauseo_protocol::{
    CheckpointId, DocVersion, ErrorCode, FileChange, FileDecision, MatterPath, RestoreRequest,
    ThreadId, Timestamp, TurnId,
};
use sha2::{Digest as _, Sha256};

use super::MatterReply;
use super::checkpoints::timeline_entry;
use crate::error::Error;

/// An answer's card as an undo takes it, owned so it can cross to the matter thread: the changes
/// of the turn's `FilesChanged`, and the papers it left off them as other answers' (its
/// `beside`). R8's `Card`.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct TurnCard {
    pub(crate) changes: Vec<FileChange>,
    pub(crate) others: BTreeSet<MatterPath>,
}

impl TurnCard {
    /// R8's card.
    pub(crate) fn card(&self) -> Card<'_> {
        Card {
            changes: &self.changes,
            others: &self.others,
        }
    }
}

/// An undo request that owns its decisions, so it can cross to the matter thread.
#[derive(Debug, Clone)]
pub(crate) struct UndoJob {
    pub(crate) before: CheckpointId,
    pub(crate) after: CheckpointId,
    /// The turn's card, when the log holds it: `UndoRequest::only`.
    pub(crate) only: Option<TurnCard>,
    pub(crate) decisions: Vec<FileDecision>,
    pub(crate) thread: Option<ThreadId>,
    pub(crate) turn: Option<TurnId>,
    pub(crate) outside_edits: CheckpointId,
    pub(crate) checkpoint: CheckpointId,
    pub(crate) at: Timestamp,
}

/// A restore request that owns its scope, so it can cross to the matter thread.
#[derive(Debug, Clone)]
pub(crate) struct RestoreJob {
    pub(crate) from: CheckpointId,
    pub(crate) scope: RestoreRequest,
    pub(crate) outside_edits: CheckpointId,
    pub(crate) checkpoint: CheckpointId,
    pub(crate) at: Timestamp,
    /// The restore it takes back, whose added files go too.
    pub(crate) undoes: Option<CheckpointId>,
    /// A Word file that must still be these exact bytes, or nothing is recorded or written
    /// (`UndoWordEdit`: the bytes the write it takes back left).
    pub(crate) unchanged: Option<(MatterPath, DocVersion)>,
}

/// Refused (`word.revisions_stale`) when `unchanged` names a file that is no longer those bytes:
/// changed, gone, or unreadable.
fn still(matter: &Matter, unchanged: Option<&(MatterPath, DocVersion)>) -> Result<(), Error> {
    let Some((path, version)) = unchanged else {
        return Ok(());
    };
    if matter
        .read_local(path)
        .is_ok_and(|bytes| is_version(&bytes, version))
    {
        return Ok(());
    }
    Err(Error::refused(
        ErrorCode::WordRevisionsStale,
        "the file changed since the edit an undo takes back",
    ))
}

impl RestoreJob {
    /// R8's request, borrowing the scope.
    fn request(&self) -> Restore<'_> {
        Restore {
            undoes: self.undoes,
            from: self.from,
            files: (&self.scope).into(),
            outside_edits: self.outside_edits,
            checkpoint: self.checkpoint,
            at: self.at,
        }
    }
}

/// A restore R8 has done, with the timeline entry of the id it reused when it wrote nothing,
/// so the host can record that id late if the log lacks it.
#[derive(Debug)]
pub(crate) struct RestoreDone {
    pub(crate) restored: Restored,
    /// For a `Reused` restore checkpoint: its kind, thread and turn on R8's timeline.
    pub(crate) reused: Option<TimelineEntry>,
}

/// A restore's first job done: the outside-edits checkpoint, or the last checkpoint the folder
/// equals, with that one's timeline entry, so the host can record it if the log lacks it.
#[derive(Debug)]
pub(crate) struct RecordDone {
    pub(crate) checkpoint: Checkpoint,
    /// For a `Reused` checkpoint: its kind, thread and turn on R8's timeline.
    pub(crate) reused: Option<TimelineEntry>,
}

/// The timeline entry of `outcome`'s id when it is `Reused`.
fn reused(matter: &Matter, outcome: CheckpointOutcome) -> Option<TimelineEntry> {
    match outcome {
        CheckpointOutcome::Reused(id) => timeline_entry(matter, id),
        CheckpointOutcome::Created(_) => None,
    }
}

/// Whether `bytes` are the version `version` names (their SHA-256).
fn is_version(bytes: &[u8], version: &DocVersion) -> bool {
    DocVersion::from_bytes(Sha256::digest(bytes).into()) == *version
}

/// `MatterJob::Restore`: `Matter::restore`. With `unchanged` (an undo of a Word write), checked
/// here first and again on the restore's own walk (`Matter::restore_unchanged`): a save that
/// lands between the two is refused as stale, never replaced.
pub(super) fn restore(matter: Result<&mut Matter, Error>, job: &RestoreJob) -> MatterReply {
    MatterReply::Restored(matter.and_then(|matter| {
        still(matter, job.unchanged.as_ref())?;
        let restored = match &job.unchanged {
            None => matter.restore(&job.request())?,
            Some((path, version)) => matter.restore_unchanged(
                &job.request(),
                &Unchanged {
                    path,
                    is: &|bytes| is_version(bytes, version),
                },
            )?,
        };
        let reused = reused(matter, restored.checkpoint.outcome);
        Ok(Box::new(RestoreDone { restored, reused }))
    }))
}

/// `MatterJob::RestoreRecord`: `Matter::restore_record`.
pub(super) fn record(matter: Result<&mut Matter, Error>, job: &RestoreJob) -> MatterReply {
    MatterReply::RestoreRecorded(matter.and_then(|matter| {
        still(matter, job.unchanged.as_ref())?;
        let checkpoint = match &job.unchanged {
            None => matter.restore_record(&job.request())?,
            Some((path, version)) => matter.restore_record_unchanged(
                &job.request(),
                &Unchanged {
                    path,
                    is: &|bytes| is_version(bytes, version),
                },
            )?,
        };
        let reused = reused(matter, checkpoint.outcome);
        Ok(Box::new(RecordDone { checkpoint, reused }))
    }))
}
