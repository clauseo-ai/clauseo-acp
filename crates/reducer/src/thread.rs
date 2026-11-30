//! The fold of a thread's events other than text: the header, tool calls, notices and markers
//! here; turns, steps and the status in `thread/turn.rs`; permissions and elicitations in
//! `thread/asks.rs`; the web records in `thread/web.rs`; the agent's wait to retry in
//! `thread/retry.rs`; a helper's start, words and end in `thread/helpers.rs`; the agent switch in
//! `thread/handoff.rs`; the interactive views in `thread/views.rs`.
//!
//! Each field is compared as it is set, and an `Upsert` is emitted only when something changed;
//! no old entry is cloned to compare afterwards.

mod asks;
mod handoff;
mod helpers;
mod queue;
mod retry;
mod triage;
mod turn;
mod views;
mod web;

pub use handoff::switched_header;
pub(crate) use queue::set_queue_held;
pub(crate) use triage::wakes;

use clauseo_protocol::{
    AgentContentEntry, CompactionChanged, ContentAppended, ContextUsage, DomainEvent, EntryId,
    Envelope, EventId, HeaderEntry, MarkerEntry, MarkerKind, Notice, NoticeEntry, Seq,
    ThreadCreated, ThreadStatus, Timestamp, ToolCallEntry, ToolCallStarted, ToolCallUpdated,
    UsageUpdated, ViewEntry,
};

use crate::Applied;
use crate::change::{Anomaly, ViewChange};
use crate::order::insert_entry;
use crate::state::ThreadState;
use crate::text::text_appended;

/// Folds one envelope of the thread's stream; the caller has checked its stream and `seq`.
pub(crate) fn fold(state: &mut ThreadState, envelope: &Envelope, out: &mut Applied) {
    if triage::wake(state, &envelope.event) {
        let from = out.changes.len();
        fold_event(state, envelope, out);
        triage::after_wake(state, from, out);
    } else {
        fold_event(state, envelope, out);
    }
}

