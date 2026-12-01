//! Bringing a file or folder from elsewhere on the computer into the matter's folder, which the
//! lawyer approved (`HostQuery::PreviewBringIn`, then `HostCommand::BringIn`): [`plan_bring_in`]
//! reads each source and says where its copy would go or why it cannot come in, and
//! [`Matter::bring_in`](crate::Matter::bring_in) copies what a plan found ready (`copy.rs`).
//! The original is never changed, and nothing here takes a checkpoint: the next one records the
//! copies as the lawyer's change, as it would a file the lawyer copied in with Finder.
//!
//! The rules, the same at the preview and at the copy:
//!
//! - A source is a full path (`~/` is the home folder). It must exist and not be a symbolic
//!   link; it is compared by its canonical path from then on.
//! - Refused ([`BringInRefusal`]): a hidden source, or one under a hidden folder (any part of its
//!   path that starts with `.`: `~/.ssh`, `~/.claude`) or the computer's app data (`~/Library`,
//!   `AppData`), apart from the cloud drives' folders there (`CLOUD_DRIVES`); a name a matter
//!   never keeps (`is_excluded_name`); an instruction file an agent loads
//!   ([`BRING_IN_INSTRUCTION_FILES`], any case); one inside this matter's
//!   folder; one that is, holds or sits in the matters root, a refused tree (Clauseo's data) or
//!   another matter's folder, or holds this matter's; a drive root, or one that is or holds a
//!   refused folder (the home folder, system folders: [`check_place`](crate::check_place)); a
//!   file over the matter's size cap; a folder past [`BRING_IN_FILES_MAX`] files or
//!   [`BRING_IN_BYTES_MAX`] bytes, nested deeper than [`BRING_IN_DEPTH_MAX`], or with nothing
//!   to copy; and anything that is not a file or a folder.
//! - Inside a folder, the walk never follows a link, and leaves out (counting each) every
//!   entry a source would be refused for by its name or kind: hidden names (`.git`, `.claude`,
//!   `.mcp.json`, `.env`), names a matter never keeps, instruction files, links and devices
//!   (counted together), files over the cap, and names that are no [`MatterPath`] (each
//!   counted apart). So no copy brings in a `.git`, an agent's settings or instructions an
//!   agent would load.
//! - The copy goes at the matter folder's top, under the source's own name, or the first free
//!   "name (2)" to "name (999)" (before a file's extension) when the name is taken.

pub(crate) mod copy;

use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use clauseo_protocol::{BringInRefusal, MatterPath};

use crate::refuse::same_or_nested;
use crate::types::Settings;
use crate::{Error, Refusal, check_place, rules, write};

pub use copy::BringInRequest;

/// The most files one bring-in copies.
pub const BRING_IN_FILES_MAX: u32 = 1_000;

/// The most bytes one bring-in copies: 2 GB.
pub const BRING_IN_BYTES_MAX: u64 = 2_000_000_000;

/// The deepest a folder brought in may nest below the source.
pub const BRING_IN_DEPTH_MAX: usize = 32;

/// The highest number a free name takes ("name (999)").
const NAME_TRIES_MAX: u32 = 999;

/// Instruction files an agent loads from the folder it works in, matched in any case: the
/// sandbox's protected names that are no hidden name, and Codex's `AGENTS.override.md` (a host
/// test holds the two lists together).
pub const BRING_IN_INSTRUCTION_FILES: [&str; 4] = [
    "CLAUDE.md",
    "CLAUDE.local.md",
    "AGENTS.md",
    "AGENTS.override.md",
];

/// The cloud drives' folders in the home folder's `Library` a source may come from, below the
/// home folder, each with whether a source must sit in a folder below it: `CloudStorage` holds
/// one folder per provider (`OneDrive`, Dropbox, Google Drive, Box), a source being that folder or
/// in it; iCloud Drive's folder is a source itself. The rest of `Library` stays refused.
const CLOUD_DRIVES: [(&str, bool); 2] = [
    ("Library/CloudStorage", true),
    ("Library/Mobile Documents/com~apple~CloudDocs", false),
];

/// Where sources may not come from, as the host knows it.
#[derive(Debug, Clone, Copy)]
pub struct BringInPlace<'a> {
    /// The matter's settings: the matters root, the refused trees, the size cap.
    pub settings: &'a Settings,
    /// The matter's folder, the copies' destination.
    pub folder: &'a Path,
    /// The host's refused folders (the home folder, system folders): a source that is or holds
    /// one is refused; one inside is not.
    pub refused: &'a [PathBuf],
    /// Every other matter's folder Clauseo knows: a source that is, holds or sits in one is
    /// refused.
    pub others: &'a [PathBuf],
    /// The home folder, for `~/` and the app data rule.
    pub home: Option<&'a Path>,
}

