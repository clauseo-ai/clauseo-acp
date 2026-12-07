//! The turn path: prompts and their turns, the agents that run them, each matter's running turns
//! and what holds a matter alone, cancel, the commands that answer an agent, undo, start-up
//! reconciliation and the turn path's part of shutdown.
//!
//! A turn moves through the steps of the brief's "The turn": the `UserMessage` commit, the agent's
//! launch (`agents.rs`), the matter (`together.rs`) and the before-turn checkpoint, the prompt, and
//! the end (`steps.rs`); a thread's queue of prompts waiting behind its turn, send now and steer
//! are in `queue.rs`. Agent updates are mapped in `updates.rs`, text goes through the coalescer in
//! `text.rs`, and every commit of a thread stream starts by flushing that thread's held text
//! (`out.rs`), so text and other events keep their order.

mod agents;
mod answers;
mod asks;
mod came_back;
mod cancel;
pub(super) mod case_law;
mod close;
mod code_mode;
mod codex_cap;
mod codex_reviewer;
mod end;
mod failure;
mod forced_mode;
mod helpers;
pub(crate) mod idle;
mod inputs;
mod key_retry;
mod known;
mod launch_checks;
mod logout;
mod note;
mod offline;
pub(crate) use offline::{probe::settings::claude_shell_carries, set_network};
mod out;
mod outside;
mod own_turn;
mod picks;
mod profile_loads;
mod prompt;
mod prompt_picks;
mod queue;
mod reconcile;
mod restore;
mod route;
mod session;
pub(super) mod sign_in;
mod skipped;
mod state;
mod steps;
mod switch;
mod text;
mod timer;
mod together;
mod undo;
pub(crate) mod undo_preview;
mod updates;
pub(crate) mod views;
pub(crate) mod wide;
mod withheld;
mod writer;

use std::collections::{BTreeSet, VecDeque};

use clauseo_protocol::{
    AgentChoiceId, ContentBlock, DetachReason, ElicitationResponse, ErrorCode, HandoffId,
    LimitStopReason, MatterId, StopReason, StreamId, ThreadId, Timestamp, TurnId,
};
use futures::future::AbortHandle;

use super::{Actor, HostPhase};
use crate::agent::AgentInput;
use crate::coalesce::ThreadText;
use crate::error::Error;
use crate::matter_worker::MatterReply;
use crate::pipeline::Failure;
use state::BeforePrompt;

pub(crate) use asks::asks_pending;
pub(crate) use came_back::{
    Check as CameBackCheck, Watches as CameBackWatches, on_reply as came_back_reply,
};
pub(crate) use close::{closing, log_limit_stop};
pub(crate) use end::limits_read;
pub(crate) use failure::blocked as stream_blocked;
pub(crate) use helpers::settle_loaded;
pub(crate) use idle::{on_due as idle_due, relay_call as idle_relay_call, tick as idle_tick};
pub(crate) use inputs::{AgentReply, LogFor, TurnInput};
pub use launch_checks::PackRequest;
pub(crate) use launch_checks::{HeldRuns, queued_at_start};
pub(crate) use out::flush_text;
pub(crate) use queue::{any_active, any_running, cancel_all, queue_hold, release, sync_all_held};
pub(crate) use restore::{
    RestoreAsk, RevisionsAsk, WordWrite, committed as restore_committed, decide_revisions,
    on_decided, on_recorded, on_restored, record_logged, restore_version, undo_word_edit,
};
pub(crate) use route::{TurnCommand, command};
pub(crate) use sign_in::on_request as sign_in_request;
pub(crate) use state::history_settles;
pub(crate) use state::{busy, keeps_loaded, keeps_matter_loaded, running_turn, turn_running};
use timer::TimerKind;
pub(crate) use timer::{TurnTimer, timer};
pub(crate) use writer::{
    hold_for_import, hold_for_relocate, matter_busy, release_import, release_relocate, stop_agents,
    writer_busy,
};

/// How long a cancelled turn waits for the agent's answer before the host stops the agent.
const CANCEL_WAIT: std::time::Duration = std::time::Duration::from_secs(5);

