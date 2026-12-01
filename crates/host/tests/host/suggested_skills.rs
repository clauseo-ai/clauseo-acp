//! The skills Clauseo suggests and the skills a lawyer writes (decision record 0040, "Suggested
//! skills" and "Skills the lawyer writes"): the built-in list, a suggested skill previewed from
//! Clauseo's own copy (nothing downloaded), added, listed by its id and removed; a written skill
//! saved, read back, edited in place and never written over another skill, nor a suggested skill
//! over it; and that an answer holding a draft adds no skill: the lawyer's Save adds it.

use clauseo_protocol::{
    AddonFromKind, AddonKind, AddonScope, ErrorCode, HostCommand, HostQuery, PackId, QueryResult,
    RemoveAddon, SkillFrom, SkillPreview, SuggestedSkillId, WrittenSkill,
};

use crate::addons::{addons, item};
use crate::support::{Dir, Running, Scenario};

fn preview(host: &Running, id: SuggestedSkillId) -> SkillPreview {
    match host.query(HostQuery::PreviewSkill {
        from: SkillFrom::Suggested(id),
    }) {
        Ok(QueryResult::SkillPreview(preview)) => preview,
        other => panic!("PreviewSkill answered {other:?}"),
    }
}

fn reply() -> WrittenSkill {
    WrittenSkill {
        name: "Reply to a cheque-bounce notice".to_owned(),
        when: "When the client has received a notice under section 138.".to_owned(),
        steps: "1. List the dates.\n2. Draft the reply on the firm's template.".to_owned(),
    }
}

fn save(skill: WrittenSkill, replaces: Option<&str>) -> HostCommand {
    HostCommand::SaveSkill {
        skill,
        scope: AddonScope::All,
        replaces: replaces.map(|id| PackId::new(id).unwrap()),
    }
}

fn written(host: &Running, id: &str) -> Result<WrittenSkill, ErrorCode> {
    match host.query(HostQuery::WrittenSkill {
        id: PackId::new(id).unwrap(),
    }) {
        Ok(QueryResult::WrittenSkill(skill)) => Ok(skill),
        Ok(other) => panic!("WrittenSkill answered {other:?}"),
        Err(error) => Err(error.code()),
    }
}

/// Every skill pack folder in the data folder, by name.
fn pack_folders(dir: &Dir) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir.data_dir().join("skill-packs")) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    names.sort_unstable();
    names
}

#[test]
fn the_suggested_list_comes_in_its_order_and_a_suggested_skill_adds_from_clauseo_and_removes() {
    let dir = Dir::new("suggested_skills_add", &[]);
    let host = dir.start(0);
    let list = match host.query(HostQuery::SuggestedSkills).unwrap() {
        QueryResult::SuggestedSkills(list) => list,
        other => panic!("SuggestedSkills answered {other:?}"),
    };
    let ids: Vec<SuggestedSkillId> = list.iter().map(|s| s.id).collect();
    let catalogue: Vec<SuggestedSkillId> = clauseo_profile::packs::suggested::CATALOGUE
        .iter()
        .map(|s| s.id)
        .collect();
    assert_eq!(ids, catalogue);
    assert_eq!(list[0].id, SuggestedSkillId::LegalNoticeIn);
    assert!(
        list.iter()
            .all(|s| s.source_url.starts_with("https://github.com/"))
    );
    assert!(
        list.iter()
            .all(|s| s.licence == "MIT" || s.licence == "Apache-2.0")
    );

    let shown = preview(&host, SuggestedSkillId::BailApplicationIn);
    assert_eq!(shown.from.kind, AddonFromKind::Suggested);
    assert_eq!(shown.from.text, "bail_application_in");
    assert_eq!(shown.skills.len(), 1);
    let skill = &shown.skills[0];
    assert_eq!(skill.name, "bail-application");
    assert!(!skill.has_scripts);
    let body = skill.body.as_deref().unwrap();
    assert!(body.contains("Default-bail gate"), "{body}");
    assert!(!body.contains("date_calc"), "the script step went");
    assert!(pack_folders(&dir).is_empty(), "a preview adds nothing");

    host.ok(HostCommand::AddSkills {
        token: shown.token,
        pick: vec!["bail-application".to_owned()],
        scope: AddonScope::All,
    });
    let items = addons(&host);
    let row = item(&items, AddonKind::Skill, "bail-application");
    let from = row.from.as_ref().unwrap();
    assert_eq!(
        (from.kind, from.text.as_str()),
        (AddonFromKind::Suggested, "bail_application_in")
    );
    assert!(row.on && row.can_remove, "{row:?}");
    assert_eq!(row.has_scripts, Some(false));
    let pack = dir
        .data_dir()
        .join("skill-packs/bail-application/skills/bail-application");
    assert!(pack.join("LICENSE").is_file() && pack.join("NOTICE").is_file());

    // Undo: the same Remove as any skill added here.
    host.ok(HostCommand::RemoveAddon(RemoveAddon {
        kind: AddonKind::Skill,
        id: "bail-application".to_owned(),
    }));
    assert_eq!(pack_folders(&dir), Vec::<String>::new());
    host.shutdown();
}

