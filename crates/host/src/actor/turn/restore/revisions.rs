//! `DecideRevisions` and `WriteComment`, the actor's side, as a restore's: the matter's writer is
//! taken as `RestoreVersion` takes it (`matter.turn_running` while a turn, an undo or a restore
//! holds it, or turns wait), the edit and the write run on the matter's thread
//! (`crate::revisions`), and one commit of the matter's stream logs the outside edits, if any, and
//! the `revisions` or `comments` checkpoint, through the restore's [`RestoreLog`] and its one
//! retry. The writer passes on once that commit returns.
//!
//! No next-prompt note: the restore's note tells the agent files went back to an earlier
//! version, which a decision is not. No usage count: the counts have no feature for it.

use std::path::PathBuf;
use std::sync::Arc;

use clauseo_matters::{CheckpointOutcome, CommitId, Replaced, TimelineEntry};
use clauseo_protocol::{
    CheckpointId, CheckpointKind, CheckpointRecorded, CommandOutcome, DecideRevisions,
    InterruptedKind, MatterId, MatterPath, RevisionDecision, StreamId, WordDid, WordEdit,
    WriteComment,
};

use super::super::super::commands::CommandCtx;
use super::super::super::input::MatterTag;
use super::super::super::{Actor, last_exit};
use super::super::{known, undo};
use super::{RestoreLog, give_up, send_log, take_writer};
use crate::error::Error;
use crate::log_file::Cause;
use crate::matter_worker::{MatterJob, MatterReply};
use crate::pipeline::MatterEvent;
use crate::revisions::{Act, Decided, RevisionsDone, RevisionsJob};

/// A decision between its checks and the matter thread's answer; `kind` is its checkpoint's
/// kind: `Revisions` for a decision, `Comments` for a comment written.
#[derive(Debug)]
pub(crate) struct RevisionsAsk {
    ctx: CommandCtx,
    matter: MatterId,
    kind: CheckpointKind,
    /// The Word file and what the write does to it, which its checkpoint records.
    word: WordEdit,
}

/// What a Word write asks for: a decision of tracked changes, or a comment written.
#[derive(Debug)]
pub(crate) enum WordWrite {
    Decide(DecideRevisions),
    Comment(WriteComment),
}

impl WordWrite {
    fn matter(&self) -> MatterId {
        match self {
            Self::Decide(decide) => decide.matter,
            Self::Comment(write) => write.matter,
        }
    }

    fn path(&self) -> &MatterPath {
        match self {
            Self::Decide(decide) => &decide.path,
            Self::Comment(write) => &write.path,
        }
    }

    /// What the last-exit record says was running.
    fn interrupted(&self) -> InterruptedKind {
        match self {
            Self::Decide(decide) => match decide.decision {
                RevisionDecision::Accept => InterruptedKind::AcceptChanges,
                RevisionDecision::Reject => InterruptedKind::RejectChanges,
            },
            Self::Comment(_) => InterruptedKind::WriteComment,
        }
    }
}

/// Takes the matter's writer, then sends the decision to the matter's thread with the two
/// checkpoint ids it may take.
pub(crate) fn decide_revisions(
    actor: &mut Actor,
    ctx: CommandCtx,
    decide: WordWrite,
    stetdoc: PathBuf,
) {
    let matter = decide.matter();
    if let Err(error) = take_writer(actor, matter) {
        actor.finish_command(ctx.id, Err(error));
        return;
    }
    let stream = StreamId::Matter(matter);
    actor.with_loaded(
        stream,
        Box::new(move |actor: &mut Actor, loaded: Result<(), Error>| {
            if let Err(error) = loaded {
                give_up(actor, matter, ctx, error);
                actor.release(stream);
                return;
            }
            // Recorded first (`last_exit.rs`): sent once the record is durable.
            let kind = decide.interrupted();
            let action = last_exit::action(matter, kind, Some(1), None, actor.now().wall);
            let then = move |actor: &mut Actor, _recorded: Result<(), Error>| {
                if let Err(error) = send(actor, ctx, decide, stetdoc) {
                    give_up(actor, matter, ctx, error);
                }
                actor.release(stream);
            };
            last_exit::record(actor, action, Box::new(then));
        }),
    );
}

fn send(
    actor: &mut Actor,
    ctx: CommandCtx,
    decide: WordWrite,
    stetdoc: PathBuf,
) -> Result<(), Error> {
    let now = actor.now().wall;
    let matter = decide.matter();
    let path = decide.path().clone();
    let (act, kind, did) = match decide {
        WordWrite::Decide(decide) => (
            Act::Decide {
                version: decide.version,
                shown: decide.shown,
                whole: decide.whole,
                decision: decide.decision,
                outside_edits: actor.ids.mint(now)?,
                checkpoint: actor.ids.mint(now)?,
                at: now,
            },
            CheckpointKind::Revisions,
            match decide.decision {
                RevisionDecision::Accept => WordDid::Accepted,
                RevisionDecision::Reject => WordDid::Rejected,
            },
        ),
        WordWrite::Comment(write) => (
            Act::Comment {
                version: write.version,
                comment: write.comment,
                act: write.act.clone(),
                shown: write.shown.clone(),
                // the lawyer's name as the profile gives stetdoc, or "Clauseo"
                author: actor
                    .wiring
                    .stetdoc
                    .as_ref()
                    .map_or_else(String::new, |stetdoc| stetdoc.author.clone()),
                outside_edits: actor.ids.mint(now)?,
                checkpoint: actor.ids.mint(now)?,
                at: now,
            },
            CheckpointKind::Comments,
            write.act.did(),
        ),
    };
    let word = WordEdit {
        path: path.clone(),
        did,
    };
    let job = RevisionsJob {
        path,
        stetdoc,
        work: super::super::super::revisions::work_folder(actor, matter),
        clock: Arc::clone(&actor.clock),
        act,
    };
    let ask = RevisionsAsk {
        ctx,
        matter,
        kind,
        word,
    };
    actor.matter_worker(matter)?.send(
        MatterJob::Revisions(Box::new(job)),
        MatterTag::Revisions(Box::new(ask)),
    )?;
    actor.work.matter_jobs += 1;
    Ok(())
}