/// Folds the event itself, after the wake rule ran.
fn fold_event(state: &mut ThreadState, envelope: &Envelope, out: &mut Applied) {
    retry::ends(state, &envelope.event, out);
    let seq = envelope.seq;
    let event_id = envelope.event_id;
    let ts = envelope.ts;
    match &envelope.event {
        DomainEvent::ThreadCreated(event) => thread_created(state, seq, event, out),
        DomainEvent::ThreadRenamed(event) => {
            update_header(state, "thread_renamed", out, |h| {
                set_some(&mut h.title, &event.title)
            });
        }
        DomainEvent::ThreadArchived(_) => {
            set_status(state, "thread_archived", out, ThreadStatus::Archived);
        }
        DomainEvent::ThreadSnoozed(event) => triage::snoozed(state, event, out),
        DomainEvent::ThreadDone(event) => triage::done(state, *event, out),
        DomainEvent::AgentNamed(event) => {
            update_header(state, "agent_named", out, |h| {
                set_some(&mut h.agent_name, &event.agent_name)
            });
        }
        // An attach leaves `IdleStopped` for the settled status, so the stopped agent's thread
        // shows its real state again, and it ends a resume's cue (`resuming_since`) even while
        // the status stays `Starting`. Going back to `Idle` after an exit is a restart
        // transition, not folded yet. Its capabilities say whether a steer joins the running
        // turn.
        DomainEvent::AgentSessionAttached(event) => {
            queue::session_attached(state, &event.capabilities, out);
            update_header(state, "agent_session_attached", out, |h| {
                set(&mut h.resuming_since, None)
            });
            if state.status() == ThreadStatus::IdleStopped {
                let status = turn::settled_status(state);
                set_status(state, "agent_session_attached", out, status);
            }
            // A stop held for a running turn's end is over too: the new session is live.
            if state.after_turn == Some(ThreadStatus::IdleStopped) {
                state.after_turn = None;
            }
        }
        DomainEvent::WebSearchRecorded(event) => web::search_recorded(state, event, out),
        DomainEvent::PageVisited(event) => web::page_visited(state, event, out),
        DomainEvent::InteractiveViewShown(event) => views::shown(state, seq, ts, event, out),
        // `retry::ends` folded the end of a wait before this match.
        DomainEvent::AgentRetryEnded(_) | DomainEvent::Unknown { .. } => {}
        DomainEvent::AgentSessionDetached(event) => {
            turn::detached(state, &event.reason, ts, out);
        }
        DomainEvent::AgentRetrying(event) => retry::retrying(state, ts, event, out),
        DomainEvent::AgentSwitched(event) => handoff::agent_switched(state, event, out),
        DomainEvent::ContextHandoff(event) => handoff::context_handoff(state, seq, ts, event, out),
        DomainEvent::HandoffSettled(event) => handoff::handoff_settled(state, event, out),
        DomainEvent::UserMessage(event) => turn::user_message(state, seq, ts, event, out),
        DomainEvent::TurnQueued(event) => turn::turn_queued(state, event, out),
        DomainEvent::QueuedPromptEdited(event) => queue::queued_prompt_edited(state, event, out),
        DomainEvent::SteerResolved(event) => queue::steer_resolved(state, event, out),
        DomainEvent::TurnStarted(event) => turn::turn_started(state, event, out),
        DomainEvent::TextAppended(event) => text_appended(state, seq, event, out),
        DomainEvent::ContentAppended(event) => content_appended(state, seq, event_id, event, out),
        DomainEvent::ToolCallStarted(event) => tool_call_started(state, seq, ts, event, out),
        DomainEvent::ToolCallUpdated(event) => tool_call_updated(state, ts, event, out),
        DomainEvent::HelperStarted(event) => helpers::started(state, seq, ts, event, out),
        DomainEvent::HelperText(event) => helpers::text(state, seq, event_id, event, out),
        DomainEvent::HelperEnded(event) => helpers::ended(state, ts, event, out),
        DomainEvent::PermissionRequested(event) => {
            asks::permission_requested(state, seq, event, out);
        }
        DomainEvent::PermissionResolved(event) => {
            asks::permission_resolved(state, ts, event, out);
        }
        DomainEvent::PermissionExpired(event) => asks::permission_expired(state, event, out),
        DomainEvent::ElicitationRequested(event) => {
            asks::elicitation_requested(state, seq, event, out);
        }
        DomainEvent::ElicitationResolved(event) => {
            asks::elicitation_resolved(state, ts, event, out);
        }
        DomainEvent::ElicitationExpired(event) => asks::elicitation_expired(state, event, out),
        DomainEvent::PlanReplaced(event) => {
            update_header(state, "plan_replaced", out, |h| {
                set_vec(&mut h.plan, &event.entries)
            });
        }
        DomainEvent::ModeChanged(event) => {
            update_header(state, "mode_changed", out, |h| {
                set_some(&mut h.mode_id, &event.mode_id)
            });
        }
        DomainEvent::ConfigOptionsReplaced(event) => {
            update_header(state, "config_options_replaced", out, |h| {
                set_vec(&mut h.config_options, &event.options)
            });
        }
        DomainEvent::CommandsAvailable(event) => {
            update_header(state, "commands_available", out, |h| {
                set_vec(&mut h.commands, &event.commands)
            });
        }
        DomainEvent::UsageUpdated(event) => usage_updated(state, event, out),
        DomainEvent::Notice(event) => notice(state, seq, event_id, ts, event, out),
        DomainEvent::CompactionChanged(event) => compaction(state, seq, event_id, ts, event, out),
        DomainEvent::FilesChanged(event) => turn::files_changed(state, event, out),
        DomainEvent::TurnFailed(event) => turn::turn_failed(state, event, out),
        DomainEvent::TurnStoppedAtLimit(event) => {
            turn::stopped_at_limit(state, seq, ts, event, out);
        }
        DomainEvent::TurnEnded(event) => turn::turn_ended(state, seq, ts, event, out),
        DomainEvent::StepUndone(event) => turn::step_undone(state, seq, event_id, ts, event, out),
        DomainEvent::MatterCreated(_) => wrong_stream(out, "matter_created"),
        DomainEvent::CheckpointRecorded(_) => wrong_stream(out, "checkpoint_recorded"),
        DomainEvent::OutsideEdits(_) => wrong_stream(out, "outside_edits"),
        // A restore asked from this conversation: its marker, as the matter's stream has it.
        DomainEvent::VersionRestored(event) => {
            let kind = MarkerKind::VersionRestored {
                from: event.from,
                checkpoint: event.checkpoint,
                scope: event.scope.clone(),
                undoes: event.undoes,
                written: event.written.clone(),
                removed: event.removed.clone(),
                deleted: event.deleted.clone(),
                more: event.more,
            };
            insert_marker(state, seq, event_id, ts, kind, out);
        }
        DomainEvent::MatterRelocated(_) => wrong_stream(out, "matter_relocated"),
    }
}

fn not_yet(out: &mut Applied, event: &'static str) {
    out.anomalies.push(Anomaly::NotYetFolded { event });
}

fn wrong_stream(out: &mut Applied, event: &'static str) {
    out.anomalies.push(Anomaly::WrongStreamKind { event });
}

/// Sets `field` to `value` and says whether it changed.
pub(super) fn set<T: PartialEq>(field: &mut T, value: T) -> bool {
    if *field == value {
        return false;
    }
    *field = value;
    true
}

