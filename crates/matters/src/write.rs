//! The std calls that change files, as thin wrappers: the one place in `matters` (outside its
//! tests and bench) that may call them. The workspace `clippy.toml` bans each of them everywhere
//! else, and the expect below covers only this file. [`replace`] is the one way a file in the
//! matter folder changes: a temp file beside it, synced, then renamed over it.

#![expect(
    clippy::disallowed_methods,
    reason = "matters writes files here alone; clippy.toml bans std's writes elsewhere"
)]

use std::fs::{File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};

use crate::Error;
use crate::fsync;

/// `fs::create_dir`.
pub(crate) fn create_dir(path: &Path) -> io::Result<()> {
    std::fs::create_dir(path)
}

/// `fs::create_dir_all`.
pub(crate) fn create_dir_all(path: &Path) -> io::Result<()> {
    std::fs::create_dir_all(path)
}

/// `fs::remove_file`. In tests a file can come back after it, as after any [`removing`].
pub(crate) fn remove_file(path: &Path) -> io::Result<()> {
    removing(path, delete_file)
}

/// `fs::hard_link`, a second name for `original` at `link`; fails if `link` exists, which makes
/// it the bring-in's no-clobber move of a staged file (`bring_in/copy.rs`). Tests use it too.
pub(crate) fn hard_link(original: &Path, link: &Path) -> io::Result<()> {
    std::fs::hard_link(original, link)
}

/// Tests: a socket file at `path`, a special file on every Unix, its listener closed again. It is
/// bound at a short name in the temp folder and renamed into place, as a socket's path has a
/// short limit (104 bytes on macOS); `path` must be on the temp folder's drive.
#[cfg(all(test, any(target_os = "linux", target_os = "macos")))]
pub(crate) fn socket_file(path: &Path) -> io::Result<()> {
    let short = std::env::temp_dir().join(format!("cs-{}", std::process::id()));
    match remove_file(&short) {
        Err(err) if err.kind() != io::ErrorKind::NotFound => return Err(err),
        Ok(()) | Err(_) => {}
    }
    drop(std::os::unix::net::UnixListener::bind(&short)?);
    rename(&short, path)
}

/// Takes the file at `path` out of the folder with `remove`: a move to a trash
/// ([`crate::Trash`]), or [`delete_file`]. In tests a file can come back after it
/// (`no_download::resurrect` in unit tests, `test_support::bring_back_after_delete` with the
/// `test-support` feature), whichever way it went.
pub(crate) fn removing<T>(
    path: &Path,
    remove: impl FnOnce(&Path) -> io::Result<T>,
) -> io::Result<T> {
    #[cfg(test)]
    let back = crate::no_download::resurrect::removing(path);
    #[cfg(feature = "test-support")]
    let bytes = crate::test_support::before_delete(path);
    let removed = remove(path);
    #[cfg(test)]
    if let (Ok(_), Some(back)) = (&removed, back) {
        crate::no_download::resurrect::removed(path, back);
    }
    #[cfg(feature = "test-support")]
    if let (Ok(_), Some(bytes)) = (&removed, bytes) {
        crate::test_support::after_delete(path, &bytes);
    }
    removed
}

/// `fs::remove_file`, without the test hooks: what [`removing`] calls.
pub(crate) fn delete_file(path: &Path) -> io::Result<()> {
    std::fs::remove_file(path)
}

/// `fs::remove_dir` (an empty folder only).
pub(crate) fn remove_dir(path: &Path) -> io::Result<()> {
    std::fs::remove_dir(path)
}

/// `fs::remove_dir_all`.
pub(crate) fn remove_dir_all(path: &Path) -> io::Result<()> {
    std::fs::remove_dir_all(path)
}

/// `fs::rename`.
pub(crate) fn rename(from: &Path, to: &Path) -> io::Result<()> {
    std::fs::rename(from, to)
}

