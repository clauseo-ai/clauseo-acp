//! Writing history back into the matter folder, shared by undo and restore: which paths may be
//! written, folder listings that match names byte for byte, and the one sequence that stages
//! every write, checks the targets again, and renames.

use std::collections::{HashMap, HashSet};
use std::ffi::{OsStr, OsString};
use std::fs::Metadata;
use std::io;
use std::path::{Path, PathBuf};

use clauseo_protocol::MatterPath;

use crate::checkpoint::Core;
use crate::history::{HistoryStore, Oid};
use crate::stat::Stat;
use crate::trash::{Removals, Removing, Trash};
use crate::types::Settings;
use crate::walk::{self, FoundKind};
use crate::{Error, clash, fsync, locks, write};

mod deletes;
mod planned;
pub(crate) use planned::blob_of_bytes;
mod renames;
#[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
mod saved;

#[cfg(test)]
#[cfg(windows)]
mod windows_tests;

/// One file operation on the folder.
#[derive(Debug, Clone)]
pub(crate) enum Op {
    /// Write this blob to the path.
    Write(MatterPath, Oid),
    /// Delete the path.
    Delete(MatterPath),
}

impl Op {
    pub(crate) const fn path(&self) -> &MatterPath {
        match self {
            Self::Write(path, _) | Self::Delete(path) => path,
        }
    }
}

/// Folder listings, each read once, to tell whether a path names its entries by their exact
/// bytes. On a case- or normalisation-insensitive file system (APFS by default, NTFS)
/// `symlink_metadata` of `memo.txt` also finds `Memo.txt`, which the history counts as
/// another file.
#[derive(Default)]
pub(crate) struct Names {
    listed: HashMap<PathBuf, HashSet<OsString>>,
}

impl Names {
    /// The metadata of `folder`/`path`, taken without following a symlink, when every part of
    /// `path` is an entry of exactly that name; `None` when something is missing or only an
    /// entry spelled otherwise is there.
    pub(crate) fn metadata(
        &mut self,
        folder: &Path,
        path: &MatterPath,
    ) -> Result<Option<Metadata>, Error> {
        let abs = folder.join(path.as_str());
        let metadata = match std::fs::symlink_metadata(&abs) {
            Ok(metadata) => metadata,
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(err) => return Err(Error::io("stat", abs, err)),
        };
        let mut dir = folder.to_owned();
        for part in path.as_str().split('/') {
            if !self.holds(&dir, part)? {
                return Ok(None);
            }
            dir.push(part);
        }
        Ok(Some(metadata))
    }

    /// The metadata of the entry the file system finds at `folder`/`path` when the folder does
    /// not hold `path` by its exact bytes: a file spelled otherwise (another case, another
    /// Unicode normalisation) on a case- or normalisation-insensitive file system. Writing
    /// `path` would replace it. `None` when nothing is there or `path` is there exactly. A
    /// folder on the way spelled otherwise, with no file under the name, is not one: a write
    /// then makes a new file in that folder and replaces nothing, and the next checkpoint
    /// records it under the folder's spelling (the exception the crate's invariants name).
    pub(crate) fn other_spelling(
        &mut self,
        folder: &Path,
        path: &MatterPath,
    ) -> Result<Option<Metadata>, Error> {
        let abs = folder.join(path.as_str());
        let metadata = match std::fs::symlink_metadata(&abs) {
            Ok(metadata) => metadata,
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(err) => return Err(Error::io("stat", abs, err)),
        };
        if self.metadata(folder, path)?.is_some() {
            return Ok(None);
        }
        Ok(Some(metadata))
    }