/// The matter's thread answered: log what it wrote, or give the writer back with its refusal.
pub(crate) fn on_decided(actor: &mut Actor, ask: &RevisionsAsk, reply: MatterReply) {
    let result = if let MatterReply::Revisions(done) = reply {
        match *done {
            RevisionsDone::Decided(result) => result,
            RevisionsDone::Listed(_) => {
                Err(Error::Internal("a decision got a list's reply".to_owned()))
            }
        }
    } else {
        Err(Error::Internal(format!(
            "a decision got another job's reply: {}",
            reply.name()
        )))
    };
    match result {
        Ok(decided) => {
            let log = log(actor, ask, *decided);
            send_log(actor, ask.matter, log);
            super::wrote(actor, ask.matter);
        }
        Err(error) => give_up(actor, ask.matter, ask.ctx, error),
    }
}

/// The commit logging `decided`: the outside-edits checkpoint and its event when one was
/// taken, then `CheckpointRecorded { Revisions }` when the file changed. An id the outcome
/// names that this decision did not create (`before`, a reused `revisions` id) and the matter's
/// log does not hold is recorded first, with its row, as `restore_log` records a reused id: an
/// earlier attempt's outside-edits checkpoint whose log commit was dropped (the attempt failed
/// after taking it) is the retry's `before`, and the room's undo restores it.
///
/// The file is written by now, so nothing here fails the decision: an event that cannot be
/// built is left out and logged, and the answer has no `checkpoint` when the `revisions` one
/// was not taken or its event could not be built. The commit itself is the restore's: a failed
/// one answers the command with its error and is sent once more; one that fails twice lets the
/// writer go with the file written on disk and not in the log, as a restore's does.
fn log(actor: &Actor, ask: &RevisionsAsk, decided: Decided) -> RestoreLog {
    let Decided {
        replaced,
        left,
        before: before_entry,
        reused,
    } = decided;
    let Replaced {
        outside_edits,
        before,
        before_commit,
        checkpoint,
    } = replaced;
    let mut events = undo::outside_edits_events(outside_edits).unwrap_or_else(|error| {
        tracing::error!(error = %Cause(&error), "a decision's outside edits were not logged");
        Vec::new()
    });
    if events.is_empty() {
        late(
            actor,
            ask.matter,
            &mut events,
            before,
            before_entry,
            before_commit,
        );
    }
    let id = checkpoint.and_then(|checkpoint| match checkpoint.outcome {
        CheckpointOutcome::Reused(id) => {
            if id != before {
                late(
                    actor,
                    ask.matter,
                    &mut events,
                    id,
                    reused,
                    checkpoint.commit,
                );
            }
            Some(id)
        }
        CheckpointOutcome::Created(id) => match CheckpointRecorded::new(id, ask.kind, None, None)
            .and_then(|recorded| recorded.with_word(ask.word.clone()))
        {
            Ok(recorded) => {
                events.push(MatterEvent::checkpoint(recorded, checkpoint.commit));
                Some(id)
            }
            Err(error) => {
                tracing::error!(%error, %id, "a decision's checkpoint was not logged");
                None
            }
        },
    });
    if id.is_none() {
        tracing::warn!(matter = %ask.matter, "a decision was written with no checkpoint after it");
    }
    RestoreLog {
        ctx: ask.ctx,
        events,
        note: None,
        thread: None,
        outcome: if ask.kind == CheckpointKind::Comments {
            CommandOutcome::CommentWritten {
                before,
                checkpoint: id,
                left,
            }
        } else {
            CommandOutcome::RevisionsDecided {
                before,
                checkpoint: id,
                left,
            }
        },
        feature: None,
        failed: false,
        retried: false,
    }
}

/// Pushes `CheckpointRecorded` for `id` (with `commit`'s row) when the matter's log does not
/// hold it, from its timeline `entry`; one that cannot be built is logged and left out.
fn late(
    actor: &Actor,
    matter: MatterId,
    events: &mut Vec<MatterEvent>,
    id: CheckpointId,
    entry: Option<TimelineEntry>,
    commit: CommitId,
) {
    if known::recorded(actor, matter, id) {
        return;
    }
    let Some(entry) = entry else {
        tracing::error!(%id, "a decision names a checkpoint its timeline does not hold");
        return;
    };
    match CheckpointRecorded::new(id, entry.kind, entry.thread, entry.turn) {
        Ok(recorded) => events.push(MatterEvent::checkpoint(recorded, commit)),
        Err(error) => tracing::error!(%error, %id, "a decision's checkpoint was not logged"),
    }
}
