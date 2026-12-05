//! One Claude conversation from its data export (`conversations.json`): `chat_messages` (or
//! `messages` in some exports), each with a `sender` (`human` or `assistant`), its words in
//! `content` blocks of type `text` (newer exports may leave the top-level `text` empty) or in
//! `text`, and the files attached by name. Thinking, tool use and tool results go.

use serde::Deserialize;

use crate::text::{push, title_of};
use crate::time::parse_rfc3339;
use crate::{App, Chat, Message, Role};

/// One message.
#[derive(Debug, Deserialize)]
pub(crate) struct Msg {
    #[serde(default)]
    sender: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    content: Option<Vec<Block>>,
    #[serde(default)]
    created_at: Option<String>,
    #[serde(default)]
    attachments: Option<Vec<File>>,
    #[serde(default)]
    files: Option<Vec<File>>,
}

#[derive(Debug, Deserialize)]
struct Block {
    #[serde(default, rename = "type")]
    kind: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
struct File {
    #[serde(default)]
    file_name: Option<String>,
}

/// What a Claude element carries besides its messages.
pub(crate) struct Head<'a> {
    pub(crate) id: Option<&'a str>,
    pub(crate) title: Option<&'a str>,
    pub(crate) created: Option<&'a str>,
    pub(crate) updated: Option<&'a str>,
}

/// The chat of one element; `None` when it has no id.
pub(crate) fn chat(head: &Head<'_>, msgs: &[Msg]) -> Option<Chat> {
    let id = head.id.filter(|id| !id.is_empty())?;
    let mut messages = Vec::new();
    for msg in msgs {
        if let Some(message) = message_of(msg) {
            push(&mut messages, message);
        }
    }
    Some(Chat {
        app: App::Claude,
        id: id.to_owned(),
        title: title_of(head.title, &messages),
        created_ms: head.created.and_then(parse_rfc3339),
        updated_ms: head.updated.and_then(parse_rfc3339),
        messages,
    })
}

fn message_of(msg: &Msg) -> Option<Message> {
    let role = match msg.sender.as_deref()? {
        "human" | "user" => Role::You,
        "assistant" => Role::Assistant,
        _ => return None,
    };
    let blocks: Vec<&str> = msg
        .content
        .iter()
        .flatten()
        .filter(|b| b.kind.as_deref().is_none_or(|k| k == "text"))
        .filter_map(|b| b.text.as_deref())
        .filter(|t| !t.trim().is_empty())
        .collect();
    let text = if blocks.is_empty() {
        msg.text.clone().unwrap_or_default()
    } else {
        blocks.join("\n\n")
    };
    let mut attachments: Vec<String> = Vec::new();
    for file in msg.attachments.iter().chain(msg.files.iter()).flatten() {
        if let Some(name) = file.file_name.as_deref().map(str::trim)
            && !name.is_empty()
            && !attachments.iter().any(|seen| seen == name)
        {
            attachments.push(name.to_owned());
        }
    }
    Some(Message {
        role,
        text,
        at_ms: msg.created_at.as_deref().and_then(parse_rfc3339),
        attachments,
    })
}
