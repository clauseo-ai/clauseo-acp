//! A lawyer's file replaced only while it holds the bytes the write was planned against
//! ([`replace_checked`]). The rule: if anything else is at the name when the new file goes in
//! (a save from Word, or a sync client's copy, landed after the caller's checks), the write backs
//! out, leaving the other party's bytes at the name, and fails as [`Failed::Other`]; it never
//! fails when its bytes landed, and never succeeds when they did not.
//!
//! No check by path stands in for the replacement: the new file goes in first, by one call that
//! leaves whatever it displaced under a name only Clauseo uses, and that displaced file's
//! content is compared after ([`Contents::planned`]): the bytes, never a stat. The steps:
//!
//! 1. The displacement ([`displace`]):
//!    - macOS and Linux: the staged file and the target exchanged in one call (`renamex_np`
//!      with `RENAME_SWAP`, `renameat2` with `RENAME_EXCHANGE`), the displaced file then under
//!      the staged file's name. A rewrite of a file that is there is staged under its backup
//!      name (`<name>.clauseo-<n>.orig.tmp`, [`crate::matter::backups`]), never a temp file's,
//!      so a crash right after the exchange leaves the displaced file where no sweep removes it:
//!      the next open removes it only when the history holds its bytes, and keeps it otherwise;
//!    - Windows: `ReplaceFileW`, which keeps the old file's metadata and moves it to a backup
//!      name; a failed call goes by what is on disk after it;
//!    - where neither runs (a drive whose file system has no exchange; a `ReplaceFileW` that
//!      moved nothing), the target renamed to a backup name and the staged file renamed to the
//!      free name, each by a rename that never replaces ([`Calls::rename_new`]): a file made at
//!      the name in between is found, never overwritten.
//! 2. The checks, both by bytes: the file at the name holds the new content, and the displaced
//!    file holds the bytes planned against.
//! 3. Both hold: the displaced file is removed, and the write is done. The displaced file is not
//!    the planned bytes: it is put back at the name (exchanged again, or moved aside and renamed
//!    back), and the file that comes out must hold the new content; if it does not (a second
//!    save landed in that instant), it is kept under a backup name, never swept (the write-back
//!    lists it in its `left_behind`, which the log counts; the lawyer is not told). The
//!    name does not hold the new content (a save landed after the exchange): it is left as it
//!    is, and the displaced file is removed if it held the planned bytes (the history holds
//!    them), kept otherwise.
//!
//! What stays open:
//! - a program that writes in place through a handle it holds across the exchange writes to the
//!   displaced file, or to the new one after its check: a write after the last check is lost
//!   with the file it went to (the displaced one is removed, or the new one when it goes back);
//! - after a crash between the exchange and the checks, the name holds the new content and the
//!   other party's save stays under the backup name, kept, not put back (the next open cannot
//!   tell which of the two is newer);
//! - Windows' `ReplaceFileW` makes two renames inside one call, and a file made at the name
//!   between them fails the call (handled by step 1's look at the disk); putting a file back on
//!   Windows, and on a drive with no exchange, moves the name's file aside first, leaving the
//!   name empty for that instant;
//! - a file system with neither an exchange nor a rename that never replaces gets a look at the
//!   name and a plain rename (logged);
//! - a file another program kept beside the name is counted in the log, not shown to the lawyer;
//!   the next open removes it only if the history holds its bytes. A staged file a crash left
//!   before the exchange holds the new content, which the history holds: the next open removes
//!   it, or puts it at the name if nothing is there.
//!
//! A target planned as absent is written by the rename that never replaces: a file made there
//! since fails it as [`Failed::Other`].
//!
//! The calls are a trait ([`Calls`]), so the steps after each Windows failure are tested on
//! every OS with the call simulated.

use std::io;
use std::path::{Path, PathBuf};

use super::temps::FileId;
use super::{Lost, TEMP_TRIES};
use crate::matter::backups::{backup_name, is_backup_name};