    /// Whether the folder `dir` holds an entry named exactly `name`.
    fn holds(&mut self, dir: &Path, name: &str) -> Result<bool, Error> {
        if !self.listed.contains_key(dir) {
            let mut names = HashSet::new();
            #[cfg(test)]
            let listed =
                crate::no_download::fault::list_names(dir).and_then(|()| std::fs::read_dir(dir));
            #[cfg(not(test))]
            let listed = std::fs::read_dir(dir);
            let entries = match listed {
                Ok(entries) => Some(entries),
                Err(err) if err.kind() == io::ErrorKind::NotFound => None,
                Err(err) => return Err(Error::io("read folder", dir, err)),
            };
            for entry in entries.into_iter().flatten() {
                let entry = entry.map_err(|err| Error::io("read folder", dir, err))?;
                names.insert(entry.file_name());
            }
            self.listed.insert(dir.to_owned(), names);
        }
        Ok(self
            .listed
            .get(dir)
            .is_some_and(|names| names.contains(OsStr::new(name))))
    }
}

/// The paths of `ops` that would touch a file the folder holds only spelled otherwise (another
/// case or Unicode normalisation, on APFS or NTFS), sorted: a write would replace that file and
/// a delete would remove it, though the history counts it as another file. A write is let
/// through when the file it finds is one of these `ops` deletes by its exact name, as when
/// undoing a case-only rename (`brief.txt` back to `Brief.txt`).
pub(crate) fn respelled(
    names: &mut Names,
    folder: &Path,
    ops: &[&Op],
) -> Result<Vec<MatterPath>, Error> {
    let mut deleted: Vec<(PathBuf, Metadata)> = Vec::new();
    for op in ops {
        if let Op::Delete(path) = op
            && let Some(metadata) = names.metadata(folder, path)?
        {
            deleted.push((folder.join(path.as_str()), metadata));
        }
    }
    let mut clashes = Vec::new();
    for op in ops {
        let path = op.path();
        let Some(other) = names.other_spelling(folder, path)? else {
            continue;
        };
        let abs = folder.join(path.as_str());
        let ours = matches!(op, Op::Write(..))
            && deleted
                .iter()
                .any(|(gone, metadata)| clash::same_entry(gone, metadata, &abs, &other));
        if !ours {
            clashes.push(path.clone());
        }
    }
    clashes.sort();
    clashes.dedup();
    Ok(clashes)
}

/// Whether the entry at `abs` is one the crate never reads or writes, by the walk's rule:
/// not a regular file, cloud-only, or over the cap.
pub(crate) fn skipped(settings: &Settings, abs: &Path, metadata: &Metadata) -> bool {
    let cap = settings.limits.effective_cap();
    walk::classify(settings.probe.as_ref(), abs, metadata, cap) != Some(FoundKind::File)
}

/// Whether `path` may be written or deleted: no folder on the way is a symlink (or a junction,
/// or not a folder), the entry itself is a regular file or absent, and it is not cloud-only or
/// over the cap. On Windows, no part of the path is a device name.
pub(crate) fn writable(
    folder: &Path,
    settings: &Settings,
    path: &MatterPath,
) -> Result<bool, Error> {
    let mut at = folder.to_owned();
    let mut parts = path.as_str().split('/').peekable();
    while let Some(part) = parts.next() {
        #[cfg(windows)]
        if clauseo_protocol::is_windows_reserved_name(part) {
            return Ok(false);
        }
        at.push(part);
        let metadata = match std::fs::symlink_metadata(&at) {
            Ok(metadata) => metadata,
            // Nothing there: the rest of the path is made fresh.
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(true),
            Err(err) => return Err(Error::io("stat", &at, err)),
        };
        if parts.peek().is_some() {
            if !metadata.is_dir() {
                return Ok(false);
            }
        } else {
            return Ok(!skipped(settings, &at, &metadata));
        }
    }
    Ok(true)
}

