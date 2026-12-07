//! `RestoreVersion`: the matter must be free (no turn runs in it, nothing holds it) and is held
//! alone for the whole restore; the version must be one of the matter's; R8 first records the
//! folder as it is, which the matter's stream logs before anything is written (`record.rs`);
//! then R8 restores the version on the matter's thread; one commit of the matter's stream logs
//! it. A restore belongs to no thread, so the matter's holder is [`Holder::Restore`]; the same
//! commit records it in the stream of the conversation it was asked from, when the command names
//! one of the matter's and that stream is not blocked by an earlier store failure (the
//! conversation's line is best-effort; the matter's record is not). One that `undoes` an earlier
//! restore also removes the files that restore added, while they hold what it wrote. The hold
//! and the note wait until that commit is durable; a failed one is sent once more when the
//! matter's stream drains, as an undo's is.

use clauseo_counts::schema::Feature;
use clauseo_matters::{CheckpointOutcome, RefusedBecause, Restored};
use clauseo_protocol::{
    CheckpointId, CheckpointKind, CheckpointRecorded, CommandOutcome, DocVersion, DomainEvent,
    ErrorCode, HostCommand, InterruptedKind, MatterId, MatterPath, RestoreRequest, StreamId,
    ThreadId, UndoWordEdit, VersionRestored,
};

use super::super::commands::{AfterCommand, CommandCtx};
use super::super::input::MatterTag;
use super::super::query::{own_versions, undone_scope};
use super::super::{Actor, Tag, counting, last_exit};
use super::{Holder, end, known, lost, undo};
use crate::error::Error;
use crate::log_file::Cause;
use crate::matter_worker::{MatterJob, RestoreDone, RestoreJob};
use crate::pipeline::{Draft, MatterEvent};
use crate::undo_note::RestoreNote;

mod record;
mod revisions;

pub(crate) use record::{logged as record_logged, on_recorded};
pub(crate) use revisions::{RevisionsAsk, WordWrite, decide_revisions, on_decided};

/// A restore between its checks and R8's answer.
#[derive(Debug)]
pub(crate) struct RestoreAsk {
    ctx: CommandCtx,
    matter: MatterId,
    from: CheckpointId,
    scope: RestoreRequest,
    /// The restore it takes back.
    undoes: Option<CheckpointId>,
    /// The conversation whose stream records it.
    thread: Option<ThreadId>,
    /// `UndoWordEdit`'s file and the bytes it must still be.
    unchanged: Option<(MatterPath, DocVersion)>,
}

/// Takes the matter alone (`matter.turn_running` while a turn runs in it, an undo holds it or turns
/// wait for it), then checks the version, and the restore it undoes, against the matter's log. A
/// conversation that is not the matter's is refused as `command.invalid`.
/// `UndoWordEdit`: `RestoreVersion` of the write's `before` for its one Word file, while that file
/// is still the bytes the write left (checked on the matter's thread, before anything is recorded
/// or written, by both of the restore's jobs).
pub(crate) fn undo_word_edit(actor: &mut Actor, ctx: CommandCtx, undo: UndoWordEdit) {
    if !crate::revisions::is_docx(&undo.path) {
        let refused = Error::refused(ErrorCode::WordNotDocx, "the file is not a .docx");
        actor.finish_command(ctx.id, Err(refused));
        return;
    }
    let scope = RestoreRequest::Files {
        paths: vec![undo.path.clone()],
    };
    let unchanged = Some((undo.path, undo.left));
    restore(
        actor,
        ctx,
        (undo.matter, undo.before, scope, None, None),
        unchanged,
    );
}

/// `RestoreVersion`, as [`restore`] does it.
pub(crate) fn restore_version(actor: &mut Actor, ctx: CommandCtx, command: HostCommand) {
    let HostCommand::RestoreVersion {
        matter,
        checkpoint,
        scope,
        undoes,
        thread,
    } = command
    else {
        actor.finish_command(ctx.id, Err(lost("a restore command")));
        return;
    };
    restore(
        actor,
        ctx,
        (matter, checkpoint, scope, undoes, thread),
        None,
    );
}

/// What a restore puts back: its matter, version, scope, the restore it undoes and the
/// conversation it was asked from.
type Wanted = (
    MatterId,
    CheckpointId,
    RestoreRequest,
    Option<CheckpointId>,
    Option<ThreadId>,
);

