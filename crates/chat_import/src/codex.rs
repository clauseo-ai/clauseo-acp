//! One Codex session file (`rollout-<time>-<id>.jsonl`): one JSON object a line, each
//! `{timestamp, type, payload}`. `session_meta` gives the id and the start; `event_msg` lines
//! of payload type `user_message` and `agent_message` are what the lawyer saw, and are kept,
//! each a message of its own; a prompt's attachments (`local_images` by file name, `images` as
//! "an image") are noted, never read, so an image-only prompt stays.
//! A file with none of those (an older Codex) falls back to `response_item` messages (`role`
//! user or assistant, `content` blocks `input_text` / `output_text`), less the context Codex
//! writes as a user message for itself. Older files that carry the item itself on the line,
//! with no `payload`, are read the same way. Every other line type is skipped, so a new one
//! Codex adds changes nothing.

use std::io::BufRead;

use serde::Deserialize;

use crate::jsonl::each_line;
use crate::text::{is_app_prompt, push, title_of};
use crate::time::parse_rfc3339;
use crate::{App, Chat, Message, ReadError, Role};

#[derive(Debug, Default, Deserialize)]
struct Line {
    #[serde(default)]
    timestamp: Option<String>,
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    payload: Option<Payload>,
    // an older file's item, on the line itself
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    role: Option<String>,
    #[serde(default)]
    content: Option<Vec<Block>>,
}

#[derive(Debug, Default, Deserialize)]
struct Payload {
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    timestamp: Option<String>,
    #[serde(default)]
    role: Option<String>,
    #[serde(default)]
    content: Option<Vec<Block>>,
    #[serde(default)]
    message: Option<String>,
    // `user_message`'s attachments: images by URL (or inline data), and files on this computer
    // by path; noted by name, never read.
    #[serde(default)]
    images: Option<Vec<serde_json::Value>>,
    #[serde(default)]
    local_images: Option<Vec<serde_json::Value>>,
}

#[derive(Debug, Deserialize)]
struct Block {
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

/// The chat in one session file; `fallback_id` (from the file's name) when its lines name
/// none, `title` from Codex's own index when it has one. `Ok(None)` when no line read.
pub(crate) fn chat(
    read: &mut dyn BufRead,
    fallback_id: Option<&str>,
    title: Option<&str>,
) -> Result<(Option<Chat>, u64), ReadError> {
    let mut id: Option<String> = None;
    let mut started: Option<i64> = None;
    let mut last: Option<i64> = None;
    let mut shown: Vec<Message> = Vec::new();
    let mut items: Vec<Message> = Vec::new();
    let mut lines = 0u64;
    let skipped = each_line(read, &mut |bytes| {
        let Ok(line) = serde_json::from_slice::<Line>(bytes) else {
            return;
        };
        lines += 1;
        let at = line.timestamp.as_deref().and_then(parse_rfc3339);
        if at.is_some() {
            last = at;
        }
        let (kind, payload) = if let Some(payload) = line.payload {
            (line.kind.unwrap_or_default(), payload)
        } else {
            let item = Payload {
                kind: line.kind,
                id: line.id,
                role: line.role,
                content: line.content,
                ..Payload::default()
            };
            ("response_item".to_owned(), item)
        };
        match (kind.as_str(), payload.kind.as_deref()) {
            ("session_meta", _) | ("response_item", None) if id.is_none() => {
                id = payload.id.filter(|id| !id.is_empty());
                started = payload.timestamp.as_deref().and_then(parse_rfc3339).or(at);
            }
            ("event_msg", Some("user_message")) => {
                let mut message = said(Role::You, payload.message.unwrap_or_default(), at);
                message.attachments = attached(
                    payload.local_images.as_deref().unwrap_or_default(),
                    payload.images.as_deref().map_or(0, <[_]>::len),
                );
                push(&mut shown, message);
            }
            ("event_msg", Some("agent_message")) => {
                let text = payload.message.unwrap_or_default();
                push(&mut shown, said(Role::Assistant, text, at));
            }
            ("response_item", Some("message")) => {
                let role = match payload.role.as_deref() {
                    Some("user") => Role::You,
                    Some("assistant") => Role::Assistant,
                    _ => return,
                };
                let blocks = payload.content.iter().flatten();
                let text: Vec<&str> = blocks
                    .clone()
                    .filter(|b| matches!(b.kind.as_deref(), Some("input_text" | "output_text")))
                    .filter_map(|b| b.text.as_deref())
                    .filter(|t| !(role == Role::You && is_app_prompt(t)))
                    .collect();
                let images = blocks
                    .filter(|b| b.kind.as_deref() == Some("input_image"))
                    .count();
                let mut message = said(role, text.join("\n\n"), at);
                message.attachments = attached(&[], images);
                push(&mut items, message);
            }
            _ => {}
        }
    })?;
    if lines == 0 {
        return Ok((None, skipped));
    }
    let messages = if shown.is_empty() { items } else { shown };
    let Some(id) = id.or_else(|| fallback_id.map(str::to_owned)) else {
        return Ok((None, skipped));
    };
    let chat = Chat {
        app: App::Codex,
        id,
        title: title_of(title, &messages),
        created_ms: started.or_else(|| messages.iter().find_map(|m| m.at_ms)),
        updated_ms: last,
        messages,
    };
    Ok((Some(chat), skipped))
}

fn said(role: Role, text: String, at_ms: Option<i64>) -> Message {
    Message {
        role,
        text,
        at_ms,
        attachments: Vec::new(),
    }
}

/// What a prompt attached, by name: each file on this computer by its file name (the path is
/// never read), and `images` more with none as "an image" (or "N images").
fn attached(local: &[serde_json::Value], images: usize) -> Vec<String> {
    let mut names: Vec<String> = local
        .iter()
        .filter_map(serde_json::Value::as_str)
        .filter_map(|path| path.rsplit(['/', '\\']).next())
        .filter(|name| !name.trim().is_empty())
        .map(str::to_owned)
        .collect();
    match images {
        0 => {}
        1 => names.push("an image".to_owned()),
        n => names.push(format!("{n} images")),
    }
    names
}

/// The id in a session file's name, `rollout-2025-05-07T17-24-21-<uuid>.jsonl`: its last 36
/// characters before `.jsonl`.
pub(crate) fn id_in_name(name: &str) -> Option<&str> {
    let stem = name.strip_suffix(".jsonl")?;
    let start = stem.len().checked_sub(36)?;
    let id = stem.get(start..)?;
    (id.bytes().filter(|&b| b == b'-').count() == 4
        && id.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit()))
    .then_some(id)
}

/// The thread names in Codex's `session_index.jsonl` (`{id, thread_name, updated_at}` a line,
/// appended over time: the last line of an id wins).
pub(crate) fn names(read: &mut dyn BufRead) -> std::collections::HashMap<String, String> {
    #[derive(Deserialize)]
    struct Entry {
        id: String,
        #[serde(default)]
        thread_name: Option<String>,
    }
    let mut names = std::collections::HashMap::new();
    let _skipped = each_line(read, &mut |bytes| {
        if let Ok(entry) = serde_json::from_slice::<Entry>(bytes)
            && let Some(name) = entry.thread_name.filter(|n| !n.trim().is_empty())
        {
            names.insert(entry.id, name);
        }
    });
    names
}
