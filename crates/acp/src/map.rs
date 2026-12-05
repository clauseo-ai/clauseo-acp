//! Agent traffic into `protocol`'s types: one function per thing, no I/O and no state.

mod claude_mcp;
mod content;
mod describe;
pub(crate) mod helpers;
mod limit;
mod mcp_startup;
mod session;
pub(crate) mod task;
mod too_long;
mod tool;

pub use session::codex_resumed_model;

#[cfg(test)]
mod tests;

use std::path::Path;

use agent_client_protocol::schema::MaybeUndefined;
use agent_client_protocol::schema::v1 as acp;
use clauseo_protocol::{
    AgentSessionId, CompactString, CompactionStatus, ContentBlock, Cost, Count, Finite,
};
use serde_json::Value;

use crate::event::{AcpEvent, AgentUpdate, MessageRole, Origin, ProtocolWarning};

pub(crate) use content::{prompt_block, split_text};
pub use describe::model_line;
pub(crate) use limit::{Failure, session_failure};
pub(crate) use session::{agent_info, config_options, modes, stop_reason};
pub(crate) use too_long::rpc_says_too_long;

/// The `sessionUpdate` names this crate maps: every stable variant of schema 1.11.0, and the
/// unstable `plan_update` and `plan_removed` codex-acp sends. Anything else (the AIR
/// `subagent_*` and `async_task_*` updates, a newer variant) is skipped with
/// [`ProtocolWarning::UnknownUpdate`] before the update is decoded, with one exception: on a
/// connection with `ConnectOptions::helper_sessions`, `subagent_spawned` and
/// `subagent_state_update` are read from the raw JSON instead (`map/helpers.rs`). Clauseo
/// advertises no ACP `subagents`: claude-agent-acp sends a helper's steps as these kinds on the
/// lead's session, stamped, and [`helper`] reads the stamp; codex-acp, asked for helper
/// sessions, sends them as these kinds on the helper's own session id.
pub(crate) const KNOWN_UPDATES: [&str; 16] = [
    "user_message_chunk",
    "agent_message_chunk",
    "agent_thought_chunk",
    "tool_call",
    "tool_call_update",
    "plan",
    "available_commands_update",
    "current_mode_update",
    "config_option_update",
    "session_info_update",
    "usage_update",
    "notice",
    "compaction_update",
    "compaction_summary_chunk",
    "plan_update",
    "plan_removed",
];

/// The ACP content block types schema 1.11.0 decodes.
const KNOWN_BLOCKS: [&str; 5] = ["text", "image", "audio", "resource_link", "resource"];

/// Where a content block of a type the SDK cannot decode sat in an update.
#[derive(Debug, PartialEq)]
pub(crate) enum Quarantined {
    /// The `content` of a message or summary chunk.
    Chunk(ContentBlock),
    /// Item `index` of a tool call's `content` list.
    ToolContent(usize, ContentBlock),
}

/// Replaces each content block whose `type` the SDK does not know with an empty text block, so
/// the update still decodes, and returns each one as `ContentBlock::Unsupported` holding the
/// block's JSON. Looks only where a block can sit; an update with none allocates nothing.
pub(crate) fn quarantine_unknown_blocks(update: &mut Value) -> Vec<Quarantined> {
    let mut found = Vec::new();
    let Some(update) = update.as_object_mut() else {
        return found;
    };
    match update.get("sessionUpdate").and_then(Value::as_str) {
        Some(
            "user_message_chunk"
            | "agent_message_chunk"
            | "agent_thought_chunk"
            | "compaction_summary_chunk",
        ) => {
            if let Some(block) = update.get_mut("content")
                && let Some(unknown) = take_unknown(block)
            {
                found.push(Quarantined::Chunk(unknown));
            }
        }
        Some("tool_call" | "tool_call_update") => {
            let items = update.get_mut("content").and_then(Value::as_array_mut);
            for (index, item) in items.into_iter().flatten().enumerate() {
                if item.get("type").and_then(Value::as_str) == Some("content")
                    && let Some(block) = item.get_mut("content")
                    && let Some(unknown) = take_unknown(block)
                {
                    found.push(Quarantined::ToolContent(index, unknown));
                }
            }
        }
        Some("compaction_update") => {
            // The summary list is not mapped (the summary chunks are); an unknown block in it
            // must not fail the status.
            let items = update.get_mut("summary").and_then(Value::as_array_mut);
            for block in items.into_iter().flatten() {
                drop(take_unknown(block));
            }
        }
        _ => {}
    }
    found
}

