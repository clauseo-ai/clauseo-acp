//! `clauseo-chat-import` at its interface: exports (zip, folder, one file) and the session files
//! on a fake home. Every fixture is built here from the shapes decision record 0066 lists (the
//! vendors' pages and the parsers it names), never copied from a real export or a real home.

#![cfg(test)]

#[path = "import/scratch.rs"]
mod scratch;

use std::io::{Cursor, Write as _};

use clauseo_chat_import::export::{read_export, read_zip};
use clauseo_chat_import::local::{app_folder, read_sessions, session_files};
use clauseo_chat_import::markdown::{document, file_name};
use clauseo_chat_import::{App, CHAT_MAX, Chat, Flow, ReadError, Report, Role};
use scratch::Scratch;
use serde_json::{Value, json};
use zip::write::SimpleFileOptions;

/// A `ChatGPT` conversation: a root, a system node, the lawyer's question with an attachment,
/// a hidden tool call, a tool's output, and the answer; plus a branch not shown.
fn chatgpt(id: &str, title: &str) -> Value {
    let node = |id: &str, parent: Option<&str>, children: &[&str], message: Value| json!({"id": id, "parent": parent, "children": children, "message": message});
    let msg = |role: &str, kind: &str, parts: Value, extra: Value| {
        let mut m = json!({
            "author": {"role": role},
            "content": {"content_type": kind, "parts": parts},
            "create_time": 1_741_082_523.5,
            "recipient": "all",
            "metadata": {}
        });
        if let (Some(m), Some(extra)) = (m.as_object_mut(), extra.as_object()) {
            for (k, v) in extra {
                m.insert(k.clone(), v.clone());
            }
        }
        m
    };
    json!({
        "title": title,
        "create_time": 1_741_082_523.5,
        "update_time": 1_741_082_600.0,
        "conversation_id": id,
        "id": id,
        "current_node": "a2",
        "mapping": {
            "root": node("root", None, &["sys"], Value::Null),
            "sys": node("sys", Some("root"), &["u1"], msg("system", "text", json!([""]), json!({}))),
            "u1": node("u1", Some("sys"), &["t1", "alt"], msg("user", "multimodal_text",
                json!([{"content_type": "image_asset_pointer", "asset_pointer": "file-1"}, "Review this lease"]),
                json!({"metadata": {"attachments": [{"name": "lease.pdf"}]}}))),
            "alt": node("alt", Some("u1"), &[], msg("assistant", "text", json!(["A branch not shown"]), json!({}))),
            "t1": node("t1", Some("u1"), &["t2"], msg("assistant", "code", json!(["search('lease')"]), json!({"recipient": "browser"}))),
            "t2": node("t2", Some("t1"), &["a1"], msg("tool", "execution_output", json!(["results"]), json!({}))),
            "a1": node("a1", Some("t2"), &["a2"], msg("assistant", "thoughts", json!([]), json!({}))),
            "a2": node("a2", Some("a1"), &[], msg("assistant", "text", json!(["Clause 4 is unusual."]), json!({}))),
        }
    })
}

/// A Claude conversation: text in `content` blocks (the top-level `text` empty, as newer
/// exports have it), a tool use, and an attachment.
fn claude(id: &str, name: &str) -> Value {
    json!({
        "uuid": id,
        "name": name,
        "created_at": "2025-03-04T10:02:03.123456+00:00",
        "updated_at": "2025-03-04T11:00:00Z",
        "chat_messages": [
            {"uuid": "m1", "sender": "human", "text": "", "created_at": "2025-03-04T10:02:03Z",
             "content": [{"type": "text", "text": "Summarise the judgment"}],
             "attachments": [{"file_name": "judgment.pdf", "extracted_content": "…"}], "files": []},
            {"uuid": "m2", "sender": "assistant", "text": "", "created_at": "2025-03-04T10:02:09Z",
             "content": [{"type": "thinking", "thinking": "hmm"},
                         {"type": "tool_use", "name": "web_search", "input": {}},
                         {"type": "text", "text": "The court held…"}]}
        ]
    })
}

fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, bytes) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

