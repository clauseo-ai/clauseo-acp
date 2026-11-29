//! The view relay's own MCP answers, line by line.

use serde_json::{Value, json};

use super::{Line, NO_PATH, NO_TITLE, UNKNOWN_TOOL, read};

fn answer(line: &Value) -> Value {
    match read(line.to_string().as_bytes()) {
        Line::Answer(bytes) => serde_json::from_slice(&bytes).unwrap(),
        other @ (Line::Quiet | Line::Show { .. }) => panic!("{other:?}"),
    }
}

fn error_text(line: &Value) -> String {
    let answer = answer(line);
    assert_eq!(answer["result"]["isError"], json!(true), "{answer}");
    answer["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .to_owned()
}

#[test]
fn initialize_ping_and_tools_list_are_answered_here() {
    let init = answer(&json!({"jsonrpc": "2.0", "id": 0, "method": "initialize",
        "params": {"protocolVersion": "2025-03-26", "capabilities": {}}}));
    assert_eq!(init["id"], json!(0));
    assert_eq!(init["result"]["protocolVersion"], json!("2025-03-26"));
    assert_eq!(init["result"]["capabilities"], json!({"tools": {}}));
    assert_eq!(init["result"]["serverInfo"]["name"], json!("clauseo-views"));
    let ping = answer(&json!({"jsonrpc": "2.0", "id": "p", "method": "ping"}));
    assert_eq!(ping, json!({"jsonrpc": "2.0", "id": "p", "result": {}}));
    let list = answer(&json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}));
    let tools = list["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 1);
    assert_eq!(tools[0]["name"], json!("show_view"));
    assert_eq!(tools[0]["annotations"], json!({"readOnlyHint": true}));
    assert_eq!(
        tools[0]["inputSchema"],
        json!({"type": "object", "properties": {
            "path": {"type": "string",
                "description": "The page's path inside your work folder, ending .html"},
            "title": {"type": "string", "maxLength": 120}},
            "required": ["path", "title"], "additionalProperties": false})
    );
}

#[test]
fn notifications_get_no_answer_and_other_methods_an_error() {
    for line in [
        json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
        json!({"jsonrpc": "2.0", "id": 3, "result": {}}),
    ] {
        assert_eq!(read(line.to_string().as_bytes()), Line::Quiet, "{line}");
    }
    let other = answer(&json!({"jsonrpc": "2.0", "id": 4, "method": "resources/list"}));
    assert_eq!(other["error"]["code"], json!(-32601));
    assert_eq!(answer(&json!([1]))["error"]["code"], json!(-32600));
    match read(b"not json") {
        Line::Answer(bytes) => {
            let value: Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(value["error"]["code"], json!(-32700));
        }
        other @ (Line::Quiet | Line::Show { .. }) => panic!("{other:?}"),
    }
}

#[test]
fn a_show_view_call_goes_to_the_host_with_its_title_trimmed_and_cut() {
    let long = format!("  {}  ", "é".repeat(130));
    let line = json!({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {
        "name": "show_view", "arguments": {"path": "views/a.html", "title": long}}});
    match read(line.to_string().as_bytes()) {
        Line::Show { id, path, title } => {
            assert_eq!(id, json!(7));
            assert_eq!(path, "views/a.html");
            assert_eq!(title, "é".repeat(120));
        }
        other @ (Line::Answer(_) | Line::Quiet) => panic!("{other:?}"),
    }
}

#[test]
fn a_call_without_its_arguments_or_of_another_tool_is_refused_here() {
    let call = |arguments: Value| {
        json!({"jsonrpc": "2.0", "id": 8, "method": "tools/call",
            "params": {"name": "show_view", "arguments": arguments}})
    };
    assert_eq!(error_text(&call(json!({"title": "T"}))), NO_PATH);
    assert_eq!(error_text(&call(json!({"path": 3, "title": "T"}))), NO_PATH);
    assert_eq!(error_text(&call(json!({"path": "a.html"}))), NO_TITLE);
    assert_eq!(
        error_text(&call(json!({"path": "a.html", "title": "  "}))),
        NO_TITLE
    );
    let other = json!({"jsonrpc": "2.0", "id": 9, "method": "tools/call",
        "params": {"name": "search_law", "arguments": {}}});
    assert_eq!(error_text(&other), UNKNOWN_TOOL);
}
