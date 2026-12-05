//! One `ChatGPT` conversation from its data export (`conversations*.json`): a tree of message
//! nodes (`mapping`), whose shown branch runs from `current_node` up its `parent` links. Only
//! the lawyer's and `ChatGPT`'s visible words stay: a message to a tool (`recipient` not `all`),
//! a tool's or the system's, one marked hidden, and content that is code run, a tool's output,
//! a browsing quote or reasoning, all go. An image in a message is noted as an attachment.

use std::collections::{HashMap, HashSet};

use serde::Deserialize;
use serde_json::Value;

use crate::text::{push, title_of};
use crate::time::from_seconds;
use crate::{App, CHAT_MAX, Chat, Message, Role};

/// A node of the tree.
#[derive(Debug, Deserialize)]
pub(crate) struct Node {
    #[serde(default)]
    message: Option<Msg>,
    #[serde(default)]
    parent: Option<String>,
    #[serde(default)]
    children: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct Msg {
    #[serde(default)]
    author: Option<Author>,
    #[serde(default)]
    content: Option<Content>,
    #[serde(default)]
    create_time: Option<f64>,
    #[serde(default)]
    recipient: Option<String>,
    #[serde(default)]
    metadata: Option<Meta>,
}

#[derive(Debug, Deserialize)]
struct Author {
    #[serde(default)]
    role: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Content {
    #[serde(default, rename = "content_type")]
    kind: Option<String>,
    #[serde(default)]
    parts: Option<Vec<Value>>,
    #[serde(default)]
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Meta {
    #[serde(default)]
    is_visually_hidden_from_conversation: Option<bool>,
    #[serde(default)]
    attachments: Option<Vec<Attachment>>,
}

#[derive(Debug, Deserialize)]
struct Attachment {
    #[serde(default)]
    name: Option<String>,
}

/// What a `ChatGPT` element carries besides its tree.
pub(crate) struct Head<'a> {
    pub(crate) id: Option<&'a str>,
    pub(crate) title: Option<&'a str>,
    pub(crate) created: Option<f64>,
    pub(crate) updated: Option<f64>,
    pub(crate) current: Option<&'a str>,
}

/// The chat of one element; `None` when it has no id. Its messages' words stop at
/// [`CHAT_MAX`] bytes in all: a tree that names one message many times never grows past it.
pub(crate) fn chat(head: &Head<'_>, mapping: &HashMap<String, Node>) -> Option<Chat> {
    let id = head.id.filter(|id| !id.is_empty())?;
    let mut messages = Vec::new();
    let mut kept = 0usize;
    for node in branch(head.current, mapping) {
        if let Some(message) = node.message.as_ref().and_then(message_of) {
            kept = kept.saturating_add(message.text.len());
            if kept > CHAT_MAX {
                break;
            }
            push(&mut messages, message);
        }
    }
    Some(Chat {
        app: App::ChatGpt,
        id: id.to_owned(),
        title: title_of(head.title, &messages),
        created_ms: head.created.and_then(from_seconds),
        updated_ms: head.updated.and_then(from_seconds),
        messages,
    })
}

/// The shown branch, root first: from `current` up the parents; with no `current` (or one
/// not in the tree), from the root down each node's last child. Each node id is visited once:
/// a node that is its own parent, or a cycle, ends the branch where it repeats.
fn branch<'a>(current: Option<&'a str>, mapping: &'a HashMap<String, Node>) -> Vec<&'a Node> {
    let mut seen: HashSet<&str> = HashSet::new();
    let mut nodes = Vec::new();
    if let Some(start) = current.filter(|id| mapping.contains_key(*id)) {
        let mut at = Some(start);
        while let Some(id) = at {
            let Some(node) = mapping.get(id).filter(|_| seen.insert(id)) else {
                break;
            };
            nodes.push(node);
            at = node.parent.as_deref();
        }
        nodes.reverse();
        return nodes;
    }
    let root = mapping
        .iter()
        .filter(|(_, node)| {
            node.parent
                .as_deref()
                .is_none_or(|p| !mapping.contains_key(p))
        })
        .map(|(id, _)| id.as_str())
        .min();
    let mut at = root;
    while let Some(id) = at {
        let Some(node) = mapping.get(id).filter(|_| seen.insert(id)) else {
            break;
        };
        nodes.push(node);
        at = node.children.last().map(String::as_str);
    }
    nodes
}

/// A message as the document keeps it; `None` for one the lawyer never saw as a message.
fn message_of(msg: &Msg) -> Option<Message> {
    let role = match msg.author.as_ref()?.role.as_deref()? {
        "user" => Role::You,
        "assistant" => Role::Assistant,
        _ => return None,
    };
    if msg.recipient.as_deref().is_some_and(|r| r != "all") {
        return None;
    }
    let meta = msg.metadata.as_ref();
    if meta.and_then(|m| m.is_visually_hidden_from_conversation) == Some(true) {
        return None;
    }
    let content = msg.content.as_ref()?;
    let kind = content.kind.as_deref().unwrap_or("text");
    if !matches!(kind, "text" | "multimodal_text") {
        return None;
    }
    let mut attachments: Vec<String> = meta
        .and_then(|m| m.attachments.as_ref())
        .into_iter()
        .flatten()
        .filter_map(|a| a.name.clone())
        .filter(|name| !name.trim().is_empty())
        .collect();
    let mut texts: Vec<&str> = Vec::new();
    for part in content.parts.iter().flatten() {
        match part {
            Value::String(text) => texts.push(text),
            Value::Object(object) => {
                let image = object
                    .get("content_type")
                    .and_then(Value::as_str)
                    .is_some_and(|t| t.starts_with("image"));
                if image && attachments.is_empty() {
                    attachments.push("an image".to_owned());
                }
            }
            _ => {}
        }
    }
    if texts.is_empty()
        && let Some(text) = content.text.as_deref()
    {
        texts.push(text);
    }
    Some(Message {
        role,
        text: texts.join("\n\n"),
        at_ms: msg.create_time.and_then(from_seconds),
        attachments,
    })
}
