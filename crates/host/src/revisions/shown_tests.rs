//! What the page showed against what stetdoc lists: each kind of difference refuses, and a press
//! that shows a change as it is passes.

use clauseo_protocol::{
    ErrorCode, RevisionKind, RevisionPlace, ShownChange, ShownThread, WholeSet,
};

use super::super::parse::Listed;
use super::{bare, changes_as_shown, thread_as_shown, threads};
use crate::error::Error;

fn listed(ids: &[u32], kind: RevisionKind, author: &str, text: Option<&str>) -> Listed {
    Listed {
        ids: ids.to_vec(),
        kind,
        author: author.to_owned(),
        place: None,
        text: text.map(str::to_owned),
    }
}

fn shown(ids: &[u32], kind: RevisionKind, author: &str, text: &str) -> ShownChange {
    ShownChange {
        ids: ids.to_vec(),
        kind,
        author: author.to_owned(),
        place: None,
        text: text.to_owned(),
    }
}

/// The twins: the same words by the same person at the same time in two clauses.
fn file() -> Vec<Listed> {
    vec![
        listed(&[1], RevisionKind::Insert, "Asha Rao", Some("30 days")),
        listed(&[2], RevisionKind::Insert, "Asha Rao", Some("30 days")),
        listed(
            &[3, 4],
            RevisionKind::Move,
            "Asha Rao",
            Some("Notice period."),
        ),
        listed(&[5], RevisionKind::Delete, "Bina Shah", Some("by phone")),
        listed(&[6], RevisionKind::Insert, "Asha Rao", Some("draft")),
    ]
}

fn refused(result: Result<(), Error>) -> bool {
    result.is_err_and(|err| err.code() == ErrorCode::WordNotAsShown)
}

#[test]
fn a_change_shown_as_it_is_passes_spacing_aside() {
    let file = file();
    let press = [shown(
        &[1],
        RevisionKind::Insert,
        "Asha Rao",
        "30\u{a0}days ",
    )];
    assert!(changes_as_shown(&file, &press, None).is_ok());
}

#[test]
fn another_kind_author_part_or_words_refuses() {
    let file = file();
    for press in [
        shown(&[5], RevisionKind::Insert, "Bina Shah", "by phone"),
        shown(&[5], RevisionKind::Delete, "Asha Rao", "by phone"),
        shown(&[5], RevisionKind::Delete, "Bina Shah", "by post"),
        ShownChange {
            place: Some(RevisionPlace::HeaderFooter),
            ..shown(&[5], RevisionKind::Delete, "Bina Shah", "by phone")
        },
    ] {
        assert!(refused(changes_as_shown(&file, &[press], None)));
    }
}

#[test]
fn a_move_shown_on_one_side_only_refuses() {
    // the source in a merged cell's hidden half: the page drew the landing alone
    let file = file();
    let press = [shown(
        &[4],
        RevisionKind::Move,
        "Asha Rao",
        "Notice period.",
    )];
    assert!(refused(changes_as_shown(&file, &press, None)));
    let both = [shown(
        &[3, 4],
        RevisionKind::Move,
        "Asha Rao",
        "Notice period.",
    )];
    assert!(changes_as_shown(&file, &both, None).is_ok());
}

#[test]
fn an_id_the_file_does_not_list_or_one_entry_over_two_changes_refuses() {
    let file = file();
    let unknown = [shown(&[9], RevisionKind::Insert, "Asha Rao", "30 days")];
    assert!(refused(changes_as_shown(&file, &unknown, None)));
    let two = [shown(
        &[1, 2],
        RevisionKind::Insert,
        "Asha Rao",
        "30 days30 days",
    )];
    assert!(refused(changes_as_shown(&file, &two, None)));
}

#[test]
fn entries_that_together_make_up_one_change_pass() {
    let file = vec![listed(&[5, 6, 7], RevisionKind::Format, "Asha Rao", None)];
    let press: Vec<ShownChange> = [5, 6, 7]
        .iter()
        .map(|id| shown(&[*id], RevisionKind::Format, "Asha Rao", ""))
        .collect();
    assert!(changes_as_shown(&file, &press, None).is_ok());
    assert!(refused(changes_as_shown(&file, &press[..2], None)));
}

#[test]
fn words_stetdoc_cut_must_begin_the_pages() {
    let long = "word ".repeat(300);
    let cut: String = long.chars().take(999).chain(['…']).collect();
    let file = vec![listed(&[1], RevisionKind::Insert, "A", Some(&cut))];
    let page: String = long.chars().take(1_200).collect();
    assert!(
        changes_as_shown(
            &file,
            &[shown(&[1], RevisionKind::Insert, "A", &page)],
            None
        )
        .is_ok()
    );
    let other = format!("x{page}");
    let press = [shown(&[1], RevisionKind::Insert, "A", &other)];
    assert!(refused(changes_as_shown(&file, &press, None)));
}

#[test]
fn accept_all_must_show_the_whole_set() {
    let file = file();
    let asha = WholeSet {
        author: Some("Asha Rao".to_owned()),
    };
    let mut press = vec![
        shown(&[1], RevisionKind::Insert, "Asha Rao", "30 days"),
        shown(&[2], RevisionKind::Insert, "Asha Rao", "30 days"),
        shown(&[3, 4], RevisionKind::Move, "Asha Rao", "Notice period."),
    ];
    // Asha's header change (6) was never drawn
    assert!(refused(changes_as_shown(&file, &press, Some(&asha))));
    press.push(shown(&[6], RevisionKind::Insert, "Asha Rao", "draft"));
    assert!(changes_as_shown(&file, &press, Some(&asha)).is_ok());
    // everyone's: Bina's deletion too
    assert!(refused(changes_as_shown(
        &file,
        &press,
        Some(&WholeSet { author: None })
    )));
}

