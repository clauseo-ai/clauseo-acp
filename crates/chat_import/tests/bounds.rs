//! `clauseo-chat-import` at its interface, on what a hostile or unusual source does: a zip's
//! caps (its end record checked before indexing, a name listed twice, one byte budget for the
//! whole export), links at an app folder's roots and its index, a `ChatGPT` tree with a cycle,
//! a Claude Code session rewound, Codex's attachments, and which session files a listing keeps.
//! Every fixture is built here, never copied from a real export or a real home.

#![cfg(test)]

#[path = "import/scratch.rs"]
mod scratch;

use std::io::{Cursor, Write as _};

use clauseo_chat_import::export::{Limits, read_export_within, read_zip_within};
use clauseo_chat_import::local::{app_folder, read_sessions, session_files, session_files_within};
use clauseo_chat_import::markdown::document;
use clauseo_chat_import::{App, Chat, Flow, ReadError, Report, Role};
use scratch::Scratch;
use serde_json::{Value, json};
use zip::write::SimpleFileOptions;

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

fn claude(id: &str, words: &str) -> Value {
    json!({"uuid": id, "name": id, "chat_messages": [{"sender": "human", "text": words}]})
}

fn within(bytes: Vec<u8>, limits: Limits) -> Result<Report, ReadError> {
    collect(|each| read_zip_within(Cursor::new(bytes), limits, each)).0
}

const ROOMY: Limits = Limits::DEFAULT;

/// `bytes` with every `from` replaced by `to`, of the same length.
fn patched(mut bytes: Vec<u8>, from: &[u8], to: &[u8]) -> Vec<u8> {
    assert_eq!(from.len(), to.len());
    let mut at = 0;
    while let Some(found) = bytes[at..].windows(from.len()).position(|w| w == from) {
        bytes[at + found..at + found + to.len()].copy_from_slice(to);
        at += found + to.len();
    }
    bytes
}

#[test]
fn a_zips_end_record_is_checked_before_it_is_indexed() {
    let list = json!([claude("u1", "Hello")]).to_string();
    let bytes = zip_of(&[
        ("conversations.json", list.as_bytes()),
        ("a.png", b"x"),
        ("b.png", b"y"),
    ]);
    assert!(within(bytes.clone(), ROOMY).is_ok());
    let few = Limits {
        entries: 2,
        ..ROOMY
    };
    assert_eq!(within(bytes.clone(), few), Err(ReadError::TooBig));
    let small = Limits {
        directory_bytes: 64,
        ..ROOMY
    };
    assert_eq!(within(bytes.clone(), small), Err(ReadError::TooBig));
    // An end record that claims 60,000 entries: refused by its count, never indexed (indexing
    // it would find the directory short and call the zip damaged).
    let eocd = bytes
        .windows(4)
        .rposition(|w| w == [0x50, 0x4b, 0x05, 0x06])
        .unwrap();
    let mut forged = bytes;
    for at in [eocd + 8, eocd + 10] {
        forged[at..at + 2].copy_from_slice(&60_000u16.to_le_bytes());
    }
    let capped = Limits {
        entries: 1_000,
        ..ROOMY
    };
    assert_eq!(within(forged, capped), Err(ReadError::TooBig));
}

#[test]
fn a_name_listed_twice_is_refused_whole() {
    let list = json!([claude("u1", "Hello")]).to_string();
    let bytes = zip_of(&[
        ("conversations.json", list.as_bytes()),
        ("conversationz.json", list.as_bytes()),
    ]);
    let twice = patched(bytes, b"conversationz.json", b"conversations.json");
    assert_eq!(within(twice, ROOMY), Err(ReadError::Unsafe));
}

