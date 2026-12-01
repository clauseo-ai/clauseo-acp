//! The wire forms of adding a skill (`skill_add.rs`): `SearchSkills`, `PreviewSkill` with each
//! `from`, their answers, and `AddSkills`' shape rules. Checked as JSON text, so no golden file
//! is needed beyond `host_command`'s `add_skills`.

use super::*;
use clauseo_protocol::{
    AddonFrom, AddonFromKind, AddonScope, CatalogueItem, CommandEnvelope, HostQuery,
    PreviewedSkill, QueryResult, SkillArea, SkillFrom, SkillPreview, SkillSearch, SuggestedSkill,
    SuggestedSkillId, WrittenSkill,
};
use serde_json::json;

fn text<T: serde::Serialize>(value: &T) -> serde_json::Value {
    serde_json::to_value(value).unwrap()
}

#[test]
fn the_queries_read_as_the_contract_writes_them() {
    let search = HostQuery::SearchSkills {
        q: "contract review".to_owned(),
    };
    assert_eq!(
        text(&search),
        json!({"search_skills": {"q": "contract review"}})
    );
    round_trips(&search);
    for (from, body) in [
        (
            SkillFrom::SkillsSh("anthropics/skills".to_owned()),
            json!({"skills_sh": "anthropics/skills"}),
        ),
        (
            SkillFrom::Url("https://github.com/o/r".to_owned()),
            json!({"url": "https://github.com/o/r"}),
        ),
        (
            SkillFrom::Path("/picked/kit.zip".to_owned()),
            json!({"path": "/picked/kit.zip"}),
        ),
        (
            SkillFrom::Suggested(SuggestedSkillId::BailApplicationIn),
            json!({"suggested": "bail_application_in"}),
        ),
    ] {
        let query = HostQuery::PreviewSkill { from };
        assert_eq!(text(&query), json!({"preview_skill": {"from": body}}));
        round_trips(&query);
    }
    let unknown = json!({"preview_skill": {"from": {"git": "x"}}});
    assert!(serde_json::from_value::<HostQuery>(unknown).is_err());
}

#[test]
fn the_answers_read_as_the_contract_writes_them() {
    let preview = QueryResult::SkillPreview(SkillPreview {
        token: "t".to_owned(),
        from: AddonFrom {
            kind: AddonFromKind::Github,
            text: "anthropics/skills".to_owned(),
        },
        skills: vec![PreviewedSkill {
            name: "pdf".to_owned(),
            description: "Reads PDFs.".to_owned(),
            has_scripts: true,
            already_added: false,
            body: None,
        }],
    });
    assert_eq!(
        text(&preview),
        json!({"skill_preview": {"token": "t",
            "from": {"kind": "github", "text": "anthropics/skills"},
            "skills": [{"name": "pdf", "description": "Reads PDFs.", "has_scripts": true,
                "already_added": false}]}})
    );
    round_trips(&preview);
    let search = QueryResult::SkillSearch(SkillSearch {
        items: vec![CatalogueItem {
            id: "anthropics/skills/pdf".to_owned(),
            name: "pdf".to_owned(),
            source: "anthropics/skills".to_owned(),
            installs: 7,
            page: "https://skills.sh/anthropics/skills/pdf".to_owned(),
        }],
    });
    assert_eq!(
        text(&search),
        json!({"skill_search": {"items": [{"id": "anthropics/skills/pdf", "name": "pdf",
            "source": "anthropics/skills", "installs": 7,
            "page": "https://skills.sh/anthropics/skills/pdf"}]}})
    );
    round_trips(&search);
}