/// A thread's turn state: its current turn, its agent, its text buffers and its undo note. One
/// per thread, made with `Default` when the thread is loaded from the store or created.
#[derive(Debug, Default)]
pub(crate) struct TurnState {
    /// The thread's agent, from its launch until its tasks post `Ended`.
    agent: Option<Box<agents::Agent>>,
    /// A launch whose folder checks run off the actor, before its agent exists.
    preparing: Option<Box<launch_checks::Preparing>>,
    /// The folders of the launched agent's session, from its launch until it ends.
    run: Option<launch_checks::RunFolders>,
    /// The skill packs its launches skipped, each pack and reason told once for the host's run.
    packs: launch_checks::PackNotices,
    /// The thread was told its agent's automatic mode is unavailable, once per host run.
    auto_told: bool,
    /// The thread's notice that Claude's sandbox did not start, once for the host's run.
    sandbox_off: profile_loads::claude::SandboxOffNotice,
    /// The thread was told its agent's Case Law call met an out-of-credit refusal
    /// (`case_law.rs`): once a turn and the time after it, cleared when a turn starts.
    credit_told: bool,
    /// The thread's current turn: accepted and not ended.
    current: Option<Box<Current>>,
    /// The thread's sources in progress: the browser's opens and the agents' web calls that have
    /// not finished. Kept past a turn's end, so a completion that comes late or in a replay finds
    /// its call and is still not recorded (`updates.rs` drops it by its origin).
    sources: crate::sources::Sources,
    /// Text not durable yet.
    text: ThreadText,
    /// The undo note the next prompt starts with (`note.rs`).
    note: note::NoteState,
    /// Start-up reconciliation of this thread is in progress.
    reconciling: bool,
    /// The last turn, until the commit holding its `TurnEnded` returns `Ok`. A new prompt is
    /// refused while it is here, so the open turn reconciliation looks for stays the last one.
    closing: Option<Closing>,
    /// An undo R8 has done, until the commit logging it returns `Ok` or its retry returns;
    /// the thread's undo holds its matter meanwhile.
    undo: Option<Box<undo::UndoLog>>,
    /// The prompts waiting behind the current turn, whether they are held, steers in flight.
    queue: queue::ThreadQueue,
    /// The turn `HostHandle::stop_agents` cancelled: unless it ends `EndTurn`, it goes back
    /// to the queue held for the sign-in (`sign_in.rs`).
    stopped_for_sign_in: Option<TurnId>,
    /// Where the thread's name stands for the agent's titles (D-070), in this run.
    title: state::TitleWindow,
    /// Agent output that came outside any turn, waiting for one (`own_turn.rs`).
    own_held: own_turn::Held,
    /// The prompts' own model and effort picks (`prompt_picks.rs`).
    prompt_picks: prompt_picks::PromptPicks,
    /// The conversation's helpers, from its first one on (`helpers.rs`).
    helpers: Option<Box<helpers::Helpers>>,
    /// A handover owed and a switch's commit in flight (`switch.rs`).
    switch: switch::Kept,
}

/// A turn whose `TurnEnded` is sent but not durable yet.
#[derive(Debug)]
struct Closing {
    /// The close that commit holds; the retry pushes it again.
    close: close::TurnClose,
    /// That commit, or one ahead of it, failed with this code; the retry logs it.
    failed: Option<ErrorCode>,
    /// The one retry was tried.
    retried: bool,
}

/// A matter's turn state: the turns running in it, what holds it alone, and the turns waiting
/// for that. Turns of different threads run at the same time; an undo, a restore
/// or a relocate holds the matter alone: it is refused while any turn runs, and a turn that
/// reaches step 3 meanwhile waits for it, as do the others then. One per matter.
#[derive(Debug, Default)]
pub(crate) struct MatterTurns {
    /// The undo, restore or relocate holding the matter alone.
    holder: Option<Holder>,
    /// Threads whose turns have passed step 3 and not ended (`together.rs`).
    running: BTreeSet<ThreadId>,
    /// The before- and after-turn checkpoints sent to the matter's thread so far, which runs
    /// them in that order: whether two turns ran beside each other (`together.rs`).
    sent: u64,
    /// Threads whose turns wait for the holder; all of them start when it lets go.
    queue: VecDeque<ThreadId>,
    /// Start-up repairs held until every thread of the matter has been looked at.
    repairs: reconcile::Repairs,
    /// A restore R8 has done, until the commit logging it returns `Ok` or its retry returns.
    restore: Option<Box<restore::RestoreLog>>,
    /// The `ImportChats` writing into the matter, from its send to the matter's thread until
    /// that thread's answer, whatever it is (`bring_over.rs`). Turns still run beside it (their
    /// checkpoints wait behind its writes on the matter's thread); a relocate, an undo, a
    /// restore, a bring-in, another import and a forget are refused.
    importing: Option<clauseo_protocol::CommandId>,
}

