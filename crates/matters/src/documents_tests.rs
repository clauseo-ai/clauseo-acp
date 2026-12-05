use std::cell::{Cell, RefCell};

use super::*;
use crate::test_dir::TestDir;
use crate::write;
use clauseo_protocol::MatterId;
use std::path::PathBuf;

thread_local! {
    /// The app folder to swap for a link to the other folder just before a document is placed.
    static SWAP: RefCell<Option<(PathBuf, PathBuf)>> = const { RefCell::new(None) };
    /// A name whose placement fails, as a full disk would.
    static FAIL_PLACE: RefCell<Option<String>> = const { RefCell::new(None) };
    /// The ledger's limit in this thread's test, when set.
    pub(super) static LEDGER_LIMIT: Cell<Option<u64>> = const { Cell::new(None) };
    /// Fails this thread's next record of placed documents (a ledger with nothing pending).
    pub(super) static FAIL_RECORD: Cell<bool> = const { Cell::new(false) };
    /// A name a lawyer's file takes just before a document is placed at it.
    static TAKE_BEFORE: RefCell<Option<String>> = const { RefCell::new(None) };
}

/// Tests, just before a document takes `name` in `dir`: the lawyer saves a file there, an
/// agent swaps the app folder for a link, or the placement fails.
pub(super) fn before_place(dir: &Folder, name: &str) -> io::Result<()> {
    let take = TAKE_BEFORE.with_borrow(|n| n.as_deref() == Some(name));
    if take {
        TAKE_BEFORE.set(None);
        let mut file = dir.create_file(name).unwrap();
        file.write_all(b"the lawyer's own").unwrap();
    }
    if let Some((app, outside)) = SWAP.take() {
        write::rename(&app, &app.with_extension("moved")).unwrap();
        link(&outside, &app);
    }
    if FAIL_PLACE.with_borrow(|n| n.as_deref() == Some(name)) {
        return Err(io::Error::other("injected"));
    }
    Ok(())
}

/// The matter every test writes into.
fn id() -> MatterId {
    "01910000-0000-7000-8000-000000000001".parse().unwrap()
}

fn doc(key: &str, name: &str, text: &str) -> NewDocument {
    NewDocument {
        key: key.to_owned(),
        folder: "ChatGPT".to_owned(),
        name: name.to_owned(),
        bytes: format!("---\nchat: {key}\n---\n\n{text}\n").into_bytes(),
    }
}

/// Makes `folder` matter [`id`]'s: its `.clauseo/matter.json`.
fn make(folder: &Path) {
    write::create_dir_all(folder).unwrap();
    json::write(folder, id(), clauseo_protocol::Timestamp::new(0).unwrap()).unwrap();
}

/// A matter folder: a test folder with its `.clauseo` and marker.
fn matter(name: &str) -> TestDir {
    let dir = TestDir::new(name);
    make(dir.path());
    dir
}

/// A link at `link` to the folder `target`: a symlink, or on Windows a junction.
fn link(target: &Path, link: &Path) {
    #[cfg(unix)]
    symlink(target, link);
    #[cfg(windows)]
    write::junction(target, link);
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
    let placed = add(folder, id(), &docs).unwrap();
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
    assert_eq!(add(folder, id(), &docs).unwrap().len(), 0);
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
        paths(&add(folder, id(), &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
    write::remove_file(&folder.join("ChatGPT/2025-01-01 Notes.md")).unwrap();
    assert_eq!(added_keys(folder).unwrap().len(), 0);
    assert_eq!(
        paths(&add(folder, id(), &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
}

#[test]
fn a_name_that_leaves_its_folder_or_another_matters_folder_is_refused() {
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
        let error = add(folder, id(), &[bad]).unwrap_err();
        assert!(
            matches!(error, Error::BringInStale { .. }),
            "{sub}/{name}: {error}"
        );
    }
    // a folder whose marker names another matter
    let other: MatterId = "01910000-0000-7000-8000-000000000002".parse().unwrap();
    let error = crate::documents::add(folder, other, &[doc("k", "x.md", "x")]).unwrap_err();
    assert!(matches!(error, Error::FolderMissing { .. }), "{error}");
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
    make(&folder);
    let outside = dir.path().join("outside");
    write::create_dir_all(&outside).unwrap();
    symlink(&outside, &folder.join("ChatGPT"));
    let error = add(&folder, id(), &[doc("chatgpt:1", "Notes.md", "x")]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "open", .. }),
        "{error}"
    );
    assert_eq!(names_in(&outside), Vec::<String>::new());

    // `.clauseo` a link: the ledger and the staging folder would land outside.
    let other = dir.path().join("other");
    write::create_dir_all(&other).unwrap();
    make(&outside);
    symlink(&outside, &other.join(json::DIR));
    let mut elsewhere = doc("chatgpt:2", "Notes.md", "x");
    elsewhere.folder = "Claude".to_owned();
    let error = add(&other, id(), &[elsewhere]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "open", .. }),
        "{error}"
    );
    assert_eq!(names_in(&outside), [json::DIR]);
    assert_eq!(names_in(&outside.join(json::DIR)), ["matter.json"]);
    assert!(!other.join("Claude").exists());
}

