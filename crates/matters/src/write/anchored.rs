//! A folder held open while new documents are placed in it (`documents.rs`): each step names
//! one child of a folder already opened and checked, never a path walked again, so a folder
//! swapped for a link after its check is never followed out of the matter.
//!
//! - macOS and Linux: an `O_DIRECTORY` handle. A child folder opens with `O_NOFOLLOW |
//!   O_DIRECTORY` (a link or a file there fails), a file is made with `O_CREAT | O_EXCL |
//!   O_NOFOLLOW`, and a name is given by `linkat` (fails when taken) or, on a drive with no
//!   hard links, by `renameat2(RENAME_NOREPLACE)` (macOS: `renameatx_np(RENAME_EXCL)`), which
//!   fails when taken too: never a replacing rename.
//! - Windows: a handle too (`anchored/win.rs`). A child folder or file opens by `NtCreateFile`
//!   relative to its folder's handle with `FILE_OPEN_REPARSE_POINT`, and a handle whose
//!   attributes say a reparse point is refused; a name is given by
//!   `NtSetInformationFile(FileRenameInformation)` with `RootDirectory` the destination's
//!   handle and `ReplaceIfExists` false. Compile-checked only; not run on Windows.

use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};

/// A folder opened for [`super`]'s placement of new documents.
#[derive(Debug)]
pub(crate) struct Folder {
    path: PathBuf,
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    fd: rustix::fd::OwnedFd,
    #[cfg(windows)]
    handle: std::os::windows::io::OwnedHandle,
}

#[cfg(test)]
thread_local! {
    /// Tests: this thread's placements act as on a drive with no hard links.
    pub(crate) static NO_HARD_LINKS: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Whether placements skip the hard link: in tests that set [`NO_HARD_LINKS`] (Windows never
/// links: its rename never replaces).
#[cfg(all(test, not(windows)))]
fn no_hard_links() -> bool {
    NO_HARD_LINKS.get()
}

/// Whether placements skip the hard link: never outside tests.
#[cfg(all(not(test), not(windows)))]
const fn no_hard_links() -> bool {
    false
}

/// `ERROR_NO_MORE_FILES`: the one failure that ends a Windows listing well.
const NO_MORE_FILES: u32 = 18;

/// How a listing call that failed with the Win32 code `code` ends: `ERROR_NO_MORE_FILES` is the
/// listing's end; any other code is an error, so a caller never takes part of a listing for all
/// of it.
#[cfg_attr(
    not(any(windows, test)),
    expect(dead_code, reason = "Windows' listing only")
)]
fn listing_end(code: Option<u32>) -> io::Result<()> {
    match code {
        Some(NO_MORE_FILES) => Ok(()),
        Some(code) => Err(io::Error::from_raw_os_error(
            i32::try_from(code).unwrap_or(i32::MAX),
        )),
        None => Err(io::Error::other("a listing failed with no Win32 code")),
    }
}

