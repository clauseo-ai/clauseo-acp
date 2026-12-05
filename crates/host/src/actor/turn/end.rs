//! The end of a turn: the prompt's answer, steps 6 to 8 (the held text and the expiries, the
//! after-turn checkpoint and the commit that ends the turn, the turn leaving its matter), and a
//! host bug that ends a turn early. Store failures are in `failure.rs`.
//!
//! A turn that stops at the limit tells `limits` (`TurnEnded { read_now: true }`). With no reset
//! time and an agent the model reads, its `TurnStoppedAtLimit` is left out of the end commit and
//! logged after the read (`limits::stop_later`); an agent id with no kind gets no read, so its
//! stop rides in the end commit as before.
//!
//! A turn the model refused as too long to read (`PromptEnd::too_long`, or a prompt error for
//! which `clauseo_acp::Error::prompt_too_long` holds) ends `TooLong`: no `TurnFailed`, the
//! answer so far kept, the queue held, and no limits read for either agent.
//!
//! The Codex fallback: a Codex prompt that fails with a JSON-RPC error may be codex-acp's form
//! of the limit, which Clauseo never parses from prose. Step 6 runs as for any failure, then
//! asks for one Codex read; step 7's commit waits until that read is done, or 10 s on the host
//! clock (`limits::CODEX_READ_WAIT`; the read may wait behind a question of another Codex
//! thread or a read in flight), then ends the turn `AtLimit` with its `TurnStoppedAtLimit`
//! when `Limits::at_limit` answers, else `TurnFailed` as before. The turn stays `Ending`
//! meanwhile, so a cancel, an agent's exit (its detach joins the end) or a commit failure
//! changes nothing but what that commit holds, and shutdown decides at once.

use clauseo_matters::{CheckpointOutcome, TurnMeta};
use clauseo_protocol::{
    AgentKind, CheckpointKind, CheckpointRecorded, ErrorCode, ExpiryReason, FileChange,
    FilesChanged, MatterId, StopReason, StreamId, ThreadId, TurnId,
};
use futures::future::AbortHandle;

use super::super::input::MatterTag;
use super::super::{Actor, counting, limits};
use super::agents;
use super::close::{Expiries, TurnClose};
use super::out::Out;
use super::{
    End, Holder, JobKind, LimitMark, Then, TimerKind, TurnJob, TurnPhase, TurnTimer, asks, cancel,
    current, failure, host_stopping, known, matter_of, offline, queue, sign_in, state, steps,
    together, updates,
};
use crate::error::Error;
use crate::log_file::Cause;
use crate::matter_worker::{MatterJob, TurnCheckpoint};
use crate::pipeline::MatterEvent;

/// A Codex turn whose end waits for a limits read (the module doc's Codex fallback).
#[derive(Debug, Default)]
pub(super) struct LimitRead {
    /// The read is done, or the wait is over: the end goes on.
    done: bool,
    /// The 10 s bound, once armed.
    timer: Option<AbortHandle>,
    /// The after-turn checkpoint's answer, held until the read is done.
    held: Option<Result<TurnCheckpoint, Error>>,
}

#[cfg(test)]
impl LimitRead {
    /// Whether it holds the after-turn checkpoint's answer.
    pub(super) const fn holds_checkpoint(&self) -> bool {
        self.held.is_some()
    }
}