#[test]
fn one_byte_budget_covers_every_conversations_file_of_an_export() {
    let one = json!([claude("u1", &"a".repeat(400))]).to_string();
    let two = json!([claude("u2", &"b".repeat(400))]).to_string();
    let len = (one.len() + two.len()) as u64;
    let bytes = zip_of(&[
        ("conversations-000.json", one.as_bytes()),
        ("conversations-001.json", two.as_bytes()),
    ]);
    // each file alone fits the budget; the two together do not
    let tight = Limits {
        bytes: len - 10,
        ..ROOMY
    };
    assert!(one.len() as u64 <= tight.bytes && two.len() as u64 <= tight.bytes);
    assert_eq!(within(bytes.clone(), tight), Err(ReadError::TooBig));
    let fits = Limits {
        bytes: len,
        ..ROOMY
    };
    assert_eq!(within(bytes, fits).map(|r| r.chats), Ok(2));
    // the folder Safari unzips to shares one budget the same way
    let scratch = Scratch::new("budget-folder");
    scratch.put("export/conversations-000.json", one.as_bytes());
    scratch.put("export/conversations-001.json", two.as_bytes());
    let folder = scratch.path().join("export");
    let (read, _) = collect(|each| read_export_within(&folder, tight, each));
    assert_eq!(read, Err(ReadError::TooBig));
}

#[cfg(unix)]
#[test]
fn links_at_an_app_folders_roots_and_its_index_are_never_followed() {
    let home = Scratch::new("bounds-links");
    let id = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    let session = format!(
        "{}{}",
        json!({"type": "session_meta", "payload": {"id": id}}),
        "\n{\"type\":\"event_msg\",\"payload\":{\"type\":\"user_message\",\"message\":\"Hi\"}}\n"
    );
    let outside = home.path().join("outside");
    home.put(
        &format!("outside/sessions/2025/05/07/rollout-2025-05-07T17-24-21-{id}.jsonl"),
        session.as_bytes(),
    );
    home.put("outside/projects/p/s1.jsonl", b"{\"type\":\"user\"}\n");
    home.link(".codex/sessions", &outside.join("sessions"));
    home.link(".claude/projects", &outside.join("projects"));
    let codex = app_folder(App::Codex, home.path(), &|_| None);
    let claude = app_folder(App::ClaudeCode, home.path(), &|_| None);
    assert_eq!(session_files(App::Codex, &codex, &|_| false).0.len(), 0);
    assert_eq!(
        session_files(App::ClaudeCode, &claude, &|_| false).0.len(),
        0
    );

    // A real session beside a linked index: the session reads, the index's names do not.
    home.put(
        &format!(".codex/archived_sessions/rollout-2025-05-07T17-24-21-{id}.jsonl"),
        session.as_bytes(),
    );
    let index = home.put(
        "outside/index.jsonl",
        format!("{}\n", json!({"id": id, "thread_name": "From outside"})).as_bytes(),
    );
    home.link(".codex/session_index.jsonl", &index);
    let (files, _) = session_files(App::Codex, &codex, &|_| false);
    assert_eq!(files.len(), 1);
    let (_, chats) = collect(|each| read_sessions(App::Codex, &codex, &files, each));
    assert_eq!(chats[0].title, "Hi");
}

#[test]
fn a_session_listing_puts_new_chats_first_and_counts_the_rest() {
    let home = Scratch::new("bounds-listing");
    for n in 1..=5 {
        let line = format!(
            "{}\n",
            json!({"type": "user", "sessionId": format!("s{n}"),
            "message": {"role": "user", "content": "x"}})
        );
        home.put(&format!(".claude/projects/p/s{n}.jsonl"), line.as_bytes());
    }
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    let names = |files: &[std::path::PathBuf]| -> Vec<String> {
        files
            .iter()
            .map(|f| f.file_name().unwrap().to_string_lossy().into_owned())
            .collect()
    };
    let (files, more) = session_files_within(App::ClaudeCode, &folder, &|_| false, 2);
    assert_eq!(
        (names(&files), more),
        (vec!["s5.jsonl".to_owned(), "s4.jsonl".to_owned()], 3)
    );
    // s5 and s4 brought over: a second listing reaches the older ones
    let done = |key: &str| key == "claude_code:s5" || key == "claude_code:s4";
    let (files, more) = session_files_within(App::ClaudeCode, &folder, &done, 2);
    assert_eq!(
        (names(&files), more),
        (vec!["s3.jsonl".to_owned(), "s2.jsonl".to_owned()], 3)
    );
}

