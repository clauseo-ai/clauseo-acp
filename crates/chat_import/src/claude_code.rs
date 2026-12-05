//! One Claude Code session file (`projects/<folder>/<session id>.jsonl`): one JSON object a
//! line. Lines of `type` `user` and `assistant` carry `message.content`, a string or blocks;
//! only `text` blocks stay (tool use, tool results and thinking go), and so do none of a line
//! marked `isMeta` (Claude Code's own), `isSidechain` (a helper agent's) or `isCompactSummary`
//! (the summary Claude Code writes when it compacts a long session). A user message that is
//! Claude Code's own (a command's output, its caveat, an interruption) goes too. The title is
//! the lawyer's own (`custom-title`), else Claude Code's (`ai-title`, `summary`), else the
//! first words.
//!
//! The file is a tree, not a list: each line names its own `uuid` and its `parentUuid`, and a
//! rewind or an edited prompt leaves the abandoned branch in the file and appends the new one.
//! The chat is the branch that ends at the last line of the conversation (a `user` or
//! `assistant` line, not a helper agent's), followed up `parentUuid` (or, where compaction
//! broke the chain, `logicalParentUuid`) to its root; each line is visited once. Lines of one
//! answer share `message.id`: they are one message. A file with no `uuid` (an older Claude
//! Code) is read in file order.

use std::collections::{HashMap, HashSet};
use std::io::BufRead;

use serde::Deserialize;

use crate::jsonl::each_line;
use crate::text::{is_app_prompt, one_line, push, push_part, title_of};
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
    is_compact_summary: Option<bool>,
    #[serde(default)]
    uuid: Option<String>,
    #[serde(default)]
    parent_uuid: Option<String>,
    #[serde(default)]
    logical_parent_uuid: Option<String>,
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
    id: Option<String>,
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

/// A line of the conversation: where it hangs, and what it shows, if anything.
struct Node {
    parent: Option<String>,
    shown: Option<Shown>,
}

/// A message a line shows, and the message id that joins it to its other pieces.
struct Shown {
    message: Message,
    part_of: Option<String>,
}

/// What the file's lines give, before the branch is chosen.
#[derive(Default)]
struct Read {
    id: Option<String>,
    own_title: Option<String>,
    ai_title: Option<String>,
    nodes: HashMap<String, Node>,
    /// The last line of the conversation, a helper agent's left out.
    leaf: Option<String>,
    /// Every shown message in file order, for a file with no `uuid`.
    in_order: Vec<Shown>,
    any_uuid: bool,
    lines: u64,
}

/// The chat in one session file; `fallback_id` (the file's name) when no line names its
/// session. `Ok(None)` when no line read.
pub(crate) fn chat(
    read: &mut dyn BufRead,
    fallback_id: Option<&str>,
) -> Result<(Option<Chat>, u64), ReadError> {
    let mut got = Read::default();
    let skipped = each_line(read, &mut |bytes| {
        if let Ok(line) = serde_json::from_slice::<Line>(bytes) {
            take(&mut got, line);
        }
    })?;
    if got.lines == 0 {
        return Ok((None, skipped));
    }
    let shown = if got.any_uuid {
        branch(&mut got)
    } else {
        std::mem::take(&mut got.in_order)
    };
    let mut messages: Vec<Message> = Vec::new();
    // The message id of the last message kept: a piece joins it only when it is that message's.
    // A piece that said nothing (thinking only) is dropped, so it never names what came last.
    let mut emitted: Option<String> = None;
    for Shown { message, part_of } in shown {
        if part_of.is_some() && part_of == emitted {
            push_part(&mut messages, message);
        } else {
            let before = messages.len();
            push(&mut messages, message);
            if messages.len() > before {
                emitted = part_of;
            }
        }
    }
    let Some(id) = got.id.or_else(|| fallback_id.map(str::to_owned)) else {
        return Ok((None, skipped));
    };
    let title = got
        .own_title
        .filter(|t| !one_line(t).is_empty())
        .or(got.ai_title);
    let chat = Chat {
        app: App::ClaudeCode,
        id,
        title: title_of(title.as_deref(), &messages),
        created_ms: messages.iter().find_map(|m| m.at_ms),
        updated_ms: messages.iter().rev().find_map(|m| m.at_ms),
        messages,
    };
    Ok((Some(chat), skipped))
}

/// Takes one line into `got`.
fn take(got: &mut Read, line: Line) {
    got.lines += 1;
    if got.id.is_none() {
        got.id = line.session_id.clone().filter(|s| !s.is_empty());
    }
    let conversation = matches!(line.kind.as_deref(), Some("user" | "assistant"));
    let sidechain = line.is_sidechain == Some(true);
    let shown = shown_of(&line);
    match line.kind.as_deref() {
        Some("custom-title") => got.own_title = line.custom_title.or(line.title),
        Some("ai-title") => got.ai_title = line.ai_title.or(line.title),
        Some("summary") if got.ai_title.is_none() => got.ai_title = line.summary,
        _ => {}
    }
    let Some(uuid) = line.uuid.filter(|u| !u.is_empty()) else {
        if let Some(shown) = shown {
            got.in_order.push(shown);
        }
        return;
    };
    got.any_uuid = true;
    if conversation && !sidechain {
        got.leaf = Some(uuid.clone());
    }
    let parent = line
        .parent_uuid
        .filter(|p| !p.is_empty())
        .or_else(|| line.logical_parent_uuid.filter(|p| !p.is_empty()));
    got.nodes.entry(uuid).or_insert(Node { parent, shown });
}

/// The message a line shows: `None` for a line of no message, Claude Code's own, a helper's,
/// or a compaction's summary.
fn shown_of(line: &Line) -> Option<Shown> {
    let role = match line.kind.as_deref() {
        Some("user") => Role::You,
        Some("assistant") => Role::Assistant,
        _ => return None,
    };
    let own = [line.is_meta, line.is_sidechain, line.is_compact_summary];
    if own.contains(&Some(true)) {
        return None;
    }
    let msg = line.message.as_ref()?;
    let text = match msg.content.as_ref()? {
        Content::Text(text) => text.clone(),
        Content::Blocks(blocks) => blocks
            .iter()
            .filter(|b| b.kind.as_deref() == Some("text"))
            .filter_map(|b| b.text.as_deref())
            .collect::<Vec<_>>()
            .join("\n\n"),
    };
    if role == Role::You && is_app_prompt(&text) {
        return None;
    }
    let part_of = (role == Role::Assistant)
        .then(|| msg.id.clone())
        .flatten()
        .filter(|id| !id.is_empty());
    Some(Shown {
        message: Message {
            role,
            text,
            at_ms: line.timestamp.as_deref().and_then(parse_rfc3339),
            attachments: Vec::new(),
        },
        part_of,
    })
}

/// The shown messages of the branch that ends at the leaf, root first.
fn branch(got: &mut Read) -> Vec<Shown> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut path: Vec<String> = Vec::new();
    let mut at = got.leaf.clone();
    while let Some(uuid) = at.take() {
        if !seen.insert(uuid.clone()) {
            break;
        }
        let Some(node) = got.nodes.get(&uuid) else {
            break;
        };
        at.clone_from(&node.parent);
        path.push(uuid);
    }
    path.into_iter()
        .rev()
        .filter_map(|uuid| got.nodes.remove(&uuid).and_then(|node| node.shown))
        .collect()
}