/// One source, as planned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedSource {
    /// The source exactly as named.
    pub named: String,
    /// Its own name, for the lawyer: the last part of the path as named.
    pub name: String,
    /// Where its copy goes, or why it cannot come in.
    pub plan: Result<Planned, BringInRefusal>,
}

/// A source that can come in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Planned {
    /// The source's canonical path.
    pub from: PathBuf,
    /// Where the copy goes, at the folder's top.
    pub to: MatterPath,
    /// Whether it is a folder.
    pub folder: bool,
    /// How many files are copied.
    pub files: u32,
    /// How many bytes they hold.
    pub bytes: u64,
    /// How many entries of a folder are left out as hidden or a program's: hidden names, names
    /// a matter never keeps, instruction files, links and devices.
    pub left_out: u32,
    /// How many files of a folder are left out as over the size cap.
    pub left_out_big: u32,
    /// How many entries of a folder are left out as named as no matter path can be.
    pub left_out_names: u32,
}

/// Plans each of `sources` in order (see the module's rules). Reads the sources and the matter
/// folder's top names; writes nothing. Two sources whose copies would take the same name get
/// "name" and "name (2)".
pub fn plan_bring_in(place: &BringInPlace<'_>, sources: &[String]) -> Vec<PlannedSource> {
    let mut taken: Vec<MatterPath> = Vec::new();
    sources
        .iter()
        .map(|named| {
            let plan = plan_one(place, named, &taken);
            if let Ok(planned) = &plan {
                taken.push(planned.to.clone());
            }
            PlannedSource {
                named: named.clone(),
                name: shown_name(named),
                plan,
            }
        })
        .collect()
}

/// The last part of `named`, `/` or `\` separated, for the lawyer; `named` when it has none.
fn shown_name(named: &str) -> String {
    let trimmed = named.trim_end_matches(['/', '\\']);
    let name = trimmed.rsplit(['/', '\\']).next().unwrap_or(trimmed);
    if name.is_empty() { named } else { name }.to_owned()
}

fn plan_one(
    place: &BringInPlace<'_>,
    named: &str,
    taken: &[MatterPath],
) -> Result<Planned, BringInRefusal> {
    let path = expand(named, place.home).ok_or(BringInRefusal::NotFound)?;
    let checked = check_path(place, &path, false)?;
    let to = free_name(place.folder, &checked.name, checked.folder, taken)?;
    Ok(Planned {
        from: checked.from,
        to,
        folder: checked.folder,
        files: checked.walk.files,
        bytes: checked.walk.bytes,
        left_out: checked.walk.left_out,
        left_out_big: checked.walk.left_out_big,
        left_out_names: checked.walk.left_out_names,
    })
}

/// A source that passed the rules, and its walk.
#[derive(Debug)]
pub(crate) struct Checked {
    /// The canonical path.
    pub(crate) from: PathBuf,
    /// Its own name.
    pub(crate) name: String,
    pub(crate) folder: bool,
    pub(crate) walk: Walk,
}

/// What a walk found: the files to copy, by their path below the source, and the counts.
#[derive(Debug, Default)]
pub(crate) struct Walk {
    /// Each file to copy, relative to the source (empty for a file source: the file itself).
    pub(crate) files_at: Vec<PathBuf>,
    /// Each file's identity as the walk found it, beside `files_at`, when asked for.
    pub(crate) ids: Vec<write::FileId>,
    pub(crate) files: u32,
    pub(crate) bytes: u64,
    pub(crate) left_out: u32,
    pub(crate) left_out_big: u32,
    pub(crate) left_out_names: u32,
}

