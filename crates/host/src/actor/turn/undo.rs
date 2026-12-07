//! `UndoStep`: the matter must be free (no turn runs in it, nothing holds it) and is held alone
//! during the undo; the step is read from the thread's log; R8 undoes it on the matter's thread;
//! one commit logs it. The matter and the undo note wait until that commit is durable; a failed
//! one is sent once more when the stream drains, as the end of a turn is.

use std::collections::BTreeSet;

use clauseo_counts::schema::Feature;
use clauseo_matters::{Checkpoint, CheckpointOutcome, Undone};
use clauseo_protocol::{
    CheckpointId, CheckpointKind, CheckpointRecorded, CommandOutcome, DomainEvent, Envelope,
    ErrorCode, FileChoice, FileDecision, InterruptedKind, MatterId, MatterPath, OutsideEdits,
    StepUndone, StreamId, ThreadId, TurnId,
};

use super::super::commands::{AfterCommand, CommandCtx};
use super::super::input::{Input, MatterTag};
use super::super::{Actor, Tag, counting, last_exit};
use super::out::Out;
use super::{
    Holder, JobKind, LogFor, Then, TurnInput, TurnJob, TurnTag, came_back, end, failure, lost,
    matter_of, queue, state,
};
use crate::error::Error;
use crate::log_file::{Cause, LIFECYCLE};
use crate::matter_worker::TurnCard;
use crate::matter_worker::{MatterJob, UndoJob};
use crate::pipeline::MatterEvent;

/// An undo between its checks and its commit.
#[derive(Debug)]
pub(crate) struct UndoAsk {
    ctx: CommandCtx,
    matter: MatterId,
    turn: TurnId,
    /// The lawyer's decisions.
    files: Vec<FileDecision>,
    /// The job sent to R8, once the step is known.
    job: Option<UndoJob>,
    /// The paths the host filled with `Keep`.
    filled: Vec<MatterPath>,
    /// Whether R8 already refused one of the filled decisions.
    retried: bool,
}

/// Takes the matter alone, then reads the thread's log for the step.
pub(super) fn undo_step(
    actor: &mut Actor,
    ctx: CommandCtx,
    thread: ThreadId,
    turn: TurnId,
    files: Vec<FileDecision>,
) -> Result<(), Error> {
    let matter = matter_of(actor, thread)?;
    let busy = actor
        .threads
        .get(&thread)
        .is_some_and(|entry| entry.turn.current.is_some())
        || super::writer::closing_in(actor, matter);
    let turns = &mut actor
        .matters
        .get_mut(&matter)
        .ok_or_else(|| lost("a matter"))?
        .turns;
    // Turns of other threads change the matter while they run, and one that ended is not done
    // with it until its card is logged: the step's files may be theirs.
    if busy || turns.holder.is_some() || turns.importing.is_some() || !turns.running.is_empty() {
        return Err(Error::refused(
            ErrorCode::MatterTurnRunning,
            "a turn is running in this matter; wait for it or cancel it",
        ));
    }
    turns.holder = Some(Holder::Thread(thread));
    let ask = UndoAsk {
        ctx,
        matter,
        turn,
        files,
        job: None,
        filled: Vec::new(),
        retried: false,
    };
    let store = actor.store.clone();
    actor.spawn_post(async move {
        let result = super::super::streams::read_whole_log(&store, StreamId::Thread(thread))
            .await
            .map(|reopen| reopen.tail);
        Input::Turn(TurnInput::Log {
            thread,
            why: LogFor::Undo(Box::new(ask)),
            result,
        })
    });
    Ok(())
}

/// The step as the log has it.
#[derive(Debug)]
pub(super) struct Step {
    pub(super) before: CheckpointId,
    pub(super) after: CheckpointId,
    paths: Vec<MatterPath>,
    /// The changes of the turn's `FilesChanged` (the after-turn checkpoint's: the answer's
    /// card), with the papers it left off them as other answers' running at the same time (its
    /// `beside`), which the undo leaves as they are: R8's `Card`. `None` when no `FilesChanged`
    /// of the turn names a paper `beside` (the answer ran alone, or the log predates the card)
    /// or the log holds none for the turn (nothing changed, or the entry was lost): every change
    /// between the two, as an undo always did. The step's `after` is always the turn's
    /// after-turn checkpoint, never an `undo` one: a turn whose step was undone has none left.
    pub(super) only: Option<TurnCard>,
}