/// The prompt returned: step 6.
pub(super) fn on_prompt_done(
    actor: &mut Actor,
    thread: ThreadId,
    turn: TurnId,
    result: Result<clauseo_acp::PromptEnd, clauseo_acp::Error>,
) {
    let prompting = current(actor, thread)
        .is_some_and(|current| current.turn == turn && current.phase == TurnPhase::Prompting);
    if !prompting {
        return;
    }
    // Held updates of the turn go first, while it is still live.
    updates::flush_rate(actor, thread);
    // A turn whose commit already failed ends `Failed` whatever the read says.
    let store_failed = current(actor, thread).is_some_and(|current| current.store_failed.is_some());
    // A prompt refused as too long ends `TooLong`, never `Failed`, and is never read as a limit.
    let too_long = matches!(&result, Err(error) if error.prompt_too_long());
    // A too-long `sessionFailure`, on the answer or an update before it, ends the turn `TooLong`
    // when it fits the agent (`too_long_stops`).
    let said = match &result {
        Ok(answer) => answer.too_long,
        Err(_) => None,
    }
    .or_else(|| current(actor, thread).and_then(|current| current.too_long));
    let said_too_long = said.is_some_and(|kind| too_long_stops(actor, thread, kind));
    // Offline skips the limits read: it needs the network too. `TooLong` wins over offline.
    let ends_too_long = too_long || (result.is_ok() && said_too_long);
    let (went_offline, lost) = offline::prompt_ended(actor, thread, &result, ends_too_long);
    let gave_up = lost.or_else(|| updates::gave_up::failed(thread, &result, ends_too_long));
    let fallback = matches!(result, Err(clauseo_acp::Error::Rpc { .. }))
        && !too_long
        && went_offline.is_none()
        && !host_stopping(actor)
        && !store_failed
        && limits::reads_for(actor, thread) == Some(AgentKind::Codex);
    let Some(current) = current(actor, thread) else {
        return;
    };
    current.prompt_call = None;
    let end = match result {
        Ok(_) | Err(_) if current.cancelled => End::cancelled(None),
        Ok(_) if let Some((code, detail)) = gave_up => End::failed(code, detail, None),
        Ok(answer) => {
            if current.limit.is_none() {
                current.limit = answer.limit.as_ref().and_then(asks::limit_mark);
            }
            // The agent cancelled the turn on a refusal (the lawyer's, or the host's data-folder
            // one), not on a Stop.
            let stop = match current.refused {
                Some(refused) if answer.stop == StopReason::Cancelled => refused,
                // The model refused the turn as too long to read (an AIR `sessionFailure` on
                // its `end_turn`): a stop of its own, the answer so far kept.
                _ if said_too_long => StopReason::TooLong,
                _ => answer.stop,
            };
            End {
                stop,
                failure: None,
                expiry: ExpiryReason::TurnEnded,
                detach: None,
            }
        }
        Err(_) if too_long => End {
            stop: StopReason::TooLong,
            failure: None,
            expiry: ExpiryReason::TurnEnded,
            detach: None,
        },
        Err(error) => {
            if fallback {
                current.limit_read = Some(LimitRead::default());
            }
            let (code, text) = offline::failed_with(actor, went_offline, &error);
            End::failed(code, Some(text), None)
        }
    };
    end_turn(actor, thread, end);
}

/// Whether a too-long `sessionFailure` of `kind` ends `thread`'s turn `TooLong`: Claude Code's
/// "Prompt is too long" from any agent; `context_exhausted` only from codex-acp, since Claude's
/// adapter sends that shape for its configured turn or output limit, which shortening a question
/// does not fix. Any other is logged by its kind alone, no text.
fn too_long_stops(actor: &Actor, thread: ThreadId, kind: clauseo_acp::TooLong) -> bool {
    let codex = actor
        .threads
        .get(&thread)
        .is_some_and(|entry| AgentKind::of(&entry.row.agent) == Some(AgentKind::Codex));
    let stops = match kind {
        clauseo_acp::TooLong::PromptTooLong => true,
        clauseo_acp::TooLong::ContextExhausted => codex,
    };
    if !stops {
        tracing::warn!(%thread, ?kind, "a session failure that is not too long for this agent");
    }
    stops
}

/// A Codex prompt's `.codex` re-check refused it, so nothing reached the agent: the agent is
/// stopped (its app-server would load the folder's settings on any restart) and the turn ends
/// failed with the refusal's code.
pub(super) fn on_prompt_refused(actor: &mut Actor, thread: ThreadId, turn: TurnId, error: &Error) {
    let prompting = current(actor, thread)
        .is_some_and(|current| current.turn == turn && current.phase == TurnPhase::Prompting);
    if !prompting {
        return;
    }
    tracing::warn!(
        %thread,
        error = %Cause(error),
        "a Codex prompt was refused before it was sent"
    );
    if let Some(current) = current(actor, thread) {
        current.prompt_call = None;
    }
    let cancelled = current(actor, thread).is_some_and(|current| current.cancelled);
    let end = if cancelled {
        End::cancelled(None)
    } else {
        End::failed(error.code(), Some(error.to_string()), None)
    };
    end_turn(actor, thread, end);
    agents::stop(actor, thread);
}

