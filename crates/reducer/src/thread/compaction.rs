//! A compaction as one marker. `Started` inserts it at its own `seq`; the end that follows
//! (`Completed`, `Failed`, `Cancelled`) changes that marker in place, with the summary when it
//! completed, so the thread shows one working line that turns into its result. An end with no
//! open marker (an agent that sends only the end) inserts its own. A second `Started` while one is
//! open leaves the first. The agent's exit, close or switch closes a marker still open as
//! `Cancelled`: the compaction ended with it. A host that stopped without closing it detaches the
//! session as it starts again (`reconcile.rs`), so none stays open for good. A turn's end closes
//! nothing: one that starts as a turn ends (claude-agent-acp's idle compaction) logs its start
//! before the host logs the turn's end, and ends after it. A stopped turn's open compaction gets
//! its `Cancelled` end from the host, before the turn's end.

use clauseo_protocol::{
    CompactionChanged, CompactionStatus, EventId, MarkerKind, Seq, TextOrBlob, Timestamp, ViewEntry,
};

use super::insert_marker;
use crate::Applied;
use crate::change::ViewChange;
use crate::state::ThreadState;

/// Folds `event`.
pub(super) fn changed(
    state: &mut ThreadState,
    seq: Seq,
    event_id: EventId,
    ts: Timestamp,
    event: &CompactionChanged,
    out: &mut Applied,
) {
    match event.status {
        CompactionStatus::Started => {
            if state.index.compacting.is_some() {
                return;
            }
            let kind = MarkerKind::Compaction {
                status: CompactionStatus::Started,
                summary: None,
            };
            insert_marker(state, seq, event_id, ts, kind, out);
            state.index.compacting = Some(seq);
        }
        CompactionStatus::Completed
        | CompactionStatus::Failed
        | CompactionStatus::Cancelled
        | CompactionStatus::Unknown => {
            if !close(state, event.status, event.summary.as_ref(), out) {
                let kind = MarkerKind::Compaction {
                    status: event.status,
                    summary: event.summary.clone(),
                };
                insert_marker(state, seq, event_id, ts, kind, out);
            }
        }
    }
}

/// Closes a compaction still open as `Cancelled`, at the agent's exit, close or switch.
pub(super) fn close_open(state: &mut ThreadState, out: &mut Applied) {
    close(state, CompactionStatus::Cancelled, None, out);
}

/// Ends the open compaction's marker with `status` and `summary`; false when none is open.
fn close(
    state: &mut ThreadState,
    status: CompactionStatus,
    summary: Option<&TextOrBlob>,
    out: &mut Applied,
) -> bool {
    let Some(order) = state.index.compacting.take() else {
        return false;
    };
    let Some(ViewEntry::Marker(marker)) = state.entries.get_mut(&order) else {
        return false;
    };
    marker.kind = MarkerKind::Compaction {
        status,
        summary: summary.cloned(),
    };
    out.changes
        .push(ViewChange::Upsert(Box::new(ViewEntry::Marker(
            marker.clone(),
        ))));
    true
}