#[test]
fn a_chatgpt_tree_with_a_cycle_keeps_each_message_once() {
    let big = "y".repeat(256 * 1024);
    let msg = |role: &str, text: &str| {
        json!({"author": {"role": role},
        "content": {"content_type": "text", "parts": [text]}, "recipient": "all"})
    };
    let mut mapping = serde_json::Map::new();
    // a current node that is its own parent, holding a large message
    mapping.insert(
        "a".into(),
        json!({"id": "a", "parent": "a", "children": [], "message": msg("user", &big)}),
    );
    // a cycle the current node sits on: c -> d -> c
    mapping.insert(
        "c".into(),
        json!({"id": "c", "parent": "d", "children": [], "message": msg("assistant", "C")}),
    );
    mapping.insert(
        "d".into(),
        json!({"id": "d", "parent": "c", "children": [], "message": msg("user", "D")}),
    );
    for n in 0..2_000 {
        let id = format!("n{n}");
        mapping.insert(
            id.clone(),
            json!({"id": id, "parent": null, "children": [], "message": null}),
        );
    }
    let element = |current: &str| json!({"id": format!("g-{current}"), "title": "Loop", "current_node": current, "mapping": mapping});
    let list = json!([element("a"), element("c")]).to_string();
    let bytes = zip_of(&[("conversations.json", list.as_bytes())]);
    let (result, chats) = collect(|each| read_zip_within(Cursor::new(bytes), ROOMY, each));
    assert_eq!(result.map(|r| r.chats), Ok(2));
    let texts =
        |chat: &Chat| -> Vec<usize> { chat.messages.iter().map(|m| m.text.len()).collect() };
    assert_eq!(texts(&chats[0]), [big.len()]);
    let said: Vec<&str> = chats[1].messages.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(said, ["D", "C"]);
}

fn cc(kind: &str, uuid: &str, parent: Option<&str>, content: &Value, extra: &Value) -> String {
    let mut line = json!({"type": kind, "sessionId": "s1", "uuid": uuid, "parentUuid": parent,
        "timestamp": "2025-06-01T09:00:00Z", "message": {"role": kind, "content": content}});
    if let (Some(line), Some(extra)) = (line.as_object_mut(), extra.as_object()) {
        for (k, v) in extra {
            line.insert(k.clone(), v.clone());
        }
    }
    format!("{line}\n")
}

#[test]
fn a_rewound_claude_code_session_keeps_the_branch_it_ended_on() {
    let home = Scratch::new("bounds-rewind");
    let none = json!({});
    let answer = |id: &str| json!({"message": {"id": id, "role": "assistant"}});
    let with_id = |id: &str, text: &str| {
        let mut extra = answer(id);
        extra["message"]["content"] = json!([{"type": "text", "text": text}]);
        extra
    };
    let mut text = String::new();
    text += &cc("user", "u1", None, &json!("Review the lease"), &none);
    text += &cc(
        "assistant",
        "a1",
        Some("u1"),
        &json!([]),
        &with_id("m1", "First part."),
    );
    text += &cc(
        "assistant",
        "a2",
        Some("a1"),
        &json!([]),
        &with_id("m1", "Second part."),
    );
    // the abandoned branch: a prompt the lawyer rewound past
    text += &cc("user", "u2", Some("a2"), &json!("Make it harsher"), &none);
    text += &cc(
        "assistant",
        "a3",
        Some("u2"),
        &json!([]),
        &with_id("m2", "Harsher draft."),
    );
    // a helper agent's lines are never the leaf
    text += &cc(
        "user",
        "h1",
        Some("a3"),
        &json!("helper"),
        &json!({"isSidechain": true}),
    );
    // the compaction: a boundary whose chain goes on through logicalParentUuid
    let boundary = json!({"type": "system", "subtype": "compact_boundary", "uuid": "b1",
        "parentUuid": null, "logicalParentUuid": "a2", "sessionId": "s1"});
    text.push_str(&boundary.to_string());
    text.push('\n');
    text += &cc(
        "user",
        "c1",
        Some("b1"),
        &json!("This session is being continued…"),
        &json!({"isCompactSummary": true}),
    );
    text += &cc("user", "u3", Some("c1"), &json!("Make it gentler"), &none);
    text += &cc(
        "assistant",
        "a4",
        Some("u3"),
        &json!([]),
        &with_id("m3", "Gentler draft."),
    );
    text += &cc(
        "assistant",
        "a5",
        Some("a4"),
        &json!([]),
        &with_id("m4", "Anything else?"),
    );
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    home.put(".claude/projects/p/s1.jsonl", text.as_bytes());
    let (files, _) = session_files(App::ClaudeCode, &folder, &|_| false);
    let (_, chats) = collect(|each| read_sessions(App::ClaudeCode, &folder, &files, each));
    let said: Vec<(Role, &str)> = chats[0]
        .messages
        .iter()
        .map(|m| (m.role, m.text.as_str()))
        .collect();
    assert_eq!(
        said,
        [
            (Role::You, "Review the lease"),
            (Role::Assistant, "First part.\n\nSecond part."),
            (Role::You, "Make it gentler"),
            (Role::Assistant, "Gentler draft."),
            (Role::Assistant, "Anything else?"),
        ]
    );
}

