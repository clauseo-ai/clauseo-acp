//! An app's preview reads page after page (`app_pages`): a first page of files that hold no
//! chat (empty, another shape) never hides the older chats behind it, and the files a full list
//! never reached count in `more`. Over a scratch home, never the real `~/.claude`.

use std::collections::HashSet;
use std::path::Path;

use clauseo_chat_import::App;
use clauseo_chat_import::local::app_folder;
use serde_json::json;

use super::{app_pages, rows};
use crate::pipeline::tests::support::TempDir;

/// A Claude Code session `s<n>.jsonl` under project `p`: a chat, or with `chat` false a file
/// with no line Clauseo reads.
fn session(home: &Path, n: u32, chat: bool) {
    let text = if chat {
        format!(
            "{}\n",
            json!({"type": "user", "sessionId": format!("s{n}"),
                "message": {"role": "user", "content": format!("Chat {n}")}})
        )
    } else {
        "not a session line\n".to_owned()
    };
    let path = home.join(format!(".claude/projects/p/s{n}.jsonl"));
    crate::write::create_dir_all(path.parent().unwrap()).unwrap();
    crate::write::write_file(&path, text.as_bytes()).unwrap();
}

#[test]
fn a_first_page_with_no_chat_never_hides_the_older_ones() {
    let home = TempDir::new("bring-over-pages");
    // the two newest files hold no chat; the two oldest do
    session(home.path(), 4, false);
    session(home.path(), 3, false);
    session(home.path(), 2, true);
    session(home.path(), 1, true);
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    let mut list = rows::Rows::within(10);
    let (files, read) = app_pages(App::ClaudeCode, &folder, &HashSet::new(), 2, &mut list);
    let report = read.unwrap();
    assert_eq!((files.len(), report.chats, report.unknown), (4, 2, 2));
    let (kept, more, _) = list.finish();
    let keys: Vec<&str> = kept.iter().map(|r| r.key.as_str()).collect();
    // undated chats list by key
    assert_eq!((keys, more), (vec!["claude_code:s1", "claude_code:s2"], 0));
}

#[test]
fn a_full_list_stops_reading_and_counts_the_files_it_never_reached() {
    let home = TempDir::new("bring-over-pages-full");
    for n in 1..=5 {
        session(home.path(), n, true);
    }
    let folder = app_folder(App::ClaudeCode, home.path(), &|_| None);
    let mut list = rows::Rows::within(2);
    let (files, read) = app_pages(App::ClaudeCode, &folder, &HashSet::new(), 2, &mut list);
    assert_eq!((files.len(), read.unwrap().chats), (2, 2));
    let (kept, more, _) = list.finish();
    let keys: Vec<&str> = kept.iter().map(|r| r.key.as_str()).collect();
    // the two newest files were read; undated chats list by key
    assert_eq!((keys, more), (vec!["claude_code:s4", "claude_code:s5"], 3));
}