/// Sets `field` to a copy of `value`, copying only when it differs.
pub(super) fn set_clone<T: PartialEq + Clone>(field: &mut T, value: &T) -> bool {
    if field == value {
        return false;
    }
    value.clone_into(field);
    true
}

/// Sets `field` to a copy of `value` in `Some`, copying only when it differs.
pub(super) fn set_some<T: PartialEq + Clone>(field: &mut Option<T>, value: &T) -> bool {
    if field.as_ref() == Some(value) {
        return false;
    }
    *field = Some(value.clone());
    true
}

/// Sets a list to a copy of `value`, copying only when it differs.
pub(super) fn set_vec<T: PartialEq + Clone>(field: &mut Vec<T>, value: &[T]) -> bool {
    if field.as_slice() == value {
        return false;
    }
    value.clone_into(field);
    true
}

/// Changes the header with `change`, which says whether it changed anything, and emits the
/// header's `Upsert` if so. No header yet is [`Anomaly::UnknownReference`].
pub(super) fn update_header(
    state: &mut ThreadState,
    event: &'static str,
    out: &mut Applied,
    change: impl FnOnce(&mut HeaderEntry) -> bool,
) {
    let Some(header) = state.header.as_mut() else {
        out.anomalies.push(Anomaly::UnknownReference {
            event,
            target: EntryId::Header(state.thread),
        });
        return;
    };
    if change(header) {
        out.changes
            .push(ViewChange::Upsert(Box::new(ViewEntry::Header(Box::new(
                header.clone(),
            )))));
    }
}

/// Sets the status, and clears `resuming_since` when the status leaves `Starting`: the resume
/// cue lasts only while the thread is starting. Clears `hold` when the status leaves `Queued`.
/// One `Upsert` when any of them changed.
pub(super) fn set_status(
    state: &mut ThreadState,
    event: &'static str,
    out: &mut Applied,
    to: ThreadStatus,
) {
    update_header(state, event, out, |h| {
        let left_starting = to != ThreadStatus::Starting;
        let cleared = left_starting && set(&mut h.resuming_since, None);
        let left_queued = !matches!(to, ThreadStatus::Queued { .. });
        let unheld = left_queued && set(&mut h.hold, None);
        set(&mut h.status, to) | cleared | unheld
    });
}

fn thread_created(state: &mut ThreadState, seq: Seq, event: &ThreadCreated, out: &mut Applied) {
    if state.header.is_some() {
        out.anomalies.push(Anomaly::Duplicate {
            event: "thread_created",
            target: EntryId::Header(state.thread),
        });
        return;
    }
    let header = HeaderEntry {
        order: seq,
        thread: state.thread,
        matter: event.matter,
        title: event.title.clone(),
        agent: event.agent.clone(),
        agent_name: None,
        status: ThreadStatus::Idle,
        resuming_since: None,
        retrying: None,
        queue_held: false,
        queue_held_reason: None,
        hold: None,
        steer_joins_turn: queue::steer_joins_by_kind(&event.agent),
        tools: Vec::new(),
        snoozed_until: None,
        done: false,
        mode_id: None,
        config_options: Vec::new(),
        commands: Vec::new(),
        plan: Vec::new(),
        usage: None,
        model: None,
        effort: None,
        code_mode: false,
    };
    out.changes
        .push(ViewChange::Upsert(Box::new(ViewEntry::Header(Box::new(
            header.clone(),
        )))));
    state.header = Some(header);
}

/// Each field the event carries replaces the shown one; a missing field keeps it.
fn usage_updated(state: &mut ThreadState, event: &UsageUpdated, out: &mut Applied) {
    if event.context_used.is_none() && event.context_size.is_none() && event.cost.is_none() {
        return;
    }
    update_header(state, "usage_updated", out, |h| {
        let mut changed = h.usage.is_none();
        let usage = h.usage.get_or_insert_with(ContextUsage::default);
        if let Some(used) = event.context_used {
            changed |= set(&mut usage.context_used, Some(used));
        }
        if let Some(size) = event.context_size {
            changed |= set(&mut usage.context_size, Some(size));
        }
        if let Some(cost) = &event.cost {
            changed |= set(&mut usage.cost, Some(cost.clone()));
        }
        changed
    });
}

fn notice(
    state: &mut ThreadState,
    seq: Seq,
    event_id: EventId,
    ts: Timestamp,
    event: &Notice,
    out: &mut Applied,
) {
    let entry = NoticeEntry {
        order: seq,
        event: event_id,
        level: event.level,
        text: event.text.clone(),
        kind: event.kind.clone(),
        ts,
    };
    insert_new(state, seq, ViewEntry::Notice(entry), out);
}

fn compaction(
    state: &mut ThreadState,
    seq: Seq,
    event_id: EventId,
    ts: Timestamp,
    event: &CompactionChanged,
    out: &mut Applied,
) {
    let kind = MarkerKind::Compaction {
        status: event.status,
        summary: event.summary.clone(),
    };
    insert_marker(state, seq, event_id, ts, kind, out);
}

