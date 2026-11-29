//! The interactive views of a thread: each `InteractiveViewShown` becomes its own
//! `InteractiveView` entry, one per version, where it was shown. The state keeps each view's id
//! (a second event of the same version is a duplicate) and the latest version of each name.

use clauseo_protocol::{
    EntryId, InteractiveViewEntry, InteractiveViewShown, Seq, Timestamp, ViewEntry,
};

use super::insert_new;
use crate::Applied;
use crate::change::Anomaly;
use crate::state::ThreadState;

/// A new entry at `seq` for this version of the view, shown at `ts`.
pub(super) fn shown(
    state: &mut ThreadState,
    seq: Seq,
    ts: Timestamp,
    event: &InteractiveViewShown,
    out: &mut Applied,
) {
    if state.index.views.contains_key(&event.view) {
        out.anomalies.push(Anomaly::Duplicate {
            event: "interactive_view_shown",
            target: EntryId::InteractiveView(event.view),
        });
        return;
    }
    state.index.views.insert(event.view, seq);
    state.index.note_view_version(&event.name, event.version);
    let entry = InteractiveViewEntry {
        order: seq,
        view: event.view,
        turn: event.turn,
        name: event.name.clone(),
        version: event.version,
        title: event.title.clone(),
        html: event.html.clone(),
        checked: event.checked,
        shown_at: ts,
    };
    insert_new(state, seq, ViewEntry::InteractiveView(Box::new(entry)), out);
}
