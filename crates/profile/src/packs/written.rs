//! A skill the lawyer writes in Clauseo (`SaveSkill`): their name for it, when Clauseo should use
//! it and what Clauseo should do, made into a skill pack of one skill added here, recorded
//! `added_from: written`. The agent never writes one: it can only show a draft in its answer,
//! and only the lawyer's Save, through the host, reaches [`source`] and `added::install`.
//!
//! The `SKILL.md` is the frontmatter every added skill gets (`name` the slug, `description` the
//! lawyer's "when" on one line), then `# <name>`, a blank line and the steps as written. So
//! [`read_back`] gives the form back for Edit.

use std::path::{Path, PathBuf};

use clauseo_protocol::WrittenSkill;

use super::added::{self, AddError, Source};
use super::render::DESCRIPTION_MAX;
use super::source::FromKind;
use super::{Refusal, SKILLS_DIR, is_pack_id};
use crate::error::ProfileError;
use crate::skills::{SKILL_MD, frontmatter};
use crate::write;

/// The id a written skill takes when its name gives no slug (a name in Hindi, say).
pub const FALLBACK_SLUG: &str = "my-skill";

/// The skill `skill` makes, its `SKILL.md` alone. Refused as `Skill` when `when` is empty on
/// one line or past the description cap; the pack's own checks (the shell marker among them)
/// run when it is built (`added::build_from`). Pure.
pub fn source(skill: &WrittenSkill) -> Result<Source, AddError> {
    let invalid = AddError::Invalid(Refusal::Skill);
    let name = added::display_name(&skill.name.replace(['\r', '\n'], " "));
    if name.is_empty() {
        return Err(invalid);
    }
    let slug = word_slug(&name).unwrap_or_else(|| FALLBACK_SLUG.to_owned());
    let when = added::one_line(&skill.when);
    if when.is_empty() || when.chars().count() > DESCRIPTION_MAX {
        return Err(invalid);
    }
    let steps = skill.steps.replace("\r\n", "\n");
    let steps = steps.trim_matches('\n').trim_end();
    if steps.is_empty() {
        return Err(invalid);
    }
    let text = format!(
        "{}\n# {name}\n\n{steps}\n",
        frontmatter::render(&slug, &when)
    );
    Ok(Source {
        name,
        slug,
        files: vec![(SKILL_MD.to_owned(), text.into_bytes())],
    })
}

/// The id `name` gives, cut at a whole word: its ASCII words, lowercase, joined by `-`, as many
/// as fit `added::slug`'s cap, so "Reply to a cheque-bounce notice" is
/// `reply-to-a-cheque-bounce`, never `...-no`. `None` when no word fits or the result is no id.
fn word_slug(name: &str) -> Option<String> {
    let mut out = String::new();
    for word in name
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|word| !word.is_empty())
    {
        let next = if out.is_empty() {
            word.to_ascii_lowercase()
        } else {
            format!("{out}-{}", word.to_ascii_lowercase())
        };
        if next.len() > added::SLUG_MAX {
            break;
        }
        out = next;
    }
    added::slug(&out).filter(|slug| *slug == out)
}

/// The form a `SKILL.md` that [`source`] wrote gives back; `None` for any other text.
pub fn read_back(name: &str, text: &str) -> Option<WrittenSkill> {
    let (when, body) = frontmatter::lenient_description(text).ok()?;
    let body = body.strip_prefix('\n').unwrap_or(body);
    let steps = body.strip_prefix(&format!("# {name}\n\n"))?;
    Some(WrittenSkill {
        name: name.to_owned(),
        when,
        steps: steps.trim_end_matches('\n').to_owned(),
    })
}

/// Whether the pack folder `folder` holds a skill the lawyer wrote here. Off the host thread.
pub fn is_written_here(folder: &Path) -> bool {
    added::added_kind(folder) == Some(FromKind::Written)
}

/// What the folder that holds a new written skill's id, under the staging folder, ends with.
pub const CLAIM: &str = ".claim";

/// The id [`fresh_id`] gave. A new one stays held, by its folder `<id>.claim` under the staging
/// folder, until this is dropped, so a second save at the same moment takes another id.
#[derive(Debug)]
pub struct FreshId {
    id: String,
    held: Option<PathBuf>,
}

impl FreshId {
    /// The id.
    pub fn as_str(&self) -> &str {
        &self.id
    }
}

impl Drop for FreshId {
    fn drop(&mut self) {
        if let Some(held) = &self.held {
            write::remove_empty_dir(held);
        }
    }
}

/// The id a new written skill with slug `slug` takes under `packs_root`: the slug, or the first
/// of `<slug>-2` to `<slug>-99` no folder holds and no other save has claimed (its `<id>.claim`
/// folder under `staging`, made with `create_dir`, which only one save can make), so saving
/// never replaces another skill. With `replaces`, that id when it is a skill written here
/// (`Invalid(BadId)` when it is not). Off the host thread.
pub fn fresh_id(
    packs_root: &Path,
    staging: &Path,
    slug: &str,
    replaces: Option<&str>,
) -> Result<FreshId, AddError> {
    if let Some(id) = replaces {
        return if is_pack_id(id) && is_written_here(&packs_root.join(id)) {
            Ok(FreshId {
                id: id.to_owned(),
                held: None,
            })
        } else {
            Err(AddError::Invalid(Refusal::BadId))
        };
    }
    write::create_dir_all(staging).map_err(|_io| AddError::Invalid(Refusal::Io))?;
    let taken = |id: &str| std::fs::symlink_metadata(packs_root.join(id)).is_ok();
    for id in std::iter::once(slug.to_owned()).chain((2..100).map(|n| format!("{slug}-{n}"))) {
        if !is_pack_id(&id) || taken(&id) {
            continue;
        }
        let held = staging.join(format!("{id}{CLAIM}"));
        match write::create_dir(&held) {
            Ok(()) => {}
            Err(ProfileError::Io { source, .. })
                if source.kind() == std::io::ErrorKind::AlreadyExists =>
            {
                continue;
            }
            Err(_io) => return Err(AddError::Invalid(Refusal::Io)),
        }
        let fresh = FreshId {
            id,
            held: Some(held),
        };
        // a skill installed between the look and the claim keeps its id
        if !taken(fresh.as_str()) {
            return Ok(fresh);
        }
    }
    Err(AddError::Invalid(Refusal::BadId))
}

/// The written skill `id` under `packs_root`, as its form shows it: `None` when it is not a
/// skill written here or does not read back. Off the host thread.
pub fn read(packs_root: &Path, id: &str) -> Option<WrittenSkill> {
    if !is_pack_id(id) {
        return None;
    }
    let folder = packs_root.join(id);
    if !is_written_here(&folder) {
        return None;
    }
    let manifest = added::added_manifest(&folder)?;
    let shown = manifest.get("name")?.as_str()?.to_owned();
    let skill = manifest
        .get("skills")?
        .get(0)?
        .get("name")?
        .as_str()?
        .to_owned();
    if !is_pack_id(&skill) {
        return None;
    }
    let path = folder.join(SKILLS_DIR).join(&skill).join(SKILL_MD);
    let meta = std::fs::symlink_metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > super::FILE_MAX {
        return None;
    }
    let text = std::fs::read_to_string(&path).ok()?;
    read_back(&shown, &text)
}
