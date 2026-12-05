use super::*;
use crate::test_dir::TestDir;

fn doc(key: &str, name: &str, text: &str) -> NewDocument {
    NewDocument {
        key: key.to_owned(),
        folder: "ChatGPT".to_owned(),
        name: name.to_owned(),
        bytes: text.as_bytes().to_vec(),
    }
}

fn paths(placed: &[MatterPath]) -> Vec<&str> {
    placed.iter().map(MatterPath::as_str).collect()
}

#[test]
fn documents_go_in_their_folder_never_over_a_file_and_once_per_key() {
    let dir = TestDir::new("documents-once");
    let folder = dir.path();
    write::create_dir_all(&folder.join("ChatGPT")).unwrap();
    write::create_new(&folder.join("ChatGPT/2025-03-04 Lease.md"))
        .and_then(|mut file| file.write_all(b"the lawyer's own"))
        .unwrap();
    let docs = [
        doc("chatgpt:1", "2025-03-04 Lease.md", "one"),
        doc("chatgpt:2", "2025-03-04 Lease.md", "two"),
        doc(
            "chatgpt:1",
            "2025-03-04 Lease.md",
            "one again in the same batch",
        ),
    ];
    let placed = add(folder, &docs).unwrap();
    assert_eq!(
        paths(&placed),
        [
            "ChatGPT/2025-03-04 Lease (2).md",
            "ChatGPT/2025-03-04 Lease (3).md"
        ]
    );
    let read = |rel: &str| std::fs::read_to_string(folder.join(rel)).unwrap();
    assert_eq!(read("ChatGPT/2025-03-04 Lease.md"), "the lawyer's own");
    assert_eq!(read("ChatGPT/2025-03-04 Lease (2).md"), "one");
    // a second import of the same chats writes nothing
    assert_eq!(add(folder, &docs).unwrap().len(), 0);
    assert_eq!(added_keys(folder).len(), 2);
    // nothing left in the staging folder
    assert!(!folder.join(".clauseo").join(INCOMING).exists());
}

#[test]
fn a_document_the_lawyer_deleted_can_come_back() {
    let dir = TestDir::new("documents-back");
    let folder = dir.path();
    let docs = [doc("claude:a", "2025-01-01 Notes.md", "x")];
    assert_eq!(
        paths(&add(folder, &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
    write::remove_file(&folder.join("ChatGPT/2025-01-01 Notes.md")).unwrap();
    assert_eq!(added_keys(folder).len(), 0);
    assert_eq!(
        paths(&add(folder, &docs).unwrap()),
        ["ChatGPT/2025-01-01 Notes.md"]
    );
}

#[test]
fn a_name_that_leaves_its_folder_is_refused_and_nothing_written() {
    let dir = TestDir::new("documents-refused");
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
    assert!(!folder.join("x.md").exists());
    assert!(!folder.join(".clauseo").join(LEDGER).exists());
}
