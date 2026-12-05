//! The agent's compaction updates, logged as `CompactionChanged`: its opening, then how it ended
//! (completed, failed or cancelled), which the reducer folds into the one marker. The summary is
//! the one on its closing update (claude-agent-acp's cleaned text), else the chunks it streamed. A
//! replayed compaction (`session/load` replays each past one as a closing update) is dropped: the
//! log already has it. So is a second closing update for a compaction that already ended, which
//! claude-agent-acp can send when the SDK repeats its result.
//!
//! A turn that ends cancelled ends its open compactions as `Cancelled` (`turn_cancelled`): the
//! agent's own end after the cancel is `Late` and dropped, so without this the marker would stay
//! open until the agent exits.

use clauseo_acp::AgentUpdate;
use clauseo_protocol::{CompactionStatus, ContentBlock, ThreadId};

use super::super::super::Actor;
use super::{Context, agent, commit};
use crate::build;
use crate::error::Error;
use crate::log_file::Cause;

/// Logs `update`, a compaction update, unless it is replayed or repeats an end.
pub(super) fn on_update(
    actor: &mut Actor,
    thread: ThreadId,
    update: AgentUpdate,
    context: Context,
) -> Result<(), Error> {
    if matches!(context, Context::Outside { replay: true }) {
        return Ok(());
    }
    match update {
        AgentUpdate::CompactionStarted { acp_id } => {
            if let Some(agent) = agent(actor, thread) {
                agent.compaction.remove(&acp_id);
                agent.compaction_ended.remove(&acp_id);
                agent.compaction_open.insert(acp_id);
            }
            let built = build::compaction_changed(CompactionStatus::Started, None);
            commit(actor, thread, [built.value.into()], built.blobs)
        }
        AgentUpdate::CompactionSummaryChunk { acp_id, content } => {
            if let (Some(agent), ContentBlock::Text { text }) = (agent(actor, thread), content) {
                agent.compaction.entry(acp_id).or_default().push_str(&text);
            }
            Ok(())
        }
        AgentUpdate::CompactionEnded {
            acp_id,
            outcome,
            summary,
        } => {
            let Some(agent) = agent(actor, thread) else {
                return Ok(());
            };
            let streamed = agent.compaction.remove(&acp_id);
            agent.compaction_open.remove(&acp_id);
            if !agent.compaction_ended.insert(acp_id) {
                tracing::debug!(%thread, "a compaction's end came again");
                return Ok(());
            }
            if outcome != CompactionStatus::Completed {
                tracing::warn!(%thread, ?outcome, "a compaction did not complete");
            }
            let summary = match outcome {
                // The closing update's summary is the agent's cleaned text; the chunks are raw.
                CompactionStatus::Completed => {
                    summary.or(streamed.filter(|text| !text.trim().is_empty()))
                }
                CompactionStatus::Started
                | CompactionStatus::Failed
                | CompactionStatus::Cancelled
                | CompactionStatus::Unknown => None,
            };
            let built = build::compaction_changed(outcome, summary);
            commit(actor, thread, [built.value.into()], built.blobs)
        }
        AgentUpdate::MessageChunk { .. }
        | AgentUpdate::ToolCall(_)
        | AgentUpdate::ToolCallUpdate { .. }
        | AgentUpdate::Plan(_)
        | AgentUpdate::Commands(_)
        | AgentUpdate::CurrentMode { .. }
        | AgentUpdate::ConfigOptions(_)
        | AgentUpdate::SessionTitle { .. }
        | AgentUpdate::Usage { .. }
        | AgentUpdate::Notice { .. } => Ok(()),
    }
}

/// `thread`'s turn ended cancelled: each compaction still open ended with it, logged as one
/// `Cancelled` (the reducer keeps one open marker). An end the agent sends for one later is
/// dropped as a repeat.
pub(in super::super) fn turn_cancelled(actor: &mut Actor, thread: ThreadId) {
    let Some(agent) = agent(actor, thread) else {
        return;
    };
    if agent.compaction_open.is_empty() {
        return;
    }
    for acp_id in std::mem::take(&mut agent.compaction_open) {
        agent.compaction.remove(&acp_id);
        agent.compaction_ended.insert(acp_id);
    }
    let built = build::compaction_changed(CompactionStatus::Cancelled, None);
    if let Err(error) = commit(actor, thread, [built.value.into()], built.blobs) {
        tracing::warn!(%thread, error = %Cause(&error), "a cancelled compaction's end was not logged");
    }
}