/// What the write was planned against at its target.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Planned {
    /// No file at the name.
    Absent,
    /// A file whose content [`Contents::planned`] knows.
    Present,
}

/// The caller's content checks: each opens the regular file at a path without following a link
/// and hashes its bytes.
pub(crate) trait Contents {
    /// Whether the file at `path` holds exactly the bytes the write was planned against.
    fn planned(&mut self, path: &Path) -> bool;
    /// Whether the file at `path` holds exactly the new content.
    fn written(&mut self, path: &Path) -> bool;
}

/// Why [`replace_checked`] failed.
#[derive(Debug)]
pub(crate) enum Failed {
    /// The target is in place (as it was, or put back): the temp file may go.
    Unchanged(io::Error),
    /// The folder is not as planned and could not be put right: the error names where each
    /// file is. The temp file holds the new content and is kept.
    TargetGone(io::Error),
    /// Another file than planned was at the target: the write backed out, and the name holds
    /// the other party's file. `kept`: a file of theirs kept beside it under a backup name
    /// (never swept), when two of their files met the write.
    Other { kept: Option<PathBuf> },
}

/// The file system calls [`replace_checked`] makes: the OS's ([`Os`]), or a simulation.
pub(crate) trait Calls {
    /// Exchanges the entries at `a` and `b` in one step; `Unsupported` where the OS or the
    /// file system has no such call.
    fn exchange(&self, a: &Path, b: &Path) -> io::Result<()>;
    /// Renames `from` to `to`, failing with `AlreadyExists` when something is at `to`.
    fn rename_new(&self, from: &Path, to: &Path) -> io::Result<()>;
    /// `ReplaceFileW(replaced, replacement, backup)`; `Unsupported` off Windows.
    fn replace_keeping(&self, replaced: &Path, replacement: &Path, backup: &Path)
    -> io::Result<()>;
    /// The identity of the regular file at `path`, if one is there.
    fn id(&self, path: &Path) -> Option<FileId>;
}

/// The OS's calls.
pub(crate) struct Os;

impl Calls for Os {
    fn exchange(&self, a: &Path, b: &Path) -> io::Result<()> {
        #[cfg(any(target_os = "macos", target_os = "linux"))]
        {
            use rustix::fs::{CWD, RenameFlags, renameat_with};
            renameat_with(CWD, a, CWD, b, RenameFlags::EXCHANGE).map_err(io::Error::from)
        }
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        {
            let _ = (a, b);
            Err(io::ErrorKind::Unsupported.into())
        }
    }

    fn rename_new(&self, from: &Path, to: &Path) -> io::Result<()> {
        #[cfg(windows)]
        {
            super::windows::move_new(from, to)
        }
        #[cfg(any(target_os = "macos", target_os = "linux"))]
        {
            use rustix::fs::{CWD, RenameFlags, renameat_with};
            match renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE) {
                Ok(()) => Ok(()),
                Err(err) if unsupported(&err.into()) => looked_then_renamed(from, to),
                Err(err) => Err(err.into()),
            }
        }
        #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
        {
            looked_then_renamed(from, to)
        }
    }

    fn replace_keeping(
        &self,
        replaced: &Path,
        replacement: &Path,
        backup: &Path,
    ) -> io::Result<()> {
        #[cfg(windows)]
        {
            super::windows::replace_file(replaced, replacement, backup)
        }
        #[cfg(not(windows))]
        {
            let _ = (replaced, replacement, backup);
            Err(io::ErrorKind::Unsupported.into())
        }
    }

    fn id(&self, path: &Path) -> Option<FileId> {
        let metadata = std::fs::symlink_metadata(path).ok()?;
        super::file_id(path, &metadata).ok()
    }
}