/// What holds a matter alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Holder {
    /// A thread's undo.
    Thread(ThreadId),
    /// A `RestoreVersion`, which belongs to no thread.
    Restore,
    /// A `RelocateMatter`, which belongs to no thread: from its checks until its commit returns
    /// or it is refused.
    Relocate,
}

/// The current turn of a thread.
#[derive(Debug)]
struct Current {
    turn: TurnId,
    /// The lawyer's message that opened it.
    message: clauseo_protocol::MessageId,
    /// The prompt's content, as step 5 sends it (kept, so a turn held for the sign-in goes
    /// back to the queue with it, `sign_in.rs`).
    prompt: Vec<ContentBlock>,
    phase: TurnPhase,
    /// The lawyer cancelled it (or shutdown did); it ends `Cancelled`.
    cancelled: bool,
    /// Why it was cancelled, when a cancel that leaves a turn unstarted names a cause
    /// (`cancel::cause_of`): what its `TurnEnded` says if it never starts. Never read for a
    /// turn that started.
    cancel_cause: Option<clauseo_protocol::UnsentCause>,
    /// The same Stop, for the prompt's API-key retry off the actor (`key_retry.rs`).
    stopped: key_retry::Stopped,
    /// The stop the agent's own `Cancelled` becomes after the turn's last permission answer
    /// was a refusal with no Stop since (Codex's only reject ends the turn): `NotAllowed` for
    /// the lawyer's, `OutsideMatter` for the host's data folder. An answer or a Stop clears it.
    refused: Option<StopReason>,
    /// The once-a-turn notes the turn has given.
    told: state::Told,
    /// The first limit signal of the turn.
    limit: Option<LimitMark>,
    /// The first too-long `sessionFailure` of the turn sent on an update (`AcpEvent::TooLong`).
    too_long: Option<clauseo_acp::TooLong>,
    /// The places the turn's tool calls named, for the after-turn checkpoint, shared with the
    /// checkpoint jobs of the other turns of its matter (`sent/shared.rs`).
    tool_paths: crate::sent::SharedPaths,
    /// Tool calls whose update the ACP reader dropped with no status read (`skipped.rs`).
    skipped: skipped::Skipped,
    /// A web search of the turn looked like case law (`connectors/hint.rs`): its end asks
    /// whether to offer the connector.
    case_law_hint: crate::connectors::hint::TurnLooks,
    /// The before-turn checkpoint, once step 4 has it.
    checkpoint_before: Option<clauseo_protocol::CheckpointId>,
    /// Drops the prompt's call (the cancel fallback).
    prompt_call: Option<AbortHandle>,
    /// The cancel fallback timer.
    cancel_timer: Option<AbortHandle>,
    /// The agent's descendants listed as the prompt went out, filled in by the prompt's task:
    /// a cancelled turn ends what is new since (`agent/leftovers.rs`).
    before_prompt: Option<BeforePrompt>,
    /// How the turn ends, once known.
    end: Option<End>,
    /// The turn failed on the host's side; it ends `Failed` with this `TurnFailed`.
    failure: Option<(ErrorCode, Option<String>)>,
    /// The agent said its connection failed, or the window said offline, and the agent has sent
    /// nothing since (`offline.rs`). A prompt's end held for the probe is `probe_hold`.
    offline: Option<offline::Watch>,
    probe_hold: Option<offline::Hold>,
    /// The quiet arm's clock of the turn (`offline/quiet.rs`).
    quiet: offline::quiet::QuietClock,
    /// The failure asks to stop the prompt once the commit being built is sent.
    abort: bool,
    /// An agent-driven commit of the turn failed with this code.
    store_failed: Option<ErrorCode>,
    /// The agent exited before the prompt went out; logged last, after `TurnEnded`.
    detach: Option<DetachReason>,
    /// A Codex prompt failed with a JSON-RPC error: the turn's end waits for a limits read.
    limit_read: Option<end::LimitRead>,
    /// When it became the current turn, on the host's monotonic clock: the usage counts'
    /// `answer_ended.took` runs from here to `end::finish`.
    started: std::time::Duration,
    /// When its first answer text came, on the same clock: `answer_ended.first_words`.
    first_words: Option<std::time::Duration>,
    /// When its first live agent update came, on the same clock (`state::first_update`).
    first_update: Option<std::time::Duration>,
    /// Elicitation values withheld from the turn's tool output (`withheld.rs`), zeroized when
    /// the turn ends.
    withheld: withheld::Withheld,
    /// The agent started it, with no prompt (`own_turn.rs`).
    own: Option<own_turn::Own>,
    /// The other turns of the matter that ran beside it (`together.rs`).
    overlap: together::Overlap,
    /// Its message named another agent: the thread switches to it at step 2 (`switch.rs`).
    switch: Option<Box<switch::Switch>>,
}