#[test]
fn add_skills_takes_a_matter_scope_and_refuses_an_empty_pick() {
    let command: HostCommand = serde_json::from_value(json!({"add_skills": {"token": "t",
        "pick": ["pdf"], "scope": {"matter": matter_id(1)}}}))
    .unwrap();
    assert!(matches!(
        &command,
        HostCommand::AddSkills {
            scope: AddonScope::Matter(_),
            ..
        }
    ));
    let envelope = |pick: Vec<String>, token: &str| CommandEnvelope {
        command_id: fixtures::command_id(9),
        command: HostCommand::AddSkills {
            token: token.to_owned(),
            pick,
            scope: AddonScope::All,
        },
    };
    assert!(envelope(vec!["pdf".to_owned()], "t").validate().is_ok());
    assert!(envelope(Vec::new(), "t").validate().is_err());
    assert!(envelope(vec![String::new()], "t").validate().is_err());
    assert!(envelope(vec!["pdf".to_owned()], "").validate().is_err());
    assert!(envelope(vec!["x".to_owned(); 65], "t").validate().is_err());
}

#[test]
fn an_added_rows_icon_is_optional_on_the_wire() {
    let row = json!({"kind": "skill", "id": "pdf", "name": "pdf", "description": "",
        "source": "added", "scope": "all", "on": true, "enabled": true, "status": "ready",
        "can_remove": true, "locked": false, "switched": []});
    let plain: clauseo_protocol::Addon = serde_json::from_value(row.clone()).unwrap();
    assert_eq!(plain.icon, None);
    assert!(text(&plain).get("icon").is_none());
    let mut with_icon = row;
    with_icon["icon"] = json!("data:image/png;base64,iVBORw0KGgo=");
    let read: clauseo_protocol::Addon = serde_json::from_value(with_icon.clone()).unwrap();
    assert_eq!(
        read.icon.as_deref(),
        Some("data:image/png;base64,iVBORw0KGgo=")
    );
    assert_eq!(text(&read), with_icon);
}

#[test]
fn the_suggested_and_written_skills_read_as_the_contract_writes_them() {
    assert_eq!(text(&HostQuery::SuggestedSkills), json!("suggested_skills"));
    round_trips(&HostQuery::SuggestedSkills);
    let list = QueryResult::SuggestedSkills(vec![SuggestedSkill {
        id: SuggestedSkillId::ContractReview,
        region: None,
        area: SkillArea::Contracts,
        author: "Anthropic".to_owned(),
        licence: "Apache-2.0".to_owned(),
        source_url: "https://github.com/anthropics/knowledge-work-plugins".to_owned(),
        checked: clauseo_protocol::Date::new(2026, 12, 1).unwrap(),
        first_start: true,
    }]);
    assert_eq!(
        text(&list),
        json!({"suggested_skills": [{"id": "contract_review", "area": "contracts",
            "author": "Anthropic", "licence": "Apache-2.0",
            "source_url": "https://github.com/anthropics/knowledge-work-plugins",
            "checked": "2026-12-01", "first_start": true}]})
    );
    round_trips(&list);
    let id = clauseo_protocol::PackId::new("my-skill").unwrap();
    let query = HostQuery::WrittenSkill { id };
    assert_eq!(text(&query), json!({"written_skill": {"id": "my-skill"}}));
    round_trips(&query);
    let written = QueryResult::WrittenSkill(WrittenSkill {
        name: "N".to_owned(),
        when: "W".to_owned(),
        steps: "S".to_owned(),
    });
    assert_eq!(
        text(&written),
        json!({"written_skill": {"name": "N", "when": "W", "steps": "S"}})
    );
    round_trips(&written);
}

#[test]
fn save_skill_refuses_blank_and_long_fields() {
    let save = |name: &str, when: &str, steps: &str| {
        CommandEnvelope {
            command_id: fixtures::command_id(10),
            command: clauseo_protocol::HostCommand::SaveSkill {
                skill: WrittenSkill {
                    name: name.to_owned(),
                    when: when.to_owned(),
                    steps: steps.to_owned(),
                },
                scope: AddonScope::All,
                replaces: None,
            },
        }
        .validate()
    };
    assert!(save("Name", "When", "Steps").is_ok());
    assert!(save(" ", "When", "Steps").is_err());
    assert!(save("Name", "\n", "Steps").is_err());
    assert!(save("Name", "When", "").is_err());
    assert!(save(&"n".repeat(81), "When", "Steps").is_err());
    assert!(save("Name", &"w".repeat(1025), "Steps").is_err());
    assert!(save("Name", "When", &"s".repeat(100 * 1024 + 1)).is_err());
}
