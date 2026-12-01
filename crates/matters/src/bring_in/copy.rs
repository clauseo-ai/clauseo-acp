//! The copy of a planned bring-in, on the matter's one writer (the host's matter thread), in
//! three steps so the folder never shows a part-made copy:
//!
//! 1. Every item is checked again by the module's rules ([`check_path`]): a source refused
//!    now, one that became a folder or a file, or a path its copy was to take that is taken
//!    now, is [`Error::BringInStale`] and nothing is written.
//! 2. Each item is copied into `.clauseo/incoming/<n>` (a folder the agent may not write, and
//!    which no checkpoint walks or papers list shows), a file through a nofollow open, at most
//!    the size cap, synced, with its original's modification time. A failure removes the staging
//!    folder: [`Error::BringInFailed`], the matter's papers as they were.
//! 3. Each staged copy is moved to its path at the folder's top without ever replacing
//!    anything: a file by a hard link (which fails if the name is taken), or, where the drive
//!    has no hard links (FAT, exFAT), by a rename once the name is checked free; a folder by a
//!    rename once its name is checked free (Windows refuses a rename onto a folder; macOS and
//!    Linux would replace only an empty one made in the instant between, the one residual). A
//!    failure here leaves the items moved before it in place.
//!
//! A crash leaves at most the staging folder, which the next bring-in removes first.

use std::fs::File;
use std::io::{self, Read as _};
use std::path::{Path, PathBuf};

use super::{BringInPlace, Planned, check_path, exists};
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
        let now = check_path(place, &item.from).map_err(|_refused| Error::BringInStale {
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
            stage(&item.from, &now.walk.files_at, &at, item.folder, cap)?;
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
    let placed = checked
        .iter()
        .zip(&staged)
        .try_for_each(|((item, _, dest), at)| place_one(at, dest, item.folder));
    let _left = clear(&staging);
    placed?;
    fsync::sync_dir(folder).map_err(|err| failed("sync", folder, err))
}

/// Copies the source `from` to `at`: the file itself, or, for a folder, each of `files_at`
/// below it, making the folders on their way.
fn stage(
    from: &Path,
    files_at: &[PathBuf],
    at: &Path,
    folder: bool,
    cap: u64,
) -> Result<(), Error> {
    if !folder {
        return copy_file(from, at, cap);
    }
    write::create_dir(at).map_err(|err| failed("create", at, err))?;
    for rel in files_at {
        let to = at.join(rel);
        if let Some(parent) = to.parent() {
            write::create_dir_all(parent).map_err(|err| failed("create", parent, err))?;
        }
        copy_file(&from.join(rel), &to, cap)?;
    }
    Ok(())
}

/// Copies the regular file `from` to the new file `to`: opened without following a link,
/// at most `cap` bytes (a file grown past it since the plan is stale), synced, with `from`'s
/// modification time.
fn copy_file(from: &Path, to: &Path, cap: u64) -> Result<(), Error> {
    let source = write::open_read_nofollow(from).map_err(|err| failed("open", from, err))?;
    let meta = source.metadata().map_err(|err| failed("stat", from, err))?;
    if !meta.is_file() {
        return Err(Error::BringInStale {
            why: "a file is no longer a regular file",
        });
    }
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
    }
}