/// Carries out `ops` so that a failure while writing changes nothing, and a deletion never
/// removes a file just written:
///
/// 1. every write goes to a synced temp file beside its target (making missing folders);
/// 2. every target is stat'd again against the cache the caller's `outside-edits` checkpoint
///    just wrote, and checked again for a file spelled otherwise ([`respelled`]): one that
///    changed or appeared since fails with `matter.file_locked`, the temp files are removed,
///    and so are the folders step 1 made;
/// 3. the deletions are made: each file into `trash`, or deleted for good when the trash cannot
///    take it and the history holds it ([`Removing`]);
/// 4. each temp file is put in place of its target only while the target holds the bytes the
///    cache's blob names, or nothing when the cache has no entry (`write::swap`: exchanged with
///    it, the file that came out compared by content, never by stat, and put back when it is
///    another; step 2 is no proof, as a file can be replaced right after it); then each folder
///    that got one is synced once (one sync per folder, not per file). Another file at a target
///    stops the write-back with `matter.file_locked` naming it ([`apply_or_partial`]: with
///    [`Error::ChangedSince`]), that file left at the name, the files before it written; a second
///    file of theirs met in that instant is kept beside it under a backup name and named in
///    [`Unfinished::left_behind`].
///
/// A crash in step 1 or 2 leaves the folder's files as they were, with `.clauseo-<n>.tmp` files
/// beside them at worst (excluded from every checkpoint, and removed by the next write in that
/// folder, [`write::sweep_temps`], or by the host's matter worker as it opens the matter,
/// [`crate::recover_leftovers`]); a crash in step 3 or 4 leaves the folder partly written, each
/// file old or new and never torn (each was synced before its rename; a rename whose folder was
/// not synced yet may be lost, leaving the old file; only a file written in place, its rename
/// refused, may be torn by a crash, `write`'s `in_place`), recorded by nothing until the next
/// checkpoint. `apply` returns only after every folder is synced, so the checkpoint the caller
/// takes next never records a rename that could be lost.
///
/// A delete or rename in step 3 or 4 that Windows refuses because another program holds the
/// target (it opened the file after the caller's check) fails with `matter.file_locked` naming
/// that file ([`held_or`]); one that fails otherwise is the I/O error. Either way the deletes
/// and renames before it stay, so the folder is partly written (an undo or restore that a retry
/// finishes, as [`crate::UndoRequest`] and [`crate::Restore`] say); the folders of the renames
/// made are synced, and every temp file not renamed yet is removed.
///
/// A rename the folder refuses for the file's permissions (macOS: an ACL that denies `delete`)
/// is a write in place instead, once the history's copy of the file is confirmed
/// (`saved::confirm_saved`); a file refused even so (a second name, a saved copy not
/// confirmed, permissions that refuse the write too), or whose delete is refused for its
/// permissions, is left as it was and named in [`Unfinished::refused`], and the deletes and
/// renames after it go on. On Windows a rename or delete refused with an access denied is tried
/// again after short waits first ([`write::again_while_denied`]). A write in place that fails
/// part way stops the write-back with [`Error::PartlyWritten`], the file put back as it was if
/// the version confirmed before can be written back.
///
/// Deleting before renaming matters on a case- or normalisation-insensitive file system: undoing
/// a rename of `Brief.txt` to `brief.txt` deletes `brief.txt`, which is the same file as
/// `Brief.txt` there; deleting after the rename would remove what was just put back.
///
/// Returns the paths of the deletions made (or found gone already), in `ops`' order: what the
/// caller's next walk should find missing. A sync client may put one back at once (undo's
/// `resurrected`).
pub(crate) fn apply(
    core: &Core,
    folder: &Path,
    trash: &dyn Trash,
    ops: &[&Op],
) -> Result<Deleted, Error> {
    apply_or_partial(core, folder, trash, ops).map_err(|failed| {
        // Another file at a target: what a stat that moved since the cache says too.
        if let Error::ChangedSince { path } = failed.error {
            Error::FileLocked { paths: vec![path] }
        } else {
            failed.error
        }
    })
}

/// What [`apply`] deleted.
#[derive(Debug)]
pub(crate) struct Deleted {
    /// The paths, in `ops`' order, those found gone already included.
    pub(crate) paths: Vec<MatterPath>,
    /// How many went to the trash and how many were deleted for good.
    pub(crate) removals: Removals,
    /// What the write-back left for the lawyer to hear about, by name.
    pub(crate) unfinished: Unfinished,
    /// The files deleted for good, the trash unable to take them (the history holds each).
    pub(crate) for_good: Vec<MatterPath>,
}