/// A file system with no rename that never replaces: a look at `to`, then the plain rename. A
/// file made at `to` between the two is replaced: the one gap left, logged.
#[cfg(not(windows))]
fn looked_then_renamed(from: &Path, to: &Path) -> io::Result<()> {
    if there(to) {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    tracing::warn!("no rename that never replaces on this drive; a plain rename after a look");
    super::rename(from, to)
}

/// Whether `err` says the call is not there for this file system or OS.
fn unsupported(err: &io::Error) -> bool {
    if err.kind() == io::ErrorKind::Unsupported {
        return true;
    }
    #[cfg(unix)]
    {
        use rustix::io::Errno;
        let codes = [Errno::INVAL, Errno::NOTSUP, Errno::OPNOTSUPP, Errno::NOSYS];
        err.raw_os_error()
            .is_some_and(|code| codes.iter().any(|errno| errno.raw_os_error() == code))
    }
    #[cfg(not(unix))]
    {
        false
    }
}

/// Where the displaced file went, and what is at the target.
#[derive(Debug)]
enum Placed {
    /// The displaced file is here, and the staged one should be at the target (checked: a
    /// file made since may be there instead).
    Swapped(PathBuf),
    /// The target's name is free, the displaced file here.
    Vacated(PathBuf),
}

/// Puts the staged file `temp` at `target`, planned as `planned`, by the module's steps; what
/// was lost of the old file's metadata. `keep`: a lawyer's file whose metadata Windows keeps
/// through `ReplaceFileW`.
pub(crate) fn replace_checked(
    calls: &dyn Calls,
    temp: &Path,
    target: &Path,
    keep: bool,
    planned: Planned,
    contents: &mut dyn Contents,
) -> Result<Lost, Failed> {
    #[cfg(feature = "test-support")]
    crate::test_support::at_swap(target, crate::test_support::SwapStep::Before);
    if planned == Planned::Absent {
        return match calls.rename_new(temp, target) {
            Ok(()) => Ok(Lost::default()),
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                Err(Failed::Other { kept: None })
            }
            Err(err) => Err(Failed::Unchanged(err)),
        };
    }
    if read_only(target) {
        // A file a rename refuses (Windows' read-only attribute): refused as it was.
        return Err(Failed::Unchanged(io::ErrorKind::PermissionDenied.into()));
    }
    let placed = displace(calls, temp, target, keep)?;
    #[cfg(feature = "test-support")]
    crate::test_support::at_swap(target, crate::test_support::SwapStep::After);
    let at = At { calls, target };
    match placed {
        Placed::Swapped(displaced) => at.swapped(&displaced, contents),
        Placed::Vacated(displaced) => at.vacated(temp, &displaced, contents),
    }
}

/// Step 1: the target's file moved out of the way, the staged one put in where one call does
/// both.
fn displace(calls: &dyn Calls, temp: &Path, target: &Path, keep: bool) -> Result<Placed, Failed> {
    if keep {
        let backup = free_backup(target).map_err(Failed::Unchanged)?;
        match calls.replace_keeping(target, temp, &backup) {
            Ok(()) => return Ok(Placed::Swapped(backup)),
            Err(err) if err.kind() == io::ErrorKind::Unsupported => {}
            // By what is on disk: the old file moved to the backup or not, and the name free
            // or holding a file made since.
            Err(_) => match (there(&backup), there(target)) {
                (true, false) => return Ok(Placed::Vacated(backup)),
                // Both renames made, or a file made at the name since: checked as a swap.
                (true, true) => return Ok(Placed::Swapped(backup)),
                (false, _) => return two_step(calls, target),
            },
        }
    }
    match calls.exchange(temp, target) {
        Ok(()) => Ok(Placed::Swapped(temp.to_owned())),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Err(Failed::Other { kept: None }),
        Err(err) if unsupported(&err) => two_step(calls, target),
        Err(err) => Err(Failed::Unchanged(err)),
    }
}

