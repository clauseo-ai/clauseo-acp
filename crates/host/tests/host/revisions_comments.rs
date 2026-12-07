//! A comment thread written from the Word preview (`WriteComment`), with the fake stetdoc: a
//! reply, a resolve and a reopen are each one edit of the private copy, written between two
//! checkpoints with a `comments` one after, and undone by a restore of `before`. A file Word
//! holds, a file changed since it was read, and a comment the file does not hold are refused
//! with nothing written and no edit run. The real stetdoc is at the end, when one is on `PATH`.

use clauseo_protocol::{
    CheckpointKind, CommandOutcome, CommentAct, ErrorCode, HostCommand, RestoreRequest,
    ShownThread, WordDid, WordEdit, WriteComment,
};

use super::{ORIGINAL, Rig, lease, version_of};
use crate::versions::matter_events;
use crate::write;

/// What stetdoc 0.9's `view --comments --json` prints for a file with comments `c7` and `c3`
/// (Word's ids 7 and 3), trimmed to the text the host reads.
const COMMENTS: &str = r#"{"text": "{stet 1 view=threads}\n{authors: AR \"Asha Rao\"}\n{thread c7 open · on p1 \"Lease\"}\n  {c7 AR 2026-12-06} Check the notice period.\n{thread c3 resolved · on p2 \"Rent\"}\n  {c3 AR 2026-12-06} Fine.\n"}"#;

fn rig(test: &str) -> Rig {
    let rig = Rig::new(test, true);
    write::write(&rig.bin.join("view.json"), COMMENTS.as_bytes());
    rig
}

fn write_comment(
    rig: &Rig,
    version: clauseo_protocol::DocVersion,
    comment: u32,
    act: CommentAct,
) -> HostCommand {
    HostCommand::WriteComment(WriteComment {
        matter: rig.matter,
        path: lease("Lease.docx"),
        version,
        comment,
        act,
        shown: shown(comment),
    })
}

/// Thread `comment` of [`COMMENTS`] as a page that drew it shows it.
pub(super) fn shown(comment: u32) -> ShownThread {
    let (words, anchor) = if comment == 3 {
        ("Fine.", "Rent")
    } else {
        ("Check the notice period.", "Lease")
    };
    ShownThread {
        author: "Asha Rao".to_owned(),
        at: Some("2026-12-06T09:30:00Z".to_owned()),
        words: words.to_owned(),
        anchor: anchor.to_owned(),
    }
}

#[test]
fn a_reply_writes_the_file_with_a_comments_checkpoint_and_a_restore_undoes_it() {
    let rig = rig("comments-reply");
    let reply = CommentAct::Reply {
        text: "Agreed: two months.\nSee clause 14.2.".to_owned(),
    };
    let outcome = rig
        .host
        .ok(write_comment(&rig, version_of(ORIGINAL), 7, reply));
    let CommandOutcome::CommentWritten {
        before, checkpoint, ..
    } = outcome
    else {
        panic!("not written: {outcome:?}");
    };
    // the fake writes the input followed by the batch: one reply, to c7, in stetdoc's JSON
    let written = rig.lease_bytes();
    assert!(written.starts_with(ORIGINAL));
    let batch: serde_json::Value = serde_json::from_slice(&written[ORIGINAL.len()..]).unwrap();
    assert_eq!(
        batch,
        serde_json::json!([{"op": "reply", "comment": "c7", "text": "Agreed: two months.\nSee clause 14.2."}])
    );
    rig.assert_no_copies();
    rig.host.settle();
    let events = matter_events(&rig.host, rig.matter);
    assert_eq!(events.checkpoint(CheckpointKind::Comments), checkpoint);
    assert!(checkpoint.is_some());
    // the version names the file and what was done, for the Versions list
    assert_eq!(
        events.word(CheckpointKind::Comments),
        Some(WordEdit {
            path: lease("Lease.docx"),
            did: WordDid::Replied,
        })
    );

    let undo = HostCommand::RestoreVersion {
        thread: None,
        undoes: None,
        matter: rig.matter,
        checkpoint: before,
        scope: RestoreRequest::Files {
            paths: vec![lease("Lease.docx")],
        },
    };
    assert!(matches!(
        rig.host.ok(undo),
        CommandOutcome::VersionRestored { .. }
    ));
    assert_eq!(rig.lease_bytes(), ORIGINAL);
    rig.host.shutdown();
}

#[test]
fn resolve_and_reopen_are_stetdocs_resolve() {
    for (act, expected) in [
        (
            CommentAct::Resolve,
            serde_json::json!([{"op": "resolve", "comment": "c3"}]),
        ),
        (
            CommentAct::Reopen,
            serde_json::json!([{"op": "resolve", "comment": "c3", "reopen": true}]),
        ),
    ] {
        let rig = rig("comments-resolve");
        let outcome = rig
            .host
            .ok(write_comment(&rig, version_of(ORIGINAL), 3, act));
        assert!(
            matches!(outcome, CommandOutcome::CommentWritten { .. }),
            "{outcome:?}"
        );
        let written = rig.lease_bytes();
        let batch: serde_json::Value = serde_json::from_slice(&written[ORIGINAL.len()..]).unwrap();
        assert_eq!(batch, expected);
        rig.host.shutdown();
    }
}

#[test]
fn a_comment_the_file_does_not_hold_is_invalid_and_nothing_is_written() {
    let rig = rig("comments-gone");
    rig.host.refused(
        write_comment(&rig, version_of(ORIGINAL), 70, CommentAct::Resolve),
        ErrorCode::CommandInvalid,
    );
    assert!(
        !rig.edited(),
        "stetdoc's edit ran for a comment that is not there"
    );
    rig.assert_untouched();
    rig.host.shutdown();
}

#[test]
fn a_file_changed_since_it_was_read_is_stale_and_nothing_is_written() {
    let rig = rig("comments-stale");
    rig.host.refused(
        write_comment(
            &rig,
            version_of(b"the bytes the preview read"),
            7,
            CommentAct::Resolve,
        ),
        ErrorCode::WordRevisionsStale,
    );
    assert!(!rig.edited(), "stetdoc's edit ran for a changed file");
    rig.assert_untouched();
    rig.host.shutdown();
}

#[test]
fn a_file_open_in_word_is_refused_before_the_edit() {
    let rig = rig("comments-locked");
    write::write(
        &rig.folder.join("~$Lease.docx"),
        b"owner file: open in Word",
    );
    let error = rig.host.refused(
        write_comment(&rig, version_of(ORIGINAL), 7, CommentAct::Resolve),
        ErrorCode::MatterFileLocked,
    );
    assert_eq!(error.files(), [lease("Lease.docx")]);
    assert!(!rig.edited(), "stetdoc's edit ran for a locked file");
    rig.assert_untouched();
    rig.host.shutdown();
}

#[test]
fn a_blank_reply_is_refused_before_the_host() {
    let rig = rig("comments-blank");
    rig.host.refused(
        write_comment(
            &rig,
            version_of(ORIGINAL),
            7,
            CommentAct::Reply {
                text: " \n ".to_owned(),
            },
        ),
        ErrorCode::CommandInvalid,
    );
    assert!(rig.calls().is_empty(), "stetdoc ran: {:?}", rig.calls());
    rig.assert_untouched();
    rig.host.shutdown();
}
