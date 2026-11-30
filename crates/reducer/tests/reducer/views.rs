//! Interactive views: each `InteractiveViewShown` makes its own entry at its `seq`, a repeat of
//! the same version is a duplicate, `ThreadState::view_version` gives a name's latest version,
//! and a snapshot keeps the entries and rebuilds the versions.

use clauseo_protocol::{
    BlobHash, BlobRef, Count, DomainEvent, EntryId, InteractiveViewEntry, InteractiveViewId,
    InteractiveViewShown, Seq, Timestamp, TurnId, ViewChecked, ViewEntry,
};
use clauseo_reducer::{Anomaly, Applied, StreamState, ViewChange, apply};

use crate::fixtures::{Log, short, start_turn, thread_created};
use crate::helpers::{fold, round_trip};

/// Version `version` of the view `name`, shown in `turn` as `view`.
#[cfg(test)]
pub(crate) fn shown(
    view: InteractiveViewId,
    turn: TurnId,
    name: &str,
    version: u32,
) -> DomainEvent {
    let html = BlobRef::new(
        BlobHash::from_bytes([3; 32]),
        Count::new(900).unwrap(),
        "<!doctype".into(),
    )
    .unwrap();
    InteractiveViewShown {
        view,
        turn,
        name: short(name),
        version,
        title: short("Chronology"),
        html,
        checked: ViewChecked::Checked,
    }
    .into()
}

#[cfg(test)]
fn push(log: &mut Log, state: &mut StreamState, event: DomainEvent) -> Applied {
    apply(state, &log.push(event).unwrap()).unwrap()
}

#[cfg(test)]
fn views(state: &StreamState) -> Vec<&InteractiveViewEntry> {
    state
        .entries()
        .values()
        .filter_map(|entry| match entry {
            ViewEntry::InteractiveView(view) => Some(&**view),
            _ => None,
        })
        .collect()
}

#[test]
fn a_shown_view_is_an_entry_at_its_seq_and_its_versions_count_up() {
    let mut log = Log::thread(91).unwrap();
    log.push(thread_created().unwrap()).unwrap();
    let turn = start_turn(&mut log, "Lay out the chronology.").unwrap();
    let mut state = fold(log.events());
    assert_eq!(state.as_thread().unwrap().view_version("views/a.html"), 0);
    let first: InteractiveViewId = log.fresh().unwrap();
    let order = log.next_seq();
    let out = push(&mut log, &mut state, shown(first, turn, "views/a.html", 1));
    assert!(out.anomalies.is_empty(), "{:?}", out.anomalies);
    let [ViewChange::Upsert(entry)] = out.changes.as_slice() else {
        panic!("one upsert: {:?}", out.changes);
    };
    let ViewEntry::InteractiveView(entry) = &**entry else {
        panic!("{entry:?}");
    };
    assert_eq!(entry.order, Seq::new(order).unwrap());
    assert_eq!(entry.view, first);
    assert_eq!(entry.turn, turn);
    assert_eq!((entry.name.as_str(), entry.version), ("views/a.html", 1));
    assert_eq!(entry.checked, ViewChecked::Checked);
    assert_eq!(
        entry.shown_at,
        Timestamp::new(i64::try_from(order * 1000).unwrap()).unwrap()
    );
    assert_eq!(
        ViewEntry::InteractiveView(entry.clone()).id(),
        EntryId::InteractiveView(first)
    );
    assert_eq!(ViewEntry::InteractiveView(entry.clone()).inline_len(), 0);

    let second: InteractiveViewId = log.fresh().unwrap();
    push(&mut log, &mut state, shown(second, turn, "views/a.html", 2));
    let other: InteractiveViewId = log.fresh().unwrap();
    push(&mut log, &mut state, shown(other, turn, "views/b.html", 1));
    let thread = state.as_thread().unwrap();
    assert_eq!(thread.view_version("views/a.html"), 2);
    assert_eq!(thread.view_version("views/b.html"), 1);
    assert_eq!(thread.view_version("views/c.html"), 0);
    let versions: Vec<_> = views(&state).iter().map(|v| (v.view, v.version)).collect();
    assert_eq!(versions, [(first, 1), (second, 2), (other, 1)]);
    assert_eq!(state, fold(log.events()));
}

#[test]
fn the_same_version_again_is_a_duplicate_and_changes_nothing() {
    let mut log = Log::thread(92).unwrap();
    log.push(thread_created().unwrap()).unwrap();
    let turn = start_turn(&mut log, "Show it.").unwrap();
    let mut state = fold(log.events());
    let view: InteractiveViewId = log.fresh().unwrap();
    push(&mut log, &mut state, shown(view, turn, "views/a.html", 1));
    let again = push(&mut log, &mut state, shown(view, turn, "views/a.html", 1));
    assert!(again.changes.is_empty(), "{:?}", again.changes);
    assert_eq!(
        again.anomalies,
        [Anomaly::Duplicate {
            event: "interactive_view_shown",
            target: EntryId::InteractiveView(view),
        }]
    );
    assert_eq!(views(&state).len(), 1);
}

#[test]
fn a_snapshot_keeps_the_views_and_rebuilds_their_versions() {
    let mut log = Log::thread(93).unwrap();
    log.push(thread_created().unwrap()).unwrap();
    let turn = start_turn(&mut log, "Show it.").unwrap();
    for version in 1..=3 {
        let view: InteractiveViewId = log.fresh().unwrap();
        log.push(shown(view, turn, "views/a.html", version))
            .unwrap();
    }
    let state = fold(log.events());
    let read = round_trip(&state);
    assert_eq!(read, state);
    assert_eq!(read.as_thread().unwrap().view_version("views/a.html"), 3);
    // A view of another version folded after the snapshot still counts up from it.
    let mut read = read;
    let next: InteractiveViewId = log.fresh().unwrap();
    push(&mut log, &mut read, shown(next, turn, "views/a.html", 4));
    assert_eq!(read.as_thread().unwrap().view_version("views/a.html"), 4);
    assert_eq!(read, fold(log.events()));
}