fn restore(
    actor: &mut Actor,
    ctx: CommandCtx,
    wanted: Wanted,
    unchanged: Option<(MatterPath, DocVersion)>,
) {
    let (matter, from, scope, undoes, thread) = wanted;
    if let Err(error) = own_thread(actor, matter, thread).and_then(|()| take_writer(actor, matter))
    {
        actor.finish_command(ctx.id, Err(error));
        return;
    }
    let ask = RestoreAsk {
        ctx,
        matter,
        from,
        scope,
        undoes,
        thread,
        unchanged,
    };
    let stream = StreamId::Matter(matter);
    actor.with_loaded(
        stream,
        Box::new(move |actor: &mut Actor, loaded: Result<(), Error>| {
            // An undo of a restore of chosen files puts back those alone, as the log records
            // that restore, whatever the request's scope (a Versions that hasn't paged in its
            // marker asks for the whole matter); one of a restore with no record is refused.
            let checked = loaded
                .and_then(|()| own_versions(actor, matter, &[from, undoes.unwrap_or(from)]))
                .and_then(|()| undone_scope(actor, matter, undoes));
            let undone = match checked {
                Ok(undone) => undone,
                Err(error) => {
                    give_up(actor, matter, ctx, error);
                    actor.release(stream);
                    return;
                }
            };
            let mut ask = ask;
            if let Some(undone) = undone {
                ask.scope = undone;
            }
            // Recorded first (`last_exit.rs`): sent once the record is durable.
            let files = match &ask.scope {
                RestoreRequest::Matter => None,
                RestoreRequest::Files { paths } => u64::try_from(paths.len()).ok(),
            };
            let action = last_exit::action(
                matter,
                InterruptedKind::Restore,
                files,
                thread,
                actor.now().wall,
            );
            let then = move |actor: &mut Actor, _recorded: Result<(), Error>| {
                if let Err(error) = record::send(actor, ask) {
                    give_up(actor, matter, ctx, error);
                }
                actor.release(stream);
            };
            last_exit::record(actor, action, Box::new(then));
        }),
    );
}

/// `thread`, when given, is a conversation of `matter`.
fn own_thread(actor: &Actor, matter: MatterId, thread: Option<ThreadId>) -> Result<(), Error> {
    match thread {
        Some(thread)
            if actor
                .threads
                .get(&thread)
                .is_none_or(|entry| entry.row.matter != matter) =>
        {
            Err(Error::refused(
                ErrorCode::CommandInvalid,
                "the conversation is not one of this matter's",
            ))
        }
        Some(_) | None => Ok(()),
    }
}

fn take_writer(actor: &mut Actor, matter: MatterId) -> Result<(), Error> {
    const TURN_RUNNING: &str = "a turn is running in this matter; wait for it or cancel it";
    actor.check_matter(matter)?;
    let closing = super::writer::closing_in(actor, matter);
    let turns = &mut actor
        .matters
        .get_mut(&matter)
        .ok_or_else(|| lost("a matter"))?
        .turns;
    let message = match turns.holder {
        Some(Holder::Restore) => "a restore is running in this matter; wait for it",
        Some(Holder::Relocate) => "the matter's folder is being located; wait for it",
        // An undo is worded as a turn, as it was when one writer ran at a time.
        Some(Holder::Thread(_)) => TURN_RUNNING,
        // Chats brought over write in the matter: a restore waits for them.
        None if turns.importing.is_some() => {
            "chats are being brought over into this matter; wait for it"
        }
        // A turn whose end is not durable yet is still running, for a restore.
        None if !turns.running.is_empty() || closing => TURN_RUNNING,
        None if turns.queue.is_empty() => {
            turns.holder = Some(Holder::Restore);
            return Ok(());
        }
        None => "turns are waiting in this matter; wait for them or cancel them",
    };
    Err(Error::refused(ErrorCode::MatterTurnRunning, message))
}

/// The job of `ask`, with two checkpoint ids minted now: each of a restore's two jobs has its
/// own, so the restore's outside-edits checkpoint is new only for what changed after the first.
fn job(actor: &mut Actor, ask: &RestoreAsk) -> Result<RestoreJob, Error> {
    let now = actor.now().wall;
    Ok(RestoreJob {
        from: ask.from,
        scope: ask.scope.clone(),
        outside_edits: actor.ids.mint(now)?,
        checkpoint: actor.ids.mint(now)?,
        at: now,
        undoes: ask.undoes,
        unchanged: ask.unchanged.clone(),
    })
}

