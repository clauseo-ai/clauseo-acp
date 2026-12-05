//! A folder held open while new documents are placed in it (`documents.rs`): each step names
//! one child of a folder already opened and checked, never a path walked again, so a folder
//! swapped for a link after its check is never followed out of the matter.
//!
//! - macOS and Linux: an `O_DIRECTORY` handle. A child folder opens with `O_NOFOLLOW |
//!   O_DIRECTORY` (a link or a file there fails), a file is made with `O_CREAT | O_EXCL |
//!   O_NOFOLLOW`, and a name is given by `linkat` (fails when taken) or, on a drive with no
//!   hard links, by `renameat2(RENAME_NOREPLACE)` (macOS: `renameatx_np(RENAME_EXCL)`), which
//!   fails when taken too: never a replacing rename.
//! - Elsewhere (Windows): the folder's path. A child folder is checked by its own metadata (no
//!   link, no reparse point, a folder) when opened; a name is given by a hard link or by
//!   `MoveFileExW` without `MOVEFILE_REPLACE_EXISTING`. A folder swapped between that check and
//!   a later step is not caught there. Not verified on Windows.

use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};

/// A folder opened for [`super`]'s placement of new documents.
#[derive(Debug)]
pub(crate) struct Folder {
    path: PathBuf,
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    fd: rustix::fd::OwnedFd,
}

#[cfg(test)]
thread_local! {
    /// Tests: this thread's placements act as on a drive with no hard links.
    pub(crate) static NO_HARD_LINKS: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Whether placements skip the hard link: in tests that set [`NO_HARD_LINKS`].
#[cfg(test)]
fn no_hard_links() -> bool {
    NO_HARD_LINKS.get()
}

/// Whether placements skip the hard link: never outside tests.
#[cfg(not(test))]
const fn no_hard_links() -> bool {
    false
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
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
mod imp {
    use std::fs::File;
    use std::io;
    use std::path::Path;

    use super::{Folder, not_a_folder};

    /// Whether `meta` (a path's own metadata) is a folder that is no link.
    fn plain_folder(meta: &std::fs::Metadata) -> bool {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt as _;
            const REPARSE: u32 = 0x400;
            meta.is_dir() && !meta.file_type().is_symlink() && meta.file_attributes() & REPARSE == 0
        }
        #[cfg(not(windows))]
        {
            meta.is_dir() && !meta.file_type().is_symlink()
        }
    }

    pub(super) fn open(path: &Path) -> io::Result<Folder> {
        if !std::fs::metadata(path)?.is_dir() {
            return Err(not_a_folder());
        }
        Ok(Folder {
            path: path.to_path_buf(),
        })
    }

    pub(super) fn child(folder: &Folder, name: &str, create: bool) -> io::Result<Folder> {
        let path = folder.path.join(name);
        if create {
            match crate::write::create_dir(&path) {
                Ok(()) => {}
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }
        if !plain_folder(&std::fs::symlink_metadata(&path)?) {
            return Err(not_a_folder());
        }
        Ok(Folder { path })
    }

    pub(super) fn create_file(folder: &Folder, name: &str) -> io::Result<File> {
        crate::write::create_new(&folder.path.join(name))
    }

    pub(super) fn open_file(folder: &Folder, name: &str) -> io::Result<File> {
        crate::write::open_read_nofollow(&folder.path.join(name))
    }

    pub(super) fn place(from: &Folder, name: &str, to: &Folder, dest: &str) -> io::Result<bool> {
        let (from, dest) = (from.path.join(name), to.path.join(dest));
        let linked = if super::no_hard_links() {
            Err(io::ErrorKind::Unsupported.into())
        } else {
            crate::write::hard_link(&from, &dest)
        };
        match linked {
            Ok(()) => {
                let _gone = crate::write::delete_file(&from);
                return Ok(true);
            }
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => return Ok(false),
            Err(_) => {}
        }
        match super::super::move_no_replace(&from, &dest) {
            Ok(()) => Ok(true),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Ok(false),
            Err(error) => Err(error),
        }
    }

    pub(super) fn replace(folder: &Folder, temp: &str, name: &str) -> io::Result<()> {
        crate::write::rename(&folder.path.join(temp), &folder.path.join(name))
    }

    pub(super) fn remove_file(folder: &Folder, name: &str) -> io::Result<()> {
        crate::write::delete_file(&folder.path.join(name))
    }

    pub(super) fn remove_dir(folder: &Folder, name: &str) -> io::Result<()> {
        crate::write::remove_dir(&folder.path.join(name))
    }

    pub(super) fn names(folder: &Folder) -> io::Result<Vec<(String, bool)>> {
        let mut out = Vec::new();
        for entry in std::fs::read_dir(&folder.path)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else {
                continue;
            };
            let file = entry.file_type().is_ok_and(|kind| kind.is_file());
            out.push((name, file));
        }
        Ok(out)
    }

    pub(super) fn sync(folder: &Folder) -> io::Result<()> {
        crate::fsync::sync_dir(&folder.path)
    }
}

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
}