fn collect(
    read: impl FnOnce(&mut dyn FnMut(Chat) -> Flow) -> Result<Report, ReadError>,
) -> (Result<Report, ReadError>, Vec<Chat>) {
    let mut chats = Vec::new();
    let result = read(&mut |chat| {
        chats.push(chat);
        Flow::Go
    });
    (result, chats)
}

#[test]
fn a_chatgpt_export_keeps_the_shown_branch_and_drops_tool_noise() {
    let list = json!([chatgpt("c1", "Lease review"), chatgpt("c2", "")]).to_string();
    let bytes = zip_of(&[
        ("conversations.json", list.as_bytes()),
        ("file-1.png", b"\x89PNG"),
    ]);
    let (result, chats) = collect(|each| read_zip(Cursor::new(bytes), each));
    assert_eq!(result.map(|r| r.chats), Ok(2));
    let chat = &chats[0];
    assert_eq!(
        (chat.app, chat.key(), chat.title.as_str()),
        (App::ChatGpt, "chatgpt:c1".to_owned(), "Lease review")
    );
    let said: Vec<(Role, &str)> = chat
        .messages
        .iter()
        .map(|m| (m.role, m.text.as_str()))
        .collect();
    assert_eq!(
        said,
        [
            (Role::You, "Review this lease"),
            (Role::Assistant, "Clause 4 is unusual.")
        ]
    );
    assert_eq!(chat.messages[0].attachments, ["lease.pdf"]);
    // no title: the first words
    assert_eq!(chats[1].title, "Review this lease");
}

#[test]
fn a_split_chatgpt_export_reads_every_part_in_order() {
    let one = json!([chatgpt("c1", "One")]).to_string();
    let two = json!([chatgpt("c2", "Two")]).to_string();
    let bytes = zip_of(&[
        ("export/conversations-001.json", two.as_bytes()),
        ("export/conversations-000.json", one.as_bytes()),
    ]);
    let (_, chats) = collect(|each| read_zip(Cursor::new(bytes), each));
    let titles: Vec<&str> = chats.iter().map(|c| c.title.as_str()).collect();
    assert_eq!(titles, ["One", "Two"]);
}

#[test]
fn a_claude_export_keeps_text_blocks_and_attachment_names() {
    let list = json!([claude("u1", "Judgment summary")]).to_string();
    let bytes = zip_of(&[
        ("users.json", b"[]"),
        ("conversations.json", list.as_bytes()),
    ]);
    let (result, chats) = collect(|each| read_zip(Cursor::new(bytes), each));
    assert_eq!(result.map(|r| r.chats), Ok(1));
    let chat = &chats[0];
    assert_eq!(chat.key(), "claude:u1");
    assert_eq!(chat.created_ms, Some(1_741_082_523_123));
    let said: Vec<&str> = chat.messages.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(said, ["Summarise the judgment", "The court held…"]);
    assert_eq!(chat.messages[0].attachments, ["judgment.pdf"]);
    let doc = document(chat, 1_764_892_800_000);
    assert!(doc.contains("from: Claude\n"), "{doc}");
    assert!(
        doc.contains("## Claude · 2025-03-04 10:02 UTC\n\nThe court held…"),
        "{doc}"
    );
    assert_eq!(file_name(chat), "2025-03-04 Judgment summary.md");
}

#[test]
fn a_truncated_zip_is_damaged() {
    let list = json!([claude("u1", "x")]).to_string();
    let bytes = zip_of(&[("conversations.json", list.as_bytes())]);
    let cut = bytes[..bytes.len() / 2].to_vec();
    let (result, chats) = collect(|each| read_zip(Cursor::new(cut), each));
    assert_eq!(result, Err(ReadError::Damaged));
    assert_eq!(chats.len(), 0);
    let (result, _) = collect(|each| read_zip(Cursor::new(b"not a zip at all".to_vec()), each));
    assert_eq!(result, Err(ReadError::Damaged));
}

#[test]
fn a_zip_with_a_name_that_leaves_its_folder_is_refused_whole() {
    let list = json!([claude("u1", "x")]).to_string();
    for bad in ["../evil.txt", "/abs/evil.txt", "a\\..\\evil.txt"] {
        let bytes = zip_of(&[("conversations.json", list.as_bytes()), (bad, b"x")]);
        let (result, chats) = collect(|each| read_zip(Cursor::new(bytes), each));
        assert_eq!(result, Err(ReadError::Unsafe), "{bad}");
        assert_eq!(chats.len(), 0, "{bad}");
    }
}