#[test]
fn codex_attachments_are_named_and_each_message_keeps_its_own_time() {
    let home = Scratch::new("bounds-codex");
    let id = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    let line = |v: Value| format!("{v}\n");
    let text = [
        line(json!({"timestamp": "2025-05-07T17:24:21Z", "type": "session_meta", "payload": {"id": id}})),
        // an image-only prompt: a file on this computer, and one pasted in
        line(json!({"timestamp": "2025-05-07T17:24:22Z", "type": "event_msg",
            // unix-paths-ok: a path inside a session line, read as text, never opened
            "payload": {"type": "user_message", "message": "", "local_images": ["/Users/ana/Desktop/notice.png"],
                "images": ["data:image/png;base64,AAAA"]}})),
        line(json!({"timestamp": "2025-05-07T17:24:30Z", "type": "event_msg",
            "payload": {"type": "agent_message", "message": "I see a notice."}})),
        line(json!({"timestamp": "2025-05-07T17:25:40Z", "type": "event_msg",
            "payload": {"type": "agent_message", "message": "It gives 30 days."}})),
    ]
    .concat();
    let folder = app_folder(App::Codex, home.path(), &|_| None);
    home.put(
        &format!(".codex/sessions/2025/05/07/rollout-2025-05-07T17-24-21-{id}.jsonl"),
        text.as_bytes(),
    );
    let (files, _) = session_files(App::Codex, &folder, &|_| false);
    let (_, chats) = collect(|each| read_sessions(App::Codex, &folder, &files, each));
    let doc = document(&chats[0], 1_764_892_800_000);
    assert!(
        doc.contains("## You · 2025-05-07 17:24 UTC\n\nAttached: notice.png, an image\n"),
        "{doc}"
    );
    assert!(
        doc.contains("## Codex · 2025-05-07 17:24 UTC\n\nI see a notice.\n"),
        "{doc}"
    );
    assert!(
        doc.contains("## Codex · 2025-05-07 17:25 UTC\n\nIt gives 30 days.\n"),
        "{doc}"
    );
    assert!(doc.contains("3 messages."), "{doc}");
}

#[test]
fn an_answer_whose_first_piece_is_thinking_only_stays_its_own_message() {
    let home = Scratch::new("bounds-thinking-first");
    let line = |uuid: &str, parent: Option<&str>, id: &str, content: Value| {
        format!(
            "{}\n",
            json!({"type": "assistant", "sessionId": "s1", "uuid": uuid,
            "parentUuid": parent, "timestamp": "2025-06-01T09:00:00Z",
            "message": {"id": id, "role": "assistant", "content": content}})
        )
    };
    let mut text = cc("user", "u1", None, &json!("Review the lease"), &json!({}));
    text += &line(
        "a1",
        Some("u1"),
        "m1",
        json!([{"type": "text", "text": "Answer A."}]),
    );
    // B's first piece is thinking only, its second its words
    text += &line(
        "b1",
        Some("a1"),
        "m2",
        json!([{"type": "thinking", "thinking": "hmm"}]),
    );
    text += &line(
        "b2",
        Some("b1"),
        "m2",
        json!([{"type": "text", "text": "Answer B."}]),
    );
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    home.put(".claude/projects/p/s1.jsonl", text.as_bytes());
    let (files, _) = session_files(App::ClaudeCode, &folder, &|_| false);
    let (_, chats) = collect(|each| read_sessions(App::ClaudeCode, &folder, &files, each));
    let said: Vec<&str> = chats[0].messages.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(said, ["Review the lease", "Answer A.", "Answer B."]);
}
