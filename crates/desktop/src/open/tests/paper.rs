//! `reveal` of a paper (the papers panel's Show in Finder): by the ref its list gave it, the file
//! inside its matter's folder once its links are followed, shown selected in its folder, of any
//! kind; nothing outside the folder, no folder, no unknown ref.

use super::*;

#[test]
fn reveal_shows_a_paper_of_any_kind_selected_in_its_folder() {
    let scratch = Scratch::new("reveal-paper", &["data"]);
    let (folder, brief, _) = matter_folder(&scratch);
    let notes = scratch.file("Acme/Drafts/notes.zzz", b"x");
    let opener = Arc::new(FakeOpener::default());
    let app_data = scratch.path().join("data");
    for (paper, named) in [
        (
            &brief,
            folder.join("Drafts").join("..").join("Drafts/Brief.docx"),
        ),
        (&notes, notes.clone()),
    ] {
        let host = host(&folder, &named);
        let target = RevealTarget::Paper(host.file);
        block_on(reveal(&host, &opener, &app_data, FOLDER_WAIT, target)).unwrap();
        let shown = dunce::canonicalize(paper).unwrap();
        assert_eq!(opener.opened().last(), Some(&Opened::Reveal(shown)));
    }
}

#[test]
fn reveal_refuses_a_paper_outside_its_matter_a_folder_and_an_unknown_ref() {
    let scratch = Scratch::new("reveal-paper-refused", &["data"]);
    let (folder, brief, outside) = matter_folder(&scratch);
    let opener = Arc::new(FakeOpener::default());
    let app_data = scratch.path().join("data");
    let reveal_of = |host: &FakeHost, file| {
        let target = RevealTarget::Paper(file);
        block_on(reveal(host, &opener, &app_data, FOLDER_WAIT, target))
    };
    let escape = folder.join("..").join("Outside.docx");
    for path in [outside.as_path(), escape.as_path(), &folder.join("Drafts")] {
        let host = host(&folder, path);
        let refused = reveal_of(&host, host.file);
        assert_eq!(
            code(refused),
            ErrorCode::CommandInvalid,
            "{}",
            path.display()
        );
    }
    #[cfg(unix)]
    {
        let link = scratch.link(&outside, "Acme/Linked.docx");
        let host = host(&folder, &link);
        assert_eq!(code(reveal_of(&host, host.file)), ErrorCode::CommandInvalid);
    }
    let host = host(&folder, &brief);
    assert_eq!(
        code(reveal_of(&host, file_ref())),
        ErrorCode::CommandInvalid
    );
    assert_eq!(opener.opened(), []);
}