/// Sends the restore to the matter's thread, once its first job's checkpoint is logged.
fn send_restore(actor: &mut Actor, ask: RestoreAsk) -> Result<(), Error> {
    let job = job(actor, &ask)?;
    let matter = ask.matter;
    actor
        .matter_worker(matter)?
        .send(MatterJob::Restore(job), MatterTag::Restore(Box::new(ask)))?;
    actor.work.matter_jobs += 1;
    Ok(())
}

/// Lets the writer go and answers the command with `error`.
fn give_up(actor: &mut Actor, matter: MatterId, ctx: CommandCtx, error: Error) {
    tracing::warn!(%matter, error = %Cause(&error), "a restore or a revisions decision failed");
    end::pass_writer(actor, matter);
    actor.finish_command(ctx.id, Err(error));
}

/// The commit that logs a restore R8 has done, kept until it is durable so it can be sent once
/// more: R8 has already written the files.
#[derive(Debug)]
pub(crate) struct RestoreLog {
    ctx: CommandCtx,
    /// The outside-edits checkpoint and its event, the restore checkpoint, `VersionRestored`.
    events: Vec<MatterEvent>,
    /// The files R8 wrote and removed, for the next prompt's note; `None` for a revisions
    /// decision.
    note: Option<RestoreNote>,
    /// The conversation whose stream records the restore, with its `VersionRestored`.
    thread: Option<(ThreadId, VersionRestored)>,
    outcome: CommandOutcome,
    /// The feature the usage counts note once it is logged; `None` for a revisions decision.
    feature: Option<Feature>,
    /// That commit failed; the unblock sends it again.
    failed: bool,
    /// The one retry was sent.
    retried: bool,
}

/// R8 answered.
pub(crate) fn on_restored(actor: &mut Actor, ask: &RestoreAsk, result: Result<RestoreDone, Error>) {
    let (ctx, matter) = (ask.ctx, ask.matter);
    if let Ok(done) = &result {
        let restored = &done.restored;
        // Counted as an undo counts: every file written, deleted or refused.
        let of = restored.written.len() + restored.removed.len() + restored.refused.len();
        answer_refused(actor, ctx, &restored.refused, of, "a restore");
    }
    match result.and_then(|done| restore_log(actor, ask, done)) {
        Ok(log) => {
            send_log(actor, matter, log);
            wrote(actor, matter);
        }
        Err(error) => give_up(actor, matter, ctx, error),
    }
}

/// The host wrote files of `matter` itself (a restore, an undo, a Word decision or comment
/// write): the window is told the papers changed, on every OS, so an open preview reads the
/// file as it now is without waiting for a folder watch (Windows has none, 0055).
pub(super) fn wrote(actor: &mut Actor, matter: MatterId) {
    crate::actor::app::publish(
        actor,
        &clauseo_protocol::HostEvent::PapersChanged { matter },
    );
}

/// A restore or an undo done but for the files the folder `refused` (of the `of` it wrote or
/// meant to): everything is logged as for one with none, and once that commit is durable the
/// command is answered `matter.file_refused` instead of its outcome, so the lawyer is told
/// (`commands::finish_command`). Its receipt keeps the outcome: the same command sent again is
/// answered with it, the restore being done. Counts only in the log, never a path.
pub(super) fn answer_refused(
    actor: &mut Actor,
    ctx: CommandCtx,
    refused: &[(MatterPath, RefusedBecause)],
    of: usize,
    what: &'static str,
) {
    if refused.is_empty() {
        return;
    }
    let error = crate::error::files_refused(refused, of);
    tracing::warn!(refused = refused.len(), of, error = %Cause(&error), what, "files refused");
    if let Some(pending) = actor.commands.get_mut(&ctx.id) {
        pending.refused = Some(error);
    }
}

