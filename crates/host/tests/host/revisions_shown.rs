//! The host as the judge of what the page showed (decision record 0068), with the fake
//! stetdoc: each way review 8 found for a press to land on something the lawyer could not see
//! ends in `word.not_as_shown`, stetdoc's edit never runs and the file stays byte for byte; a
//! press that shows the change as the file lists it writes.

use clauseo_protocol::{
    CommandOutcome, CommentAct, ErrorCode, HostCommand, RevisionKind, ShownChange, ShownThread,
    WholeSet, WriteComment,
};

use super::{ORIGINAL, Rig, lease, version_of};
use crate::write;

/// The twins (the same words by one person in two clauses), a move whose two sides are one
/// change, Bina's deletion and Asha's change in the header.
const CHECK: &str = r#"{"existing": [{"author": "Asha Rao", "changes": [
    {"block": "p1", "ids": [1], "kind": "insertion"},
    {"block": "p2", "ids": [2], "kind": "insertion"},
    {"block": "p3", "ids": [3, 4], "kind": "move"},
    {"block": "p9", "ids": [6], "kind": "insertion"}
]}, {"author": "Bina Shah", "changes": [
    {"block": "p5", "ids": [5], "kind": "deletion"}
]}]}"#;

const VIEW: &str = r#"{"text": "{stet 1 view=ledger}\n#1 insert A 2026-12-05 p1 \"30 days\"\n#2 insert A 2026-12-05 p2 \"30 days later\"\n#3,4 move A 2026-12-05 p3 \"Notice period.\"\n#5 delete B 2026-12-05 p5 \"by phone\"\n#6 insert A 2026-12-05 p9 in headers \"draft\"\n"}"#;

fn rig(test: &str) -> Rig {
    let rig = Rig::new(test, true);
    write::write(&rig.bin.join("check.json"), CHECK.as_bytes());
    write::write(&rig.bin.join("view.json"), VIEW.as_bytes());
    rig
}

fn change(ids: &[u32], kind: RevisionKind, author: &str, text: &str) -> ShownChange {
    ShownChange {
        ids: ids.to_vec(),
        kind,
        author: author.to_owned(),
        place: None,
        text: text.to_owned(),
    }
}

/// Refused as not shown, with stetdoc's edit never run and the file as it was.
fn refused(rig: &Rig, command: HostCommand) {
    rig.host.refused(command, ErrorCode::WordNotAsShown);
    assert!(!rig.edited(), "stetdoc's edit ran: {:?}", rig.calls());
    rig.assert_untouched();
}

/// Blocker 1: the move's source sits in a merged cell's hidden half, so the page drew only its
/// landing (id 4); deciding it would decide both sides.
#[test]
fn a_move_whose_one_side_the_page_did_not_draw_is_refused() {
    let rig = rig("shown-move-half");
    let landing = change(&[4], RevisionKind::Move, "Asha Rao", "Notice period.");
    refused(
        &rig,
        rig.decide_shown(version_of(ORIGINAL), vec![landing], None),
    );
    rig.host.shutdown();
}

/// Blocker 2: a stale hover put step 3 in hand while the lawyer saw step 2: the page sends one
/// change's id with another's words.
#[test]
fn an_id_sent_with_another_changes_words_is_refused() {
    let rig = rig("shown-hover");
    let wrong = change(&[2], RevisionKind::Insert, "Asha Rao", "30 days");
    refused(
        &rig,
        rig.decide_shown(version_of(ORIGINAL), vec![wrong], None),
    );
    let other_kind = change(&[5], RevisionKind::Insert, "Bina Shah", "by phone");
    refused(
        &rig,
        rig.decide_shown(version_of(ORIGINAL), vec![other_kind], None),
    );
    rig.host.shutdown();
}

/// Blocker 3 (and the undrawn header change of blocker 6): Accept all from a page drawn in part
/// names what it drew; the file's set for that person holds more, so nothing is decided.
#[test]
fn accept_all_from_a_page_missing_a_change_is_refused() {
    let rig = rig("shown-accept-all-partial");
    let asha = Some(WholeSet {
        author: Some("Asha Rao".to_owned()),
    });
    let drawn = vec![
        change(&[1], RevisionKind::Insert, "Asha Rao", "30 days"),
        change(&[2], RevisionKind::Insert, "Asha Rao", "30 days later"),
        change(&[3, 4], RevisionKind::Move, "Asha Rao", "Notice period."),
    ];
    refused(&rig, rig.decide_shown(version_of(ORIGINAL), drawn, asha));
    rig.host.shutdown();
}

/// Blocker 4: the twins with their ids swapped by a reload; a press from the drawing before
/// names the bytes it was drawn from, which the file no longer holds.
#[test]
fn a_press_on_the_twins_from_before_a_reload_is_refused() {
    let rig = rig("shown-twins");
    let payment = change(&[2], RevisionKind::Insert, "Asha Rao", "30 days later");
    let command = rig.decide_shown(version_of(b"the drawing before"), vec![payment], None);
    rig.host.refused(command, ErrorCode::WordRevisionsStale);
    assert!(!rig.edited());
    rig.assert_untouched();
    // the drawing of these bytes, Notice's id with Payment's words: refused
    let swapped = change(&[1], RevisionKind::Insert, "Asha Rao", "30 days later");
    refused(
        &rig,
        rig.decide_shown(version_of(ORIGINAL), vec![swapped], None),
    );
    rig.host.shutdown();
}