/// Where a current turn is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TurnPhase {
    /// Its `UserMessage` commit is in flight.
    Accepting,
    /// Its agent is launching (step 2).
    Launching,
    /// It waits for an undo, a restore or a relocate holding its matter (step 3).
    Queued,
    /// Its before-turn checkpoint runs (step 4).
    Checkpointing,
    /// Its `TurnStarted` commit is in flight; the prompt goes out once it is durable.
    Starting,
    /// Its prompt is in flight (step 5).
    Prompting,
    /// The cancel fallback fired: the agent is being stopped.
    FallbackStop,
    /// Steps 6 to 8.
    Ending,
}

/// A limit signal that stops the turn at the limit.
#[derive(Debug, Clone)]
struct LimitMark {
    window: Option<String>,
    resets_at: Option<Timestamp>,
    reason: LimitStopReason,
}

/// How a turn ends.
#[derive(Debug, Clone)]
struct End {
    stop: clauseo_protocol::StopReason,
    failure: Option<(ErrorCode, Option<String>)>,
    expiry: clauseo_protocol::ExpiryReason,
    /// Logged after `TurnEnded`: the agent exited during the turn.
    detach: Option<clauseo_protocol::DetachReason>,
}

/// What a turn commit continues with once its result is back.
#[derive(Debug)]
pub(crate) struct TurnTag {
    thread: ThreadId,
    then: Then,
}

impl TurnTag {
    /// Whether the commit logs files the host has already written (an undo): its command is
    /// answered with what was done whether or not the commit lands.
    pub(crate) const fn logs_a_write(&self) -> bool {
        matches!(self.then, Then::Undone)
    }
}

#[derive(Debug)]
enum Then {
    /// Nothing: an agent update, a step of a turn.
    Nothing,
    /// The `UserMessage` of `turn`: launch its agent.
    Launch(TurnId),
    /// The `TurnStarted` of `turn`: send the prompt.
    Started(TurnId),
    /// The commit holding the `TurnEnded` of `turn`: forget its closing record.
    Closing(TurnId),
    /// The commit logging `turn`'s stop at the limit after its read: forget the pending stop.
    LimitStop(TurnId),
    /// The commit logging an undo: update the note, let the matter go.
    Undone,
    /// The commit switching the thread's agent for `turn` (`switch.rs`): launch the new one.
    Switched(TurnId),
    /// A session's attach holding a switch's handover (`switch/resume.rs`): a refused one takes
    /// the handover back, then fails as `Nothing`.
    Attached(HandoffId),
    /// A queue command's commit (`queue.rs`).
    Queue(queue::After),
    /// A permission answer: tell the agent.
    Permission {
        agent: u64,
        key: clauseo_acp::PendingKey,
        option: AgentChoiceId,
    },
    /// A permission request the host cancelled for the lawyer: tell the agent.
    CancelPermission {
        agent: u64,
        key: clauseo_acp::PendingKey,
    },
    /// An elicitation answer: tell the agent.
    Elicitation {
        agent: u64,
        key: clauseo_acp::PendingKey,
        response: ElicitationResponse,
    },
    /// An interactive view's commit (`views.rs`): answer its `show_view` call.
    ViewShown(Box<views::Committing>),
}

/// What a matter job of a turn (a checkpoint, an undo) continues with.
#[derive(Debug)]
pub(crate) struct TurnJob {
    thread: ThreadId,
    kind: JobKind,
}

#[derive(Debug)]
enum JobKind {
    Before(TurnId),
    After(TurnId),
    Reconcile(Box<reconcile::Repair>),
    Undo(Box<undo::UndoAsk>),
    Permission(Box<asks::HeldOpenCheck>),
}

/// An agent's event or its end, in the order its tasks posted them, for `thread`.
pub(crate) fn agent_input(actor: &mut Actor, thread: ThreadId, input: AgentInput) {
    match input {
        AgentInput::Event(event) => {
            agents::start_timer::heard(actor, thread, None);
            updates::on_event(actor, thread, event);
        }
        AgentInput::Ended(ended) => agents::on_ended(actor, thread, ended),
    }
}