#[test]
fn a_file_saved_at_the_name_while_placing_is_never_replaced() {
    for no_links in [false, true] {
        let dir = matter(&format!("documents-race-{no_links}"));
        let folder = dir.path();
        crate::write::anchored::NO_HARD_LINKS.set(no_links);
        TAKE_BEFORE.set(Some("Notes.md".to_owned()));
        let placed = add(folder, id(), &[doc("chatgpt:1", "Notes.md", "mine")]);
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
    let error = add(folder, id(), &docs).unwrap_err();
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
    // the retry finds both by their identity and writes nothing again
    assert_eq!(add(folder, id(), &docs).unwrap().len(), 0);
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
    let error = add(folder, id(), &[doc("chatgpt:1", "One.md", "one")]).unwrap_err();
    assert!(
        matches!(&error, Error::BringInFailed { op: "read", .. }),
        "{error}"
    );
    assert!(added_keys(folder).is_err());
    assert!(!folder.join("ChatGPT").exists());

    write::remove_file(&ledger).unwrap();
    LEDGER_LIMIT.set(Some(64));
    let error = add(folder, id(), &[doc("chatgpt:1", "One.md", "one")]).unwrap_err();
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
        paths(&add(folder, id(), &[doc("a", &name, "x")]).unwrap()).len(),
        1
    );
    let error = add(folder, id(), &[doc("b", &name, "y")]).unwrap_err();
    assert!(matches!(error, Error::BringInStale { .. }), "{error}");
    assert_eq!(names_in(&folder.join("ChatGPT")), [name]);
}

#[test]
fn an_app_folder_swapped_for_a_link_after_it_was_opened_takes_nothing_outside() {
    let dir = matter("documents-swap");
    let folder = dir.path().join("matter");
    make(&folder);
    let outside = dir.path().join("outside");
    write::create_dir_all(&outside).unwrap();
    write::create_dir_all(&folder.join("ChatGPT")).unwrap();
    SWAP.set(Some((folder.join("ChatGPT"), outside.clone())));
    let placed = add(&folder, id(), &[doc("chatgpt:1", "Notes.md", "x")]);
    // Never through the link, and never recorded at a path that now names another file: the
    // placement fails, and the document is taken back out of the moved folder.
    assert!(
        matches!(&placed, Err(Error::BringInFailed { op: "rename", .. })),
        "{placed:?}"
    );
    assert_eq!(names_in(&outside), Vec::<String>::new());
    assert_eq!(
        names_in(&folder.join("ChatGPT.moved")),
        Vec::<String>::new()
    );
    assert_eq!(added_keys(&folder).unwrap().len(), 0);
}

#[test]
fn a_recorded_document_whose_folder_became_a_link_is_not_counted() {
    let dir = matter("documents-present-link");
    let folder = dir.path().join("matter");
    make(&folder);
    assert_eq!(
        paths(&add(&folder, id(), &[doc("chatgpt:1", "Notes.md", "x")]).unwrap()),
        ["ChatGPT/Notes.md"]
    );
    assert_eq!(added_keys(&folder).unwrap().len(), 1);
    // The app folder is moved away and a link put in its place, to a folder holding an
    // unrelated `Notes.md`: the chat is not there any more.
    let outside = dir.path().join("outside");
    write::create_dir_all(&outside).unwrap();
    write::create_new(&outside.join("Notes.md"))
        .and_then(|mut file| file.write_all(b"someone else's"))
        .unwrap();
    write::rename(&folder.join("ChatGPT"), &folder.join("Old")).unwrap();
    link(&outside, &folder.join("ChatGPT"));
    assert_eq!(added_keys(&folder).unwrap().len(), 0);
}

