//! The copy of a planned bring-in, on the matter's one writer (the host's matter thread), in
//! three steps so the folder never shows a part-made copy:
//!
//! 1. Every item is checked again by the module's rules ([`check_path`]): a source refused
//!    now, one that became a folder or a file, or a path its copy was to take that is taken
//!    now, is [`Error::BringInStale`] and nothing is written. This walk records each file's
//!    identity: device and inode, or volume serial and file index on Windows.
//! 2. Each item is copied into `.clauseo/incoming/<n>` (a folder the agent may not write, and
//!    which no checkpoint walks or papers list shows), a file at most the size cap, synced, with
//!    its original's modification time. A file is opened without following a link at its name
//!    and without waiting on a FIFO ([`write::open_to_copy`]), and copied only when the handle
//!    is a regular file and the very file step 1 found: a folder on its way swapped for a link
//!    since, or the file for another, is [`Error::BringInStale`]. A failure removes the staging
//!    folder, the matter's papers as they were. (The walk itself reads a folder by its path, so
//!    a folder swapped for a link in the instant between its listing and its read is walked
//!    through: a residual.)
//! 3. Each staged copy is moved to its path at the folder's top without ever replacing
//!    anything: a file by a hard link (which fails if the name is taken), or, where the drive
//!    has no hard links (FAT, exFAT), by a rename once the name is checked free; a folder by a
//!    rename once its name is checked free (Windows refuses a rename onto a folder; macOS and
//!    Linux would replace only an empty one made in the instant between, the one residual). A
//!    failure here leaves the items moved before it in place, and is [`Error::BringInFailed`]
//!    naming them (`placed`), so the lawyer is told what came in.
//!
//! A crash leaves at most the staging folder, which the next bring-in removes first.

use std::fs::File;
use std::io::{self, Read as _};
use std::path::{Path, PathBuf};

use clauseo_protocol::MatterPath;

use super::{BringInPlace, Planned, Walk, check_path, exists};
use crate::Error;
use crate::fsync;
use crate::matter::json;
use crate::write;

/// The staging folder below the matter folder.
const INCOMING: &str = "incoming";

/// What [`Matter::bring_in`](crate::Matter::bring_in) copies, and where sources may not come
/// from (as [`BringInPlace`], less the matter's settings and folder, which the matter holds).
#[derive(Debug, Clone, Copy)]
pub struct BringInRequest<'a> {
    /// The host's refused folders.
    pub refused: &'a [PathBuf],
    /// Every other matter's folder Clauseo knows.
    pub others: &'a [PathBuf],
    /// The home folder.
    pub home: Option<&'a Path>,
    /// The ready items of a plan, in its order.
    pub items: &'a [Planned],
}

/// See the module. `place.folder` is the matter's folder.
pub(crate) fn bring_in(place: &BringInPlace<'_>, items: &[Planned]) -> Result<(), Error> {
    let folder = place.folder;
    // 1. Checked again, before anything is written.
    let mut checked = Vec::with_capacity(items.len());
    for item in items {
        let now = check_path(place, &item.from, true).map_err(|_refused| Error::BringInStale {
            why: "a source is refused now",
        })?;
        if now.folder != item.folder {
            return Err(Error::BringInStale {
                why: "a source changed kind",
            });
        }
        let dest = folder.join(item.to.as_str());
        if exists(&dest).map_err(|err| failed("stat", &dest, err))? {
            return Err(Error::BringInStale {
                why: "the path a copy was to take is taken",
            });
        }
        checked.push((item, now, dest));
    }
    #[cfg(feature = "test-support")]
    crate::test_support::bring_in_checked();
    // 2. Staged.
    let staging = folder.join(json::DIR).join(INCOMING);
    clear(&staging)?;
    write::create_dir_all(&staging).map_err(|err| failed("create", &staging, err))?;
    let cap = place.settings.limits.effective_cap();
    let staged: Result<Vec<PathBuf>, Error> = checked
        .iter()
        .enumerate()
        .map(|(n, (item, now, _))| {
            let at = staging.join(n.to_string());
            stage(&item.from, &now.walk, &at, item.folder, cap)?;
            Ok(at)
        })
        .collect();
    let staged = match staged {
        Ok(staged) => staged,
        Err(error) => {
            // Best effort: what is left is cleared by the next bring-in.
            let _left = clear(&staging);
            return Err(error);
        }
    };
    // 3. Moved into place.
    let mut placed: Vec<MatterPath> = Vec::new();
    let mut moved = Ok(());
    for ((item, _, dest), at) in checked.iter().zip(&staged) {
        moved = place_one(at, dest, item.folder);
        if moved.is_err() {
            break;
        }
        placed.push(item.to.clone());
    }
    let _left = clear(&staging);
    moved
        .and_then(|()| fsync::sync_dir(folder).map_err(|err| failed("sync", folder, err)))
        .map_err(|error| naming_placed(error, placed))
}