/// A result of the turn path's own tasks.
pub(crate) fn turn_input(actor: &mut Actor, input: TurnInput) {
    match input {
        TurnInput::Agent {
            thread,
            agent,
            reply,
        } => {
            agents::start_timer::heard(actor, thread, Some(agent));
            agents::on_reply(actor, thread, agent, reply);
        }
        TurnInput::Prepared { thread, id, result } => {
            launch_checks::on_prepared(actor, thread, id, result);
        }
        TurnInput::RunRemoved(removed) => launch_checks::on_run_removed(actor, removed),
        TurnInput::CameBack(check) => came_back::on_due(actor, check),
        TurnInput::SteerChecked(checked) => queue::on_steer_checked(actor, *checked),
        TurnInput::GuardRead(answer) => updates::guard_blocks::on_read(actor, *answer),
        TurnInput::OfflineProbe {
            thread,
            turn,
            reach,
        } => offline::on_probed(actor, thread, turn, reach),
        TurnInput::Log {
            thread,
            why,
            result,
        } => match why {
            LogFor::Replay => session::on_replay_log(actor, thread, result),
            LogFor::Reconcile => reconcile::on_log(actor, thread, result),
            LogFor::Undo(ask) => undo::on_log(actor, thread, *ask, result),
            LogFor::PreviewUndo { turn, reply } => {
                undo_preview::on_log(actor, thread, turn, reply, result);
            }
            LogFor::Restores(since) => note::on_restores(actor, thread, since, result),
            LogFor::Switch(turn) => switch::on_log(actor, thread, turn, result),
        },
    }
}

/// A turn job of `matter`'s worker answered.
pub(crate) fn matter_reply(actor: &mut Actor, _matter: MatterId, job: TurnJob, reply: MatterReply) {
    let TurnJob { thread, kind } = job;
    match (kind, reply) {
        (JobKind::Before(turn), MatterReply::BeforeTurn(result)) => {
            note::read_first(actor, thread, move |actor| {
                known::when_loaded(actor, thread, result, false, move |actor, result| {
                    steps::on_before_turn(actor, thread, turn, result);
                });
            });
        }
        (JobKind::After(turn), MatterReply::AfterTurn(result)) => {
            end::on_after_turn(actor, thread, turn, result);
        }
        (JobKind::Reconcile(repair), MatterReply::AfterTurn(result)) => {
            known::when_loaded(actor, thread, result, false, move |actor, result| {
                reconcile::on_after_turn(actor, thread, *repair, result);
            });
        }
        (JobKind::Undo(ask), MatterReply::Undone(result)) => {
            undo::on_undone(actor, thread, *ask, result.map(|undone| *undone));
        }
        (JobKind::Permission(ask), MatterReply::HeldOpen(held)) => {
            asks::on_held_open(actor, thread, *ask, held);
        }
        (kind, reply) => {
            tracing::error!(
                kind = kind.name(),
                reply = reply.name(),
                "a matter job answered with another job's reply"
            );
        }
    }
}