/// Why [`apply_or_partial`] failed, and whether the folder had changed by then.
#[derive(Debug)]
pub(crate) struct Failed {
    pub(crate) error: Error,
    /// A delete or a rename was made before the failure: the folder is not as it was.
    pub(crate) changed: bool,
    /// What the write-back left for the lawyer to hear about, by name, up to the failure (boxed:
    /// the error stays small).
    pub(crate) unfinished: Box<Unfinished>,
}

/// The files a write-back, whether it went or failed, left otherwise than it should, by their
/// paths in the matter, sorted: what the caller names to the lawyer. Never a failure itself.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) struct Unfinished {
    /// Files renamed into place whose step after the rename failed (macOS: the old file's ACL
    /// and mode were not set): readable and writable by their owner alone.
    pub(crate) owner_only: Vec<MatterPath>,
    /// Temp files (`.clauseo-<n>.tmp`) still in a folder written to: ones that could not be
    /// removed (a folder that denies deleting its files, a file a crash left that an agent
    /// linked to another), or a temp file holding the new content of a file the folder lost
    /// during the write. And another party's file a replacement met and kept under a backup
    /// name beside its target (`write::swap`).
    pub(crate) left_behind: Vec<MatterPath>,
    /// Files neither renamed over nor written in place, or whose delete was refused, and why
    /// ([`renames::rename_all`], [`deletes::delete_all`]): each as it was, while the files after
    /// it were written.
    pub(crate) refused: Vec<(MatterPath, crate::RefusedBecause)>,
}

/// [`apply`], telling a failure that left the folder as it was from one after a delete or a
/// rename (a failed rename after another, or a folder sync after the renames). Either way it
/// names what it left [`Unfinished`]: the temp files still in the folders it wrote to, listed
/// once every staged file is renamed or dropped, and the files whose step after the rename
/// failed.
pub(crate) fn apply_or_partial(
    core: &Core,
    folder: &Path,
    trash: &dyn Trash,
    ops: &[&Op],
) -> Result<Deleted, Failed> {
    let mut dirs = std::collections::BTreeSet::new();
    let mut unfinished = Unfinished::default();
    let mut kept = Vec::new();
    let result = write_all(
        core,
        folder,
        trash,
        ops,
        &mut dirs,
        &mut unfinished,
        &mut kept,
    );
    // Another party's files kept beside their targets: named too.
    for file in &kept {
        let rel = file.strip_prefix(folder).unwrap_or(file);
        if let Some(path) = rel.to_str() {
            let path = path.replace('\\', "/");
            unfinished.left_behind.extend(MatterPath::new(&path).ok());
        }
    }
    // Every temp file is renamed or dropped by now: what is left could not go.
    for dir in &dirs {
        let rel = dir.strip_prefix(folder).unwrap_or(Path::new(""));
        for name in write::temps_in(dir) {
            if let Some(path) = rel.join(name).to_str() {
                let path = path.replace('\\', "/");
                unfinished.left_behind.extend(MatterPath::new(&path).ok());
            }
        }
    }
    unfinished.owner_only.sort();
    unfinished.refused.sort_by(|a, b| a.0.cmp(&b.0));
    unfinished.left_behind.sort();
    let result = match result {
        Ok((paths, removals, for_good)) => Ok(Deleted {
            paths,
            removals,
            unfinished,
            for_good,
        }),
        Err((error, changed)) => Err(Failed {
            error,
            changed,
            unfinished: Box::new(unfinished),
        }),
    };
    match &result {
        Ok(Deleted { unfinished, .. }) => unfinished.log(),
        Err(Failed { unfinished, .. }) => unfinished.log(),
    }
    result
}

