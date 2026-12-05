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
//! on its way must be a folder of its own below the app's folder's canonical path to be listed;
//! each skill is then read from the app's folder by handle, one name at a time
//! (`added::read_source_under`), so a folder on its way or inside it swapped for a link after
//! the listing, before or during the read, is never followed. Each is read as a folder added
//! here is (no link, no hard link, the per-skill caps), and its files are copied into the
//! preview's own folder, so the skills shown are the bytes added, whatever the app does to its
//! folder meanwhile. A skill that does not read, or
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

/// A skill another app keeps: the app's folder (its canonical path) and the names from it down
/// to the skill's folder. Found by listing; read again from the app's folder one name at a time
/// (`added::read_source_under`), never by the path the listing saw.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(in crate::actor) struct AppSkill {
    root: PathBuf,
    parts: Vec<String>,
}

impl AppSkill {
    /// The skill's folder name.
    fn name(&self) -> &str {
        self.parts.last().map_or("", String::as_str)
    }
}

/// The skill folders `app` keeps, in the module's order, first of each folder name.
pub(in crate::actor) fn app_skills(folders: &AppFolders, app: SkillApp) -> Vec<AppSkill> {
    let mut roots: Vec<(PathBuf, Vec<String>)> = Vec::new();
    let mut root = |base: &Path, parts: &[&str]| {
        if let Some(root) = checked(base, parts) {
            roots.push((root, parts.iter().map(|p| (*p).to_owned()).collect()));
        }
    };
    match app {
        SkillApp::ClaudeCode => {
            root(&folders.claude, &["skills"]);
            root(&folders.claude, &["skills", "synced"]);
            if let Some(app) = checked(&folders.claude, &[]) {
                for market in names(&app, &["plugins", "cache"]) {
                    for plugin in names(&app, &["plugins", "cache", &market]) {
                        let mut versions = names(&app, &["plugins", "cache", &market, &plugin]);
                        versions.sort();
                        versions.reverse();
                        for version in versions {
                            let parts = ["plugins", "cache", &market, &plugin, &version, "skills"];
                            root(&folders.claude, &parts);
                        }
                    }
                }
            }
        }
        SkillApp::Codex => {
            root(&folders.home, &[".agents", "skills"]);
            root(&folders.codex, &["skills"]);
        }
    }
    let mut found: Vec<AppSkill> = Vec::new();
    for (app_root, parts) in roots {
        let base: Vec<&str> = parts.iter().map(String::as_str).collect();
        for name in names(&app_root, &base) {
            let mut skill = parts.clone();
            skill.push(name);
            let dir = skill
                .iter()
                .fold(app_root.clone(), |path, part| path.join(part));
            let holds = std::fs::symlink_metadata(dir.join(SKILL_MD)).is_ok_and(|m| m.is_file());
            let skill = AppSkill {
                root: app_root.clone(),
                parts: skill,
            };
            if holds && !found.iter().any(|seen| seen.name() == skill.name()) {
                found.push(skill);
            }
            if found.len() >= SKILLS_MAX {
                return found;
            }
        }
    }
    found
}

/// The app's folder `base` (its canonical path: a link to the app's folder itself is followed)
/// when the folders `parts` below it are each a folder of its own and no link (on Windows, no
/// reparse point either). For listing only: a skill is read again by handle.
fn checked(base: &Path, parts: &[&str]) -> Option<PathBuf> {
    let root = dunce::canonicalize(base).ok()?;
    let mut path = root.clone();
    for part in parts {
        path.push(part);
        if !is_plain_dir(&path) {
            return None;
        }
    }
    Some(root)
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

/// The names of the folders at `parts` below `root`, sorted, hidden names and links left out;
/// none when a part on the way is no plain folder.
fn names(root: &Path, parts: &[&str]) -> Vec<String> {
    let mut dir = root.to_path_buf();
    for part in parts {
        dir.push(part);
        if !is_plain_dir(&dir) {
            return Vec::new();
        }
    }
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| !name.starts_with('.') && is_plain_dir(&dir.join(name)))
        .collect();
    out.sort();
    out
}

/// Tests: what runs once just before a skill another app keeps is read. The read runs off the
/// actor, on the host's pool, so the hook is the process's, not a thread's.
#[cfg(test)]
type ReadHook = Box<dyn FnOnce() + Send>;

#[cfg(test)]
static BEFORE_READ: std::sync::Mutex<Option<ReadHook>> = std::sync::Mutex::new(None);

/// Tests: runs `hook` once, just before the next skill of another app is read, after every
/// check the listing made: where a test swaps a folder for a link, as the app could meanwhile.
#[cfg(all(test, unix))]
pub(in crate::actor) fn before_skill_read(hook: impl FnOnce() + Send + 'static) {
    *BEFORE_READ
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(Box::new(hook));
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
    for skill in app_skills(folders, app) {
        let name = skill.name().to_owned();
        #[cfg(test)]
        if let Some(hook) = BEFORE_READ
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .take()
        {
            hook();
        }
        let parts: Vec<&str> = skill.parts.iter().map(String::as_str).collect();
        let Ok(source) = added::read_source_under(&skill.root, &parts) else {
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
