//! `SaveSkill` and `WrittenSkill`: a skill the lawyer writes in Clauseo, or approves and edits
//! from a draft the agent showed (`profile::packs::written`). The agent cannot write a skill: its
//! jail denies `.claude`, `.agents` and the data folder, and its draft is only text in its answer.
//! This command, sent by the lawyer's Save, is the one way a written skill reaches the disk, and
//! it goes through the same install, record and scope as `AddSkills`.

use std::path::Path;
use std::sync::Arc;

use clauseo_profile::packs::added::{self, AddError, Record};
use clauseo_profile::packs::source::{ADDING_DIR, FromKind};
use clauseo_profile::packs::{self, Refusal, written};
use clauseo_protocol::{AddonScope, ErrorCode, PackId, QueryResult, WrittenSkill};

use super::super::super::Actor;
use super::super::super::commands::CommandCtx;
use super::super::super::input::{Input, Reply};
use super::super::packs::Admission;
use super::preview::answer;
use super::{ADD_JOB, Added, SkillsAdded, add_error, packs_root, scope_ok};
use crate::agent::codex::prepare::off_actor;
use crate::error::Error;

/// `WrittenSkill`: the form of a skill written here, read off the actor; `addon.unknown` for any
/// other pack.
pub(in crate::actor) fn written_skill(actor: &Actor, id: PackId, reply: Reply<QueryResult>) {
    let root = packs_root(actor);
    answer(actor, reply, move || {
        written::read(&root, id.as_str())
            .map(QueryResult::WrittenSkill)
            .ok_or_else(unknown)
    });
}

/// `SaveSkill`: checked on the actor as `AddSkills` is, written off it, then recorded and put in
/// `scope` by `on_added`, as an added skill is; an edit (`replaces`) keeps its scope and every
/// matter's switch.
pub(in crate::actor) fn save_skill(
    actor: &mut Actor,
    ctx: &CommandCtx,
    (skill, scope, replaces): (WrittenSkill, AddonScope, Option<PackId>),
) {
    let effective = &actor.effective;
    let checked = if effective.is_locked("skills.enabled") {
        Err(Error::Settings(clauseo_settings::Error::Locked {
            key: "skills.enabled".to_owned(),
        }))
    } else {
        scope_ok(actor, scope)
    };
    if let Err(error) = checked {
        actor.finish_command(ctx.id, Err(error));
        return;
    }
    let data = effective.data_dir();
    let (root, adding) = (data.join(packs::PACKS_DIR), data.join(ADDING_DIR));
    let admission = Admission::of(effective);
    let today = added::utc_date(actor.clock.now().wall.as_millis());
    let clock = Arc::clone(&actor.clock);
    let ctx = *ctx;
    let place = replaces.is_none();
    actor.spawn_post(async move {
        let done = off_actor(clock, ADD_JOB, move || {
            let today = today.ok_or_else(|| Error::Internal("no date for today".to_owned()))?;
            let replaces = replaces.as_ref().map(PackId::as_str);
            write(&skill, replaces, (&root, &adding), today, &admission)
        })
        .await;
        Input::SkillsAdded(Box::new(SkillsAdded {
            ctx,
            scope,
            place,
            done,
        }))
    });
}

/// Builds and installs `skill`, as a new id or over `replaces`. Off the actor.
fn write(
    skill: &WrittenSkill,
    replaces: Option<&str>,
    (root, adding): (&Path, &Path),
    today: clauseo_protocol::Date,
    admission: &Admission,
) -> Result<Added, Error> {
    let source = written::source(skill).map_err(add_error)?;
    // a new id stays claimed until this returns, so a second save at once takes another
    let fresh =
        written::fresh_id(root, adding, &source.slug, replaces).map_err(|error| match error {
            AddError::Invalid(Refusal::BadId) if replaces.is_some() => unknown(),
            other @ (AddError::NoSkillMd | AddError::Invalid(_)) => add_error(other),
        })?;
    let id = fresh.as_str().to_owned();
    if admission.refusal_for(&id, true).is_some() {
        return Err(Error::refused(
            ErrorCode::SettingsLocked,
            "the written skill is not admitted by the firm's policy (not_admitted)",
        ));
    }
    let record = Record {
        from: FromKind::Written,
        source_url: None,
    };
    let (files, pack) =
        added::build_from(&source, &id, today, false, &record).map_err(add_error)?;
    added::install(root, adding, &id, &files).map_err(add_error)?;
    let pack_id = PackId::new(&id).map_err(|_bad| add_error(AddError::Invalid(Refusal::BadId)))?;
    tracing::info!(pack = id.as_str(), "the lawyer saved a skill they wrote");
    Ok(Added {
        packs: vec![(pack_id, pack.hash().as_str().to_owned())],
        stopped: None,
    })
}

/// `addon.unknown`: no skill written here has that id.
fn unknown() -> Error {
    Error::refused(
        ErrorCode::AddonUnknown,
        "no skill the lawyer wrote here has that id (addon_unknown)",
    )
}