#[test]
fn a_staging_folder_a_stopped_write_left_is_cleared_and_the_next_write_goes_on() {
    let dir = matter("documents-staging-left");
    let folder = dir.path();
    let staging = folder.join(json::DIR).join(INCOMING);
    write::create_dir_all(&staging).unwrap();
    write::create_new(&staging.join("0"))
        .and_then(|mut file| file.write_all(b"half a document"))
        .unwrap();
    let docs = [doc("chatgpt:1", "One.md", "one")];
    assert_eq!(
        paths(&add(folder, id(), &docs).unwrap()),
        ["ChatGPT/One.md"]
    );
    assert!(!staging.exists());
}

#[test]
fn a_document_that_quotes_a_pending_chat_is_never_taken_for_it() {
    let dir = matter("documents-quote");
    let folder = dir.path();
    // Two's words quote Three's front matter, its key and all; Three's placement fails.
    let quoting = doc("chatgpt:2", "Two.md", "it said\nchat: chatgpt:3\n---");
    let docs = [quoting, doc("chatgpt:3", "Three.md", "three")];
    FAIL_PLACE.set(Some("Three.md".to_owned()));
    let error = add(folder, id(), &docs).unwrap_err();
    FAIL_PLACE.set(None);
    assert!(matches!(&error, Error::BringInFailed { .. }), "{error}");
    assert!(read(folder, ".clauseo/added-documents.json").contains("chatgpt:3"));
    // the retry does not credit Two's file to Three: Three is written
    assert_eq!(
        paths(&add(folder, id(), &docs).unwrap()),
        ["ChatGPT/Three.md"]
    );
    assert_eq!(names_in(&folder.join("ChatGPT")), ["Three.md", "Two.md"]);
    assert_eq!(added_keys(folder).unwrap().len(), 2);
}

#[test]
fn a_record_whose_path_leaves_its_folders_does_not_read() {
    let dir = matter("documents-bad-path");
    let folder = dir.path();
    for rel in ["../outside.md", "ChatGPT/../../x.md", "a/b/c.md", "/etc/x"] {
        let ledger = folder.join(json::DIR).join(LEDGER);
        let _gone = write::remove_file(&ledger);
        let text = format!(
            "{{\"version\":1,\"documents\":{{\"k\":{}}}}}",
            serde_json::json!(rel)
        );
        write::create_new(&ledger)
            .and_then(|mut file| file.write_all(text.as_bytes()))
            .unwrap();
        let error = add(folder, id(), &[doc("chatgpt:1", "One.md", "one")]).unwrap_err();
        assert!(
            matches!(&error, Error::BringInFailed { op: "read", .. }),
            "{rel}: {error}"
        );
        assert!(added_keys(folder).is_err(), "{rel}");
    }
}

#[cfg(unix)]
#[test]
fn a_pending_documents_candidate_that_does_not_read_fails_the_settle() {
    use std::os::unix::fs::PermissionsExt as _;
    let dir = matter("documents-unreadable");
    let folder = dir.path();
    let docs = [doc("chatgpt:1", "One.md", "one")];
    FAIL_RECORD.set(true);
    let _failed = add(folder, id(), &docs).unwrap_err();
    FAIL_RECORD.set(false);
    let one = folder.join("ChatGPT/One.md");
    write::set_permissions(&one, std::fs::Permissions::from_mode(0o000)).unwrap();
    let error = add(folder, id(), &docs).unwrap_err();
    write::set_permissions(&one, std::fs::Permissions::from_mode(0o644)).unwrap();
    assert!(
        matches!(&error, Error::BringInFailed { op: "read", .. }),
        "{error}"
    );
    // still pending: nothing was dropped on a read that failed, and the next try settles it
    assert!(read(folder, ".clauseo/added-documents.json").contains("pending"));
    assert_eq!(add(folder, id(), &docs).unwrap().len(), 0);
    assert_eq!(added_keys(folder).unwrap().len(), 1);
}
