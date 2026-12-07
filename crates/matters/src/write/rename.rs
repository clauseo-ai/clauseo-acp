//! A staged file renamed over its target: a lawyer's file only while it holds the bytes the
//! write was planned against ([`Staged::rename_checked`], `super::swap`), or written in place
//! where the rename is refused (`Staged::rename_or_in_place`, macOS); on Windows a refused
//! rename is tried again after a short wait first ([`again_while_denied`]).

#[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
use std::fs::File;
use std::io;

use super::swap::{self, Contents, Failed, Planned};
use super::{Lost, Staged, plain_rename};
#[cfg(test)]
use super::{injected, refusing};
use crate::{Error, fsync};

/// Why [`Staged::rename`] failed.
#[derive(Debug)]
pub(crate) struct RenameFailed {
    pub(crate) error: Error,
    /// The target is not as planned and could not be put right: the folder changed. The temp
    /// file, which holds the new content, is kept; or a write in place failed part way and was
    /// not put back ([`Self::torn`]).
    pub(crate) changed: bool,
    /// The write in place was refused, and why: the target is as it was.
    pub(crate) refused: Option<crate::RefusedBecause>,
    /// The write in place failed after it began (`Staged::rename_or_in_place`): whether the
    /// version from before was put back, so the target is as it was. `error` is the write's.
    pub(crate) torn: Option<bool>,
    /// Another file than planned was at the target (`super::swap`): the write backed out and
    /// the target holds that file.
    pub(crate) other: bool,
    /// With [`Self::other`]: the backup name a second file of theirs was kept under, if any.
    pub(crate) kept: Option<std::path::PathBuf>,
}

impl RenameFailed {
    /// A failure with the target as it was.
    fn unchanged(error: Error) -> Self {
        Self {
            error,
            changed: false,
            refused: None,
            torn: None,
            other: false,
            kept: None,
        }
    }
}

/// A staged file renamed into place ([`Staged::rename`]).
#[derive(Debug)]
pub(crate) struct Renamed {
    /// The target's folder, which the caller syncs.
    pub(crate) dir: std::path::PathBuf,
    /// What of the old file's metadata the new one did not keep; the caller logs the total once.
    pub(crate) lost: Lost,
    /// The step after the rename failed (macOS: the old file's ACL and mode not set): the file
    /// stays readable and writable by its owner alone, and the caller names it.
    pub(crate) owner_only: bool,
}

/// The history's copy of a file a write in place overwrites ([`Staged::rename`]'s
/// `rename_or_in_place`): the safety net of that write, which is not atomic. Its methods exist
/// where the write in place does (macOS; Linux in unit tests).
pub(crate) trait SavedCopy {
    /// Whether the open target `file`, read from its position (the start), holds the version
    /// the history holds, and the history's copy reads back whole.
    #[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
    fn confirm(&mut self, file: &mut File) -> bool;

    /// After a write in place that [`Self::confirm`] allowed failed part way: writes that
    /// confirmed version to `file` at its position (the start); returns its length.
    #[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
    fn write_back(&mut self, file: &mut File) -> io::Result<u64>;
}

/// What a lawyer's file must hold for [`Staged::rename_checked`] to replace it.
pub(crate) struct Check<'a> {
    /// A file planned at the target, or none.
    pub(crate) planned: Planned,
    /// The content checks of the displaced file and of the new one.
    pub(crate) contents: &'a mut dyn Contents,
}

/// The content checks of a write with nothing planned against: every file passes. Tests alone
/// replace a lawyer's file this way ([`Staged::rename`]).
struct Unchecked;

impl Contents for Unchecked {
    fn planned(&mut self, _: &std::path::Path) -> bool {
        true
    }

    fn written(&mut self, _: &std::path::Path) -> bool {
        true
    }
}

impl Staged {
    /// Renames the temp file over the target, then syncs the folder. Never truncates the
    /// target in place.
    pub(crate) fn commit(self) -> Result<(), Error> {
        let Renamed { dir, .. } = self.rename().map_err(|failed| failed.error)?;
        fsync::sync_dir(&dir).map_err(|err| Error::io("sync", &dir, err))
    }