/// Steps 6 and 7: the held text and the expiries in one commit, then the after-turn
/// checkpoint, whose answer logs the end.
pub(super) fn end_turn(actor: &mut Actor, thread: ThreadId, mut end: End) {
    super::own_turn::turn_ending(actor, thread, end.stop);
    // Claude's suspected connection line goes back into the answer unless the turn ends
    // offline: a cancel (one the agent never answered too) or any other end.
    offline::turn_ending(actor, thread, end.failure.as_ref().map(|(code, _)| *code));
    cancel::sweep_leftovers(actor, thread, end.stop);
    let Some(current) = current(actor, thread) else {
        return;
    };
    if current.phase == TurnPhase::Ending {
        return;
    }
    current.phase = TurnPhase::Ending;
    let answered = current.first_words.is_some();
    if let Some(call) = current.prompt_call.take() {
        call.abort();
    }
    if answered {
        let now = actor.now().mono;
        super::state::answered_end(actor, thread, now);
    }
    // Case-law calls from now on count against the between-turns bucket (R24).
    super::launch_checks::relay::turn_ended(actor, thread);
    let Some(current) = super::current(actor, thread) else {
        return;
    };
    if let Some(timer) = current.cancel_timer.take() {
        timer.abort();
    }
    if let Some((code, detail)) = current.failure.take()
        && end.failure.is_none()
    {
        end.stop = StopReason::Failed;
        end.failure = Some((code, detail));
    }
    end.store_failed(current.store_failed);
    if end.detach.is_none() {
        end.detach = current.detach.take();
    }
    let (turn, before) = (current.turn, current.checkpoint_before);
    let hint =
        std::mem::take(&mut current.case_law_hint) == crate::connectors::hint::TurnLooks::CaseLaw;
    let expiry = end.expiry;
    let cancelled = end.stop == StopReason::Cancelled;
    let shared = std::mem::take(&mut current.tool_paths);
    let paths = shared.snapshot();
    // A turn running beside it reads them until it leaves the matter (`together.rs`).
    current.overlap.ending = Some(shared);
    current.end = Some(end);
    if cancelled {
        updates::compaction::turn_cancelled(actor, thread);
    }
    let expired = (|| -> Result<(), Error> {
        let mut out = Out::new(actor, thread, None)?;
        Expiries::Pending(expiry).push_into(actor, &mut out)?;
        out.send(actor, Then::Nothing)
    })();
    if let Err(error) = expired {
        tracing::warn!(%thread, error = %Cause(&error), "a turn's expiries were not logged");
    }
    if let Some(state) = state(actor, thread) {
        // The relay's case-law results no call of this turn took (`sources/case_law.rs`).
        state.sources.case_law.turn_ended();
    }
    if let Some(agent) = state(actor, thread).and_then(|state| state.agent.as_deref_mut()) {
        agent.permissions.clear();
        agent.elicitations.clear();
        agent.url_elicitations.clear();
    }
    if hint && let Some(matter) = actor.threads.get(&thread).map(|entry| entry.row.matter) {
        super::super::connectors::hint::turn_ended(actor, matter, thread, turn);
    }
    limits::asking_changed(actor);
    let reads = state(actor, thread)
        .and_then(|state| state.current.as_deref())
        .is_some_and(|current| current.limit_read.is_some());
    if reads {
        // Once, after the turn's own questions are gone, so none of them holds the read back.
        limits::turn_ended(actor, AgentKind::Codex, true);
        let timer = TurnTimer {
            thread,
            kind: TimerKind::LimitRead(turn),
        };
        let timer = actor.arm_timer(limits::CODEX_READ_WAIT, timer);
        let waiting = state(actor, thread)
            .and_then(|state| state.current.as_deref_mut())
            .and_then(|current| current.limit_read.as_mut());
        match waiting {
            Some(read) => read.timer = Some(timer),
            None => timer.abort(),
        }
    }
    let sent = (|| -> Result<(), Error> {
        let matter = matter_of(actor, thread)?;
        let now = actor.now().wall;
        let meta = TurnMeta {
            checkpoint: actor.ids.mint(now)?,
            thread,
            turn,
            at: now,
        };
        let job = TurnJob {
            thread,
            kind: JobKind::After(turn),
        };
        let after = MatterJob::AfterTurn {
            meta,
            tool_paths: paths,
            before,
            overlap: together::overlap_of(actor, matter, thread),
        };
        actor
            .matter_worker(matter)?
            .send(after, MatterTag::Turn(job))?;
        actor.work.matter_jobs += 1;
        together::after_sent(actor, matter, thread);
        Ok(())
    })();
    if let Err(error) = sent {
        on_after_turn(actor, thread, turn, Err(error));
    }
}