fn take_unknown(block: &mut Value) -> Option<ContentBlock> {
    let kind = block.get("type").and_then(Value::as_str)?;
    if KNOWN_BLOCKS.contains(&kind) {
        return None;
    }
    let kind = kind.to_owned();
    let whole = std::mem::replace(block, serde_json::json!({"type": "text", "text": ""}));
    Some(content::unsupported(kind, &whole))
}

/// Maps one decoded `session/update` into events, pushed onto `out`. `cwd` is the session's
/// folder, for tool locations; `shown_plan` the session's shown item plan, which a plan update
/// changes; `quarantined` the blocks [`quarantine_unknown_blocks`] took out. The last event
/// takes `session`; only an update that makes several events clones it.
pub(crate) fn update(
    session: AgentSessionId,
    origin: Origin,
    update: acp::SessionUpdate,
    (cwd, shown_plan): (Option<&Path>, &mut Option<CompactString>),
    quarantined: Vec<Quarantined>,
    out: &mut Vec<AcpEvent>,
) {
    let mut quarantined = quarantined.into_iter();
    let mapped = match update {
        acp::SessionUpdate::UserMessageChunk(chunk) => {
            let role = MessageRole::User;
            return chunks(session, origin, role, chunk, quarantined.next(), out);
        }
        acp::SessionUpdate::AgentMessageChunk(chunk) => {
            let role = MessageRole::Answer;
            return chunks(session, origin, role, chunk, quarantined.next(), out);
        }
        acp::SessionUpdate::AgentThoughtChunk(chunk) => {
            let role = MessageRole::Thought;
            return chunks(session, origin, role, chunk, quarantined.next(), out);
        }
        acp::SessionUpdate::ToolCall(call) => {
            // codex-acp's report of an MCP server that did not start is no step.
            if let Some(warning) = mcp_startup::failed_call(&call) {
                return out.push(warning_event(Some(session), warning));
            }
            AgentUpdate::ToolCall(tool::tool_call(call, cwd, tool_blocks(quarantined)))
        }
        acp::SessionUpdate::ToolCallUpdate(update) => {
            if let Some(warning) = mcp_startup::failed_update(&update) {
                return out.push(warning_event(Some(session), warning));
            }
            AgentUpdate::ToolCallUpdate {
                acp_id: CompactString::from(&*update.tool_call_id.0),
                patch: tool::patch(update.fields, cwd, tool_blocks(quarantined)),
            }
        }
        acp::SessionUpdate::Plan(plan) => {
            // The whole plan replaces any item plan, so no later removal empties it.
            *shown_plan = None;
            AgentUpdate::Plan(session::plan(plan.entries))
        }
        acp::SessionUpdate::AvailableCommandsUpdate(update) => {
            AgentUpdate::Commands(session::commands(update.available_commands))
        }
        acp::SessionUpdate::CurrentModeUpdate(update) => AgentUpdate::CurrentMode {
            mode_id: CompactString::from(&*update.current_mode_id.0),
        },
        acp::SessionUpdate::ConfigOptionUpdate(update) => {
            match session::config_options(update.config_options) {
                Ok(options) => AgentUpdate::ConfigOptions(options),
                Err(error) => {
                    return out.push(invalid(Some(session), Some("config_option_update"), error));
                }
            }
        }
        acp::SessionUpdate::SessionInfoUpdate(update) => {
            let failure = update
                .meta
                .as_ref()
                .and_then(limit::session_failure)
                .map(|failure| failure_event(session.clone(), origin, failure));
            let title = match update.title {
                MaybeUndefined::Value(title) => Some(Some(title)),
                MaybeUndefined::Null => Some(None),
                MaybeUndefined::Undefined => None,
            };
            match (failure, title) {
                (Some(event), Some(title)) => {
                    out.push(event);
                    AgentUpdate::SessionTitle { title }
                }
                (Some(event), None) => return out.push(event),
                (None, Some(title)) => AgentUpdate::SessionTitle { title },
                (None, None) => return,
            }
        }
        acp::SessionUpdate::UsageUpdate(update) => return usage(session, origin, update, out),
        acp::SessionUpdate::Notice(notice) => return notice_event(session, origin, notice, out),
        acp::SessionUpdate::CompactionUpdate(update) => match compaction(&update) {
            Ok(update) => update,
            Err(error) => {
                return out.push(invalid(Some(session), Some("compaction_update"), error));
            }
        },
        acp::SessionUpdate::CompactionSummaryChunk(chunk) => {
            let acp_id = CompactString::from(&*chunk.compaction_id.0);
            let block = match quarantined.next() {
                Some(Quarantined::Chunk(block)) => block,
                Some(Quarantined::ToolContent(..)) | None => content::block(chunk.content),
            };
            return push_parts(
                block,
                (session, acp_id),
                out,
                |(session, acp_id), content| {
                    let update = AgentUpdate::CompactionSummaryChunk { acp_id, content };
                    update_event(session, origin, update)
                },
            );
        }
        acp::SessionUpdate::PlanUpdate(update) => match session::plan_update(update, shown_plan) {
            Some(update) => update,
            // A markdown or file plan: no protocol type yet.
            None => return out.push(unknown(Some(session), "plan_update")),
        },
        acp::SessionUpdate::PlanRemoved(removed) => {
            match session::plan_removed(&removed, shown_plan) {
                Some(update) => update,
                None => return,
            }
        }
        other => {
            let whole = serde_json::to_value(&other).unwrap_or_default();
            let name = whole.get("sessionUpdate").and_then(Value::as_str);
            let event = if let Some(name) = name {
                unknown(Some(session), name)
            } else {
                let error = "an update newer than schema 1.11.0".to_owned();
                invalid(Some(session), None, error)
            };
            return out.push(event);
        }
    };
    out.push(update_event(session, origin, mapped));
}

