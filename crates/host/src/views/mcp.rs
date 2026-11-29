//! The MCP the view relay answers itself, one JSON-RPC line at a time: `initialize`, `ping`,
//! `tools/list` (the one tool, `show_view`) and `tools/call`. A `tools/call` of `show_view` with
//! a string `path` and `title` goes to the host ([`Line::Show`]); every other request gets its
//! answer here, and a notification none.

use serde_json::{Value, json};

use crate::connectors::texts;

/// The tool.
pub(crate) const SHOW_VIEW: &str = clauseo_profile::servers::SHOW_VIEW;
/// The most characters of a title; a longer one is cut.
pub(crate) const MAX_TITLE_CHARS: usize = 120;
/// The MCP version answered when the client names none.
const PROTOCOL: &str = "2025-06-18";

/// What the tool says it does, for the agent.
const DESCRIPTION: &str = "Shows the lawyer an interactive view inline in your answer: a \
     self-contained HTML page you wrote in your work folder. Read the interactive views guide \
     your instructions name first. Call it again with the same path after you change the page: the lawyer then sees the \
     next version. The result says what the check found and shows how the page looks.";

/// A call's `path` was missing or not a string.
pub(crate) const NO_PATH: &str = "show_view needs `path`: the page's path inside your work \
     folder, ending .html.";
/// A call's `title` was missing, not a string or blank.
pub(crate) const NO_TITLE: &str = "show_view needs `title`: a short title for the view, at most \
     120 characters.";
/// A call named another tool.
pub(crate) const UNKNOWN_TOOL: &str = "Clauseo's views server has one tool, show_view.";
/// A request of a method the relay does not answer.
const NO_METHOD: &str = "Method not found";

/// What one line asks for.
#[derive(Debug, PartialEq)]
pub(crate) enum Line {
    /// Write this answer.
    Answer(Vec<u8>),
    /// A notification, or a response from the client: no answer.
    Quiet,
    /// A `show_view` call for the host: its request id, path and title (cut to
    /// [`MAX_TITLE_CHARS`]).
    Show {
        /// The request's id, as the client sent it.
        id: Value,
        /// The page's path, as the agent gave it.
        path: String,
        /// The view's title, trimmed.
        title: String,
    },
}

/// What `line` asks for.
pub(crate) fn read(line: &[u8]) -> Line {
    let Ok(message) = serde_json::from_slice::<Value>(line) else {
        return Line::Answer(texts::rpc_error(&Value::Null, -32700, texts::PARSE_ERROR));
    };
    let Some(object) = message.as_object() else {
        return Line::Answer(texts::rpc_error(
            &Value::Null,
            -32600,
            texts::INVALID_REQUEST,
        ));
    };
    let Some(method) = object.get("method").and_then(Value::as_str) else {
        // A response to nothing the relay asked, or a malformed message: nothing to answer.
        return Line::Quiet;
    };
    let Some(id) = object.get("id").cloned() else {
        return Line::Quiet;
    };
    let params = object.get("params").unwrap_or(&Value::Null);
    match method {
        "initialize" => Line::Answer(result(&id, &initialized(params))),
        "ping" => Line::Answer(result(&id, &json!({}))),
        "tools/list" => Line::Answer(result(&id, &json!({"tools": [tool()]}))),
        "tools/call" => call(id, params),
        _ => Line::Answer(texts::rpc_error(&id, -32601, NO_METHOD)),
    }
}

/// `tools/call`: `show_view` with its arguments for the host, or the refusal.
fn call(id: Value, params: &Value) -> Line {
    if params.get("name").and_then(Value::as_str) != Some(SHOW_VIEW) {
        return Line::Answer(texts::tool_error(&id, UNKNOWN_TOOL));
    }
    let arguments = params.get("arguments").unwrap_or(&Value::Null);
    let Some(path) = arguments.get("path").and_then(Value::as_str) else {
        return Line::Answer(texts::tool_error(&id, NO_PATH));
    };
    let title = arguments
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if title.is_empty() {
        return Line::Answer(texts::tool_error(&id, NO_TITLE));
    }
    Line::Show {
        id,
        path: path.to_owned(),
        title: title.chars().take(MAX_TITLE_CHARS).collect(),
    }
}

/// `initialize`'s result: the client's protocol version when it names one, the tools
/// capability, and the server's name.
fn initialized(params: &Value) -> Value {
    let version = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .unwrap_or(PROTOCOL);
    json!({
        "protocolVersion": version,
        "capabilities": {"tools": {}},
        "serverInfo": {"name": "clauseo-views", "version": env!("CARGO_PKG_VERSION")},
    })
}

/// `show_view` as `tools/list` gives it.
fn tool() -> Value {
    json!({
        "name": SHOW_VIEW,
        "description": DESCRIPTION,
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {
                    "type": "string",
                    "description": "The page's path inside your work folder, ending .html",
                },
                "title": {"type": "string", "maxLength": MAX_TITLE_CHARS},
            },
            "required": ["path", "title"],
            "additionalProperties": false,
        },
        "annotations": {"readOnlyHint": true},
    })
}

/// A result line for `id`.
pub(crate) fn result(id: &Value, result: &Value) -> Vec<u8> {
    texts::line(&json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

#[cfg(test)]
mod tests;
