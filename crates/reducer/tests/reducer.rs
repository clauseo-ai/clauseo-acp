//! The reducer's tests, in one test binary so an edit relinks one: the thread fold, message
//! text, the view, snapshots, and property tests over generated logs.

#![forbid(clippy::disallowed_methods, clippy::disallowed_types)]

#[cfg(test)]
#[path = "support/events.rs"]
pub mod events;
#[cfg(test)]
#[path = "support/fixtures.rs"]
pub mod fixtures;
#[cfg(test)]
#[path = "support/helpers.rs"]
pub mod helpers;

#[path = "reducer/asks_status.rs"]
mod asks_status;
#[path = "reducer/code_mode.rs"]
mod code_mode;
#[path = "reducer/compaction.rs"]
mod compaction;
#[path = "reducer/field_updates.rs"]
mod field_updates;
#[path = "reducer/fold.rs"]
mod fold;
#[path = "reducer/fold_edges.rs"]
mod fold_edges;
#[path = "reducer/handoff.rs"]
mod handoff;
#[path = "reducer/helpers.rs"]
mod helpers_fold;
#[path = "reducer/idle_stop.rs"]
mod idle_stop;
#[path = "reducer/notice_kind.rs"]
mod notice_kind;
#[path = "reducer/orders.rs"]
mod orders;
#[path = "reducer/props.rs"]
mod props;
#[path = "reducer/queued.rs"]
mod queued;
#[path = "reducer/queued_hold.rs"]
mod queued_hold;
#[path = "reducer/queued_order.rs"]
mod queued_order;
#[path = "reducer/resuming.rs"]
mod resuming;
#[path = "reducer/retry.rs"]
mod retry;
#[path = "reducer/snapshot.rs"]
mod snapshot;
#[path = "reducer/steer.rs"]
mod steer;
#[path = "reducer/step_ran_with.rs"]
mod step_ran_with;
#[path = "reducer/stream_kinds.rs"]
mod stream_kinds;
#[path = "reducer/text.rs"]
mod text;
#[path = "reducer/times.rs"]
mod times;
#[path = "reducer/tool_times.rs"]
mod tool_times;
#[path = "reducer/triage.rs"]
mod triage;
#[path = "reducer/unsent.rs"]
mod unsent;
#[path = "reducer/unstarted.rs"]
mod unstarted;
#[path = "reducer/view.rs"]
mod view;
#[path = "reducer/views.rs"]
mod views;
#[path = "reducer/web.rs"]
mod web;
