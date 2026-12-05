use std::cell::{Cell, RefCell};

use super::*;
use crate::test_dir::TestDir;
use crate::write;

thread_local! {
    /// The ledger's limit in this thread's test, when set.
    pub(super) static LEDGER_LIMIT: Cell<Option<u64>> = const { Cell::new(None) };
    /// Fails this thread's next record of placed documents (a ledger with nothing pending).
    pub(super) static FAIL_RECORD: Cell<bool> = const { Cell::new(false) };
    /// A name a lawyer's file takes just before a document is placed at it.
    static TAKE_BEFORE: RefCell<Option<String>> = const { RefCell::new(None) };
}

/// Tests: the lawyer saves a file at `name` in the instant before the document takes it.
pub(super) fn before_place(dir: &Folder, name: &str) {
    let take = TAKE_BEFORE.with_borrow(|n| n.as_deref() == Some(name));
    if take {
        TAKE_BEFORE.set(None);
        let mut file = dir.create_file(name).unwrap();
        file.write_all(b"the lawyer's own").unwrap();
    }
}

fn doc(key: &str, name: &str, text: &str) -> NewDocument {
    NewDocument {
        key: key.to_owned(),
        folder: "ChatGPT".to_owned(),
        name: name.to_owned(),
        bytes: format!("---\nchat: {key}\n---\n\n{text}\n").into_bytes(),
        marker: format!("chat: {key}"),
    }
}

/// A matter folder: a test folder with its `.clauseo`.
fn matter(name: &str) -> TestDir {
    let dir = TestDir::new(name);
    write::create_dir_all(&dir.path().join(json::DIR)).unwrap();
    dir
}

fn paths(placed: &[MatterPath]) -> Vec<&str> {
    placed.iter().map(MatterPath::as_str).collect()
}

fn read(folder: &Path, rel: &str) -> String {
    std::fs::read_to_string(folder.join(rel)).unwrap()
}

fn names_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .map(|e| e.unwrap().file_name().into_string().unwrap())
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

#[test]
fn documents_go_in_their_folder_never_over_a_file_and_once_per_key() {
    let dir = matter("documents-once");
    let folder = dir.path();
    write::create_dir_all(&folder.join("ChatGPT")).unwrap();
    write::create_new(&folder.join("ChatGPT/2025-03-04 Lease.md"))
        .and_then(|mut file| file.write_all(b"the lawyer's own"))
        .unwrap();
    let docs = [
        doc("chatgpt:1", "2025-03-04 Lease.md", "one"),
        doc("chatgpt:2", "2025-03-04 Lease.md", "two"),
        doc("chatgpt:1", "2025-03-04 Lease.md", "one again"),
    ];
    let placed = add(folder, &docs).unwrap();
    assert_eq!(
        paths(&placed),
        [
            "ChatGPT/2025-03-04 Lease (2).md",
            "ChatGPT/2025-03-04 Lease (3).md"
        ]
    );
    assert_eq!(
        read(folder, "ChatGPT/2025-03-04 Lease.md"),
        "the lawyer's own"
    );
    assert!(read(folder, "ChatGPT/2025-03-04 Lease (2).md").contains("one"));
    // a second import of the same chats writes nothing
    assert_eq!(add(folder, &docs).unwrap().len(), 0);
    assert_eq!(added_keys(folder).unwrap().len(), 2);
    // nothing left in the staging folder, and nothing pending
    assert!(!folder.join(json::DIR).join(INCOMING).exists());
    assert!(!read(folder, ".clauseo/added-documents.json").contains("pending"));
}

#[test]
fn a_document_the_lawyer_deleted_can_come_back() {
    let dir = matter("documents-back");
    let folder = dir.path();
    let docs = [doc("claude:a", "2025-01-01 Notes.md", "x")];
    assert_eq!(
        paths(&add(folder, &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
    write::remove_file(&folder.join("ChatGPT/2025-01-01 Notes.md")).unwrap();
    assert_eq!(added_keys(folder).unwrap().len(), 0);
    assert_eq!(
        paths(&add(folder, &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
}

#[test]
fn a_name_that_leaves_its_folder_or_a_document_with_no_marker_is_refused() {
    let dir = matter("documents-refused");
    let folder = dir.path();
    for (sub, name) in [
        ("..", "x.md"),
        ("ChatGPT", "../x.md"),
        (".git", "x.md"),
        ("a/b", "x.md"),
    ] {
        let mut bad = doc("k", name, "x");
        bad.folder = sub.to_owned();
        let error = add(folder, &[bad]).unwrap_err();
        assert!(
            matches!(error, Error::BringInStale { .. }),
            "{sub}/{name}: {error}"
        );
    }
    let mut unmarked = doc("k", "x.md", "x");
    unmarked.marker = "chat: other".to_owned();
    let error = add(folder, &[unmarked]).unwrap_err();
    assert!(matches!(error, Error::BringInStale { .. }), "{error}");
    assert!(!folder.join("x.md").exists());
    assert!(!folder.join(json::DIR).join(LEDGER).exists());
}

#[cfg(unix)]
#[expect(
    clippy::disallowed_methods,
    reason = "the documents' tests make a link to check it is never followed"
)]
fn symlink(target: &Path, link: &Path) {
    std::os::unix::fs::symlink(target, link).unwrap();
}

#[cfg(unix)]
#[test]
fn a_linked_app_folder_or_clauseo_is_refused_and_nothing_lands_outside() {
    let dir = matter("documents-linked");
    let folder = dir.path().join("matter");
    write::create_dir_all(&folder.join(json::DIR)).unwrap();
    let outside = dir.path().join("outside");
    write::create_dir_all(&outside).unwrap();
    symlink(&outside, &folder.join("ChatGPT"));
    let error = add(&folder, &[doc("chatgpt:1", "Notes.md", "x")]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "open", .. }),
        "{error}"
    );
    assert_eq!(names_in(&outside), Vec::<String>::new());

    // `.clauseo` a link: the ledger and the staging folder would land outside.
    let other = dir.path().join("other");
    write::create_dir_all(&other).unwrap();
    symlink(&outside, &other.join(json::DIR));
    let mut elsewhere = doc("chatgpt:2", "Notes.md", "x");
    elsewhere.folder = "Claude".to_owned();
    let error = add(&other, &[elsewhere]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "open", .. }),
        "{error}"
    );
    assert_eq!(names_in(&outside), Vec::<String>::new());
    assert!(!other.join("Claude").exists());
}