/// The after-turn checkpoint answered: step 7's commit, then step 8 (the snapshot is taken when
/// `TurnEnded` folds; the turn leaves its matter now).
pub(super) fn on_after_turn(
    actor: &mut Actor,
    thread: ThreadId,
    turn: TurnId,
    result: Result<TurnCheckpoint, Error>,
) {
    let Some(current) = current(actor, thread)
        .filter(|current| current.turn == turn && current.phase == TurnPhase::Ending)
    else {
        return;
    };
    if let Some(read) = current.limit_read.as_mut().filter(|read| !read.done) {
        read.held = Some(result);
        return;
    }
    // The end commits now, whichever way it came here (the checkpoint's answer, a limits read
    // that held it, a job never sent): it may log outside edits on another answer's checkpoint,
    // merged with those already logged there, or record an id R8 reused, so the matter's log is
    // read first when it needs to be, decided here and nowhere else. Nothing else runs between
    // the decision and the commit unless the log is loading, and then it is read.
    let edits = together::logs_edits(actor, thread, &result);
    known::when_loaded(actor, thread, result, edits, move |actor, result| {
        commit_end(actor, thread, turn, result);
    });
}

/// Step 7's commit and step 8, once the matter's log is read when [`on_after_turn`] needs it.
fn commit_end(
    actor: &mut Actor,
    thread: ThreadId,
    turn: TurnId,
    result: Result<TurnCheckpoint, Error>,
) {
    let Some(current) = current(actor, thread)
        .filter(|current| current.turn == turn && current.phase == TurnPhase::Ending)
    else {
        return;
    };
    let fallback = current.limit_read.take().is_some();
    let mut end = current
        .end
        .take()
        .unwrap_or_else(|| End::failed(ErrorCode::Internal, None, None));
    // A commit of steps 6 and 7 may have failed after `end_turn` ran.
    let store_failed = current.store_failed;
    end.store_failed(store_failed);
    let mut limit = current.limit.take();
    if fallback && store_failed.is_none() {
        // The read decides: at the limit, the prompt's failure was the limit.
        if let Some(hit) = limits::at_limit(actor, AgentKind::Codex) {
            end.stop = StopReason::EndTurn;
            end.failure = None;
            limit = Some(LimitMark {
                window: hit.window,
                resets_at: hit.resets_at,
                reason: hit.reason,
            });
        }
    }
    // A turn stopped at its limit stays `AtLimit` when only its checkpoint fails.
    let stop = match (&limit, end.stop, &end.failure) {
        (Some(_), StopReason::EndTurn, None) => StopReason::AtLimit,
        (_, stop, _) => stop,
    };
    let mut close = TurnClose::new(turn, stop);
    // Expiries step 6 could not log (its commit failed, the stream rolled back).
    close.expiries = Expiries::Pending(end.expiry);
    close.failure = end.failure;
    close.limit = limit;
    close.detach = end.detach;
    close.complete_tools = super::skipped::to_complete(actor, thread, &close);
    if !fallback {
        // The fallback asked for its read before this commit, and asks nothing after it.
        tell_limits(actor, thread, &mut close);
    }
    let logged = matter_of(actor, thread).and_then(|matter| {
        match result {
            Ok(mut done) => {
                let left_out = std::mem::take(&mut done.checkpoint.left_out);
                if let Err(error) = after_events(actor, &mut close, matter, thread, done) {
                    // No card: its papers other checkpoints took stay logged, as below.
                    together::log_absorbed(actor, matter, thread, &mut close);
                    return Err(error);
                }
                // Its card: the turns beside it keep what it credits (`together.rs`).
                together::carded(actor, (matter, thread), &mut close, left_out);
            }
            Err(error) => {
                close
                    .failure
                    .get_or_insert((error.code(), Some(error.to_string())));
                // Its papers other checkpoints took stay logged (`together.rs`).
                together::log_absorbed(actor, matter, thread, &mut close);
            }
        }
        close.send(actor, thread, Then::Closing(turn))
    });
    failure::closing_sent(actor, thread, &close, logged);
    finish(actor, thread);
}