/// The step of `turn`: started, ended with a checkpoint, not undone; else `command.invalid`.
/// `PreviewUndo` reads it too (`undo_preview.rs`).
pub(super) fn step_of(log: &[Envelope], turn: TurnId) -> Result<Step, Error> {
    let (mut before, mut after, mut undone) = (None, None, false);
    let mut paths = Vec::new();
    let mut only: Option<TurnCard> = None;
    for envelope in log {
        let event = &envelope.event;
        if let DomainEvent::TurnStarted(started) = event
            && started.turn == turn
        {
            before = Some(started.checkpoint_before);
        } else if let DomainEvent::TurnEnded(ended) = event
            && ended.turn == turn
        {
            after = ended.checkpoint_after;
        } else if let DomainEvent::FilesChanged(changed) = event
            && changed.turn == turn
        {
            paths.extend(changed.files.iter().map(|file| file.path().clone()));
            let card = only.get_or_insert_default();
            card.changes.extend(changed.files.iter().cloned());
            card.others.extend(changed.beside.iter().cloned());
        } else if let DomainEvent::StepUndone(step) = event
            && step.turn == turn
        {
            undone = true;
        }
    }
    // The card is taken only when the turn answered beside others (some `beside` named a
    // paper): an answer that ran alone, or one logged before the card, undoes the whole step,
    // as it always did.
    let only = only.filter(|card| !card.others.is_empty());
    match (before, after, undone) {
        (Some(before), Some(after), false) => Ok(Step {
            before,
            after,
            paths,
            only,
        }),
        _ => Err(Error::refused(
            ErrorCode::CommandInvalid,
            format!("turn {turn} of this thread has no step to undo"),
        )),
    }
}

/// The log came back: build the decisions (`Keep` for each path the lawyer left out) and
/// send the undo.
pub(super) fn on_log(
    actor: &mut Actor,
    thread: ThreadId,
    mut ask: UndoAsk,
    result: Result<Vec<Envelope>, clauseo_store::Error>,
) {
    let sent = result
        .map_err(Error::Store)
        .and_then(|log| step_of(&log, ask.turn))
        .and_then(|mut step| {
            let named: BTreeSet<&str> = ask.files.iter().map(|file| file.path.as_str()).collect();
            if let Some(stray) = ask
                .files
                .iter()
                .find(|file| !step.paths.contains(&file.path))
            {
                return Err(Error::refused(
                    ErrorCode::CommandInvalid,
                    format!("{} is not a file of this step", stray.path),
                ));
            }
            let mut decisions = ask.files.clone();
            for path in &step.paths {
                if !named.contains(path.as_str()) {
                    ask.filled.push(path.clone());
                    decisions.push(FileDecision {
                        path: path.clone(),
                        choice: FileChoice::Keep,
                    });
                }
            }
            let now = actor.now().wall;
            ask.job = Some(UndoJob {
                before: step.before,
                after: step.after,
                only: step.only.take(),
                decisions,
                thread: Some(thread),
                turn: Some(ask.turn),
                outside_edits: actor.ids.mint(now)?,
                checkpoint: actor.ids.mint(now)?,
                at: now,
            });
            Ok(())
        });
    match sent {
        Ok(()) => record_then_send(actor, thread, ask),
        Err(error) => give_up(actor, thread, &ask, error),
    }
}

/// Records the undo with the files it puts back (`last_exit.rs`), then sends it once the record
/// is durable. One that only keeps files touches none and is sent at once.
fn record_then_send(actor: &mut Actor, thread: ThreadId, ask: UndoAsk) {
    let files = ask.job.as_ref().map_or(0, |job| {
        job.decisions
            .iter()
            .filter(|decision| decision.choice == FileChoice::Undo)
            .count()
    });
    if files == 0 {
        send_undo(actor, thread, ask);
        return;
    }
    let files = u64::try_from(files).unwrap_or(u64::MAX);
    let at = actor.now().wall;
    let action = last_exit::action(
        ask.matter,
        InterruptedKind::Undo,
        Some(files),
        Some(thread),
        at,
    );
    let then = move |actor: &mut Actor, _recorded: Result<(), Error>| send_undo(actor, thread, ask);
    last_exit::record(actor, action, Box::new(then));
}

fn send_undo(actor: &mut Actor, thread: ThreadId, ask: UndoAsk) {
    let (ctx, matter) = (ask.ctx, ask.matter);
    let Some(job) = ask.job.clone() else {
        give_up(actor, thread, &ask, lost("an undo job"));
        return;
    };
    let tag = MatterTag::Turn(TurnJob {
        thread,
        kind: JobKind::Undo(Box::new(ask)),
    });
    let sent = actor
        .matter_worker(matter)
        .and_then(|worker| worker.send(MatterJob::Undo(job), tag));
    match sent {
        Ok(()) => actor.work.matter_jobs += 1,
        Err(error) => {
            release(actor, matter, thread);
            actor.finish_command(ctx.id, Err(error));
        }
    }
}

fn give_up(actor: &mut Actor, thread: ThreadId, ask: &UndoAsk, error: Error) {
    tracing::warn!(%thread, error = %Cause(&error), "an undo failed");
    release(actor, ask.matter, thread);
    actor.finish_command(ask.ctx.id, Err(error));
}