/// Checks the full path `path` against every rule and walks it, recording each file's identity
/// with `ids` (the copy's check: one open per file on Windows, which a preview needs not).
pub(crate) fn check_path(
    place: &BringInPlace<'_>,
    path: &Path,
    ids: bool,
) -> Result<Checked, BringInRefusal> {
    let meta = fs::symlink_metadata(path).map_err(|err| missing_or(&err))?;
    if meta.file_type().is_symlink() {
        return Err(BringInRefusal::Link);
    }
    let from = dunce::canonicalize(path).map_err(|err| missing_or(&err))?;
    let name = from
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or(BringInRefusal::Protected)?
        .to_owned();
    refused_name(&name, meta.is_dir())?;
    if hidden_on_the_way(&from, place.home) {
        return Err(BringInRefusal::Hidden);
    }
    check_where(place, &from)?;
    let cap = place.settings.limits.effective_cap();
    let walk = if meta.is_file() {
        if meta.len() > cap {
            return Err(BringInRefusal::TooBig);
        }
        let ids = if ids {
            vec![write::file_id(path, &meta).map_err(|err| missing_or(&err))?]
        } else {
            Vec::new()
        };
        Walk {
            files_at: vec![PathBuf::new()],
            ids,
            files: 1,
            bytes: meta.len(),
            ..Walk::default()
        }
    } else if meta.is_dir() {
        let mut walk = Walk::default();
        walk_folder(&from, Path::new(""), 0, (cap, ids), &mut walk)?;
        if walk.files == 0 {
            return Err(BringInRefusal::Empty);
        }
        walk
    } else {
        return Err(BringInRefusal::Unreadable);
    };
    Ok(Checked {
        from,
        name,
        folder: meta.is_dir(),
        walk,
    })
}

/// `named` as a full path: `~/` (or `~\`) and `~` alone are below `home`; anything else must be
/// absolute. `None` when it is not.
fn expand(named: &str, home: Option<&Path>) -> Option<PathBuf> {
    let rest = named
        .strip_prefix("~/")
        .or_else(|| named.strip_prefix("~\\"))
        .or_else(|| (named == "~").then_some(""));
    let path = match rest {
        Some(rest) => home?.join(rest),
        None => PathBuf::from(named),
    };
    path.is_absolute().then_some(path)
}

/// A failed read of the source: not there, or not readable.
fn missing_or(err: &io::Error) -> BringInRefusal {
    if err.kind() == io::ErrorKind::NotFound {
        BringInRefusal::NotFound
    } else {
        BringInRefusal::Unreadable
    }
}

/// Why a source or an entry named `name` may not come in by its name alone, if it may not.
fn refused_name(name: &str, folder: bool) -> Result<(), BringInRefusal> {
    if name.starts_with('.') || rules::is_excluded(name, folder) {
        return Err(BringInRefusal::Hidden);
    }
    if !folder
        && BRING_IN_INSTRUCTION_FILES
            .iter()
            .any(|file| file.eq_ignore_ascii_case(name))
    {
        return Err(BringInRefusal::Instructions);
    }
    Ok(())
}

/// Whether a part of `path` is hidden (starts with `.`), or `path` is in the home folder's app
/// data, `~/Library` on macOS, `~/AppData` on Windows, and not in a cloud drive's folder there
/// (`CLOUD_DRIVES`).
fn hidden_on_the_way(path: &Path, home: Option<&Path>) -> bool {
    let hidden = path.components().any(|part| match part {
        Component::Normal(name) => name.to_str().is_none_or(|name| name.starts_with('.')),
        Component::Prefix(_) | Component::RootDir | Component::CurDir | Component::ParentDir => {
            false
        }
    });
    let app_data = home.is_some_and(|home| {
        ["Library", "AppData"]
            .iter()
            .any(|data| same_or_inside(path, &home.join(data)))
            && !in_cloud_drive(path, home)
    });
    hidden || app_data
}

/// Whether `path` is in one of [`CLOUD_DRIVES`] below `home`: in a provider's folder (one part
/// past the folder at least) where the entry says so, else the folder or in it.
fn in_cloud_drive(path: &Path, home: &Path) -> bool {
    CLOUD_DRIVES.iter().any(|(drive, by_provider)| {
        let drive = home.join(drive);
        same_or_inside(path, &drive)
            && (!by_provider || path.components().count() > drive.components().count())
    })
}

/// Whether `path` is `folder` or sits inside it, by [`same_or_nested`]'s comparison.
fn same_or_inside(path: &Path, folder: &Path) -> bool {
    same_or_nested(path, folder) && (path.components().count() >= folder.components().count())
}