/// The events of the commit logging `restored`: the outside-edits checkpoint and its event when
/// R8 made one; when R8 wrote files, `CheckpointRecorded { Restore }` and `VersionRestored`.
/// A restore with nothing to write (R8's `Reused`) logs only the outside edits and answers
/// `VersionRestored` with the reused id, as `UndoStep` answers `StepUndone` with the
/// checkpoint it reused: the outcome alone does not tell a restore that wrote nothing from
/// one that did; the absence of the `VersionRestored` event does. A reused id the matter's log
/// does not hold (its commit never landed: a crash, or a log commit that failed twice) is
/// recorded first, with its row, so the outcome never names an unrecorded checkpoint.
fn restore_log(actor: &Actor, ask: &RestoreAsk, done: RestoreDone) -> Result<RestoreLog, Error> {
    let RestoreDone { restored, reused } = done;
    let Restored {
        outside_edits,
        checkpoint,
        written,
        removed,
        deleted,
        ..
    } = restored;
    let mut events = undo::outside_edits_events(outside_edits)?;
    let id = checkpoint.outcome.id();
    // The log names the files for the agent's note too, so a restart does not lose it.
    let (written, removed, more) = crate::undo_note::capped(written, removed);
    // the files of those removed that went for good, the trash unable to take them: the done
    // line says so, and never that they went to the trash
    let mut deleted = deleted;
    deleted.retain(|path| removed.contains(path));
    let mut created = None;
    if events.is_empty()
        && let CheckpointOutcome::Reused(id) = checkpoint.outcome
        && !known::recorded(actor, ask.matter, id)
    {
        if let Some(entry) = reused {
            let recorded = CheckpointRecorded::new(id, entry.kind, entry.thread, entry.turn)
                .map_err(|error| Error::Internal(error.to_string()))?;
            events.push(MatterEvent::checkpoint(recorded, checkpoint.commit.clone()));
        } else {
            tracing::error!(%id, "R8 reused a checkpoint its timeline does not hold");
        }
    }
    let mut thread = None;
    if let CheckpointOutcome::Created(id) = checkpoint.outcome {
        let recorded = CheckpointRecorded::new(id, CheckpointKind::Restore, None, None)
            .map_err(|error| Error::Internal(error.to_string()))?;
        events.push(MatterEvent::checkpoint(recorded, checkpoint.commit));
        let restored = VersionRestored {
            from: ask.from,
            checkpoint: id,
            scope: ask.scope.clone().into(),
            undoes: ask.undoes,
            written: written.clone(),
            removed: removed.clone(),
            deleted,
            more: (more > 0).then_some(more),
        };
        created = Some(id);
        thread = ask.thread.map(|thread| (thread, restored.clone()));
        events.push(MatterEvent::plain(restored));
    }
    // The agent hears of the files written and of those removed, as of now.
    let note = RestoreNote {
        back: written,
        removed,
        more,
        checkpoint: created,
        at: actor.now().wall,
    };
    Ok(RestoreLog {
        ctx: ask.ctx,
        events,
        note: Some(note),
        thread,
        outcome: CommandOutcome::VersionRestored { checkpoint: id },
        feature: Some(Feature::Restore),
        failed: false,
        retried: false,
    })
}

/// One commit of the matter's stream: the events, their checkpoint rows and the receipt. The
/// first send answers the command; the retry carries the receipt again, so the same command
/// sent again finds the stored outcome.
fn log_commit(actor: &mut Actor, matter: MatterId, log: &RestoreLog) -> Result<(), Error> {
    let ctx = log.ctx;
    let now = actor.now().wall;
    let mut draft = Draft::new();
    for event in &log.events {
        actor.pipeline.push_matter(
            &mut draft,
            matter,
            event.clone(),
            Some(ctx.id),
            now,
            &mut actor.ids,
        )?;
    }
    // The conversation's line is best-effort: the files are already restored, so a conversation
    // stream blocked by an earlier store failure never keeps the matter's stream from recording
    // it. The writer is held, so no turn text of the conversation waits to be flushed first.
    match &log.thread {
        Some((thread, _)) if super::failure::blocked(actor, *thread) => {
            tracing::info!(%matter, %thread, "the conversation does not record the restore");
        }
        Some((thread, restored)) => {
            actor.pipeline.push(
                &mut draft,
                StreamId::Thread(*thread),
                DomainEvent::from(restored.clone()),
                Some(ctx.id),
                now,
                &mut actor.ids,
            )?;
        }
        None => {}
    }
    let stream = StreamId::Matter(matter);
    draft.receipt(ctx.receipt(Some(stream), log.outcome, now));
    let tag = if log.retried {
        Tag::Restore(matter)
    } else {
        Tag::Command {
            id: ctx.id,
            outcome: log.outcome,
            after: AfterCommand::Restore(matter),
        }
    };
    actor.send_commit(draft, tag).map(|_ticket| ())
}