/// The target renamed to a free backup name by a rename that never replaces: the name is then
/// free, and the backup holds whatever the name had at that instant.
fn two_step(calls: &dyn Calls, target: &Path) -> Result<Placed, Failed> {
    let backup = free_backup(target).map_err(Failed::Unchanged)?;
    match calls.rename_new(target, &backup) {
        Ok(()) => Ok(Placed::Vacated(backup)),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Err(Failed::Other { kept: None }),
        Err(err) => Err(Failed::Unchanged(err)),
    }
}

/// The target, for steps 2 and 3.
struct At<'a> {
    calls: &'a dyn Calls,
    target: &'a Path,
}

impl At<'_> {
    /// Whether the file at `path` holds the new content: by its bytes, never its identity (a
    /// program can write into the staged file in place once it is at the name).
    fn is_ours(path: &Path, contents: &mut dyn Contents) -> bool {
        contents.written(path)
    }

    /// The staged file should be at the target and the displaced one at `displaced`.
    fn swapped(&self, displaced: &Path, contents: &mut dyn Contents) -> Result<Lost, Failed> {
        let ours = Self::is_ours(self.target, contents);
        let planned = contents.planned(displaced);
        match (ours, planned) {
            (true, true) => {
                remove(displaced);
                Ok(Lost::default())
            }
            (true, false) => Err(self.put_back(displaced, contents)),
            // A save after the exchange: left at the name.
            (false, planned) => Err(Failed::Other {
                kept: self.drop_or_keep(displaced, planned),
            }),
        }
    }

    /// The name is free, the displaced file at `displaced`: the staged file goes in only if
    /// the displaced one held the planned bytes; otherwise the displaced one goes back.
    fn vacated(
        &self,
        temp: &Path,
        displaced: &Path,
        contents: &mut dyn Contents,
    ) -> Result<Lost, Failed> {
        let calls = self.calls;
        if !contents.planned(displaced) {
            return Err(match calls.rename_new(displaced, self.target) {
                Ok(()) => Failed::Other { kept: None },
                // A file made at the name since, or the name refused: theirs stays in the
                // backup, named.
                Err(_) => Failed::Other {
                    kept: Some(displaced.to_owned()),
                },
            });
        }
        match calls.rename_new(temp, self.target) {
            // Windows' metadata, which `ReplaceFileW` would have kept, is lost.
            Ok(()) => {
                remove(displaced);
                Ok(if cfg!(windows) {
                    Lost::one(None)
                } else {
                    Lost::default()
                })
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                remove(displaced);
                Err(Failed::Other { kept: None })
            }
            Err(err) => match calls.rename_new(displaced, self.target) {
                Ok(()) => Err(Failed::Unchanged(err)),
                // A file made at the name meanwhile: it stays, and the old bytes (which the
                // history holds) go.
                Err(back) if back.kind() == io::ErrorKind::AlreadyExists => {
                    remove(displaced);
                    Err(Failed::Other { kept: None })
                }
                Err(back) => Err(Failed::TargetGone(missing(displaced, temp, &back, &err))),
            },
        }
    }

    /// The staged file is at the target and `displaced` holds another party's bytes: they go
    /// back. What comes out of the name must be the staged file; a second save that landed in
    /// that instant is kept beside it.
    fn put_back(&self, displaced: &Path, contents: &mut dyn Contents) -> Failed {
        let calls = self.calls;
        let out = match calls.exchange(displaced, self.target) {
            Ok(()) => displaced.to_owned(),
            Err(err) if unsupported(&err) => {
                let aside = match free_backup(self.target) {
                    Ok(aside) => aside,
                    Err(err) => return self.stuck(displaced, &err),
                };
                if let Err(err) = calls.rename_new(self.target, &aside) {
                    return self.stuck(displaced, &err);
                }
                match calls.rename_new(displaced, self.target) {
                    Ok(()) => aside,
                    // A save made the name again while it was free: it stays, theirs from
                    // before is kept beside it, and what came out goes if it is the new content.
                    Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                        if Self::is_ours(&aside, contents) {
                            remove(&aside);
                        } else {
                            let _kept = self.keep(&aside);
                        }
                        return Failed::Other {
                            kept: Some(self.keep(displaced)),
                        };
                    }
                    Err(err) => {
                        let kept = self.keep(displaced);
                        return Failed::TargetGone(missing(&kept, &aside, &err, &err));
                    }
                }
            }
            Err(err) => return self.stuck(displaced, &err),
        };
        if Self::is_ours(&out, contents) {
            remove(&out);
            Failed::Other { kept: None }
        } else {
            Failed::Other {
                kept: Some(self.keep(&out)),
            }
        }
    }

    /// The other party's file at `displaced` could not go back (`err`), and the staged file is
    /// at the name: theirs is kept under a backup name, and the failure names it.
    fn stuck(&self, displaced: &Path, err: &io::Error) -> Failed {
        let kept = self.keep(displaced);
        let name = |path: &Path| path.file_name().unwrap_or_default().display().to_string();
        Failed::TargetGone(io::Error::new(
            err.kind(),
            format!(
                "another file was at the name; it is in {} and could not go back ({err})",
                name(&kept)
            ),
        ))
    }

    /// `displaced` removed when it held the planned bytes (the history holds them), else kept
    /// under a backup name: the name it is kept under.
    fn drop_or_keep(&self, displaced: &Path, planned: bool) -> Option<PathBuf> {
        if planned {
            remove(displaced);
            None
        } else {
            Some(self.keep(displaced))
        }
    }

    /// `path` under a backup name of the target, never swept ([`crate::matter::backups`]):
    /// itself when it has one already, or where it is when no rename takes it there (logged).
    fn keep(&self, path: &Path) -> PathBuf {
        if path.file_name().is_some_and(is_backup_name) {
            return path.to_owned();
        }
        let renamed = free_backup(self.target)
            .and_then(|backup| self.calls.rename_new(path, &backup).map(|()| backup));
        match renamed {
            Ok(backup) => backup,
            Err(err) => {
                tracing::warn!(error = %err, "another party's file left under a temp name");
                path.to_owned()
            }
        }
    }
}