const THREADS: &str = "{stet 1 view=threads}\n{authors: AR \"Asha Rao\" · BS \"Bina Shah\"}\n\
{thread c20 open · on p2 \"in advance\"}\n  {c20 AR 2026-12-05} Check \\{the\\} date. / Again.\n  \
{c22 BS 2026-12-06} Done.\n{thread c21 open · on p3 \"to the landlord\"}\n  {c21 BS} Agreed.\n";

fn view() -> serde_json::Value {
    serde_json::json!({ "text": THREADS })
}

fn thread(author: &str, at: Option<&str>, words: &str, anchor: &str) -> ShownThread {
    ShownThread {
        author: author.to_owned(),
        at: at.map(str::to_owned),
        words: words.to_owned(),
        anchor: anchor.to_owned(),
    }
}

#[test]
fn threads_read_their_first_comment_and_anchor() {
    let all = threads(&view());
    assert_eq!(all.len(), 2);
    assert_eq!(all[0].author, "Asha Rao");
    assert_eq!(all[0].day.as_deref(), Some("2026-12-05"));
    assert_eq!(all[0].words, "Check {the} date. / Again.");
    assert_eq!(all[0].anchor, "in advance");
    assert_eq!(all[0].ids, [20, 22]);
    assert_eq!(all[1].day, None);
}

#[test]
fn a_thread_as_shown_passes_and_any_other_refuses() {
    let view = view();
    let right = thread(
        "Asha Rao",
        Some("2026-12-05T20:39:00Z"),
        "Check {the} date. / Again.",
        "in advance",
    );
    assert!(thread_as_shown(&view, 20, &right).is_ok());
    assert!(thread_as_shown(&view, 22, &right).is_ok());
    for wrong in [
        thread(
            "Bina Shah",
            right.at.as_deref(),
            &right.words,
            &right.anchor,
        ),
        thread(
            &right.author,
            Some("2026-12-04T20:39:00Z"),
            &right.words,
            &right.anchor,
        ),
        thread(
            &right.author,
            right.at.as_deref(),
            "Check the date.",
            &right.anchor,
        ),
        thread(
            &right.author,
            right.at.as_deref(),
            &right.words,
            "to the landlord",
        ),
    ] {
        assert!(refused(thread_as_shown(&view, 20, &wrong)));
    }
    assert!(refused(thread_as_shown(&view, 99, &right)));
    assert!(
        thread_as_shown(
            &view,
            21,
            &thread("Bina Shah", None, "Agreed.", "to the landlord")
        )
        .is_ok()
    );
}

#[test]
fn a_long_comment_stetdoc_wraps_over_lines_and_escaped_words_read_whole() {
    let long = "word ".repeat(300);
    let (first, rest) = long.split_at(600);
    let text = format!(
        "{{authors: AR \"Asha · Rao\" · B \"Bina\"}}\n{{thread c1 open · on p1 \"Clause one.\"}}\n  \
         {{c1 AR 2026-12-05}} {first} \\\n{rest}\n{{thread c2 open · on p2 \"Two\"}}\n  \
         {{c2 B 2026-12-05}} a \\\\ b \\{{c\\}}\n"
    );
    let view = serde_json::json!({ "text": text });
    let all = threads(&view);
    assert_eq!(all[0].author, "Asha · Rao");
    assert_eq!(bare(&all[0].words), bare(&long));
    assert_eq!(all[1].author, "Bina");
    assert_eq!(all[1].words, "a \\ b {c}");
    // the page sends the first 1,200 characters of the long one: it begins stetdoc's words
    let page: String = long.chars().take(1_200).collect();
    let shown = thread(
        "Asha · Rao",
        Some("2026-12-05T10:00:00Z"),
        &page,
        "Clause one.",
    );
    assert!(thread_as_shown(&view, 1, &shown).is_ok());
    let other = thread(
        "Asha · Rao",
        Some("2026-12-05T10:00:00Z"),
        &format!("x{page}"),
        "Clause one.",
    );
    assert!(refused(thread_as_shown(&view, 1, &other)));
    let slash = thread("Bina", Some("2026-12-05T10:00:00Z"), "a \\ b {c}", "Two");
    assert!(thread_as_shown(&view, 2, &slash).is_ok());
}

#[test]
fn a_change_taken_along_is_missed_though_another_carries_its_id() {
    // Asha's body insertion 2; Bina's deletion 7 inside it; a header insertion by Bina also id 7
    let before = serde_json::json!({"existing": [
        {"author": "Asha Rao", "changes": [{"block": "p1", "ids": [2], "kind": "insertion"}]},
        {"author": "Bina Shah", "changes": [
            {"block": "p1", "ids": [7], "kind": "deletion"},
            {"block": "p9", "ids": [7], "kind": "insertion"}
        ]}
    ]});
    // rejecting 2 took Bina's deletion along; the header's 7 is still there
    let after = serde_json::json!({"existing": [
        {"author": "Bina Shah", "changes": [{"block": "p8", "ids": [7], "kind": "insertion"}]}
    ]});
    assert!(refused(super::left_as_named(&before, &after, &[2])));
    // only the named change gone (the header's block renumbered): written
    let kept = serde_json::json!({"existing": [
        {"author": "Bina Shah", "changes": [
            {"block": "p1", "ids": [7], "kind": "deletion"},
            {"block": "p8", "ids": [7], "kind": "insertion"}
        ]}
    ]});
    assert!(super::left_as_named(&before, &kept, &[2]).is_ok());
}