/// The helper an update belongs to: its `_meta.claudeCode.parentToolUseId` when that is a
/// non-empty string, else `None`. `update` is the raw `update` object, read before decoding.
/// claude-agent-acp 0.110.1 sets the stamp in `stampParentToolUseId` (`dist/sdk-to-acp.js:9-17`)
/// on the updates it makes from a helper's messages (`:169-170`, `:275-276`, `:398`,
/// `:460-461`, `:505-506`, `:599-600`). Allocates nothing for an update without the stamp.
pub(crate) fn helper(update: &Value) -> Option<CompactString> {
    let stamp = update
        .get("_meta")?
        .get("claudeCode")?
        .get("parentToolUseId")?;
    stamp
        .as_str()
        .filter(|id| !id.is_empty())
        .map(CompactString::from)
}

/// The helper a `tool_call_update` says runs in the background: its `toolCallId` when its
/// `_meta.claudeCode.toolResponse.isAsync` is `true`, else `None`. `update` is the raw `update`
/// object, read before decoding. claude-agent-acp 0.110.1 keeps `isAsync` of the call's result in
/// `toolResponseMarkers` (`dist/tool-calls/content.js:198-208`) and sends it on the call's
/// `tool_call_update` (`dist/tool-calls/renderer.js:425-436`). Allocates nothing without it.
pub(crate) fn helper_in_background(update: &Value) -> Option<CompactString> {
    let meta = update
        .get("_meta")?
        .get("claudeCode")?
        .get("toolResponse")?;
    if meta.get("isAsync").and_then(Value::as_bool) != Some(true)
        || update.get("sessionUpdate").and_then(Value::as_str) != Some("tool_call_update")
    {
        return None;
    }
    update
        .get("toolCallId")
        .and_then(Value::as_str)
        .map(CompactString::from)
}

