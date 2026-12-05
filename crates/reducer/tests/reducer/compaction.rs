//! A compaction folds into one marker: its start shows it running, and its end (completed with a
//! summary, failed or cancelled) changes that marker in place, also after a snapshot. The agent's
//! exit or switch closes one left open, a turn's end does not; an end with no start stands alone.
//! A stopped turn's `Cancelled` end (the host's) closes it, so the next one opens its own marker.

use clauseo_protocol::{
    AgentSessionDetached, CompactionChanged, CompactionStatus, DetachReason, DomainEvent, EntryId,
    MarkerKind, TextOrBlob, ViewEntry,
};
use clauseo_reducer::{Applied, StreamState, ViewChange, apply};

use crate::fixtures::{Log, start_turn, thread_created, turn_ended};
use crate::helpers::{fold, round_trip};

/// Pushes `event` and applies it, returning what the apply gave.
#[cfg(test)]
fn push(log: &mut Log, state: &mut StreamState, event: impl Into<DomainEvent>) -> Applied {
    let envelope = log.push(event).unwrap();
    apply(state, &envelope).unwrap()
}

#[cfg(test)]
fn changed(status: CompactionStatus, summary: Option<&str>) -> CompactionChanged {
    CompactionChanged {
        status,
        summary: summary.map(|text| TextOrBlob::Inline(text.to_owned())),
    }
}

/// Each compaction marker's entry id, status and summary text, in order.
#[cfg(test)]
fn markers(state: &StreamState) -> Vec<(EntryId, CompactionStatus, Option<String>)> {
    state
        .entries()
        .values()
        .filter_map(|entry| match entry {
            ViewEntry::Marker(marker) => match &marker.kind {
                MarkerKind::Compaction { status, summary } => Some((
                    EntryId::Marker(marker.event),
                    *status,
                    summary.as_ref().map(|summary| match summary {
                        TextOrBlob::Inline(text) => text.clone(),
                        TextOrBlob::Blob(_) => "<blob>".to_owned(),
                    }),
                )),
                _ => None,
            },
            _ => None,
        })
        .collect()
}

/// A thread with a running turn.
#[cfg(test)]
fn running() -> (Log, StreamState) {
    let mut log = Log::thread(71).unwrap();
    log.push(thread_created().unwrap()).unwrap();
    start_turn(&mut log, "/compact").unwrap();
    let state = fold(log.events());
    (log, state)
}

#[test]
fn an_end_changes_the_started_marker_in_place() {
    let (mut log, mut state) = running();
    let started = push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    let [(id, CompactionStatus::Started, None)] = markers(&state)[..] else {
        panic!("one running marker, got {:?}", markers(&state));
    };
    assert_eq!(started.changes.len(), 1);
    let summary = Some("Clause 4 caps the liability.");
    let ended = push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Completed, summary),
    );
    assert_eq!(
        markers(&state),
        [(id, CompactionStatus::Completed, summary.map(str::to_owned))]
    );
    // The end is one upsert of the same entry, not a second marker.
    let [ViewChange::Upsert(entry)] = &ended.changes[..] else {
        panic!("one upsert, got {:?}", ended.changes);
    };
    assert!(matches!(&**entry, ViewEntry::Marker(marker) if EntryId::Marker(marker.event) == id));
}

#[test]
fn a_failed_and_a_cancelled_one_each_end_their_own_marker() {
    let (mut log, mut state) = running();
    for end in [CompactionStatus::Failed, CompactionStatus::Cancelled] {
        push(
            &mut log,
            &mut state,
            changed(CompactionStatus::Started, None),
        );
        push(&mut log, &mut state, changed(end, None));
    }
    let statuses: Vec<_> = markers(&state).into_iter().map(|(_, s, _)| s).collect();
    assert_eq!(
        statuses,
        [CompactionStatus::Failed, CompactionStatus::Cancelled]
    );
}