fn content_appended(
    state: &mut ThreadState,
    seq: Seq,
    event_id: EventId,
    event: &ContentAppended,
    out: &mut Applied,
) {
    let entry = AgentContentEntry {
        order: seq,
        event: event_id,
        turn: event.turn,
        message: event.message,
        kind: event.kind,
        block: event.block.clone(),
    };
    insert_new(state, seq, ViewEntry::AgentContent(entry), out);
}

fn tool_call_started(
    state: &mut ThreadState,
    seq: Seq,
    ts: Timestamp,
    event: &ToolCallStarted,
    out: &mut Applied,
) {
    if state.index.tool_calls.contains_key(&event.tool_call) {
        out.anomalies.push(Anomaly::Duplicate {
            event: "tool_call_started",
            target: EntryId::ToolCall(event.tool_call),
        });
        return;
    }
    state.index.tool_calls.insert(event.tool_call, seq);
    // The turn's first script call puts the running turn in code mode.
    if state.running == Some(event.turn) && clauseo_protocol::is_code_mode_call(&event.acp_id) {
        update_header(state, "tool_call_started", out, |header| {
            !std::mem::replace(&mut header.code_mode, true)
        });
    }
    let entry = ToolCallEntry {
        order: seq,
        tool_call: event.tool_call,
        turn: event.turn,
        title: event.title.clone(),
        kind: event.kind,
        tool_name: event.tool_name.clone(),
        status: event.status,
        locations: event.locations.clone(),
        raw_input: event.raw_input.clone(),
        raw_output: event.raw_output.clone(),
        content: event.content.clone(),
        started_at: ts,
        finished_at: queue::final_time(event.status, ts),
        background: None,
        web: None,
        helper: event.helper,
    };
    insert_new(state, seq, ViewEntry::ToolCall(Box::new(entry)), out);
}

fn tool_call_updated(
    state: &mut ThreadState,
    ts: Timestamp,
    event: &ToolCallUpdated,
    out: &mut Applied,
) {
    let target = EntryId::ToolCall(event.tool_call);
    let found = state.index.tool_calls.get(&event.tool_call).copied();
    let Some(ViewEntry::ToolCall(entry)) = found.and_then(|order| state.entries.get_mut(&order))
    else {
        out.anomalies.push(Anomaly::UnknownReference {
            event: "tool_call_updated",
            target,
        });
        return;
    };
    let patch = &event.patch;
    let mut changed = false;
    if let Some(title) = &patch.title {
        changed |= set_clone(&mut entry.title, title);
    }
    if let Some(kind) = patch.kind {
        changed |= set(&mut entry.kind, kind);
    }
    if let Some(name) = &patch.tool_name {
        changed |= set_some(&mut entry.tool_name, name);
    }
    if let Some(status) = patch.status {
        changed |= set(&mut entry.status, status);
        changed |= settle_finish(entry, ts);
        changed |= queue::background_finished(entry, ts);
    }
    if let Some(locations) = &patch.locations {
        changed |= set_vec(&mut entry.locations, locations);
    }
    if let Some(input) = &patch.raw_input {
        changed |= set_some(&mut entry.raw_input, input);
    }
    if let Some(output) = &patch.raw_output {
        changed |= set_some(&mut entry.raw_output, output);
    }
    if let Some(content) = &patch.content {
        changed |= set_vec(&mut entry.content, content);
    }
    if changed {
        out.changes
            .push(ViewChange::Upsert(Box::new(ViewEntry::ToolCall(
                entry.clone(),
            ))));
    }
}

/// Sets a tool call's finish time at `ts` when it has none and its status is final now. Says
/// whether it changed.
fn settle_finish(entry: &mut ToolCallEntry, ts: Timestamp) -> bool {
    if entry.finished_at.is_some() {
        return false;
    }
    entry.finished_at = queue::final_time(entry.status, ts);
    entry.finished_at.is_some()
}

pub(super) fn insert_marker(
    state: &mut ThreadState,
    seq: Seq,
    event: EventId,
    ts: Timestamp,
    kind: MarkerKind,
    out: &mut Applied,
) {
    let entry = MarkerEntry {
        order: seq,
        event,
        kind,
        ts,
    };
    insert_new(state, seq, ViewEntry::Marker(entry), out);
}

/// Emits a new entry's `Upsert` and inserts it at `order`.
pub(super) fn insert_new(state: &mut ThreadState, order: Seq, entry: ViewEntry, out: &mut Applied) {
    out.changes
        .push(ViewChange::Upsert(Box::new(entry.clone())));
    insert_entry(state, order, entry, out);
}