/// R8 answered. A refused `Keep` the host filled (a deletion now cloud-only or over the cap)
/// is dropped and the undo tried once more with the same ids. The writer stays held until the
/// commit logging the undo is durable (or its one retry has returned).
pub(super) fn on_undone(
    actor: &mut Actor,
    thread: ThreadId,
    mut ask: UndoAsk,
    result: Result<Undone, Error>,
) {
    match result {
        Ok(undone) => {
            log_undone(thread, &undone);
            let of = undone.restored.len() + undone.refused.len();
            super::restore::answer_refused(actor, ask.ctx, &undone.refused, of, "an undo");
            match undo_log(thread, &ask, undone) {
                Ok(log) => send_log(actor, thread, log),
                Err(error) => give_up(actor, thread, &ask, error),
            }
        }
        Err(Error::Matters(clauseo_matters::Error::UnexpectedDecision { path }))
            if !ask.retried && ask.filled.contains(&path) =>
        {
            ask.retried = true;
            if let Some(job) = &mut ask.job {
                job.decisions.retain(|decision| decision.path != path);
            }
            send_undo(actor, thread, ask);
        }
        Err(error) => give_up(actor, thread, &ask, error),
    }
}

/// The lifecycle line of an undo R8 has done: the files undone and kept, and of its deletes how
/// many went to the trash and how many were deleted for good (the trash could not take them;
/// the history holds them). Counts only, never a path.
fn log_undone(thread: ThreadId, undone: &Undone) {
    tracing::info!(
        target: LIFECYCLE,
        %thread,
        undone = undone.restored.len(),
        kept = undone.kept.len(),
        trashed = undone.removals.trashed,
        deleted = undone.removals.deleted,
        "an undo ran"
    );
}

/// The commit that logs an undo R8 has done, kept until it is durable so it can be sent once
/// more: R8 has already put the files back.
#[derive(Debug)]
pub(crate) struct UndoLog {
    ctx: CommandCtx,
    matter: MatterId,
    /// The matter's events: the outside-edits checkpoint and its event, the undo checkpoint.
    matter_events: Vec<MatterEvent>,
    step: StepUndone,
    outcome: CommandOutcome,
    /// The files R8 deleted, and those its checkpoint already found back (`came_back.rs`).
    deleted: Vec<MatterPath>,
    resurrected: Vec<MatterPath>,
    /// That commit failed; the unblock sends it again.
    failed: bool,
    /// The one retry was sent.
    retried: bool,
}

/// The events of the commit logging `undone`: the outside-edits checkpoint and its event when
/// R8 made one, the undo checkpoint when R8 created it, then `StepUndone`.
fn undo_log(thread: ThreadId, ask: &UndoAsk, undone: Undone) -> Result<UndoLog, Error> {
    let Undone {
        outside_edits,
        checkpoint,
        restored,
        kept,
        unversioned,
        deleted,
        resurrected,
        ..
    } = undone;
    let (matter, turn) = (ask.matter, ask.turn);
    let internal = |error: clauseo_protocol::Error| Error::Internal(error.to_string());
    let mut matter_events = outside_edits_events(outside_edits)?;
    if let CheckpointOutcome::Created(id) = checkpoint.outcome {
        let recorded = CheckpointRecorded::new(id, CheckpointKind::Undo, Some(thread), Some(turn))
            .map_err(internal)?;
        matter_events.push(MatterEvent::checkpoint(recorded, checkpoint.commit));
    }
    let undo = checkpoint.outcome.id();
    Ok(UndoLog {
        ctx: ask.ctx,
        matter,
        matter_events,
        step: StepUndone {
            turn,
            checkpoint: undo,
            restored,
            kept,
            unversioned,
        },
        outcome: CommandOutcome::StepUndone { checkpoint: undo },
        deleted,
        resurrected,
        failed: false,
        retried: false,
    })
}

/// The matter's events for the `outside-edits` checkpoint an undo or a restore took first, if
/// R8 created one: its `CheckpointRecorded` (with its row) and `OutsideEdits`.
pub(super) fn outside_edits_events(edits: Option<Checkpoint>) -> Result<Vec<MatterEvent>, Error> {
    let Some(edits) = edits else {
        return Ok(Vec::new());
    };
    let CheckpointOutcome::Created(id) = edits.outcome else {
        return Ok(Vec::new());
    };
    let recorded = CheckpointRecorded::new(id, CheckpointKind::OutsideEdits, None, None)
        .map_err(|error| Error::Internal(error.to_string()))?;
    let event = OutsideEdits {
        checkpoint: id,
        files: edits.changes,
    };
    Ok(vec![
        MatterEvent::checkpoint(recorded, edits.commit),
        MatterEvent::plain(event),
    ])
}