/// `error`, a failure after the copies `placed` were moved into place: when any were, an
/// [`Error::BringInFailed`] that names them (a name taken since becomes one too: the copy is
/// no longer all or nothing).
fn naming_placed(error: Error, placed: Vec<MatterPath>) -> Error {
    if placed.is_empty() {
        return error;
    }
    if let Error::BringInFailed {
        op, path, source, ..
    } = error
    {
        Error::BringInFailed {
            op,
            path,
            source,
            placed,
        }
    } else {
        Error::BringInFailed {
            op: "place",
            path: PathBuf::new(),
            source: io::Error::other(error.to_string()),
            placed,
        }
    }
}

/// Copies the source `from` to `at`: the file itself, or, for a folder, each of the walk's
/// files below it, making the folders on their way; each must be the file the walk found.
fn stage(from: &Path, walk: &Walk, at: &Path, folder: bool, cap: u64) -> Result<(), Error> {
    if walk.ids.len() != walk.files_at.len() {
        return Err(Error::BringInStale {
            why: "a source was walked without its files' identities",
        });
    }
    if !folder {
        return walk
            .ids
            .first()
            .map_or(Ok(()), |id| copy_file(from, at, cap, *id));
    }
    write::create_dir(at).map_err(|err| failed("create", at, err))?;
    for (rel, id) in walk.files_at.iter().zip(&walk.ids) {
        let to = at.join(rel);
        if let Some(parent) = to.parent() {
            write::create_dir_all(parent).map_err(|err| failed("create", parent, err))?;
        }
        copy_file(&from.join(rel), &to, cap, *id)?;
    }
    Ok(())
}

/// Copies the file `from`, which the walk found as `id`, to the new file `to`: opened by
/// [`write::open_to_copy`] and copied only when that handle is a regular file and `id`, at
/// most `cap` bytes (a file grown past it since the plan is stale), synced, with `from`'s
/// modification time.
fn copy_file(from: &Path, to: &Path, cap: u64, id: write::FileId) -> Result<(), Error> {
    let (source, opened, regular) =
        write::open_to_copy(from).map_err(|err| failed("open", from, err))?;
    if !regular {
        return Err(Error::BringInStale {
            why: "a file is no longer a regular file",
        });
    }
    if opened != id {
        return Err(Error::BringInStale {
            why: "a file is another since it was checked",
        });
    }
    let meta = source.metadata().map_err(|err| failed("stat", from, err))?;
    let mut target = write::create_new(to).map_err(|err| failed("create", to, err))?;
    let copied = io::copy(&mut source.take(cap.saturating_add(1)), &mut target)
        .map_err(|err| failed("copy", from, err))?;
    if copied > cap {
        return Err(Error::BringInStale {
            why: "a file grew past the size cap",
        });
    }
    if let Ok(mtime) = meta.modified() {
        // A time the file system can't take is no reason to fail the copy.
        let _kept = write::set_file_modified(&target, mtime);
    }
    sync(&target, to)
}

fn sync(file: &File, path: &Path) -> Result<(), Error> {
    fsync::sync_file(file).map_err(|err| failed("sync", path, err))
}

/// Moves the staged copy `at` to `dest` without replacing anything (see the module).
fn place_one(at: &Path, dest: &Path, folder: bool) -> Result<(), Error> {
    if !folder {
        match write::hard_link(at, dest) {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                return Err(Error::BringInStale {
                    why: "the path a copy was to take is taken",
                });
            }
            // No hard links on this drive: the rename below, once the name is free.
            Err(_) => {}
        }
    }
    if exists(dest).map_err(|err| failed("stat", dest, err))? {
        return Err(Error::BringInStale {
            why: "the path a copy was to take is taken",
        });
    }
    write::rename(at, dest).map_err(|err| failed("rename", dest, err))
}

/// Removes the staging folder `staging` if it is there.
fn clear(staging: &Path) -> Result<(), Error> {
    match write::remove_dir_all(staging) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(failed("remove", staging, err)),
    }
}

fn failed(op: &'static str, path: &Path, source: io::Error) -> Error {
    Error::BringInFailed {
        op,
        path: path.to_path_buf(),
        source,
        placed: Vec::new(),
    }
}