/// A new file opened for writing; fails if `path` exists.
pub(crate) fn create_new(path: &Path) -> io::Result<File> {
    OpenOptions::new().write(true).create_new(true).open(path)
}

/// A new temp file opened for reading and writing (Windows reads its file id through the
/// handle); fails if `path` exists.
fn create_temp(path: &Path) -> io::Result<File> {
    OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(path)
}

/// Opens an existing file for `fsync::sync_file`: read-only on Unix (loose objects are
/// read-only there), with write access on Windows, where `FlushFileBuffers` needs it.
pub(crate) fn open_to_sync(path: &Path) -> io::Result<File> {
    #[cfg(windows)]
    {
        OpenOptions::new().write(true).open(path)
    }
    #[cfg(not(windows))]
    {
        File::open(path)
    }
}

/// Opens `path` for reading without following a symlink at its last component (`O_NOFOLLOW`)
/// on macOS and on Linux x86-64 and aarch64; elsewhere a plain open. Callers compare the open
/// file with the path's `symlink_metadata` where the flag is missing.
pub(crate) fn open_read_nofollow(path: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(any(
        target_os = "macos",
        all(
            target_os = "linux",
            any(target_arch = "x86_64", target_arch = "aarch64")
        )
    ))]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(O_NOFOLLOW);
    }
    options.open(path)
}

/// `O_NOFOLLOW`: from nix on macOS; on Linux the values of the libc crate (0.2.191) for the
/// two architectures, since std has no constant for it.
#[cfg(target_os = "macos")]
const O_NOFOLLOW: i32 = nix::fcntl::OFlag::O_NOFOLLOW.bits();
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const O_NOFOLLOW: i32 = 0x2_0000;
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const O_NOFOLLOW: i32 = 0x8000;

/// `O_NONBLOCK`, where [`O_NOFOLLOW`] is known: from nix on macOS; on Linux x86-64 and aarch64
/// the libc crate's (0.2.191) value, the same on both.
#[cfg(target_os = "macos")]
const O_NONBLOCK: i32 = nix::fcntl::OFlag::O_NONBLOCK.bits();
#[cfg(all(
    target_os = "linux",
    any(target_arch = "x86_64", target_arch = "aarch64")
))]
const O_NONBLOCK: i32 = 0x800;

/// Opens the file `path` for a bring-in's copy (`bring_in/copy.rs`) and gives the handle's file
/// identity and whether it is a regular file (on Windows: no folder and no reparse point). It
/// never follows a link at the last part of the path (`O_NOFOLLOW` where
/// [`open_read_nofollow`] has it; Windows: `FILE_FLAG_OPEN_REPARSE_POINT`), and never waits on
/// a FIFO swapped in (`O_NONBLOCK`, which reads of a regular file ignore). A link on the way to
/// it is followed: the caller compares the identity with the one its walk found.
pub(crate) fn open_to_copy(path: &Path) -> io::Result<(File, FileId, bool)> {
    #[cfg(unix)]
    let file = {
        let mut options = OpenOptions::new();
        options.read(true);
        #[cfg(any(
            target_os = "macos",
            all(
                target_os = "linux",
                any(target_arch = "x86_64", target_arch = "aarch64")
            )
        ))]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.custom_flags(O_NOFOLLOW | O_NONBLOCK);
        }
        options.open(path)?
    };
    #[cfg(windows)]
    let file = windows::open_no_follow(path, windows::READ_ACCESS)?;
    let found = temps::identity(&file)?;
    Ok((file, found.id, found.regular))
}

/// The identity of the regular file at `path`, whose `symlink_metadata` (or folder listing's
/// metadata) is `meta`: its device and inode. Anything else is an error.
#[cfg(unix)]
pub(crate) fn file_id(_path: &Path, meta: &std::fs::Metadata) -> io::Result<FileId> {
    use std::os::unix::fs::MetadataExt as _;
    if !meta.is_file() {
        return Err(io::Error::other("not a regular file"));
    }
    Ok(FileId {
        volume: meta.dev(),
        index: meta.ino(),
    })
}

