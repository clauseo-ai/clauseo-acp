//! A skill the lawyer writes (`packs::written`): its `SKILL.md` and its form read back, its id
//! cut at a word, a name with no ASCII word, and an id that never lands on another skill.

use clauseo_protocol::{Date, WrittenSkill};

use super::Scratch;
use clauseo_profile::packs::added::{self, AddError, Record};
use clauseo_profile::packs::source::{ADDING_DIR, FromKind};
use clauseo_profile::packs::written::{FALLBACK_SLUG, fresh_id, is_written_here, read, source};
use clauseo_profile::packs::{PACKS_DIR, Refusal};

fn skill(name: &str, steps: &str) -> WrittenSkill {
    WrittenSkill {
        name: name.to_owned(),
        when: "When the client\nhas a notice.".to_owned(),
        steps: steps.to_owned(),
    }
}

fn record() -> Record {
    Record {
        from: FromKind::Written,
        source_url: None,
    }
}

#[test]
fn a_written_skill_installs_and_reads_back_as_its_form() {
    let data = Scratch::new("written-read");
    let (packs, adding) = (data.path().join(PACKS_DIR), data.path().join(ADDING_DIR));
    let form = skill(
        "Reply to a cheque-bounce notice",
        "1. Dates.\r\n2. \"Reply\".\n\n",
    );
    let made = source(&form).unwrap();
    assert_eq!(made.slug, "reply-to-a-cheque-bounce", "cut at a whole word");
    let text = String::from_utf8(made.files[0].1.clone()).unwrap();
    assert_eq!(
        text,
        "---\nname: reply-to-a-cheque-bounce\ndescription: \"When the client has a notice.\"\n---\n\
         \n# Reply to a cheque-bounce notice\n\n1. Dates.\n2. \"Reply\".\n"
    );
    let fresh = fresh_id(&packs, &adding, &made.slug, None).unwrap();
    let id = fresh.as_str().to_owned();
    let today = Date::new(2026, 12, 1).unwrap();
    let (files, _) = added::build_from(&made, &id, today, false, &record()).unwrap();
    added::install(&packs, &adding, &id, &files).unwrap();
    assert!(is_written_here(&packs.join(&id)));
    let back = read(&packs, &id).unwrap();
    assert_eq!(back.name, "Reply to a cheque-bounce notice");
    assert_eq!(back.when, "When the client has a notice.");
    assert_eq!(back.steps, "1. Dates.\n2. \"Reply\".");
}

#[test]
fn a_name_with_no_ascii_word_takes_the_fallback_id_and_keeps_its_name() {
    let made = source(&skill("नोटिस का जवाब", "कदम")).unwrap();
    assert_eq!(made.slug, FALLBACK_SLUG);
    assert_eq!(made.name, "नोटिस का जवाब");
}

#[test]
fn blank_parts_are_refused() {
    let refused = AddError::Invalid(Refusal::Skill);
    assert_eq!(source(&skill("  ", "x")).err(), Some(refused));
    assert_eq!(source(&skill("N", "\n \n")).err(), Some(refused));
    let mut blank_when = skill("N", "x");
    blank_when.when = " \n ".to_owned();
    assert_eq!(source(&blank_when).err(), Some(refused));
}

#[test]
fn a_new_id_never_lands_on_another_folder_and_replaces_only_a_written_skill() {
    let data = Scratch::new("written-ids");
    let (packs, adding) = (data.path().join(PACKS_DIR), data.path().join(ADDING_DIR));
    crate::support::fresh_dir(&packs.join("notice")).unwrap();
    assert_eq!(
        fresh_id(&packs, &adding, "notice", None).unwrap().as_str(),
        "notice-2"
    );
    // The folder is no written skill: Edit cannot name it.
    assert_eq!(
        fresh_id(&packs, &adding, "x", Some("notice")).err(),
        Some(AddError::Invalid(Refusal::BadId))
    );
    let made = source(&skill("Notice", "Steps")).unwrap();
    let today = Date::new(2026, 12, 1).unwrap();
    let (files, _) = added::build_from(&made, "notice-2", today, false, &record()).unwrap();
    added::install(&packs, &adding, "notice-2", &files).unwrap();
    assert_eq!(
        fresh_id(&packs, &adding, "other", Some("notice-2"))
            .unwrap()
            .as_str(),
        "notice-2"
    );
}

#[test]
fn two_saves_at_once_take_two_ids_and_a_dropped_claim_frees_its_id() {
    let data = Scratch::new("written-claims");
    let (packs, adding) = (data.path().join(PACKS_DIR), data.path().join(ADDING_DIR));
    let first = fresh_id(&packs, &adding, "notice", None).unwrap();
    let second = fresh_id(&packs, &adding, "notice", None).unwrap();
    assert_eq!((first.as_str(), second.as_str()), ("notice", "notice-2"));
    drop(first);
    assert_eq!(
        fresh_id(&packs, &adding, "notice", None).unwrap().as_str(),
        "notice"
    );
    drop(second);
    assert!(
        std::fs::read_dir(&adding).unwrap().next().is_none(),
        "no claim stays"
    );
}

#[test]
fn the_shell_marker_in_the_steps_is_refused_when_built() {
    let made = source(&skill("Notice", "Run !`date` first.")).unwrap();
    let today = Date::new(2026, 12, 1).unwrap();
    assert!(added::build_from(&made, "notice", today, false, &record()).is_err());
}
