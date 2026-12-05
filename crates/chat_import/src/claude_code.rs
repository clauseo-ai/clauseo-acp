//! One Claude Code session file (`projects/<folder>/<session id>.jsonl`): one JSON object a
//! line. Lines of `type` `user` and `assistant` carry `message.content`, a string or blocks;
//! only `text` blocks stay (tool use, tool results and thinking go), and so do none of a line
//! marked `isMeta` (Claude Code's own) or `isSidechain` (a helper agent's). A user message
//! that is Claude Code's own (a command's output, its caveat, an interruption) goes too. The
//! title is the lawyer's own (`custom-title`), else Claude Code's (`ai-title`, `summary`),
//! else the first words.

use std::io::BufRead;

use serde::Deserialize;

use crate::jsonl::each_line;
use crate::text::{is_app_prompt, one_line, push, title_of};
use crate::time::parse_rfc3339;
use crate::{App, Chat, Message, ReadError, Role};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Line {
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    message: Option<Msg>,
    #[serde(default)]
    is_meta: Option<bool>,
    #[serde(default)]
    is_sidechain: Option<bool>,
    #[serde(default)]
    timestamp: Option<String>,
    #[serde(default)]
    session_id: Option<String>,
    #[serde(default)]
    summary: Option<String>,
    #[serde(default)]
    custom_title: Option<String>,
    #[serde(default)]
    ai_title: Option<String>,
    #[serde(default)]
    title: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Msg {
    #[serde(default)]
    content: Option<Content>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum Content {
    Text(String),
    Blocks(Vec<Block>),
}

#[derive(Debug, Deserialize)]
struct Block {
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

/// The chat in one session file; `fallback_id` (the file's name) when no line names its
/// session. `Ok(None)` when no line read.
pub(crate) fn chat(
    read: &mut dyn BufRead,
    fallback_id: Option<&str>,
) -> Result<(Option<Chat>, u64), ReadError> {
    let mut id: Option<String> = None;
    let mut first: Option<i64> = None;
    let mut last: Option<i64> = None;
    let mut own_title: Option<String> = None;
    let mut ai_title: Option<String> = None;
    let mut messages: Vec<Message> = Vec::new();
    let mut lines = 0u64;
    let skipped = each_line(read, &mut |bytes| {
        let Ok(line) = serde_json::from_slice::<Line>(bytes) else {
            return;
        };
        lines += 1;
        if id.is_none() {
            id = line.session_id.clone().filter(|s| !s.is_empty());
        }
        let at = line.timestamp.as_deref().and_then(parse_rfc3339);
        match line.kind.as_deref() {
            Some("custom-title") => own_title = line.custom_title.or(line.title),
            Some("ai-title") => ai_title = line.ai_title.or(line.title),
            Some("summary") if ai_title.is_none() => ai_title = line.summary,
            Some(kind @ ("user" | "assistant")) => {
                if line.is_meta == Some(true) || line.is_sidechain == Some(true) {
                    return;
                }
                let role = if kind == "user" {
                    Role::You
                } else {
                    Role::Assistant
                };
                let text = match line.message.and_then(|m| m.content) {
                    Some(Content::Text(text)) => text,
                    Some(Content::Blocks(blocks)) => blocks
                        .into_iter()
                        .filter(|b| b.kind.as_deref() == Some("text"))
                        .filter_map(|b| b.text)
                        .collect::<Vec<_>>()
                        .join("\n\n"),
                    None => return,
                };
                if role == Role::You && is_app_prompt(&text) {
                    return;
                }
                first = first.or(at);
                if at.is_some() {
                    last = at;
                }
                let message = Message {
                    role,
                    text,
                    at_ms: at,
                    attachments: Vec::new(),
                };
                push(&mut messages, message);
            }
            _ => {}
        }
    })?;
    if lines == 0 {
        return Ok((None, skipped));
    }
    let Some(id) = id.or_else(|| fallback_id.map(str::to_owned)) else {
        return Ok((None, skipped));
    };
    let title = own_title.filter(|t| !one_line(t).is_empty()).or(ai_title);
    let chat = Chat {
        app: App::ClaudeCode,
        id,
        title: title_of(title.as_deref(), &messages),
        created_ms: first,
        updated_ms: last,
        messages,
    };
    Ok((Some(chat), skipped))
}