/// One commit: the matter's events, `StepUndone`, the thread row and the receipt. The first
/// send answers the command; the retry carries the receipt again, so the same command sent
/// again finds the stored outcome.
fn log_commit(actor: &mut Actor, thread: ThreadId, log: &UndoLog) -> Result<(), Error> {
    let ctx = log.ctx;
    let mut out = Out::new(actor, thread, Some(ctx.id))?;
    for event in &log.matter_events {
        out.push_matter(actor, log.matter, event.clone())?;
    }
    out.push(actor, log.step.clone())?;
    let now = actor.now().wall;
    let entry = actor
        .threads
        .get_mut(&thread)
        .ok_or_else(|| lost("a thread"))?;
    entry.row.updated = now;
    out.draft.thread_row(entry.row.clone());
    out.draft
        .receipt(ctx.receipt(Some(StreamId::Thread(thread)), log.outcome, now));
    let then = TurnTag {
        thread,
        then: Then::Undone,
    };
    if log.retried {
        return out.send_tagged(actor, Tag::Turn(then));
    }
    let tag = Tag::Command {
        id: ctx.id,
        outcome: log.outcome,
        after: AfterCommand::Turn(then),
    };
    out.send_tagged(actor, tag)
}

/// Sends the commit logging the undo and keeps it on the thread until it returns. The command is
/// answered with the undo's outcome whether or not that commit lands: the files are written
/// either way, and a failed commit is sent once more.
fn send_log(actor: &mut Actor, thread: ThreadId, log: UndoLog) {
    let sent = log_commit(actor, thread, &log);
    let (ctx, matter, outcome) = (log.ctx, log.matter, log.outcome);
    let Some(state) = state(actor, thread) else {
        release(actor, matter, thread);
        return;
    };
    state.undo = Some(Box::new(log));
    if let Err(error) = sent {
        tracing::warn!(%thread, error = %Cause(&error), "an undo was not logged");
        // The files are back on disk: the command answers what was done, never a failure.
        actor.finish_command(ctx.id, Ok(outcome));
        on_failed(actor, thread);
        if !failure::blocked(actor, thread) {
            retry(actor, thread);
        }
    }
}

/// The commit logging the undo is durable (or its retry returned): the next prompt's note
/// names the files put back, the host starts looking for deleted files a sync client puts
/// back (`came_back.rs`), and the writer passes on.
pub(super) fn on_logged(actor: &mut Actor, thread: ThreadId) {
    let Some(log) = state(actor, thread).and_then(|state| state.undo.take()) else {
        return;
    };
    counting::feature_used(actor, Feature::Undo);
    super::note::ensure(actor, thread);
    if let Some(state) = state(actor, thread) {
        state.note.add_undone(&log.step.restored);
    }
    came_back::watch(actor, thread, log.matter, log.deleted, &log.resurrected);
    release(actor, log.matter, thread);
}

/// The commit logging the undo failed: the unblock sends it once more; a retry that fails too
/// lets the writer go, with the undo done on disk and not in the log.
pub(super) fn on_failed(actor: &mut Actor, thread: ThreadId) {
    let Some(log) = state(actor, thread).and_then(|state| state.undo.as_mut()) else {
        return;
    };
    if !log.retried {
        log.failed = true;
        return;
    }
    let matter = log.matter;
    tracing::warn!(%thread, "an undo failed to log twice; its files are back on disk");
    if let Some(state) = state(actor, thread) {
        state.undo = None;
    }
    release(actor, matter, thread);
}

/// The thread's stream drained after a failure: send a failed undo commit once more.
pub(super) fn retry(actor: &mut Actor, thread: ThreadId) {
    let Some(log) = state(actor, thread)
        .and_then(|state| state.undo.as_mut())
        .filter(|log| log.failed && !log.retried)
    else {
        return;
    };
    log.retried = true;
    let Some(log) = state(actor, thread).and_then(|state| state.undo.take()) else {
        return;
    };
    let sent = log_commit(actor, thread, &log);
    if let Some(state) = state(actor, thread) {
        state.undo = Some(log);
    }
    if let Err(error) = sent {
        tracing::warn!(%thread, error = %Cause(&error), "an undo was not logged");
        on_failed(actor, thread);
    }
}

/// The undo lets go of the matter, and the turns waiting for it start; a queue the lawyer moved
/// meanwhile (`ResumeQueue`, `SendQueuedNow`) starts now, after the undo and its note.
fn release(actor: &mut Actor, matter: MatterId, thread: ThreadId) {
    end::release_undo(actor, matter, thread);
    queue::move_on(actor, thread);
    queue::sync_held(actor, thread);
}

#[cfg(test)]
mod tests;