/// The identity of the regular file at `path`: its volume serial and file index, through a
/// handle opened without following a reparse point (std's metadata has no stable file index).
/// Anything else (a folder, a reparse point) is an error.
#[cfg(windows)]
pub(crate) fn file_id(path: &Path, _meta: &std::fs::Metadata) -> io::Result<FileId> {
    let file = windows::open_no_follow(path, windows::READ_ATTRIBUTES)?;
    let found = temps::identity(&file)?;
    if !found.regular {
        return Err(io::Error::other("not a regular file"));
    }
    Ok(found.id)
}

/// Windows: opens an existing file for reading with no sharing, which fails with a sharing
/// violation while another program has it open.
#[cfg(windows)]
pub(crate) fn open_exclusive(path: &Path) -> io::Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    OpenOptions::new().read(true).share_mode(0).open(path)
}

/// Windows, tests only: opens `path` as Word holds a document it has open, for reading and
/// writing, sharing reads only (`FILE_SHARE_READ`): no one may delete it or rename over it
/// until the handle drops.
#[cfg(all(test, windows))]
pub(crate) fn open_as_word(path: &Path) -> io::Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    /// `FILE_SHARE_READ`.
    const SHARE_READ: u32 = 0x1;
    OpenOptions::new()
        .read(true)
        .write(true)
        .share_mode(SHARE_READ)
        .open(path)
}

/// `FILE_ATTRIBUTE_HIDDEN`.
#[cfg(any(windows, test))]
const HIDDEN: u32 = 0x2;

/// The attributes that hide a file or folder whose attributes are `current`, keeping every
/// other one: `None` when it is hidden already. Git for Windows' rule for `.git`
/// (`set_hidden_flag` in its `compat/mingw.c`). Plain arithmetic, so tested on every OS.
#[cfg(any(windows, test))]
pub(crate) const fn hidden_attributes(current: u32) -> Option<u32> {
    if current & HIDDEN == 0 {
        Some(current | HIDDEN)
    } else {
        None
    }
}

/// Windows: sets `FILE_ATTRIBUTE_HIDDEN` on the folder `dir`, keeping the attributes it has,
/// unless it is hidden already or is not a plain folder. "Plain" is std's `is_dir` on the
/// link's own metadata: a symlink or junction (a name-surrogate reparse point) is left alone; a
/// folder with any other reparse point, such as a `OneDrive` placeholder, is hidden like any other.
/// A failure is logged, not returned: hiding is cosmetic. The first failure in a process is a
/// warning and later ones are debug, so a share that refuses the attribute does not warn on every
/// open. Elsewhere nothing; the leading dot of `.clauseo` hides it on macOS and Linux.
pub(crate) fn hide_dir(dir: &Path) {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt as _;
        let result = std::fs::symlink_metadata(dir).and_then(|metadata| {
            if !metadata.is_dir() {
                tracing::debug!(path = %dir.display(), "not a plain folder; not hidden");
                return Ok(());
            }
            match hidden_attributes(metadata.file_attributes()) {
                Some(attributes) => windows::set_attributes(dir, attributes),
                None => Ok(()),
            }
        });
        if let Err(err) = result {
            if HIDE_WARNED.swap(true, std::sync::atomic::Ordering::Relaxed) {
                tracing::debug!(path = %dir.display(), error = %err, "folder not hidden");
            } else {
                tracing::warn!(error = %err, "folder not hidden");
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
    }
}

/// Whether [`hide_dir`] has warned once in this process.
#[cfg(windows)]
static HIDE_WARNED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(windows)]
mod windows;
#[cfg(windows)]
use windows::move_no_replace;

/// No `MoveFileExW` here: a drive with no hard links refuses the new name.
#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn move_no_replace(_from: &Path, _to: &Path) -> io::Result<()> {
    Err(io::ErrorKind::Unsupported.into())
}