#[test]
fn an_unknown_shape_and_a_zip_with_no_chats_say_so() {
    let bytes = zip_of(&[("conversations.json", br#"[{"foo": 1}, {"bar": []}]"#)]);
    let (result, _) = collect(|each| read_zip(Cursor::new(bytes), each));
    assert_eq!(result, Err(ReadError::UnknownShape));
    let bytes = zip_of(&[("conversations.json", br#"{"conversations": []}"#)]);
    let (result, _) = collect(|each| read_zip(Cursor::new(bytes), each));
    assert_eq!(result, Err(ReadError::UnknownShape));
    let bytes = zip_of(&[("photos/one.jpg", b"\xff\xd8\xff")]);
    let (result, _) = collect(|each| read_zip(Cursor::new(bytes), each));
    assert_eq!(result, Err(ReadError::NotFound));
}

#[test]
fn a_chat_past_the_cap_is_skipped_and_the_rest_read() {
    let scratch = Scratch::new("huge");
    let big = "x".repeat(CHAT_MAX + 1);
    let huge =
        json!({"uuid": "big", "name": "Big", "chat_messages": [{"sender": "human", "text": big}]});
    let list = format!("[{huge},{}]", claude("u2", "Small"));
    let path = scratch.put("Downloads/export/conversations.json", list.as_bytes());
    let (result, chats) = collect(|each| read_export(&path, each));
    let report = result.unwrap();
    assert_eq!((report.chats, report.too_big), (1, 1));
    assert_eq!(chats[0].title, "Small");
    // the folder Safari unzips to reads the same
    let (result, _) = collect(|each| read_export(&scratch.path().join("Downloads/export"), each));
    assert_eq!(result.map(|r| r.chats), Ok(1));
}

#[test]
fn a_reader_stops_when_asked() {
    let list = json!([claude("u1", "a"), claude("u2", "b"), claude("u3", "c")]).to_string();
    let bytes = zip_of(&[("conversations.json", list.as_bytes())]);
    let mut seen = 0;
    let result = read_zip(Cursor::new(bytes), &mut |_chat| {
        seen += 1;
        if seen == 2 { Flow::Stop } else { Flow::Go }
    });
    assert_eq!((result.map(|r| r.chats), seen), (Ok(2), 2));
}

fn line(value: &Value) -> String {
    format!("{value}\n")
}

#[test]
fn codex_sessions_keep_what_the_lawyer_saw_with_codex_names() {
    let home = Scratch::new("codex");
    let id = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    let mut text = String::new();
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:21.123Z", "type": "session_meta",
        // unix-paths-ok: a cwd inside a session line, read as text, never a path
        "payload": {"id": id, "timestamp": "2025-05-07T17:24:21.123Z", "cwd": "/Users/ana/m"}}),
    );
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:22Z", "type": "response_item",
        "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "<environment_context>cwd</environment_context>"}]}}),
    );
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:23Z", "type": "event_msg",
        "payload": {"type": "user_message", "message": "Draft a reply to the notice"}}),
    );
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:24Z", "type": "response_item",
        "payload": {"type": "function_call", "name": "shell", "arguments": "{}"}}),
    );
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:30Z", "type": "event_msg",
        "payload": {"type": "agent_message", "message": "Here is a draft."}}),
    );
    text += &line(
        &json!({"timestamp": "2025-05-07T17:24:31Z", "type": "a_type_from_a_later_codex", "payload": {}}),
    );
    text += "not json\n";
    let folder = app_folder(App::Codex, home.path(), &|_| None);
    home.put(
        &format!(".codex/sessions/2025/05/07/rollout-2025-05-07T17-24-21-{id}.jsonl"),
        text.as_bytes(),
    );
    home.put(
        ".codex/session_index.jsonl",
        line(&json!({"id": id, "thread_name": "Notice reply", "updated_at": "x"})).as_bytes(),
    );
    let (files, more) = session_files(App::Codex, &folder, &|_| false);
    assert_eq!((files.len(), more), (1, 0));
    let (result, chats) = collect(|each| read_sessions(App::Codex, &folder, &files, each));
    assert_eq!(result.map(|r| r.chats), Ok(1));
    let chat = &chats[0];
    assert_eq!(
        (chat.key(), chat.title.as_str()),
        (format!("codex:{id}"), "Notice reply")
    );
    let said: Vec<&str> = chat.messages.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(said, ["Draft a reply to the notice", "Here is a draft."]);
}