/// The passing case: each change as the file lists it, and Accept all of everything Asha made,
/// the header's change included, are written.
#[test]
fn a_press_that_shows_the_change_as_listed_writes() {
    let rig = rig("shown-writes");
    let notice = change(&[1], RevisionKind::Insert, "Asha Rao", " 30\u{a0}days ");
    let outcome = rig
        .host
        .ok(rig.decide_shown(version_of(ORIGINAL), vec![notice], None));
    assert!(matches!(outcome, CommandOutcome::RevisionsDecided { .. }));
    let mut expected = ORIGINAL.to_vec();
    expected.extend_from_slice(b"@accept\nids: 1\n");
    assert_eq!(rig.lease_bytes(), expected);
    rig.host.shutdown();

    let rig = self::rig("shown-writes-all");
    let header = ShownChange {
        place: Some(clauseo_protocol::RevisionPlace::HeaderFooter),
        ..change(&[6], RevisionKind::Insert, "Asha Rao", "draft")
    };
    let all = vec![
        change(&[1], RevisionKind::Insert, "Asha Rao", "30 days"),
        change(&[2], RevisionKind::Insert, "Asha Rao", "30 days later"),
        change(&[3, 4], RevisionKind::Move, "Asha Rao", "Notice period."),
        header,
    ];
    let asha = Some(WholeSet {
        author: Some("Asha Rao".to_owned()),
    });
    let outcome = rig
        .host
        .ok(rig.decide_shown(version_of(ORIGINAL), all, asha));
    assert!(matches!(outcome, CommandOutcome::RevisionsDecided { .. }));
    rig.host.shutdown();
}

/// Two threads by the same person on the same day with the same words, on two clauses.
const THREADS: &str = r#"{"text": "{stet 1 view=threads}\n{authors: AR \"Asha Rao\"}\n{thread c20 open · on p1 \"the notice clause\"}\n  {c20 AR 2026-12-05} Check this.\n{thread c21 open · on p2 \"the payment clause\"}\n  {c21 AR 2026-12-05} Check this.\n"}"#;

fn reply(rig: &Rig, comment: u32, anchor: &str) -> HostCommand {
    HostCommand::WriteComment(WriteComment {
        matter: rig.matter,
        path: lease("Lease.docx"),
        version: version_of(ORIGINAL),
        comment,
        act: CommentAct::Reply {
            text: "Agreed.".to_owned(),
        },
        shown: ShownThread {
            author: "Asha Rao".to_owned(),
            at: Some("2026-12-05T20:39:00Z".to_owned()),
            words: "Check this.".to_owned(),
            anchor: anchor.to_owned(),
        },
    })
}

/// Blocker 5: typed in the field of the thread on the notice clause, sent to thread 21, which in
/// these bytes is on the payment clause: refused; sent to its own thread, written.
#[test]
fn a_reply_to_a_thread_on_another_clause_is_refused_and_to_its_own_writes() {
    let rig = Rig::new("shown-reply", true);
    write::write(&rig.bin.join("view.json"), THREADS.as_bytes());
    rig.host.refused(
        reply(&rig, 21, "the notice clause"),
        ErrorCode::WordNotAsShown,
    );
    assert!(!rig.edited());
    rig.assert_untouched();
    let outcome = rig.host.ok(reply(&rig, 20, "the notice clause"));
    assert!(matches!(outcome, CommandOutcome::CommentWritten { .. }));
    rig.host.shutdown();
}

/// The first review of this change, blocker 1: rejecting Asha's insertion takes Bina's deletion
/// inside it with it (the fake's `swallow.txt`, as stetdoc's edit does); the page showed and named
/// Asha's alone, so the edited copy is checked and nothing is written. With nothing taken along,
/// the same press writes.
#[test]
fn an_edit_that_takes_a_change_it_was_not_named_with_it_writes_nothing() {
    let rig = rig("shown-swallowed");
    write::write(&rig.bin.join("swallow.txt"), b"5");
    let asha = change(&[1], RevisionKind::Insert, "Asha Rao", "30 days");
    rig.host.refused(
        rig.decide_shown(version_of(ORIGINAL), vec![asha.clone()], None),
        ErrorCode::WordNotAsShown,
    );
    rig.assert_untouched();
    rig.host.shutdown();
    // the same press where the edit takes nothing else along (the edited copy's check is kept by
    // its bytes, so another file's rig)
    let rig = self::rig("shown-not-swallowed");
    let outcome = rig
        .host
        .ok(rig.decide_shown(version_of(ORIGINAL), vec![asha], None));
    assert!(matches!(outcome, CommandOutcome::RevisionsDecided { .. }));
    rig.host.shutdown();
}