    /// Renames the temp file over the target without syncing the folder; returns the folder,
    /// which the caller syncs (once for many renames in it) before relying on the rename. One of
    /// Clauseo's own files ([`super::replace`]) by the plain rename; a lawyer's file
    /// ([`super::stage`]) by `super::swap` with nothing compared, which the write-back never
    /// does ([`Self::rename_checked`]): tests alone.
    pub(crate) fn rename(self) -> Result<Renamed, RenameFailed> {
        self.rename_with(&swap::Os, None, None)
    }

    /// [`Self::rename`] of a lawyer's file, replacing it only while it holds what `check` plans
    /// (`super::swap`): another file there fails it with [`RenameFailed::other`] set. macOS takes
    /// [`Self::rename_or_in_place`] instead.
    #[cfg(not(any(target_os = "macos", all(test, target_os = "linux"))))]
    pub(crate) fn rename_checked(self, check: Check<'_>) -> Result<Renamed, RenameFailed> {
        self.rename_with(&swap::Os, None, Some(check))
    }

    /// [`Self::rename_checked`]; a lawyer's file the rename may not replace (macOS: its ACL
    /// denies `delete`) is written in place instead, once `saved` confirms the history holds
    /// what it has now, and put back by `saved` if that write fails part way (`super::in_place`).
    #[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
    pub(crate) fn rename_or_in_place(
        self,
        saved: &mut dyn SavedCopy,
        check: Check<'_>,
    ) -> Result<Renamed, RenameFailed> {
        self.rename_with(&swap::Os, Some(saved), Some(check))
    }

    /// [`Self::rename`] by `calls` (the OS's, or a simulation in tests), checked by `check` for
    /// a lawyer's file. On Windows a rename refused with an access denied is tried again after
    /// each short wait ([`again_while_denied`]) before it fails.
    #[cfg_attr(
        not(any(target_os = "macos", all(test, target_os = "linux"))),
        expect(
            clippy::needless_pass_by_value,
            reason = "saved is taken where in place runs"
        )
    )]
    pub(super) fn rename_with(
        mut self,
        calls: &dyn swap::Calls,
        saved: Option<&mut dyn SavedCopy>,
        check: Option<Check<'_>>,
    ) -> Result<Renamed, RenameFailed> {
        let dir = self.target.parent().unwrap_or(&self.target).to_owned();
        let Some(temp) = self.temp.take() else {
            return Ok(Renamed {
                dir,
                lost: self.lost,
                owner_only: false,
            });
        };
        #[cfg(test)]
        if let Err(err) = injected("rename") {
            self.temp = Some(temp);
            return Err(RenameFailed::unchanged(Error::io(
                "rename",
                &self.target,
                err,
            )));
        }
        // Unchecked: whatever is at the name now is what it replaces.
        let unplanned = || match std::fs::symlink_metadata(&self.target) {
            Err(err) if err.kind() == io::ErrorKind::NotFound => Planned::Absent,
            Ok(_) | Err(_) => Planned::Present,
        };
        let (planned, mut unchecked) = (
            check.as_ref().map_or_else(unplanned, |check| check.planned),
            Unchecked,
        );
        let contents: &mut dyn Contents = match check {
            Some(check) => check.contents,
            None => &mut unchecked,
        };
        let keep = self.keep;
        let mut once = || -> Result<Lost, Failed> {
            #[cfg(test)]
            if keep && refusing() {
                return Err(Failed::Unchanged(io::ErrorKind::PermissionDenied.into()));
            }
            if keep {
                swap::replace_checked(calls, &temp, &self.target, true, planned, contents)
            } else {
                plain_rename(&temp, &self.target)
            }
        };
        let renamed = again_while_denied(&mut once, |failed| match failed {
            Failed::Unchanged(err) => err.kind() == io::ErrorKind::PermissionDenied,
            Failed::TargetGone(_) | Failed::Other { .. } => false,
        });
        match renamed {
            Ok(lost) => {
                self.lost.add(lost);
                let unfinished = finish(&mut self);
                if let Some(err) = &unfinished {
                    self.lost.add(Lost::one(err.raw_os_error()));
                }
                Ok(Renamed {
                    dir,
                    lost: self.lost,
                    owner_only: unfinished.is_some(),
                })
            }
            Err(Failed::TargetGone(err)) => {
                // The temp file stays: it holds the new content, and the target is not as it
                // was.
                Err(RenameFailed {
                    error: Error::io("replace; the folder changed", &self.target, err),
                    changed: true,
                    refused: None,
                    torn: None,
                    other: false,
                    kept: None,
                })
            }
            Err(Failed::Other { kept }) => {
                // The temp file goes as `self` drops, but only while its name still holds the
                // staged file untouched: after an exchange the name holds what came out of the
                // target, and a file kept there is another program's, never removed.
                let kept_here = kept.as_deref() == Some(temp.as_path());
                if !kept_here
                    && self
                        .id
                        .is_some_and(|id| swap::Calls::id(calls, &temp) == Some(id))
                {
                    self.temp = Some(temp);
                }
                Err(RenameFailed {
                    error: Error::io(
                        "replace; another file is at the name",
                        &self.target,
                        io::ErrorKind::AlreadyExists.into(),
                    ),
                    changed: false,
                    refused: None,
                    torn: None,
                    other: true,
                    kept,
                })
            }
            Err(Failed::Unchanged(err)) => {
                #[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
                if let Some(saved) = saved
                    && self.keep
                    && err.kind() == io::ErrorKind::PermissionDenied
                {
                    return super::in_place::write_in_place(self, temp, dir, err, saved);
                }
                #[cfg(not(any(target_os = "macos", all(test, target_os = "linux"))))]
                let _ = saved;
                self.temp = Some(temp);
                Err(RenameFailed::unchanged(Error::io(
                    "rename",
                    &self.target,
                    err,
                )))
            }
        }
    }
}