/// The place rules: this matter, other matters, Clauseo's trees, drive roots and refused
/// folders.
fn check_where(place: &BringInPlace<'_>, from: &Path) -> Result<(), BringInRefusal> {
    if same_or_nested(from, place.folder) {
        return Err(if same_or_inside(from, place.folder) {
            BringInRefusal::InMatter
        } else {
            BringInRefusal::Matter
        });
    }
    let settings = place.settings;
    let trees = std::iter::once(&settings.matters_root)
        .chain(&settings.refused_trees)
        .chain(place.others);
    for tree in trees {
        if same_or_nested(from, tree) {
            return Err(BringInRefusal::Matter);
        }
    }
    match check_place(from, place.refused) {
        Ok(()) => Ok(()),
        Err(Error::FolderMissing { .. }) => Err(BringInRefusal::NotFound),
        Err(Error::FolderRefused {
            reason: Refusal::DriveRoot | Refusal::Listed(_) | Refusal::TooDeep,
            ..
        }) => Err(BringInRefusal::Protected),
        Err(_) => Err(BringInRefusal::Unreadable),
    }
}

/// Walks the folder `root.join(below)`, `depth` folders below the source, into `walk`, leaving
/// out files over `cap` and recording each file's identity with `ids`.
fn walk_folder(
    root: &Path,
    below: &Path,
    depth: usize,
    (cap, ids): (u64, bool),
    walk: &mut Walk,
) -> Result<(), BringInRefusal> {
    if depth > BRING_IN_DEPTH_MAX {
        return Err(BringInRefusal::TooBig);
    }
    let dir = root.join(below);
    let mut entries: Vec<fs::DirEntry> = fs::read_dir(&dir)
        .map_err(|_unread| BringInRefusal::Unreadable)?
        .collect::<Result<_, _>>()
        .map_err(|_unread| BringInRefusal::Unreadable)?;
    // One order on every file system, so a plan and its copy walk alike.
    entries.sort_by_key(fs::DirEntry::file_name);
    for entry in entries {
        let kind = entry
            .file_type()
            .map_err(|_unread| BringInRefusal::Unreadable)?;
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            walk.left_out_names += 1;
            continue;
        };
        let at = below.join(&name);
        let kept = !kind.is_symlink()
            && (kind.is_dir() || kind.is_file())
            && refused_name(&name, kind.is_dir()).is_ok();
        if !kept {
            walk.left_out += 1;
        } else if MatterPath::from_relative(&Path::new("x").join(&at)).is_none() {
            walk.left_out_names += 1;
        } else if kind.is_dir() {
            walk_folder(root, &at, depth + 1, (cap, ids), walk)?;
        } else {
            let meta = entry
                .metadata()
                .map_err(|_unread| BringInRefusal::Unreadable)?;
            let len = meta.len();
            if len > cap {
                walk.left_out_big += 1;
                continue;
            }
            if ids {
                let id = write::file_id(&entry.path(), &meta)
                    .map_err(|_unread| BringInRefusal::Unreadable)?;
                walk.ids.push(id);
            }
            walk.files += 1;
            walk.bytes = walk.bytes.saturating_add(len);
            if walk.files > BRING_IN_FILES_MAX || walk.bytes > BRING_IN_BYTES_MAX {
                return Err(BringInRefusal::TooBig);
            }
            walk.files_at.push(at);
        }
    }
    Ok(())
}

/// The first free name for `name` at the top of `folder`: itself, or "name (n)" before a
/// file's extension, from 2; one in `taken` (an earlier source of the same plan) is not free.
/// Refused as [`BringInRefusal::Protected`] when `name` is no [`MatterPath`] (a Windows device
/// name) and as [`BringInRefusal::Unreadable`] when no number to 999 is free or the folder
/// can't be read.
fn free_name(
    folder: &Path,
    name: &str,
    is_folder: bool,
    taken: &[MatterPath],
) -> Result<MatterPath, BringInRefusal> {
    let (stem, ext) = match name.rfind('.') {
        Some(dot) if !is_folder && dot > 0 => name.split_at(dot),
        _ => (name, ""),
    };
    for n in 1..=NAME_TRIES_MAX {
        let candidate = if n == 1 {
            name.to_owned()
        } else {
            format!("{stem} ({n}){ext}")
        };
        let path = MatterPath::new(&candidate).map_err(|_no_path| BringInRefusal::Protected)?;
        let clash = taken
            .iter()
            .any(|t| t.as_str().eq_ignore_ascii_case(path.as_str()));
        if !clash
            && !exists(&folder.join(&candidate)).map_err(|_unread| BringInRefusal::Unreadable)?
        {
            return Ok(path);
        }
    }
    Err(BringInRefusal::Unreadable)
}

/// Whether anything (a link included) is at `path`.
pub(crate) fn exists(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err),
    }
}
