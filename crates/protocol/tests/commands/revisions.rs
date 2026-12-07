//! Tracked changes in a Word file: `list_revisions` and its answer, `decide_revisions` and its
//! shape checks, with the wire names the app reads.

use clauseo_protocol::{
    CommandOutcome, DecideRevisions, DocVersion, HostCommand, HostQuery, MAX_DECIDE_IDS,
    MAX_REVISIONS, MAX_SHOWN_TEXT_CHARS, QueryResult, Revision, RevisionDecision, RevisionKind,
    RevisionList, RevisionPlace, ShownChange, Timestamp, WholeSet,
};

use super::fixtures::{checkpoint_id, matter_id, path, round_trips};
use super::{Validate, invalid};

const VERSION: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

fn shown(ids: Vec<u32>) -> ShownChange {
    ShownChange {
        ids,
        kind: RevisionKind::Insert,
        author: "Asha Rao".to_owned(),
        place: None,
        text: "New".to_owned(),
    }
}

fn decide_shown(shown: Vec<ShownChange>) -> HostCommand {
    HostCommand::DecideRevisions(DecideRevisions {
        matter: matter_id(1),
        path: path("Lease.docx"),
        version: VERSION.parse().unwrap(),
        shown,
        whole: None,
        decision: RevisionDecision::Accept,
    })
}

/// One change shown, holding `ids`; none where `ids` is empty.
fn decide(ids: Vec<u32>) -> HostCommand {
    decide_shown(if ids.is_empty() {
        Vec::new()
    } else {
        vec![shown(ids)]
    })
}

#[test]
fn list_revisions_and_its_answer_on_the_wire() {
    let query = HostQuery::ListRevisions {
        matter: matter_id(1),
        path: path("Lease.docx"),
    };
    round_trips(&query);
    assert_eq!(
        serde_json::to_string(&query).unwrap(),
        concat!(
            r#"{"list_revisions":{"matter":"01900000-0000-7000-8000-000000000001","#,
            r#""path":"Lease.docx"}}"#
        )
    );
    // A query with a field it does not know is refused, as every query is.
    let extra = concat!(
        r#"{"list_revisions":{"matter":"01900000-0000-7000-8000-000000000001","#,
        r#""path":"Lease.docx","x":1}}"#
    );
    assert!(serde_json::from_str::<HostQuery>(extra).is_err());
    let short = r#"{"list_revisions":{"matter":"01900000-0000-7000-8000-000000000001"}}"#;
    assert!(serde_json::from_str::<HostQuery>(short).is_err());

    let answer = QueryResult::Revisions(RevisionList {
        path: path("Lease.docx"),
        version: VERSION.parse().unwrap(),
        revisions: vec![
            Revision {
                ids: vec![2, 3],
                kind: RevisionKind::Insert,
                author: "C".to_owned(),
                at: Some(Timestamp::new(1_794_242_630_000).unwrap()),
                block: "p4".to_owned(),
                place: None,
                text: Some("New para.".to_owned()),
            },
            Revision {
                ids: vec![7],
                kind: RevisionKind::Format,
                author: "C".to_owned(),
                at: None,
                block: "p5".to_owned(),
                place: Some(RevisionPlace::HeaderFooter),
                text: None,
            },
        ],
        truncated: false,
        total: 2,
    });
    round_trips(&answer);
    assert_eq!(
        serde_json::to_string(&answer).unwrap(),
        concat!(
            r#"{"revisions":{"path":"Lease.docx","version":""#,
            "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
            r#"","revisions":[{"ids":[2,3],"kind":"insert","author":"C","at":1794242630000,"#,
            r#""block":"p4","text":"New para."},{"ids":[7],"kind":"format","author":"C","#,
            r#""block":"p5","place":"header_footer"}],"truncated":false,"total":2}}"#
        )
    );
    // A later field still decodes here, and a kind from a newer Clauseo reads as unknown.
    let later = concat!(
        r#"{"revisions":{"path":"a.docx","version":""#,
        "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
        r#"","revisions":[{"ids":[1],"kind":"comment","author":"","block":"p1","x":1,"#,
        r#""place":"text_box"}],"#,
        r#""truncated":true,"total":600,"more":1}}"#
    );
    let QueryResult::Revisions(list) = serde_json::from_str::<QueryResult>(later).unwrap() else {
        panic!("not revisions");
    };
    assert_eq!(list.revisions[0].kind, RevisionKind::Unknown);
    assert_eq!(list.revisions[0].place, Some(RevisionPlace::Unknown));
    assert!(list.truncated);
    assert_eq!(list.total, 600);
}