/// `TurnEnded` for `limits`, with `read_now` for a stop at the limit. A stop with no reset time
/// whose agent the model reads leaves its `TurnStoppedAtLimit` to that read.
fn tell_limits(actor: &mut Actor, thread: ThreadId, close: &mut TurnClose) {
    if close.stop != StopReason::AtLimit {
        limits::turn_ended_in(actor, thread, false);
        return;
    }
    let later = close
        .limit
        .as_ref()
        .filter(|limit| limit.resets_at.is_none())
        .map(|limit| limit.reason)
        .zip(limits::reads_for(actor, thread));
    match later {
        Some((reason, agent)) => {
            close.limit = None;
            limits::stop_later(actor, agent, thread, close.turn, reason);
        }
        None => limits::turn_ended_in(actor, thread, true),
    }
}

/// A limits read of `agent` is done: each Codex turn waiting on one goes on to its end.
pub(crate) fn limits_read(actor: &mut Actor, agent: AgentKind) {
    if agent == AgentKind::Codex {
        stop_waiting_for_reads(actor);
    }
}

/// The 10 s wait for `turn`'s limits read is over.
pub(super) fn on_limit_read_timer(actor: &mut Actor, thread: ThreadId, turn: TurnId) {
    read_over(actor, thread, Some(turn));
}

/// Every turn waiting for a limits read goes on: a Codex read is done, or the host shuts down.
pub(super) fn stop_waiting_for_reads(actor: &mut Actor) {
    let waiting: Vec<ThreadId> = actor
        .threads
        .iter()
        .filter(|(_, entry)| {
            let current = entry.turn.current.as_deref();
            current.is_some_and(|current| current.limit_read.is_some())
        })
        .map(|(thread, _)| *thread)
        .collect();
    for thread in waiting {
        read_over(actor, thread, None);
    }
}

/// The wait of `thread`'s turn (of `turn`, when given) for its limits read is over: the end
/// goes on now if the after-turn checkpoint has answered, else when it does.
fn read_over(actor: &mut Actor, thread: ThreadId, turn: Option<TurnId>) {
    let Some(current) =
        current(actor, thread).filter(|current| turn.is_none_or(|turn| turn == current.turn))
    else {
        return;
    };
    let turn = current.turn;
    let Some(read) = current.limit_read.as_mut().filter(|read| !read.done) else {
        return;
    };
    read.done = true;
    if let Some(timer) = read.timer.take() {
        timer.abort();
    }
    if let Some(result) = read.held.take() {
        on_after_turn(actor, thread, turn, result);
    }
}

/// The after-turn checkpoint's part of a close: matter `CheckpointRecorded { AfterTurn }` when
/// R8 created it, `FilesChanged` when anything changed or was skipped, and `checkpoint_after`.
/// A reused id the matter's log does not hold is recorded first, with the changes the lost
/// commit held (the turn's before-turn checkpoint to that id); no tool-call paths are known
/// for them, so each is flagged as possibly holding the lawyer's edits. The start-up repair's
/// own checkpoint logs those changes even when the id is already recorded.
pub(super) fn after_events(
    actor: &Actor,
    close: &mut TurnClose,
    matter: MatterId,
    thread: ThreadId,
    done: TurnCheckpoint,
) -> Result<(), Error> {
    let turn = close.turn;
    let unrecorded = known::unrecorded(actor, matter, &done)?;
    let TurnCheckpoint { checkpoint, reused } = done;
    let mut files = checkpoint.changes;
    let beside = checkpoint.beside;
    let id = checkpoint.outcome.id();
    if let CheckpointOutcome::Created(id) = checkpoint.outcome {
        let recorded =
            CheckpointRecorded::new(id, CheckpointKind::AfterTurn, Some(thread), Some(turn))
                .map_err(|error| Error::Internal(error.to_string()))?;
        close.push_matter(matter, MatterEvent::checkpoint(recorded, checkpoint.commit));
    }
    let own = reused.as_ref().is_some_and(|reused| reused.own);
    let lost = unrecorded.is_some() || own;
    if let Some(recorded) = unrecorded {
        close.push_matter(matter, recorded);
    }
    if lost {
        let changes = reused.map(|reused| reused.changes).unwrap_or_default();
        files.extend(changes.into_iter().map(FileChange::with_lawyer_edits));
    }
    // A card with no files still names the papers left off it as other answers' for an undo.
    if !files.is_empty() || !checkpoint.skipped.is_empty() || !beside.is_empty() {
        close.files = Some(FilesChanged {
            turn,
            files,
            skipped: checkpoint.skipped,
            beside,
        });
    }
    close.checkpoint_after = Some(id);
    Ok(())
}