pub(crate) mod anchored;
#[cfg(all(windows, test))]
pub(crate) use windows::{junction, set_foreign_reparse_tag};

#[cfg(unix)]
mod keep;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(all(test, target_os = "macos"))]
pub(crate) use macos::{acl_text, clear_acl, deny_everyone_delete};

#[cfg(any(windows, test))]
mod replace_keeping;

mod temps;

#[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
mod in_place;

pub(crate) use temps::{FileId, sweep_temps, temps_in};

/// Sets the modification time of the file `path`.
#[cfg(test)]
pub(crate) fn set_mtime(path: &Path, mtime: std::time::SystemTime) -> io::Result<()> {
    let file = OpenOptions::new().write(true).open(path)?;
    file.set_times(std::fs::FileTimes::new().set_modified(mtime))
}

/// Sets the modification time of `file`, open for writing: a brought-in copy keeps its
/// original's, as a Finder or Explorer copy does.
pub(crate) fn set_file_modified(file: &File, mtime: std::time::SystemTime) -> io::Result<()> {
    file.set_modified(mtime)
}

/// `fs::set_permissions`.
#[cfg(test)]
pub(crate) fn set_permissions(path: &Path, permissions: std::fs::Permissions) -> io::Result<()> {
    std::fs::set_permissions(path, permissions)
}

/// Appends `bytes` to the file `path` in place.
#[cfg(test)]
pub(crate) fn append(path: &Path, bytes: &[u8]) -> io::Result<()> {
    use std::io::Write as _;
    OpenOptions::new().append(true).open(path)?.write_all(bytes)
}

/// Writes `bytes` over the start of the file `path` in place, keeping the same file.
#[cfg(test)]
pub(crate) fn overwrite(path: &Path, bytes: &[u8]) -> io::Result<()> {
    use std::io::Write as _;
    OpenOptions::new().write(true).open(path)?.write_all(bytes)
}

/// The most temp names [`replace`] tries in one folder before giving up.
const TEMP_TRIES: u32 = 1000;

/// Replaces (or creates) `target`, one of Clauseo's own files, with what `fill` writes: staged
/// as [`stage`] does but with the defaults' permissions and nothing kept of the old file, then
/// [`Staged::commit`].
pub(crate) fn replace(
    target: &Path,
    fill: &mut dyn FnMut(&mut File) -> Result<(), Error>,
) -> Result<(), Error> {
    stage_as(target, false, fill)?.commit()
}

/// A temp file beside its target, written and synced, waiting to be renamed over it. Dropped
/// without [`Staged::commit`], it removes the temp file.
#[derive(Debug)]
pub(crate) struct Staged {
    temp: Option<PathBuf>,
    /// The temp file's identity, from the handle that made it: the one file its removal may
    /// unlock ([`temps::remove_staged`]), and the one the step after the rename finds.
    id: Option<temps::FileId>,
    target: PathBuf,
    /// Whether the target keeps its metadata: a lawyer's file, staged by [`stage`].
    keep: bool,
    /// The things of the target's metadata the temp file could not take ([`keep::copy`]).
    lost: Lost,
    /// macOS: what is set once the temp file is the target: the ACL, then the mode.
    #[cfg(target_os = "macos")]
    after: Option<keep::After>,
}

/// How many things of a replaced file's metadata (its permissions, an extended attribute, its
/// ACL; on Windows all of them, when `ReplaceFileW` failed) a rewrite did not keep, and the OS
/// error code (errno, or the Win32 code) of the last one. Never a failure of the write.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Lost {
    pub(crate) count: u32,
    pub(crate) code: Option<i32>,
}

impl Lost {
    /// One thing lost, with the error's code.
    pub(crate) const fn one(code: Option<i32>) -> Self {
        Self { count: 1, code }
    }

    /// Adds `other` to these; its code, if any, wins.
    pub(crate) fn add(&mut self, other: Self) {
        self.count += other.count;
        if other.code.is_some() {
            self.code = other.code;
        }
    }
}