/// `attempt`, and on Windows `attempt` again after each of the walk's short waits
/// ([`crate::checkpoint::VANISHED_WAITS`], 300 ms in all) while it fails as `denied` says. A
/// rename or delete of a matter file that Windows refuses with an access denied may be a hold
/// for a moment (an antivirus or the indexer scanning the file) that the check for a file held
/// open does not see; only one that still fails after the waits counts as the file's
/// permissions. Elsewhere tried once: a permission denied there is the file's or its folder's.
pub(crate) fn again_while_denied<T, E>(
    mut attempt: impl FnMut() -> Result<T, E>,
    denied: impl Fn(&E) -> bool,
) -> Result<T, E> {
    if cfg!(windows) {
        retried(attempt, denied)
    } else {
        attempt()
    }
}

/// [`again_while_denied`]'s waits, on every OS: tested off Windows too.
fn retried<T, E>(
    mut attempt: impl FnMut() -> Result<T, E>,
    denied: impl Fn(&E) -> bool,
) -> Result<T, E> {
    let mut outcome = attempt();
    for wait in crate::checkpoint::VANISHED_WAITS {
        match &outcome {
            Err(err) if denied(err) => {
                crate::checkpoint::pause(wait);
                outcome = attempt();
            }
            _ => break,
        }
    }
    outcome
}

/// The step after the rename of `staged`'s temp file: on macOS the old file's ACL and then its
/// mode, set on the target once it is that file ([`super::keep::After`]); until then the file is
/// its owner's alone. Its failure, if any: never a failure of the write.
fn finish(staged: &mut Staged) -> Option<io::Error> {
    #[cfg(test)]
    if let Err(err) = injected("after rename") {
        return Some(err);
    }
    #[cfg(target_os = "macos")]
    if let Some(after) = staged.after.take() {
        return after.apply(&staged.target, staged.id).err();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = staged;
    None
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;
    use std::time::Duration;

    use crate::checkpoint::pauses;

    /// A try refused as `denied` says is tried again after each of the walk's waits, and stops
    /// at the first that is not; one that is refused every time ends with the last refusal.
    #[test]
    fn a_denied_try_is_tried_again_after_each_short_wait() {
        let tries = Cell::new(0);
        let attempt = || {
            tries.set(tries.get() + 1);
            if tries.get() < 3 {
                Err("denied")
            } else {
                Ok(tries.get())
            }
        };
        assert_eq!(super::retried(attempt, |err| *err == "denied"), Ok(3));
        let (waits, waited) = pauses::take();
        assert_eq!((waits, waited), (2, Duration::from_millis(150)));

        let always = || Err::<(), _>("denied");
        assert_eq!(
            super::retried(always, |err| *err == "denied"),
            Err("denied")
        );
        assert_eq!(pauses::take().0, crate::checkpoint::VANISHED_WAITS.len());

        let other = || Err::<(), _>("other");
        assert_eq!(super::retried(other, |err| *err == "denied"), Err("other"));
        assert_eq!(pauses::take().0, 0);
    }
}