impl Unfinished {
    /// [`Error::FilesRefused`] for the refused files, if any, of the write-back of `ops`: `of`
    /// counts every file it writes or deletes, as a restore and an undo count theirs.
    pub(crate) fn refused_error(&self, ops: &[&Op]) -> Option<Error> {
        if self.refused.is_empty() {
            return None;
        }
        Some(Error::FilesRefused {
            files: self.refused.clone(),
            of: ops.len(),
        })
    }

    /// Logs how many files there are of each kind, if any: counts only, never a name.
    fn log(&self) {
        if !self.owner_only.is_empty() || !self.left_behind.is_empty() || !self.refused.is_empty() {
            tracing::warn!(
                owner_only = self.owner_only.len(),
                left_behind = self.left_behind.len(),
                refused = self.refused.len(),
                "a write-back left files to name to the lawyer"
            );
        }
    }
}

/// The deletions [`write_all`] made, their count and the files deleted for good.
type Written = (Vec<MatterPath>, Removals, Vec<MatterPath>);

/// [`apply_or_partial`]'s steps: the deletions made, their count and those deleted for good, or
/// the error and whether the folder changed. `dirs` gets each folder a write stages into;
/// `unfinished` each file renamed into place whose step after the rename failed and each file
/// refused; `kept` each file of another party's kept under a backup name. Every staged file is
/// renamed or dropped (its temp file removed) when it returns.
fn write_all(
    core: &Core,
    folder: &Path,
    trash: &dyn Trash,
    ops: &[&Op],
    dirs: &mut std::collections::BTreeSet<PathBuf>,
    unfinished: &mut Unfinished,
    kept: &mut Vec<PathBuf>,
) -> Result<Written, (Error, bool)> {
    let unchanged = |error| (error, false);
    let changed = |error| (error, true);
    let mut made = Vec::new();
    let staged = match stage_all(core, folder, ops, &mut made, dirs) {
        Ok(staged) => staged,
        Err(err) => {
            // The temp files went with `stage_all`; the folders it made are empty again.
            for dir in made.iter().rev() {
                if let Err(err) = write::remove_dir(dir) {
                    tracing::warn!(error = %err, "folder left behind");
                }
            }
            return Err(unchanged(err));
        }
    };
    let mut removing = Removing::new(trash);
    // A delete or a rename made: a failure from here on leaves the folder changed.
    let mut any_change = false;
    let refused = &mut unfinished.refused;
    let deleted = deletes::delete_all(core, folder, ops, &mut removing, refused, &mut any_change)?;
    // Every rename, then each folder synced once: the renames are durable before the
    // checkpoint that follows records them.
    let mut lost = Lost(write::Lost::default());
    let mut tally = renames::Tally {
        any_change: &mut any_change,
        lost: &mut lost.0,
        owner_only: &mut unfinished.owner_only,
        refused,
        of: ops.len(),
        kept,
    };
    renames::rename_all(core, folder, staged, &mut tally)?;
    // macOS: the syncs above reach the drive but not past its cache, and the checkpoint's
    // `F_FULLFSYNC` is on the matters root, which may be another drive. A share or an exFAT
    // drive without `F_FULLFSYNC` keeps the folder syncs.
    fsync::full_flush_dir(folder).map_err(|err| changed(Error::io("sync", folder, err)))?;
    Ok((
        deleted,
        removing.removals,
        std::mem::take(&mut removing.for_good),
    ))
}

/// How many attributes of the replaced files (permissions, extended attributes, ACLs, Windows
/// streams) the renames of one write-back did not keep: logged once as it drops, on every way out
/// of the renames, as a count and the last OS error code alone (no path). Never a failure of the
/// write.
struct Lost(write::Lost);

impl Drop for Lost {
    fn drop(&mut self) {
        if self.0.count > 0 {
            tracing::warn!(
                lost = self.0.count,
                code = ?self.0.code,
                "file attributes not kept on a rewrite"
            );
        }
    }
}