#[test]
fn an_end_with_no_start_is_its_own_marker_and_a_second_start_is_ignored() {
    let (mut log, mut state) = running();
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Completed, None),
    );
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    let again = push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    assert_eq!(again.changes.len(), 0, "{:?}", again.changes);
    let statuses: Vec<_> = markers(&state).into_iter().map(|(_, s, _)| s).collect();
    assert_eq!(
        statuses,
        [CompactionStatus::Completed, CompactionStatus::Started]
    );
}

/// A compaction that starts as the turn ends (its start logged before the turn's end) stays open
/// through the end, and its own end, after, closes that marker.
#[test]
fn a_turns_end_leaves_an_open_one_for_its_own_end() {
    let (mut log, mut state) = running();
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    let turn = start_turn_id(&state);
    let checkpoint = log.fresh().unwrap();
    push(&mut log, &mut state, turn_ended(turn, checkpoint).unwrap());
    assert_eq!(markers(&state)[0].1, CompactionStatus::Started);
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Completed, None),
    );
    let statuses: Vec<_> = markers(&state).into_iter().map(|(_, s, _)| s).collect();
    assert_eq!(statuses, [CompactionStatus::Completed]);
}

#[test]
fn the_agents_exit_and_a_switch_each_close_an_open_one() {
    let exited = DetachReason::Exited {
        code: Some(1),
        stderr_tail: String::new(),
    };
    for reason in [DetachReason::Switched, exited] {
        let (mut log, mut state) = running();
        push(
            &mut log,
            &mut state,
            changed(CompactionStatus::Started, None),
        );
        push(&mut log, &mut state, AgentSessionDetached { reason });
        let statuses: Vec<_> = markers(&state).into_iter().map(|(_, s, _)| s).collect();
        assert_eq!(statuses, [CompactionStatus::Cancelled]);
    }
}

/// The host logs a stopped turn's open compaction as `Cancelled` before the turn's end: the
/// marker closes, and the next turn's compaction opens a marker of its own, after that turn's
/// prompt, rather than being ignored as a second start.
#[test]
fn a_stopped_turns_cancelled_end_closes_it_and_the_next_one_opens_anew() {
    let (mut log, mut state) = running();
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Cancelled, None),
    );
    let turn = start_turn_id(&state);
    let checkpoint = log.fresh().unwrap();
    push(&mut log, &mut state, turn_ended(turn, checkpoint).unwrap());
    start_turn(&mut log, "Go on.").unwrap();
    state = fold(log.events());
    let next = push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    assert_eq!(next.changes.len(), 1, "{:?}", next.changes);
    let statuses: Vec<_> = markers(&state).into_iter().map(|(_, s, _)| s).collect();
    assert_eq!(
        statuses,
        [CompactionStatus::Cancelled, CompactionStatus::Started]
    );
}

#[test]
fn a_snapshot_keeps_the_marker_and_its_end_still_finds_it() {
    let (mut log, mut state) = running();
    push(
        &mut log,
        &mut state,
        changed(CompactionStatus::Started, None),
    );
    let mut reopened = round_trip(&state);
    assert_eq!(reopened, state);
    let summary = Some("The lease was reviewed in March.");
    push(
        &mut log,
        &mut reopened,
        changed(CompactionStatus::Completed, summary),
    );
    let [(_, CompactionStatus::Completed, Some(text))] = &markers(&reopened)[..] else {
        panic!("one completed marker, got {:?}", markers(&reopened));
    };
    assert_eq!(Some(text.as_str()), summary);
    // The whole log folded from its start agrees.
    assert_eq!(fold(log.events()), reopened);
}

/// The turn the thread is running.
#[cfg(test)]
fn start_turn_id(state: &StreamState) -> clauseo_protocol::TurnId {
    state
        .entries()
        .values()
        .find_map(|entry| match entry {
            ViewEntry::UserMessage(user) => Some(user.turn),
            _ => None,
        })
        .unwrap()
}