mod rename;

#[cfg(any(target_os = "macos", all(test, target_os = "linux")))]
pub(crate) use rename::SavedCopy;
pub(crate) use rename::again_while_denied;

/// Writes what `fill` writes to a new temp file in `target`'s folder, named `.clauseo-<n>.tmp`
/// (excluded from every checkpoint), and syncs it. Never touches `target` itself; the temp file
/// is removed if anything fails. A rewrite of a lawyer's file: the temp file takes the target's
/// permissions and extended attributes (Unix, [`keep::copy`]; macOS: an owner-only mode, and the
/// ACL and the mode once it is the target, [`finish`]), and the rename keeps the rest (Windows,
/// `ReplaceFileW`). A missing target leaves the defaults. Nothing stays open once it returns.
pub(crate) fn stage(
    target: &Path,
    fill: &mut dyn FnMut(&mut File) -> Result<(), Error>,
) -> Result<Staged, Error> {
    stage_as(target, true, fill)
}

/// [`stage`], keeping the target's metadata when `keep`.
fn stage_as(
    target: &Path,
    keep: bool,
    fill: &mut dyn FnMut(&mut File) -> Result<(), Error>,
) -> Result<Staged, Error> {
    let dir = target
        .parent()
        .ok_or_else(|| Error::io("replace", target, io::ErrorKind::InvalidInput.into()))?;
    let (temp, mut file, id) = temps::new_temp(dir)?;
    let staged = Staged {
        temp: Some(temp),
        id,
        target: target.to_owned(),
        keep,
        lost: Lost::default(),
        #[cfg(target_os = "macos")]
        after: None,
    };
    fill(&mut file)?;
    // Before the sync, which then covers the metadata too.
    #[cfg(unix)]
    let staged = {
        let mut staged = staged;
        if keep {
            let copied = keep::copy(target, &file);
            staged.lost = copied.lost;
            #[cfg(target_os = "macos")]
            {
                staged.after = copied.after;
            }
        }
        staged
    };
    #[cfg(test)]
    injected("keep").map_err(|err| Error::io("write", target, err))?;
    fsync::sync_file(&file).map_err(|err| Error::io("sync", target, err))?;
    #[cfg(test)]
    injected("sync").map_err(|err| Error::io("sync", target, err))?;
    Ok(staged)
}

/// `ReplaceFileW`'s shape: `(replaced, replacement, backup)`.
type ReplaceFn = dyn Fn(&Path, &Path, &Path) -> io::Result<()>;

#[cfg(any(windows, test))]
use replace_keeping::Failed;

/// Elsewhere a failed rename is the one failure: the target is as it was.
#[cfg(not(any(windows, test)))]
#[derive(Debug)]
struct Failed(io::Error);

#[cfg(not(any(windows, test)))]
impl Failed {
    fn into_error(self) -> io::Error {
        self.0
    }
}

/// The plain rename of `temp` over `target`; a failure leaves the target as it was.
fn plain_rename(temp: &Path, target: &Path) -> Result<Lost, Failed> {
    #[cfg(any(windows, test))]
    let failed = Failed::Unchanged;
    #[cfg(not(any(windows, test)))]
    let failed = Failed;
    rename(temp, target)
        .map(|()| Lost::default())
        .map_err(failed)
}

#[cfg(test)]
mod seams;
#[cfg(all(test, any(target_os = "macos", target_os = "linux")))]
pub(crate) use seams::after_open;
#[cfg(test)]
pub(crate) use seams::fail_at;
#[cfg(test)]
use seams::{injected, refusing};

impl Drop for Staged {
    fn drop(&mut self) {
        if let Some(temp) = self.temp.take()
            && let Err(err) = temps::remove_staged(&temp, self.id)
        {
            tracing::warn!(error = %err, "temp file left behind");
        }
    }
}

#[cfg(test)]
mod keep_tests;
#[cfg(test)]
mod leftover_tests;
#[cfg(test)]
mod tests;