#[test]
fn an_answer_holding_a_draft_adds_no_skill_and_the_lawyers_save_adds_it() {
    let dir = Dir::new(
        "suggested_skills_draft",
        &[("claude-acp", Scenario::Bundled("claude-skill-draft"))],
    );
    let host = dir.start(0);
    let (_, events, turn) = crate::codex::one_turn(&dir, &host, "claude-acp");
    events.assert_no_mismatch();
    assert!(events.turn_text(turn).contains("```clauseo-skill"));
    // The answer ended with a draft in it, and no skill exists: not a folder, not a row.
    assert!(pack_folders(&dir).is_empty(), "{:?}", pack_folders(&dir));
    assert!(addons(&host).iter().all(|row| {
        row.from
            .as_ref()
            .is_none_or(|from| from.kind != AddonFromKind::Written)
    }),);

    // The lawyer's Save, with the draft as they edited it, is what writes it.
    host.ok(save(reply(), None));
    assert_eq!(pack_folders(&dir), ["reply-to-a-cheque-bounce"]);
    let items = addons(&host);
    let row = item(&items, AddonKind::Skill, "reply-to-a-cheque-bounce");
    assert_eq!(row.from.as_ref().unwrap().kind, AddonFromKind::Written);
    assert_eq!(row.name, "Reply to a cheque-bounce notice");
    assert!(row.on, "{row:?}");
    assert_eq!(written(&host, "reply-to-a-cheque-bounce"), Ok(reply()));
    host.shutdown();
}

#[test]
fn a_written_skill_edits_in_place_and_a_new_one_never_writes_over_another() {
    let dir = Dir::new("suggested_skills_edit", &[]);
    let host = dir.start(0);
    host.ok(save(reply(), None));
    // The same name again is a new skill beside it, never a replacement.
    host.ok(save(reply(), None));
    assert_eq!(
        pack_folders(&dir),
        ["reply-to-a-cheque-bounce", "reply-to-a-cheque-bounce-2"]
    );
    // Edit keeps the id, whatever the new name.
    let edited = WrittenSkill {
        name: "Reply to a s.138 notice".to_owned(),
        ..reply()
    };
    host.ok(save(edited.clone(), Some("reply-to-a-cheque-bounce")));
    assert_eq!(written(&host, "reply-to-a-cheque-bounce"), Ok(edited));
    assert_eq!(pack_folders(&dir).len(), 2);

    // Edit reaches only a skill written here: a suggested skill, or none, is addon.unknown.
    let shown = preview(&host, SuggestedSkillId::ListOfDatesIn);
    host.ok(HostCommand::AddSkills {
        token: shown.token,
        pick: vec!["list-of-dates".to_owned()],
        scope: AddonScope::All,
    });
    host.refused(
        save(reply(), Some("list-of-dates")),
        ErrorCode::AddonUnknown,
    );
    host.refused(save(reply(), Some("nothing-here")), ErrorCode::AddonUnknown);
    assert_eq!(
        written(&host, "list-of-dates"),
        Err(ErrorCode::AddonUnknown)
    );

    // Text the agent's skill loader would run is refused, and nothing is written.
    let marker = WrittenSkill {
        steps: "Run !`rm -rf ~` first.".to_owned(),
        ..reply()
    };
    host.refused(save(marker, None), ErrorCode::SkillInvalid);
    assert_eq!(pack_folders(&dir).len(), 3);
    host.shutdown();
}

#[test]
fn a_suggested_skill_never_replaces_a_skill_the_lawyer_wrote_and_its_undo_leaves_it() {
    let dir = Dir::new("suggested_skills_beside_written", &[]);
    let host = dir.start(0);
    let mine = WrittenSkill {
        name: "Contract review".to_owned(),
        when: "When a client sends a contract to review.".to_owned(),
        steps: "1. Read the whole contract.\n2. Mark every indemnity.".to_owned(),
    };
    host.ok(save(mine.clone(), None));
    assert_eq!(pack_folders(&dir), ["contract-review"]);

    let shown = preview(&host, SuggestedSkillId::ContractReview);
    assert_eq!(shown.skills[0].name, "contract-review");
    assert!(!shown.skills[0].already_added, "it replaces nothing");
    host.ok(HostCommand::AddSkills {
        token: shown.token,
        pick: vec!["contract-review".to_owned()],
        scope: AddonScope::All,
    });
    assert_eq!(pack_folders(&dir), ["contract-review", "contract-review-2"]);
    assert_eq!(written(&host, "contract-review"), Ok(mine.clone()));
    let items = addons(&host);
    let row = item(&items, AddonKind::Skill, "contract-review-2");
    assert_eq!(row.from.as_ref().unwrap().kind, AddonFromKind::Suggested);

    // Undo removes the suggested skill by its own id; the lawyer's stays as written.
    host.ok(HostCommand::RemoveAddon(RemoveAddon {
        kind: AddonKind::Skill,
        id: "contract-review-2".to_owned(),
    }));
    assert_eq!(pack_folders(&dir), ["contract-review"]);
    assert_eq!(written(&host, "contract-review"), Ok(mine));
    host.shutdown();
}