#[test]
fn a_version_is_64_lowercase_hex_characters() {
    let version: DocVersion = VERSION.parse().unwrap();
    assert_eq!(version.to_string(), VERSION);
    assert_eq!(DocVersion::from_bytes(*version.as_bytes()), version);
    for bad in [
        "",
        &VERSION[..62],
        &format!("{VERSION}00"),
        &VERSION.to_uppercase(),
        &format!("{}zz", &VERSION[..62]),
    ] {
        assert!(bad.parse::<DocVersion>().is_err(), "{bad}");
        let json = format!("\"{bad}\"");
        assert!(serde_json::from_str::<DocVersion>(&json).is_err(), "{bad}");
    }
}

#[test]
fn decide_revisions_has_its_json_and_its_outcome() {
    let command = decide(vec![1, 2]);
    round_trips(&command);
    assert!(command.validate().is_ok());
    assert_eq!(
        serde_json::to_string(&command).unwrap(),
        concat!(
            r#"{"decide_revisions":{"matter":"01900000-0000-7000-8000-000000000001","#,
            r#""path":"Lease.docx","version":""#,
            "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
            r#"","shown":[{"ids":[1,2],"kind":"insert","author":"Asha Rao","text":"New"}],"#,
            r#""decision":"accept"}}"#
        )
    );
    // Accept all of one person's changes says so; everyone's carries no author
    let HostCommand::DecideRevisions(mut all) = decide(vec![1]) else {
        panic!("not a decision");
    };
    all.whole = Some(WholeSet {
        author: Some("Asha Rao".to_owned()),
    });
    let all = HostCommand::DecideRevisions(all);
    round_trips(&all);
    assert!(
        serde_json::to_string(&all)
            .unwrap()
            .contains(r#""whole":{"author":"Asha Rao"}"#)
    );
    let json = serde_json::to_string(&command).unwrap();
    let extra = json.replace(r#""decision":"accept""#, r#""decision":"accept","x":1"#);
    assert!(serde_json::from_str::<HostCommand>(&extra).is_err());
    let unknown = json.replace(r#""decision":"accept""#, r#""decision":"maybe""#);
    assert!(serde_json::from_str::<HostCommand>(&unknown).is_err());

    let outcome = CommandOutcome::RevisionsDecided {
        before: checkpoint_id(3),
        checkpoint: Some(checkpoint_id(4)),
        left: VERSION.parse().unwrap(),
    };
    round_trips(&outcome);
    assert_eq!(
        serde_json::to_string(&outcome).unwrap(),
        concat!(
            r#"{"revisions_decided":{"before":"01900000-0000-7000-8000-000000000003","#,
            r#""checkpoint":"01900000-0000-7000-8000-000000000004","#,
            r#""left":"00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"}}"#
        )
    );
    // No checkpoint after the write: the key is left out, and read back as none.
    let unchecked = CommandOutcome::RevisionsDecided {
        before: checkpoint_id(3),
        checkpoint: None,
        left: VERSION.parse().unwrap(),
    };
    round_trips(&unchecked);
    assert_eq!(
        serde_json::to_string(&unchecked).unwrap(),
        concat!(
            r#"{"revisions_decided":{"before":"01900000-0000-7000-8000-000000000003","#,
            r#""left":"00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"}}"#
        )
    );
}

#[test]
fn decide_revisions_names_one_to_the_most_ids_none_twice() {
    assert!(invalid(&decide(Vec::new()).validate()));
    assert!(invalid(&decide(vec![4, 9, 4]).validate()));
    // one person's changes, past one list's 500
    let past_a_list: Vec<u32> = (0..=u32::try_from(MAX_REVISIONS).unwrap()).collect();
    assert!(decide(past_a_list).validate().is_ok());
    let most: Vec<u32> = (0..u32::try_from(MAX_DECIDE_IDS).unwrap()).collect();
    assert!(decide(most).validate().is_ok());
    let over: Vec<u32> = (0..=u32::try_from(MAX_DECIDE_IDS).unwrap()).collect();
    assert!(invalid(&decide(over).validate()));
    // an id twice across two changes shown, a change shown with no id, words past the cap
    assert!(invalid(
        &decide_shown(vec![shown(vec![1]), shown(vec![1])]).validate()
    ));
    assert!(invalid(
        &decide_shown(vec![shown(vec![1]), shown(Vec::new())]).validate()
    ));
    let mut long = shown(vec![1]);
    long.text = "a".repeat(MAX_SHOWN_TEXT_CHARS + 1);
    assert!(invalid(&decide_shown(vec![long]).validate()));
}

#[test]
fn a_decision_names_its_changes_and_every_change_in_the_file_is_no_decision() {
    // the changes shown, by id; "every change in the file" (an old window's `all`) is refused
    let old = concat!(
        r#"{"decide_revisions":{"matter":"01900000-0000-7000-8000-000000000001","#,
        r#""path":"Lease.docx","version":""#,
        "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
        r#"","ids":[],"decision":"accept","all":true}}"#
    );
    assert!(serde_json::from_str::<HostCommand>(old).is_err());
    assert!(invalid(&decide(Vec::new()).validate()));
}