/// The turn is over: it leaves its matter's running turns, each of which that ran beside it
/// keeps the papers its card credits (`together.rs`); during shutdown the agent stops now. Every
/// turn ends here, whatever its stop, so the usage counts' `answer_ended` is counted here once,
/// from the close `failure::closing_sent` just kept.
pub(super) fn finish(actor: &mut Actor, thread: ThreadId) {
    // A switch that did not finish ends with the turn (`switch.rs`).
    let held = super::switch::ends(actor, thread);
    let now = actor.now().mono;
    let mut requeue = None;
    let matter = matter_of(actor, thread).ok();
    if let Some(matter) = matter {
        together::ended(actor, matter, thread);
    }
    let ended = state(actor, thread).and_then(|state| {
        let mut current = state.current.take()?;
        together::log_overlap(thread, &current.overlap);
        let stopped = state.stopped_for_sign_in.take();
        let config = super::prompt_picks::finished(&mut state.prompt_picks, current.turn);
        let close = &state.closing.as_ref()?.close;
        // A turn ended with no close of its own (a host bug lost its matter) is not counted.
        if close.turn != current.turn {
            return None;
        }
        requeue = sign_in::requeue_of(&mut current, (stopped, config), close);
        Some(counting::Ended {
            started: current.started,
            first_words: current.first_words,
            now,
            stop: close.stop,
            failure: close.failure.as_ref().map(|(code, _)| *code),
        })
    });
    if let Some(ended) = ended {
        counting::answer_ended(actor, thread, &ended);
    }
    if let Some(requeue) = requeue {
        queue::keep_for_sign_in(actor, thread, requeue);
    }
    if let Some(matter) = matter {
        release_writer(actor, matter, thread);
        super::super::papers::follow::on_turn_ended(actor, matter);
    }
    super::switch::release(actor, thread, held);
    if host_stopping(actor) {
        agents::stop(actor, thread);
    }
    actor.release(StreamId::Thread(thread));
}

/// `thread`'s turn leaves `matter`'s running turns (or its place in the queue). The other
/// turns run on; nothing waits for a turn.
pub(super) fn release_writer(actor: &mut Actor, matter: MatterId, thread: ThreadId) {
    let Some(entry) = actor.matters.get_mut(&matter) else {
        return;
    };
    let turns = &mut entry.turns;
    turns.queue.retain(|queued| *queued != thread);
    if turns.running.remove(&thread) {
        actor.release(StreamId::Matter(matter));
    }
}

/// `thread`'s undo lets go of `matter` (`pass_writer`); nothing when the undo does not hold it.
pub(super) fn release_undo(actor: &mut Actor, matter: MatterId, thread: ThreadId) {
    let held = actor
        .matters
        .get(&matter)
        .is_some_and(|entry| entry.turns.holder == Some(Holder::Thread(thread)));
    if held {
        pass_writer(actor, matter);
    }
}

/// The undo, restore or relocate holding `matter` has let go: every turn waiting for it starts
/// now, together, or none does during shutdown. A file action it held is over (`last_exit.rs`).
pub(super) fn pass_writer(actor: &mut Actor, matter: MatterId) {
    super::super::last_exit::finished(actor, matter);
    let shutting = host_stopping(actor);
    let Some(entry) = actor.matters.get_mut(&matter) else {
        return;
    };
    entry.turns.holder = None;
    if !shutting {
        let queued = std::mem::take(&mut entry.turns.queue);
        for next in queued {
            let waiting = current(actor, next)
                .filter(|current| current.phase == TurnPhase::Queued)
                .map(|current| current.turn);
            if let Some(turn) = waiting {
                together::join(actor, matter, next);
                steps::before_turn(actor, next, turn);
            }
        }
    }
    actor.release(StreamId::Matter(matter));
}

/// A host-side failure of the live turn (a refused text delta): the turn ends `Failed` with
/// it, once the commit being built is sent ([`check_abort`]).
pub(super) fn mark_failed(actor: &mut Actor, thread: ThreadId, error: &Error) {
    if let Some(current) = current(actor, thread) {
        current
            .failure
            .get_or_insert_with(|| (error.code(), Some(error.to_string())));
        current.abort = true;
    }
}

/// Stops the live turn's prompt through the Cancel path when a failure asked for it.
pub(super) fn check_abort(actor: &mut Actor, thread: ThreadId) {
    let Some(current) = current(actor, thread).filter(|current| current.abort) else {
        return;
    };
    current.abort = false;
    if current.live() {
        cancel::cancel_running(actor, thread, None, cancel::why::FAILURE);
    }
}
