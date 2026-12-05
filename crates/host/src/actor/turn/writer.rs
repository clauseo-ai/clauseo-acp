//! Who may hold a matter alone, as other parts of the host ask: whether it is busy for a
//! relocate or a forget, taking and giving it back for a relocate or an import of chats, and
//! stopping a matter's agents.

use clauseo_protocol::{CommandId, MatterId, ThreadId};

use super::super::Actor;
use super::{Holder, agents, end};

/// Whether `matter` is in use or soon wanted: a turn runs in it, an undo or a restore holds it,
/// a turn waits for it, an import of chats writes in it, or a thread of the matter has a turn,
/// an undo not yet logged or a
/// start-up repair in progress (`matter.turn_running` for `RelocateMatter`).
pub(crate) fn writer_busy(actor: &Actor, matter: MatterId) -> bool {
    let held = actor.matters.get(&matter).is_some_and(|entry| {
        entry.turns.holder.is_some()
            || entry.turns.importing.is_some()
            || !entry.turns.running.is_empty()
            || !entry.turns.queue.is_empty()
    });
    held || actor
        .threads
        .values()
        .filter(|entry| entry.row.matter == matter)
        .any(|entry| {
            let state = &entry.turn;
            state.current.is_some()
                || state.closing.is_some()
                || state.undo.is_some()
                || state.reconciling
        })
}

/// Whether a thread of `matter` has a turn whose end is not durable yet: it has left the running
/// turns, but its card is not logged, so an undo or a restore waits for it as for a running turn.
pub(super) fn closing_in(actor: &Actor, matter: MatterId) -> bool {
    actor
        .threads
        .values()
        .any(|entry| entry.row.matter == matter && entry.turn.closing.is_some())
}

/// Takes `matter` alone for a relocate when it is free (see [`writer_busy`]); `false` when
/// it is not.
pub(crate) fn hold_for_relocate(actor: &mut Actor, matter: MatterId) -> bool {
    if writer_busy(actor, matter) {
        return false;
    }
    match actor.matters.get_mut(&matter) {
        Some(entry) => {
            entry.turns.holder = Some(Holder::Relocate);
            true
        }
        None => false,
    }
}

/// The relocate holding `matter` is done: the turns waiting for it start.
pub(crate) fn release_relocate(actor: &mut Actor, matter: MatterId) {
    let held = actor
        .matters
        .get(&matter)
        .is_some_and(|entry| entry.turns.holder == Some(Holder::Relocate));
    if held {
        end::pass_writer(actor, matter);
    }
}

/// Marks `matter`'s writer held by the import `command` (see `MatterTurns::importing`), once
/// [`writer_busy`] said it was free and the job went to the matter's thread.
pub(crate) fn hold_for_import(actor: &mut Actor, matter: MatterId, command: CommandId) {
    if let Some(entry) = actor.matters.get_mut(&matter) {
        entry.turns.importing = Some(command);
    }
}

/// The import `command` is answered, however it ended: its matter's writer is free of it.
pub(crate) fn release_import(actor: &mut Actor, command: CommandId) {
    for entry in actor.matters.values_mut() {
        if entry.turns.importing == Some(command) {
            entry.turns.importing = None;
        }
    }
}

/// Whether anything runs in `matter` that `ForgetMatter` must wait for: turns run in it, an
/// undo, restore, relocate or import of chats holds it or turns wait for it, or one of its
/// threads has a turn not yet ended (one still launching runs later) or an undo whose log is not
/// durable.
pub(crate) fn matter_busy(actor: &Actor, matter: MatterId) -> bool {
    let writer = actor.matters.get(&matter).is_some_and(|entry| {
        entry.turns.holder.is_some()
            || entry.turns.importing.is_some()
            || !entry.turns.running.is_empty()
            || !entry.turns.queue.is_empty()
            || entry.turns.restore.is_some()
    });
    writer
        || actor.threads.values().any(|entry| {
            entry.row.matter == matter
                && (entry.turn.current.is_some()
                    || entry.turn.closing.is_some()
                    || entry.turn.undo.is_some())
        })
}

/// Stops the agent of every thread of `matter` with the shutdown ladder (`ForgetMatter`); each
/// posts `Ended` and logs its detach as any stop does.
pub(crate) fn stop_agents(actor: &mut Actor, matter: MatterId) {
    let threads: Vec<ThreadId> = actor
        .threads
        .values()
        .filter(|entry| entry.row.matter == matter && entry.turn.agent.is_some())
        .map(|entry| entry.row.id)
        .collect();
    for thread in threads {
        agents::stop(actor, thread);
    }
}
