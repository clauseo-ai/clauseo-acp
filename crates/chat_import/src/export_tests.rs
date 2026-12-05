//! The export's name rules, apart from `export.rs` to keep it short.
use super::*;

#[test]
fn names_that_leave_the_folder_are_unsafe() {
    for name in [
        "../x.json",
        "a/../../x",
        "/etc/x",
        "C:/x",
        "a\\b",
        "a//b",
        "./a",
    ] {
        assert!(!is_safe_name(name), "{name}");
    }
    for name in ["conversations.json", "export/", "a/b/c.png"] {
        assert!(is_safe_name(name), "{name}");
    }
}

#[test]
fn conversations_files_by_name() {
    for name in [
        "conversations.json",
        "x/Conversations-000.json",
        "conversations_1.json",
    ] {
        assert!(is_conversations(name), "{name}");
    }
    for name in [
        "a/b/conversations.json",
        "conversations-.json",
        "__MACOSX/conversations.json",
    ] {
        assert!(!is_conversations(name), "{name}");
    }
}
