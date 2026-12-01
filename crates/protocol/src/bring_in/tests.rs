use super::*;
use crate::{CommandEnvelope, CommandId, HostCommand, HostQuery, MatterId, QueryResult};

fn matter() -> MatterId {
    MatterId::new(uuid::Uuid::parse_str("01900000-0000-7000-8000-000000000001").unwrap()).unwrap()
}

#[test]
fn a_preview_query_names_its_matter_and_paths_in_json() {
    let m = matter();
    let query = HostQuery::PreviewBringIn {
        matter: m,
        from: vec!["~/Desktop/Lease.pdf".to_owned()],
    };
    let json = serde_json::to_value(&query).unwrap();
    assert_eq!(
        json,
        serde_json::json!({"preview_bring_in": {"matter": m, "from": ["~/Desktop/Lease.pdf"]}})
    );
    assert_eq!(serde_json::from_value::<HostQuery>(json).unwrap(), query);
}

#[test]
fn a_preview_holds_a_ready_and_a_refused_item() {
    let preview = BringInPreview {
        token: Some("t".to_owned()),
        items: vec![
            BringInItem {
                from: "/a/Lease.pdf".to_owned(),
                name: "Lease.pdf".to_owned(),
                plan: BringInPlan::Ready {
                    to: MatterPath::new("Lease (2).pdf").unwrap(),
                    folder: false,
                    files: 1,
                    bytes: crate::Count::new(10).unwrap(),
                    left_out: 0,
                    left_out_big: 0,
                    left_out_names: 0,
                },
            },
            BringInItem {
                from: "/a/.ssh".to_owned(),
                name: ".ssh".to_owned(),
                plan: BringInPlan::Refused {
                    why: BringInRefusal::Hidden,
                },
            },
        ],
    };
    let json = serde_json::to_value(QueryResult::BringInPreview(preview.clone())).unwrap();
    assert_eq!(
        json["bring_in_preview"]["items"][0]["plan"]["ready"]["to"],
        "Lease (2).pdf"
    );
    assert_eq!(
        json["bring_in_preview"]["items"][1]["plan"]["refused"]["why"],
        "hidden"
    );
    let back: QueryResult = serde_json::from_value(json).unwrap();
    assert_eq!(back, QueryResult::BringInPreview(preview));
}

#[test]
fn the_sources_are_one_to_twenty_paths_none_empty() {
    assert!(check_bring_in_sources(&["/a".to_owned()]).is_ok());
    assert!(check_bring_in_sources(&[]).is_err());
    assert!(check_bring_in_sources(&vec!["/a".to_owned(); 21]).is_err());
    assert!(check_bring_in_sources(&[String::new()]).is_err());
    assert!(check_bring_in_sources(&["/".repeat(4_097)]).is_err());
}

#[test]
fn a_bring_in_with_an_empty_token_is_refused_as_it_is_validated() {
    let envelope = |token: &str| CommandEnvelope {
        command_id: CommandId::new(
            uuid::Uuid::parse_str("01900000-0000-7000-8000-000000000002").unwrap(),
        )
        .unwrap(),
        command: HostCommand::BringIn {
            matter: matter(),
            token: token.to_owned(),
        },
    };
    assert!(envelope("").validate().is_err());
    assert!(envelope(&"x".repeat(4_097)).validate().is_err());
    assert!(envelope("token").validate().is_ok());
}