#[test]
fn a_file_saved_at_the_name_while_placing_is_never_replaced() {
    for no_links in [false, true] {
        let dir = matter(&format!("documents-race-{no_links}"));
        let folder = dir.path();
        crate::write::anchored::NO_HARD_LINKS.set(no_links);
        TAKE_BEFORE.set(Some("Notes.md".to_owned()));
        let placed = add(folder, &[doc("chatgpt:1", "Notes.md", "mine")]);
        crate::write::anchored::NO_HARD_LINKS.set(false);
        assert_eq!(
            paths(&placed.unwrap()),
            ["ChatGPT/Notes (2).md"],
            "{no_links}"
        );
        assert_eq!(read(folder, "ChatGPT/Notes.md"), "the lawyer's own");
        assert!(read(folder, "ChatGPT/Notes (2).md").contains("mine"));
    }
}

#[test]
fn a_failed_record_is_found_again_and_a_retry_writes_no_copy() {
    let dir = matter("documents-retry");
    let folder = dir.path();
    let docs = [
        doc("chatgpt:1", "One.md", "one"),
        doc("chatgpt:2", "Two.md", "two"),
    ];
    FAIL_RECORD.set(true);
    let error = add(folder, &docs).unwrap_err();
    FAIL_RECORD.set(false);
    let Error::BringInFailed { op, placed, .. } = &error else {
        panic!("{error}");
    };
    assert_eq!(
        (*op, paths(placed)),
        ("record", vec!["ChatGPT/One.md", "ChatGPT/Two.md"])
    );
    // the record still says both are pending; the read-only view counts neither yet
    assert!(read(folder, ".clauseo/added-documents.json").contains("pending"));
    assert_eq!(added_keys(folder).unwrap().len(), 0);
    // the retry finds both by their markers and writes nothing again
    assert_eq!(add(folder, &docs).unwrap().len(), 0);
    assert_eq!(names_in(&folder.join("ChatGPT")), ["One.md", "Two.md"]);
    assert_eq!(added_keys(folder).unwrap().len(), 2);
    assert!(!read(folder, ".clauseo/added-documents.json").contains("pending"));
}

#[test]
fn a_ledger_that_does_not_read_or_would_pass_its_limit_fails_before_any_write() {
    let dir = matter("documents-ledger");
    let folder = dir.path();
    let ledger = folder.join(json::DIR).join(LEDGER);
    write::create_new(&ledger)
        .and_then(|mut file| file.write_all(b"{ not json"))
        .unwrap();
    let error = add(folder, &[doc("chatgpt:1", "One.md", "one")]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "read", .. }),
        "{error}"
    );
    assert!(added_keys(folder).is_err());
    assert!(!folder.join("ChatGPT").exists());

    write::remove_file(&ledger).unwrap();
    LEDGER_LIMIT.set(Some(64));
    let error = add(folder, &[doc("chatgpt:1", "One.md", "one")]).unwrap_err();
    LEDGER_LIMIT.set(None);
    assert!(
        matches!(&error, Error::BringInFailed { op: "record", .. }),
        "{error}"
    );
    assert!(!folder.join("ChatGPT").exists());
}

#[test]
fn a_numbered_name_past_a_path_segment_is_refused_not_written() {
    let dir = matter("documents-long");
    let folder = dir.path();
    // 84 three-byte characters and `.md`: 255 bytes, which fits; ` (2)` would not.
    let name = format!("{}.md", "語".repeat(84));
    assert_eq!(name.len(), 255);
    assert_eq!(
        paths(&add(folder, &[doc("a", &name, "x")]).unwrap()).len(),
        1
    );
    let error = add(folder, &[doc("b", &name, "y")]).unwrap_err();
    assert!(matches!(error, Error::BringInStale { .. }), "{error}");
    assert_eq!(names_in(&folder.join("ChatGPT")), [name]);
}