/// The error of a target left missing: the old content in `old`, the new in `new`.
fn missing(old: &Path, new: &Path, back: &io::Error, err: &io::Error) -> io::Error {
    let name = |path: &Path| path.file_name().unwrap_or_default().display().to_string();
    io::Error::new(
        back.kind(),
        format!(
            "the file is missing: the old content is in {} and the new in {} ({err}; {back})",
            name(old),
            name(new),
        ),
    )
}

/// Removes a file the write displaced (never unlocked: it is a lawyer's old file, which may have
/// other links); a failure is logged.
fn remove(path: &Path) {
    if let Err(err) = super::delete_file(path) {
        tracing::warn!(error = %err, "a replaced file's old copy left behind");
    }
}

/// Windows: whether `path` has the read-only attribute. Elsewhere never (the mode is no
/// attribute a rename refuses).
fn read_only(path: &Path) -> bool {
    #[cfg(windows)]
    {
        std::fs::symlink_metadata(path).is_ok_and(|metadata| metadata.permissions().readonly())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        false
    }
}

/// Whether something is at `path`; an error other than "not found" counts as there.
fn there(path: &Path) -> bool {
    !matches!(std::fs::symlink_metadata(path), Err(err) if err.kind() == io::ErrorKind::NotFound)
}

/// The first backup name of `target` ([`backup_name`]) with nothing at it.
fn free_backup(target: &Path) -> io::Result<PathBuf> {
    let name = target.file_name().unwrap_or_default();
    for n in 0..TEMP_TRIES {
        let path = target.with_file_name(backup_name(name, n));
        match std::fs::symlink_metadata(&path) {
            Ok(_) => {}
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(path),
            Err(err) => return Err(err),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

#[cfg(test)]
mod tests;