/// Turns each [`AcpEvent::Update`] in `events` into [`AcpEvent::HelperUpdate`] naming `helper`;
/// every other event stays as it is.
pub(crate) fn helper_updates(helper: &CompactString, events: &mut Vec<AcpEvent>) {
    let all = std::mem::take(events);
    *events = all
        .into_iter()
        .map(|event| match event {
            AcpEvent::Update {
                session,
                origin,
                update,
            } => AcpEvent::HelperUpdate {
                session,
                origin,
                helper: helper.clone(),
                update,
            },
            other @ (AcpEvent::HelperUpdate { .. }
            | AcpEvent::HelperInBackground { .. }
            | AcpEvent::HelperSpawned { .. }
            | AcpEvent::HelperAnswer { .. }
            | AcpEvent::HelperEnded { .. }
            | AcpEvent::HelperSettled { .. }
            | AcpEvent::PermissionRequested { .. }
            | AcpEvent::ElicitationRequested { .. }
            | AcpEvent::ElicitationCompleted { .. }
            | AcpEvent::Limit { .. }
            | AcpEvent::TooLong { .. }
            | AcpEvent::ConnectionLost { .. }
            | AcpEvent::Warning { .. }
            | AcpEvent::UpdateSkipped { .. }) => other,
        })
        .collect();
}

fn update_event(session: AgentSessionId, origin: Origin, update: AgentUpdate) -> AcpEvent {
    AcpEvent::Update {
        session,
        origin,
        update,
    }
}

fn chunks(
    session: AgentSessionId,
    origin: Origin,
    role: MessageRole,
    chunk: acp::ContentChunk,
    quarantined: Option<Quarantined>,
    out: &mut Vec<AcpEvent>,
) {
    let acp_message_id = chunk.message_id.map(|id| CompactString::from(&*id.0));
    let block = match quarantined {
        Some(Quarantined::Chunk(block)) => block,
        Some(Quarantined::ToolContent(..)) | None => content::block(chunk.content),
    };
    let shared = (session, acp_message_id);
    push_parts(block, shared, out, |(session, acp_message_id), content| {
        let update = AgentUpdate::MessageChunk {
            role,
            acp_message_id,
            content,
        };
        update_event(session, origin, update)
    });
}

/// The usage, then Claude's rate limit when its `_meta` carries one.
fn usage(
    session: AgentSessionId,
    origin: Origin,
    update: acp::UsageUpdate,
    out: &mut Vec<AcpEvent>,
) {
    let cost = update.cost.and_then(|cost| {
        Finite::new(cost.amount).map(|amount| Cost {
            amount,
            currency: cost.currency,
        })
    });
    let usage = AgentUpdate::Usage {
        used: Count::clamped(update.used),
        size: Count::clamped(update.size),
        cost,
    };
    match update.meta.as_ref().and_then(limit::rate_limit) {
        Some(signal) => {
            out.push(update_event(session.clone(), origin, usage));
            out.push(match signal {
                Ok(signal) => AcpEvent::Limit {
                    session,
                    origin,
                    signal,
                },
                Err(warning) => warning_event(Some(session), warning),
            });
        }
        None => out.push(update_event(session, origin, usage)),
    }
}

fn compaction(update: &acp::CompactionUpdate) -> Result<AgentUpdate, String> {
    let acp_id = CompactString::from(&*update.compaction_id.0);
    let outcome = match &update.status {
        acp::CompactionStatus::InProgress => return Ok(AgentUpdate::CompactionStarted { acp_id }),
        acp::CompactionStatus::Completed => CompactionStatus::Completed,
        acp::CompactionStatus::Failed => CompactionStatus::Failed,
        acp::CompactionStatus::Cancelled => CompactionStatus::Cancelled,
        acp::CompactionStatus::Other(_) | _ => {
            return Err(format!("unknown compaction status {:?}", update.status));
        }
    };
    let summary = match &update.summary {
        MaybeUndefined::Value(blocks) => summary_text(blocks),
        MaybeUndefined::Null | MaybeUndefined::Undefined => None,
    };
    Ok(AgentUpdate::CompactionEnded {
        acp_id,
        outcome,
        summary,
    })
}

