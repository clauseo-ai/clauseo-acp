//! `PreviewSkill {"app": ..}`: every skill another app keeps on this computer (decision record
//! 0066), in the folders the desktop configured (`HostConfig::with_other_apps`):
//!
//! - Claude Code: `<claude>/skills/<skill>`, `<claude>/skills/synced/<skill>` (skills synced
//!   from claude.ai) and its plugins'
//!   `<claude>/plugins/cache/<market>/<plugin>/<version>/skills/<skill>`.
//! - Codex: `~/.agents/skills/<skill>` and `<codex>/skills/<skill>`; Codex's own built-in skills
//!   (`.system`, hidden) are not the lawyer's and stay.
//!
//! A skill is a folder holding a `SKILL.md`; links and hidden names are never followed: each
//! root above (`skills`, `skills/synced`, `plugins/cache`, `~/.agents/skills`) and each folder
//! on its way must be a folder of its own below the app's folder's canonical path, and a skill's
//! folder is checked again just before it is read (a link swapped in on its way since is
//! caught then); the read itself walks by handle (`added::read_source`), so a folder or file
//! swapped for a link during it is never followed. Each is
//! read as a folder added here is (`added::read_source`: no link, no hard link, the per-skill
//! caps), and its files are copied into the preview's own folder, so the skills shown are the
//! bytes added, whatever the app does to its folder meanwhile. A skill that does not read, or
//! whose folder name a pack cannot hold, is left out. The first of two skills of one folder
//! name wins, in the order above.

use std::path::{Path, PathBuf};

use clauseo_profile::packs::added;
use clauseo_profile::packs::source::{FromKind, Origin, Preview, SourceError, Tree, stage_tree};
use clauseo_profile::skills::{SKILL_MD, is_safe_path};
use clauseo_protocol::SkillApp;

use crate::config::other_apps::AppFolders;

/// The most skills one app's preview copies.
const SKILLS_MAX: usize = 200;

/// The skill folders `app` keeps, in the module's order, first of each folder name.
pub(in crate::actor) fn app_skills(folders: &AppFolders, app: SkillApp) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    match app {
        SkillApp::ClaudeCode => {
            roots.extend(checked(&folders.claude, &["skills"]));
            roots.extend(checked(&folders.claude, &["skills", "synced"]));
            if let Some(cache) = checked(&folders.claude, &["plugins", "cache"]) {
                for market in dirs(&cache) {
                    for plugin in dirs(&market) {
                        let mut versions = dirs(&plugin);
                        versions.sort();
                        versions.reverse();
                        let skills = versions.into_iter().map(|v| v.join("skills"));
                        roots.extend(skills.filter(|root| is_plain_dir(root)));
                    }
                }
            }
        }
        SkillApp::Codex => {
            roots.extend(checked(&folders.home, &[".agents", "skills"]));
            roots.extend(checked(&folders.codex, &["skills"]));
        }
    }
    let mut found: Vec<PathBuf> = Vec::new();
    for root in roots {
        for folder in dirs(&root) {
            let name = folder.file_name();
            let holds = std::fs::symlink_metadata(folder.join(SKILL_MD)).is_ok_and(|m| m.is_file());
            if holds && !found.iter().any(|seen| seen.file_name() == name) {
                found.push(folder);
            }
            if found.len() >= SKILLS_MAX {
                return found;
            }
        }
    }
    found
}

/// The folder `parts` below the app's folder `base` (its canonical path: a link to the app's
/// folder itself is followed), when every part is a folder of its own and no link (on
/// Windows, no reparse point either).
fn checked(base: &Path, parts: &[&str]) -> Option<PathBuf> {
    let mut path = dunce::canonicalize(base).ok()?;
    for part in parts {
        path.push(part);
        if !is_plain_dir(&path) {
            return None;
        }
    }
    Some(path)
}

/// Whether `path` is a folder by its own metadata: no link, no reparse point.
fn is_plain_dir(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|meta| {
        #[cfg(windows)]
        let reparse = {
            use std::os::windows::fs::MetadataExt as _;
            meta.file_attributes() & 0x400 != 0
        };
        #[cfg(not(windows))]
        let reparse = false;
        meta.is_dir() && !meta.file_type().is_symlink() && !reparse
    })
}

/// Whether the folder `folder`, found by [`app_skills`] below a canonical path, still is
/// itself: no folder on its way was swapped for a link since.
fn still_in_place(folder: &Path) -> bool {
    is_plain_dir(folder) && dunce::canonicalize(folder).is_ok_and(|real| real == folder)
}

/// The folders in `dir`, by name, hidden names and links left out.
fn dirs(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out: Vec<PathBuf> = entries
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
        .map(|entry| entry.path())
        .filter(|path| is_plain_dir(path))
        .collect();
    out.sort();
    out
}

/// Stages a copy of every skill `app` keeps; `NotFound` when it keeps none (or no folders are
/// configured).
pub(super) fn stage_app(
    folders: Option<&AppFolders>,
    app: SkillApp,
    adding: &Path,
    now: i64,
) -> Result<Preview, SourceError> {
    let folders = folders.ok_or(SourceError::NotFound)?;
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    for folder in app_skills(folders, app) {
        let Some(name) = folder
            .file_name()
            .and_then(|n| n.to_str())
            .map(str::to_owned)
        else {
            continue;
        };
        if !still_in_place(&folder) {
            continue;
        }
        let Ok(source) = added::read_source(&folder) else {
            continue;
        };
        let copied: Vec<(String, Vec<u8>)> = source
            .files
            .into_iter()
            .map(|(path, bytes)| (format!("{name}/{path}"), bytes))
            .collect();
        if copied.iter().all(|(path, _)| is_safe_path(path)) {
            files.extend(copied);
        }
    }
    if files.is_empty() {
        return Err(SourceError::NotFound);
    }
    let refs: Vec<(&str, &[u8])> = files
        .iter()
        .map(|(path, bytes)| (path.as_str(), bytes.as_slice()))
        .collect();
    let origin = Origin {
        kind: FromKind::Folder,
        text: shown_folder(folders, app),
        source_url: None,
    };
    stage_tree(adding, Tree::Files(&refs), origin, None, now)
}

/// The app's skills folder as the list's "from" says it: below the home folder with `~/`.
fn shown_folder(folders: &AppFolders, app: SkillApp) -> String {
    let main = match app {
        SkillApp::ClaudeCode => folders.claude.join("skills"),
        SkillApp::Codex => folders.home.join(".agents").join("skills"),
    };
    main.strip_prefix(&folders.home).map_or_else(
        |_| main.display().to_string(),
        |rest| format!("~/{}", rest.display()),
    )
}