/// Steps 1 and 2 of [`apply`]: the staged writes, or an error with every temp file removed;
/// `made` gets each folder made on the way, outermost first, and `swept` each folder written to.
fn stage_all<'a>(
    core: &Core,
    folder: &Path,
    ops: &[&'a Op],
    made: &mut Vec<PathBuf>,
    swept: &mut std::collections::BTreeSet<PathBuf>,
) -> Result<Vec<(&'a MatterPath, Oid, write::Staged)>, Error> {
    let mut staged = Vec::new();
    for &op in ops {
        if let Op::Write(path, blob) = op {
            let abs = make_parents(folder, path, made)?;
            // A crash's temp files go before this write's first temp file in their folder.
            if let Some(dir) = abs.parent()
                && swept.insert(dir.to_owned())
            {
                write::sweep_temps(dir);
            }
            let file = write::stage(&abs, &mut |file| {
                core.history.read_blob(*blob, path.as_str(), file).map(drop)
            })?;
            staged.push((path, *blob, file));
        }
    }
    let moved = moved_since(core, folder, ops)?;
    if !moved.is_empty() {
        return Err(Error::FileLocked { paths: moved });
    }
    Ok(staged)
}

/// The targets of `ops` whose stat differs from the cache's entry (or that appeared or went
/// since), and those a file spelled otherwise now stands for ([`respelled`]), sorted:
/// something wrote to them after the cache was written. No checkpoint has seen a file spelled
/// otherwise that appeared after the walk, so replacing it would lose it for good.
pub(crate) fn moved_since(
    core: &Core,
    folder: &Path,
    ops: &[&Op],
) -> Result<Vec<MatterPath>, Error> {
    let mut names = Names::default();
    let mut moved = Vec::new();
    for op in ops {
        let path = op.path();
        let now = names
            .metadata(folder, path)?
            .map(|metadata| Stat::from_metadata(&metadata));
        let then = core.cache.get(path.as_str()).map(|entry| entry.stat);
        if now != then {
            moved.push(path.clone());
        }
    }
    moved.extend(respelled(&mut names, folder, ops)?);
    moved.sort();
    moved.dedup();
    Ok(moved)
}

/// `err`, from deleting or renaming over the target `path` in step 3 or 4 of [`apply`], as
/// [`Error::FileLocked`] naming `path` when another program holds that file
/// ([`locks::held_at_write`], confirmed by [`locks::held_open`] for the target); otherwise
/// `err` as it was. A program that opened the file after the caller's check (Word, between the
/// check and the rename) gets the lawyer the "close it" answer instead of a failed checkpoint.
fn held_or(folder: &Path, path: &MatterPath, err: Error) -> Error {
    if let Error::Io { source, .. } = &err
        && locks::held_at_write(source, || locks::held_open(folder, path).is_some())
    {
        return Error::FileLocked {
            paths: vec![path.clone()],
        };
    }
    err
}

/// `folder`/`path`, after making each missing folder on the way (and syncing the folder
/// that holds it), each pushed to `made`. [`writable`] already refused a path through a
/// symlink.
fn make_parents(
    folder: &Path,
    path: &MatterPath,
    made: &mut Vec<PathBuf>,
) -> Result<PathBuf, Error> {
    let mut at = folder.to_owned();
    let mut parts = path.as_str().split('/').peekable();
    while let Some(part) = parts.next() {
        if parts.peek().is_none() {
            at.push(part);
            break;
        }
        let parent = at.clone();
        at.push(part);
        match write::create_dir(&at) {
            Ok(()) => {
                made.push(at.clone());
                fsync::sync_dir(&parent).map_err(|err| Error::io("sync", &parent, err))?;
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {}
            Err(err) => return Err(Error::io("create", &at, err)),
        }
    }
    Ok(at)
}

#[cfg(test)]
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod in_place_tests;
#[cfg(test)]
#[cfg(target_os = "macos")]
mod macos_tests;
#[cfg(test)]
mod outcome_tests;
#[cfg(test)]
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod torn_flow_tests;
#[cfg(test)]
#[cfg(any(target_os = "linux", target_os = "macos"))]
mod torn_tests;