/// Sends the commit logging the restore and keeps it on the matter until it returns. The command
/// is answered with the restore's outcome whether or not that commit lands: the files are
/// written either way, and a failed commit is sent once more.
fn send_log(actor: &mut Actor, matter: MatterId, log: RestoreLog) {
    let sent = log_commit(actor, matter, &log);
    let ctx = log.ctx;
    let Some(entry) = actor.matters.get_mut(&matter) else {
        actor.finish_command(ctx.id, Err(lost("a matter")));
        return;
    };
    entry.turns.restore = Some(Box::new(log));
    if let Err(error) = sent {
        tracing::warn!(%matter, error = %Cause(&error), "a restore was not logged");
        // The files are written: the command answers what was done, never a failure.
        if let Some(log) = actor
            .matters
            .get(&matter)
            .and_then(|entry| entry.turns.restore.as_ref())
        {
            let outcome = log.outcome;
            actor.finish_command(ctx.id, Ok(outcome));
        }
        on_failed(actor, matter);
        if actor.pipeline.blocked(StreamId::Matter(matter)).is_none() {
            retry(actor, matter);
        }
    }
}

/// The commit logging the restore returned: durable, the threads of the matter note the files
/// written or removed and the writer passes on; failed, the unblock sends it once more.
pub(crate) fn committed(actor: &mut Actor, matter: MatterId, durable: bool) {
    if !durable {
        on_failed(actor, matter);
        return;
    }
    let Some(log) = actor
        .matters
        .get_mut(&matter)
        .and_then(|entry| entry.turns.restore.take())
    else {
        return;
    };
    if let Some(feature) = log.feature {
        counting::feature_used(actor, feature);
    }
    note_restored(actor, matter, log.note.as_ref());
    end::pass_writer(actor, matter);
}

/// Adds the restore to the next prompt's note of every thread of `matter`, after what the note
/// holds. Its `VersionRestored` lists the files too, so after a restart the note reads them
/// from the matter's log (`undo_note::inputs`); a restore logged before that list was added is
/// not told after a restart. A restore whose commit failed is told from here. No turn can start
/// between the restore and this call (the restore holds the writer), so the note follows the
/// matter's timeline.
fn note_restored(actor: &mut Actor, matter: MatterId, note: Option<&RestoreNote>) {
    let Some(note) = note.filter(|note| !note.back.is_empty() || !note.removed.is_empty()) else {
        return;
    };
    for entry in actor.threads.values_mut() {
        if entry.row.matter == matter {
            entry.turn.note.add_restore(note);
        }
    }
}

/// The commit logging the restore failed: the unblock sends it once more; a retry that fails
/// too lets the writer go, with the restore done on disk and not in the log.
fn on_failed(actor: &mut Actor, matter: MatterId) {
    let Some(log) = actor
        .matters
        .get_mut(&matter)
        .and_then(|entry| entry.turns.restore.as_mut())
    else {
        return;
    };
    if !log.retried {
        log.failed = true;
        return;
    }
    tracing::warn!(%matter, "a restore failed to log twice; its files are written on disk");
    let dropped = actor
        .matters
        .get_mut(&matter)
        .and_then(|entry| entry.turns.restore.take());
    // The files are restored on disk whether or not the log says so: the agent is told.
    if let Some(log) = dropped {
        note_restored(actor, matter, log.note.as_ref());
    }
    end::pass_writer(actor, matter);
}

/// The matter's stream drained after a failure: send a failed restore commit once more.
pub(super) fn retry(actor: &mut Actor, matter: MatterId) {
    let Some(mut log) = actor.matters.get_mut(&matter).and_then(|entry| {
        entry
            .turns
            .restore
            .take_if(|log| log.failed && !log.retried)
    }) else {
        return;
    };
    log.retried = true;
    let sent = log_commit(actor, matter, &log);
    if let Some(entry) = actor.matters.get_mut(&matter) {
        entry.turns.restore = Some(log);
    }
    if let Err(error) = sent {
        tracing::warn!(%matter, error = %Cause(&error), "a restore was not logged");
        on_failed(actor, matter);
    }
}