/// The error for a child that is a link, or no folder, where a folder was wanted.
fn not_a_folder() -> io::Error {
    io::Error::new(
        io::ErrorKind::NotADirectory,
        "a link or no folder where a folder was wanted",
    )
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
mod imp {
    use std::fs::File;
    use std::io;
    use std::path::Path;

    use rustix::fs::{AtFlags, CWD, FileType, Mode, OFlags, RenameFlags, linkat, mkdirat, openat};
    use rustix::io::Errno;

    use super::{Folder, not_a_folder};

    const BASE: OFlags = OFlags::RDONLY.union(OFlags::CLOEXEC);

    fn dir_flags() -> OFlags {
        BASE | OFlags::DIRECTORY | OFlags::NOFOLLOW
    }

    /// A link (`ELOOP`) or a file (`ENOTDIR`) where a folder was wanted.
    fn folder_error(error: Errno) -> io::Error {
        if error == Errno::LOOP || error == Errno::NOTDIR || error == Errno::MLINK {
            not_a_folder()
        } else {
            io::Error::from(error)
        }
    }

    pub(super) fn open(path: &Path) -> io::Result<Folder> {
        let fd = openat(CWD, path, BASE | OFlags::DIRECTORY, Mode::empty())?;
        Ok(Folder {
            path: path.to_path_buf(),
            fd,
        })
    }

    pub(super) fn child(folder: &Folder, name: &str, create: bool) -> io::Result<Folder> {
        if create {
            match mkdirat(&folder.fd, name, Mode::from_raw_mode(0o777)) {
                Ok(()) => {}
                Err(error) if error == Errno::EXIST => {}
                Err(error) => return Err(error.into()),
            }
        }
        let fd = openat(&folder.fd, name, dir_flags(), Mode::empty()).map_err(folder_error)?;
        Ok(Folder {
            path: folder.path.join(name),
            fd,
        })
    }

    pub(super) fn child_to_look_in(folder: &Folder, name: &str) -> io::Result<Folder> {
        child(folder, name, false)
    }

    pub(super) fn create_file(folder: &Folder, name: &str) -> io::Result<File> {
        let flags =
            OFlags::RDWR | OFlags::CLOEXEC | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW;
        let fd = openat(&folder.fd, name, flags, Mode::from_raw_mode(0o666))?;
        Ok(File::from(fd))
    }

    pub(super) fn open_file(folder: &Folder, name: &str) -> io::Result<File> {
        let flags = BASE | OFlags::NOFOLLOW | OFlags::NONBLOCK;
        Ok(File::from(openat(&folder.fd, name, flags, Mode::empty())?))
    }

    pub(super) fn place(from: &Folder, name: &str, to: &Folder, dest: &str) -> io::Result<bool> {
        let linked = if super::no_hard_links() {
            Err(Errno::PERM)
        } else {
            linkat(&from.fd, name, &to.fd, dest, AtFlags::empty())
        };
        match linked {
            Ok(()) => {
                let _gone = rustix::fs::unlinkat(&from.fd, name, AtFlags::empty());
                return Ok(true);
            }
            Err(error) if error == Errno::EXIST => return Ok(false),
            // No hard links on this drive: a rename that never replaces, below.
            Err(_) => {}
        }
        match rustix::fs::renameat_with(&from.fd, name, &to.fd, dest, RenameFlags::NOREPLACE) {
            Ok(()) => Ok(true),
            Err(error) if error == Errno::EXIST => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    pub(super) fn replace(folder: &Folder, temp: &str, name: &str) -> io::Result<()> {
        rustix::fs::renameat(&folder.fd, temp, &folder.fd, name).map_err(io::Error::from)
    }

    pub(super) fn remove_file(folder: &Folder, name: &str) -> io::Result<()> {
        rustix::fs::unlinkat(&folder.fd, name, AtFlags::empty()).map_err(io::Error::from)
    }

    pub(super) fn remove_dir(folder: &Folder, name: &str) -> io::Result<()> {
        rustix::fs::unlinkat(&folder.fd, name, AtFlags::REMOVEDIR).map_err(io::Error::from)
    }

    pub(super) fn names(folder: &Folder) -> io::Result<Vec<(String, bool)>> {
        let mut dir = rustix::fs::Dir::read_from(&folder.fd)?;
        let mut out = Vec::new();
        while let Some(entry) = dir.read() {
            let entry = entry?;
            let Ok(name) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if name == "." || name == ".." {
                continue;
            }
            let mut kind = entry.file_type();
            if kind == FileType::Unknown {
                kind = rustix::fs::statat(&folder.fd, name.as_str(), AtFlags::SYMLINK_NOFOLLOW)
                    .map_or(FileType::Unknown, |stat| {
                        FileType::from_raw_mode(stat.st_mode)
                    });
            }
            let file = kind == FileType::RegularFile;
            out.push((name, file));
        }
        Ok(out)
    }

    pub(super) fn sync(folder: &Folder) -> io::Result<()> {
        rustix::fs::fsync(&folder.fd).map_err(io::Error::from)
    }

    pub(super) fn same_as(folder: &Folder, other: &Folder) -> io::Result<bool> {
        let (a, b) = (
            rustix::fs::fstat(&folder.fd)?,
            rustix::fs::fstat(&other.fd)?,
        );
        Ok((a.st_dev, a.st_ino) == (b.st_dev, b.st_ino))
    }

    pub(super) fn has_plain_file(folder: &Folder, name: &str) -> io::Result<bool> {
        match rustix::fs::statat(&folder.fd, name, AtFlags::SYMLINK_NOFOLLOW) {
            Ok(stat) => Ok(FileType::from_raw_mode(stat.st_mode) == FileType::RegularFile),
            Err(error) if error == Errno::NOENT => Ok(false),
            Err(error) => Err(error.into()),
        }
    }
}

#[cfg(windows)]
mod win;
#[cfg(windows)]
use win as imp;

impl Folder {
    /// The folder at `path`, a link on the way followed (the matter folder, where the lawyer
    /// keeps it).
    pub(crate) fn open(path: &Path) -> io::Result<Self> {
        imp::open(path)
    }

    /// Its child folder `name` (one plain name), made first when `create` and missing. A link or
    /// a file there is [`io::ErrorKind::NotADirectory`], never followed.
    pub(crate) fn child(&self, name: &str, create: bool) -> io::Result<Self> {
        imp::child(self, name, create)
    }

    /// Its folder `name`, opened only to look in (never with the right to remove it), never
    /// through a link: a folder the lawyer may list but not delete still opens.
    pub(crate) fn child_to_look_in(&self, name: &str) -> io::Result<Self> {
        imp::child_to_look_in(self, name)
    }

    /// Where it is, for messages.
    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    /// A new file `name` in it, open for writing; fails if anything (a link included) is there.
    pub(crate) fn create_file(&self, name: &str) -> io::Result<File> {
        imp::create_file(self, name)
    }

    /// Its file `name`, open for reading, never through a link at that name.
    pub(crate) fn open_file(&self, name: &str) -> io::Result<File> {
        imp::open_file(self, name)
    }

    /// Gives its file `name` the name `dest` in `to`, never replacing anything there: `false`
    /// when `dest` is taken, and then `name` stays.
    pub(crate) fn place(&self, name: &str, to: &Self, dest: &str) -> io::Result<bool> {
        imp::place(self, name, to, dest)
    }

    /// Renames its file `temp` over its file `name`: for Clauseo's own files only.
    pub(crate) fn replace(&self, temp: &str, name: &str) -> io::Result<()> {
        imp::replace(self, temp, name)
    }

    /// Removes its file `name` (a link is removed, not followed).
    pub(crate) fn remove_file(&self, name: &str) -> io::Result<()> {
        imp::remove_file(self, name)
    }

    /// Removes its empty folder `name`.
    pub(crate) fn remove_dir(&self, name: &str) -> io::Result<()> {
        imp::remove_dir(self, name)
    }

    /// The names in it that are UTF-8, each with whether it is a regular file (never a link).
    pub(crate) fn names(&self) -> io::Result<Vec<(String, bool)>> {
        imp::names(self)
    }

    /// Makes its entries (new names, renames) reach the drive.
    pub(crate) fn sync(&self) -> io::Result<()> {
        imp::sync(self)
    }

    /// Whether `other` is this very folder (the same device or volume and file id): a folder
    /// opened again by name is still the one held.
    pub(crate) fn same_as(&self, other: &Self) -> io::Result<bool> {
        imp::same_as(self, other)
    }

    /// Whether a plain file (no link, no folder) is at `name` in it, looked at without
    /// following a link.
    pub(crate) fn has_plain_file(&self, name: &str) -> io::Result<bool> {
        imp::has_plain_file(self, name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_no_more_files_ends_a_listing_well() {
        assert!(listing_end(Some(NO_MORE_FILES)).is_ok());
        // access denied, a network drive gone: errors, never the end of the listing
        for code in [5, 59, 64] {
            assert!(listing_end(Some(code)).is_err(), "{code}");
        }
        assert!(listing_end(None).is_err());
    }
}
