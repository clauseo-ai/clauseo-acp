//! `UndoWordEdit`, which takes back a decision or a comment write from the Word preview: it puts
//! the file back from the write's `before` while the file is still the bytes that write left, and
//! is refused (`word.revisions_stale`) with nothing recorded or written once Word, the lawyer or
//! the agent has changed the file since. `RestoreVersion`, which Versions sends, has no such
//! check: the lawyer chose that version there, by its time.

use clauseo_protocol::{
    CommandOutcome, CommentAct, ErrorCode, HostCommand, UndoWordEdit, WriteComment,
};

use super::{ORIGINAL, Rig, lease, version_of};
use crate::write;

const COMMENTS: &str = r#"{"text": "{stet 1 view=threads}\n{authors: AR \"Asha Rao\"}\n{thread c7 open · on p1 \"Lease\"}\n  {c7 AR 2026-12-06} Check the notice period.\n"}"#;

/// A rig with a resolve of comment 7 written: the write's `before` and the bytes it left.
fn written(test: &str) -> (Rig, clauseo_protocol::CheckpointId, Vec<u8>) {
    let rig = Rig::new(test, true);
    write::write(&rig.bin.join("view.json"), COMMENTS.as_bytes());
    let outcome = rig.host.ok(HostCommand::WriteComment(WriteComment {
        matter: rig.matter,
        path: lease("Lease.docx"),
        version: version_of(ORIGINAL),
        comment: 7,
        act: CommentAct::Resolve,
        shown: super::comments::shown(7),
    }));
    let CommandOutcome::CommentWritten { before, .. } = outcome else {
        panic!("not written: {outcome:?}");
    };
    let left = rig.lease_bytes();
    (rig, before, left)
}

fn undo(rig: &Rig, before: clauseo_protocol::CheckpointId, left: &[u8]) -> HostCommand {
    HostCommand::UndoWordEdit(UndoWordEdit {
        matter: rig.matter,
        path: lease("Lease.docx"),
        before,
        left: version_of(left),
    })
}

#[test]
fn undo_puts_the_file_back_while_it_is_what_the_write_left() {
    let (rig, before, left) = written("undo-word-edit");
    assert!(matches!(
        rig.host.ok(undo(&rig, before, &left)),
        CommandOutcome::VersionRestored { .. }
    ));
    assert_eq!(rig.lease_bytes(), ORIGINAL);
    rig.host.shutdown();
}

#[test]
fn undo_is_refused_once_the_file_changed_and_the_later_save_stays() {
    let (rig, before, left) = written("undo-word-edit-stale");
    // Word saves another edit after the write, then lets go of the file
    let saved = b"the lawyer's later save from Word".to_vec();
    write::write(&rig.folder.join("Lease.docx"), &saved);
    rig.host
        .refused(undo(&rig, before, &left), ErrorCode::WordRevisionsStale);
    assert_eq!(rig.lease_bytes(), saved, "the later save was replaced");
    // a file that is gone is refused the same way
    write::remove_file(&rig.folder.join("Lease.docx"));
    rig.host
        .refused(undo(&rig, before, &left), ErrorCode::WordRevisionsStale);
    rig.host.shutdown();
}

#[test]
fn undo_of_a_file_that_is_not_word_is_refused() {
    let (rig, before, left) = written("undo-word-edit-type");
    let command = HostCommand::UndoWordEdit(UndoWordEdit {
        matter: rig.matter,
        path: lease("Notes.txt"),
        before,
        left: version_of(&left),
    });
    rig.host.refused(command, ErrorCode::WordNotDocx);
    rig.host.shutdown();
}

/// Every write the host makes to a Word file tells the window the papers changed, so an open
/// preview reads the file as it now is with no folder watch (Windows has none): a decision, a
/// comment write and an undo each send `PapersChanged` for the matter.
#[test]
fn each_word_write_and_its_undo_tell_the_window_the_papers_changed() {
    let rig = Rig::new("word-write-papers-changed", true);
    write::write(&rig.bin.join("view.json"), COMMENTS.as_bytes());
    let (mut sub, _first) = crate::settings::subscribe_app(&rig.host);
    let changed = |sub: &mut clauseo_host::AppSubscription| {
        rig.host.settle();
        crate::settings::ready(sub)
            .contains(&clauseo_protocol::HostEvent::PapersChanged { matter: rig.matter })
    };
    let outcome = rig.host.ok(HostCommand::WriteComment(WriteComment {
        matter: rig.matter,
        path: lease("Lease.docx"),
        version: version_of(ORIGINAL),
        comment: 7,
        act: CommentAct::Resolve,
        shown: super::comments::shown(7),
    }));
    let CommandOutcome::CommentWritten { before, .. } = outcome else {
        panic!("not written: {outcome:?}");
    };
    assert!(changed(&mut sub), "the comment write");
    let left = rig.lease_bytes();
    rig.host.ok(undo(&rig, before, &left));
    assert!(changed(&mut sub), "the undo");
    rig.host.ok(rig.decide(version_of(ORIGINAL), vec![1]));
    assert!(changed(&mut sub), "the decision");
    rig.host.shutdown();
}