/// The text blocks of a compaction's `summary`, joined; `None` when they hold only blank text.
/// Other blocks are left out: a summary is words.
fn summary_text(blocks: &[acp::ContentBlock]) -> Option<String> {
    let text: String = blocks
        .iter()
        .filter_map(|block| match block {
            acp::ContentBlock::Text(text) => Some(text.text.as_str()),
            acp::ContentBlock::Image(_)
            | acp::ContentBlock::Audio(_)
            | acp::ContentBlock::ResourceLink(_)
            | acp::ContentBlock::Resource(_)
            | _ => None,
        })
        .collect();
    (!text.trim().is_empty()).then_some(text)
}

/// Pushes the event `make` builds for each part of `block`: a text block over 1 MiB in several
/// parts, any other block as itself. The one part of a block that is not split takes `shared`;
/// the parts of a split block each get a clone.
fn push_parts<T: Clone>(
    block: ContentBlock,
    shared: T,
    out: &mut Vec<AcpEvent>,
    make: impl Fn(T, ContentBlock) -> AcpEvent,
) {
    match block {
        ContentBlock::Text { text } if text.len() > content::MAX_TEXT_CHUNK_BYTES => {
            for text in split_text(&text) {
                out.push(make(shared.clone(), ContentBlock::Text { text }));
            }
        }
        block @ (ContentBlock::Text { .. }
        | ContentBlock::Image { .. }
        | ContentBlock::Audio { .. }
        | ContentBlock::ResourceLink { .. }
        | ContentBlock::Resource { .. }
        | ContentBlock::Unsupported { .. }) => out.push(make(shared, block)),
    }
}

/// The tool-content blocks among `quarantined`, by item index.
fn tool_blocks(quarantined: impl Iterator<Item = Quarantined>) -> Vec<(usize, ContentBlock)> {
    quarantined
        .filter_map(|item| match item {
            Quarantined::ToolContent(index, block) => Some((index, block)),
            Quarantined::Chunk(_) => None,
        })
        .collect()
}

/// The event an update's `sessionFailure` makes.
fn failure_event(session: AgentSessionId, origin: Origin, failure: Failure) -> AcpEvent {
    match failure {
        Failure::Limit(signal) => AcpEvent::Limit {
            session,
            origin,
            signal,
        },
        Failure::TooLong(kind) => AcpEvent::TooLong {
            session,
            origin,
            kind,
        },
        Failure::Connection(lost) => AcpEvent::ConnectionLost {
            session,
            origin,
            lost,
        },
        // codex-acp sends one on an update only for a turn other than the running one, or after
        // the prompt's answer: it ends no turn, so it stays a warning, as it was.
        Failure::Failed(failed) => warning_event(
            Some(session),
            ProtocolWarning::SessionFailure {
                category: failed.category,
                severity: Some("error".to_owned()),
                title: failed.title,
            },
        ),
        Failure::Warning(warning) => warning_event(Some(session), warning),
    }
}

/// `notice` as an update, except Claude's report of MCP servers that did not start: a warning per
/// server instead, as codex-acp's report is (`claude_mcp.rs`).
fn notice_event(
    session: AgentSessionId,
    origin: Origin,
    notice: acp::Notice,
    out: &mut Vec<AcpEvent>,
) {
    match claude_mcp::failed(&notice) {
        Some(warnings) => {
            for warning in warnings {
                out.push(warning_event(Some(session.clone()), warning));
            }
        }
        None => out.push(update_event(session, origin, session::notice(notice))),
    }
}

/// A warning, about `session` when it is known.
pub(crate) fn warning_event(session: Option<AgentSessionId>, warning: ProtocolWarning) -> AcpEvent {
    AcpEvent::Warning { session, warning }
}

pub(crate) fn unknown(session: Option<AgentSessionId>, name: &str) -> AcpEvent {
    let name = name.to_owned();
    warning_event(session, ProtocolWarning::UnknownUpdate { name })
}

pub(crate) fn invalid(
    session: Option<AgentSessionId>,
    name: Option<&str>,
    error: String,
) -> AcpEvent {
    let name = name.map(str::to_owned);
    warning_event(session, ProtocolWarning::InvalidUpdate { name, error })
}