#[test]
fn claude_code_sessions_drop_tools_helpers_and_its_own_prompts() {
    let home = Scratch::new("claude-code");
    let mut text = String::new();
    let user = |content: Value, extra: Value| {
        let mut l = json!({"type": "user", "sessionId": "s1", "timestamp": "2025-06-01T09:00:00Z",
            "message": {"role": "user", "content": content}});
        if let (Some(l), Some(extra)) = (l.as_object_mut(), extra.as_object()) {
            for (k, v) in extra {
                l.insert(k.clone(), v.clone());
            }
        }
        line(&l)
    };
    text += &user(json!("<command-name>/clear</command-name>"), json!({}));
    text += &user(json!("Check the indemnity clause"), json!({}));
    text += &line(
        &json!({"type": "assistant", "sessionId": "s1", "timestamp": "2025-06-01T09:00:05Z",
        "message": {"role": "assistant", "content": [{"type": "thinking", "thinking": "…"},
            {"type": "text", "text": "Reading it."}, {"type": "tool_use", "name": "Read", "input": {}}]}}),
    );
    text += &user(
        json!([{"type": "tool_result", "content": "file text"}]),
        json!({}),
    );
    text += &user(json!("helper's prompt"), json!({"isSidechain": true}));
    text += &line(
        &json!({"type": "assistant", "sessionId": "s1", "timestamp": "2025-06-01T09:00:09Z",
        "message": {"role": "assistant", "content": [{"type": "text", "text": "It caps liability."}]}}),
    );
    text += &line(&json!({"type": "summary", "summary": "Indemnity check", "leafUuid": "x"}));
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    home.put(
        ".claude/projects/-Users-ana-matters-acme/s1.jsonl",
        text.as_bytes(),
    );
    home.put(
        ".claude/projects/-Users-ana-matters-acme/s1/subagents/agent-1.jsonl",
        text.as_bytes(),
    );
    let (files, _) = session_files(App::ClaudeCode, &folder, &|_| false);
    assert_eq!(files.len(), 1);
    let (_, chats) = collect(|each| read_sessions(App::ClaudeCode, &folder, &files, each));
    let chat = &chats[0];
    assert_eq!(
        (chat.key(), chat.title.as_str()),
        ("claude_code:s1".to_owned(), "Indemnity check")
    );
    let said: Vec<&str> = chat.messages.iter().map(|m| m.text.as_str()).collect();
    // two answers, each a message of its own, as Claude Code kept them
    assert_eq!(
        said,
        [
            "Check the indemnity clause",
            "Reading it.",
            "It caps liability."
        ]
    );
}

#[test]
fn app_folders_follow_their_overrides_and_never_a_relative_one() {
    let tmp = std::path::Path::new(env!("CARGO_TARGET_TMPDIR"));
    let home = tmp.join("home");
    let codex = tmp.join("codex-data");
    let set =
        |value: std::ffi::OsString| move |key: &str| (key == "CODEX_HOME").then(|| value.clone());
    assert_eq!(
        app_folder(App::Codex, &home, &set(codex.clone().into())),
        codex
    );
    assert_eq!(
        app_folder(App::Codex, &home, &set("rel".into())),
        home.join(".codex")
    );
    assert_eq!(
        app_folder(App::ClaudeCode, &home, &|_| None),
        home.join(".claude")
    );
}

#[cfg(unix)]
#[test]
fn links_in_an_app_folder_are_never_followed() {
    let home = Scratch::new("links");
    let elsewhere = home.put("elsewhere/secret.jsonl", b"{\"type\":\"user\"}\n");
    home.link(".claude/projects/p/linked.jsonl", &elsewhere);
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    assert_eq!(
        session_files(App::ClaudeCode, &folder, &|_| false).0.len(),
        0
    );
}