/// A commit tagged `tag` returned: `Ok` (its envelopes already applied and published), or
/// the failure (its `error` is the stream's first failure). For a command commit the actor
/// answers the command right after this call.
pub(crate) fn committed(actor: &mut Actor, tag: TurnTag, outcome: Result<(), &Failure>) {
    let TurnTag { thread, then } = tag;
    match (then, outcome) {
        (Then::Launch(turn), Ok(())) => {
            super::counting::question_sent(actor, thread, clauseo_counts::schema::Delivery::Now);
            steps::on_accepted(actor, thread, turn);
        }
        (Then::Launch(turn), Err(_)) => steps::on_refused(actor, thread, turn),
        (Then::Started(turn), Ok(())) => steps::on_started(actor, thread, turn),
        (Then::Closing(turn), Ok(())) => failure::on_closed(actor, thread, turn),
        (Then::Closing(turn), Err(failed)) => {
            failure::on_closing_failed(actor, thread, turn, failed);
        }
        (Then::LimitStop(turn), outcome) => {
            super::limits::stop_committed(actor, thread, turn, outcome.is_ok());
        }
        (Then::Queue(after), outcome) => queue::committed(actor, thread, after, outcome.is_ok()),
        (Then::Switched(turn), outcome) => switch::committed(actor, thread, turn, outcome),
        (Then::ViewShown(committing), outcome) => {
            if let Err(failed) = outcome {
                failure::on_store_failure(actor, thread, failed);
            }
            views::committed(*committing, outcome);
        }
        (Then::Undone, Ok(())) => undo::on_logged(actor, thread),
        (Then::Undone, Err(_)) => undo::on_failed(actor, thread),
        (Then::Permission { agent, key, option }, Ok(())) => {
            answers::tell_permission(actor, thread, agent, key, option);
        }
        (Then::CancelPermission { agent, key }, Ok(())) => {
            answers::tell_cancel_permission(actor, thread, agent, key);
        }
        (
            Then::Elicitation {
                agent,
                key,
                response,
            },
            Ok(()),
        ) => answers::tell_elicitation(actor, thread, agent, key, response),
        (
            Then::Permission { .. } | Then::CancelPermission { .. } | Then::Elicitation { .. },
            Err(_),
        )
        | (Then::Nothing | Then::Attached(_), Ok(())) => {}
        (Then::Nothing | Then::Started(_), Err(failed)) => {
            failure::on_store_failure(actor, thread, failed);
        }
        (Then::Attached(handoff), Err(failed)) => {
            switch::unlogged(actor, thread, handoff);
            failure::on_store_failure(actor, thread, failed);
        }
    }
}

/// `stream`'s in-flight commits have all returned after a failure: its pending head is the
/// durable head again and its sent view has rolled back. "Store failures" try once more here.
pub(crate) fn unblocked(actor: &mut Actor, stream: StreamId) {
    match stream {
        StreamId::Thread(thread) => failure::on_unblocked(actor, thread),
        StreamId::Matter(matter) => restore::retry(actor, matter),
    }
}

/// Start-up reconciliation of `thread`, called once its stream is loaded and before the host
/// serves. Marks the work in progress so that [`busy`] holds start-up until it is done.
pub(crate) fn reconcile(actor: &mut Actor, thread: ThreadId) {
    reconcile::reconcile(actor, thread);
}

/// Start-up will reconcile `thread`: its matter's repairs wait for it (see
/// [`reconcile::Repairs`]). Called for every thread before any is loaded.
pub(crate) fn expect_reconcile(actor: &mut Actor, thread: ThreadId) {
    reconcile::expect(actor, thread);
}

/// `thread` could not be loaded at start-up, so it will not be reconciled; its matter's
/// repairs no longer know which open turn started last.
pub(crate) fn reconcile_skipped(actor: &mut Actor, thread: ThreadId) {
    reconcile::skipped(actor, thread);
}

/// Shutdown, after the host stopped taking commands: turns stop waiting for limits reads, every
/// running turn is cancelled (the Cancel path), every agent stops, every pending stop at the
/// limit is logged. The actor closes the store once [`busy`] is false and commits returned.
pub(crate) fn shutdown(actor: &mut Actor) {
    end::stop_waiting_for_reads(actor);
    came_back::shutdown(actor);
    cancel::shutdown(actor);
    super::limits::decide_stops_now(actor);
}

/// Whether the host is shutting down.
fn host_stopping(actor: &Actor) -> bool {
    matches!(actor.phase, HostPhase::Stopping(_))
}

/// The thread's turn state.
fn state(actor: &mut Actor, thread: ThreadId) -> Option<&mut TurnState> {
    actor.threads.get_mut(&thread).map(|entry| &mut entry.turn)
}

/// The thread's current turn.
fn current(actor: &mut Actor, thread: ThreadId) -> Option<&mut Current> {
    state(actor, thread).and_then(|state| state.current.as_deref_mut())
}

/// The matter of `thread`.
fn matter_of(actor: &Actor, thread: ThreadId) -> Result<MatterId, Error> {
    Ok(actor.check_thread(thread)?.row.matter)
}

/// Runs `task` on the host's pool; its result is not posted back.
fn spawn(actor: &Actor, task: impl std::future::Future<Output = ()> + 'static) {
    use futures::task::LocalSpawnExt;
    if let Err(error) = actor.spawner.spawn_local(task) {
        tracing::error!(%error, "the host pool refused a task");
    }
}

/// An internal error for a state the turn path should never be in.
fn lost(what: &str) -> Error {
    Error::Internal(format!("the turn path lost {what}"))
}

#[cfg(test)]
mod tests;
