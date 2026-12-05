//! Reading another app's folders and the lawyer's export without following a link: each folder
//! is opened once and each name in it is opened from that handle, never by a path walked again.
//!
//! - macOS and Linux: a folder opens with `O_NOFOLLOW | O_DIRECTORY` (a link or a file there
//!   fails), a file with `O_NOFOLLOW | O_NONBLOCK` (a link fails; a pipe never blocks), then
//!   the handle must be a regular file.
//! - Windows: a folder is checked by its own metadata (no link, no reparse point) when opened;
//!   a file opens with `FILE_FLAG_OPEN_REPARSE_POINT` and the handle must be a regular file with
//!   no reparse point. A folder swapped between its check and a later open is not caught there.
//!   Not verified on Windows.

use std::ffi::OsStr;
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};

/// What a name in a folder is, by its own metadata (a link is never a folder or a file).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Kind {
    File,
    Folder,
    Other,
}

/// A folder opened for reading.
#[derive(Debug)]
pub(crate) struct Dir {
    path: PathBuf,
    #[cfg(unix)]
    fd: rustix::fd::OwnedFd,
}

/// The error for a link, or something else, where a folder or a regular file was wanted.
fn not_plain() -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidInput,
        "a link or no plain file or folder",
    )
}

#[cfg(unix)]
mod imp {
    use std::ffi::{OsStr, OsString};
    use std::fs::File;
    use std::io;
    use std::os::unix::ffi::OsStrExt as _;
    use std::path::Path;

    use rustix::fs::{AtFlags, CWD, FileType, Mode, OFlags, openat};
    use rustix::io::Errno;

    use super::{Dir, Kind, not_plain};

    const BASE: OFlags = OFlags::RDONLY.union(OFlags::CLOEXEC);

    fn plain(error: Errno) -> io::Error {
        if error == Errno::LOOP || error == Errno::NOTDIR || error == Errno::MLINK {
            not_plain()
        } else {
            io::Error::from(error)
        }
    }

    pub(super) fn open(path: &Path, follow: bool) -> io::Result<Dir> {
        let mut flags = BASE | OFlags::DIRECTORY;
        if !follow {
            flags |= OFlags::NOFOLLOW;
        }
        let fd = openat(CWD, path, flags, Mode::empty()).map_err(plain)?;
        Ok(Dir {
            path: path.to_path_buf(),
            fd,
        })
    }

    pub(super) fn child(dir: &Dir, name: &OsStr) -> io::Result<Dir> {
        let flags = BASE | OFlags::DIRECTORY | OFlags::NOFOLLOW;
        let fd = openat(&dir.fd, name, flags, Mode::empty()).map_err(plain)?;
        Ok(Dir {
            path: dir.path.join(name),
            fd,
        })
    }

    pub(super) fn file(dir: &Dir, name: &OsStr) -> io::Result<File> {
        let flags = BASE | OFlags::NOFOLLOW | OFlags::NONBLOCK;
        let file = File::from(openat(&dir.fd, name, flags, Mode::empty()).map_err(plain)?);
        if !file.metadata()?.is_file() {
            return Err(not_plain());
        }
        Ok(file)
    }

    pub(super) fn each(dir: &Dir, each: &mut dyn FnMut(&OsStr, Kind) -> bool) -> io::Result<()> {
        let mut read = rustix::fs::Dir::read_from(&dir.fd)?;
        while let Some(entry) = read.read() {
            let entry = entry?;
            let bytes = entry.file_name().to_bytes();
            if bytes == b"." || bytes == b".." {
                continue;
            }
            let name = OsString::from(OsStr::from_bytes(bytes));
            let mut kind = entry.file_type();
            if kind == FileType::Unknown {
                kind = rustix::fs::statat(&dir.fd, name.as_os_str(), AtFlags::SYMLINK_NOFOLLOW)
                    .map_or(FileType::Unknown, |stat| {
                        FileType::from_raw_mode(stat.st_mode)
                    });
            }
            let kind = if kind == FileType::RegularFile {
                Kind::File
            } else if kind == FileType::Directory {
                Kind::Folder
            } else {
                Kind::Other
            };
            if !each(&name, kind) {
                break;
            }
        }
        Ok(())
    }
}

#[cfg(not(unix))]
mod imp {
    use std::ffi::OsStr;
    use std::fs::File;
    use std::io;
    use std::path::Path;

    use super::{Dir, Kind, not_plain};

    /// `FILE_ATTRIBUTE_REPARSE_POINT`.
    const REPARSE: u32 = 0x400;

    fn reparse(meta: &std::fs::Metadata) -> bool {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt as _;
            meta.file_attributes() & REPARSE != 0
        }
        #[cfg(not(windows))]
        {
            let _ = (meta, REPARSE);
            false
        }
    }

    fn kind_of(meta: &std::fs::Metadata) -> Kind {
        if meta.file_type().is_symlink() || reparse(meta) {
            Kind::Other
        } else if meta.is_dir() {
            Kind::Folder
        } else if meta.is_file() {
            Kind::File
        } else {
            Kind::Other
        }
    }

    pub(super) fn open(path: &Path, follow: bool) -> io::Result<Dir> {
        let meta = if follow {
            std::fs::metadata(path)?
        } else {
            std::fs::symlink_metadata(path)?
        };
        if kind_of(&meta) != Kind::Folder {
            return Err(not_plain());
        }
        Ok(Dir {
            path: path.to_path_buf(),
        })
    }

    pub(super) fn child(dir: &Dir, name: &OsStr) -> io::Result<Dir> {
        open(&dir.path.join(name), false)
    }

    #[expect(
        clippy::disallowed_methods,
        reason = "a read-only open with FILE_FLAG_OPEN_REPARSE_POINT; chat_import writes nothing"
    )]
    pub(super) fn file(dir: &Dir, name: &OsStr) -> io::Result<File> {
        #[cfg(windows)]
        use std::os::windows::fs::OpenOptionsExt as _;
        let mut options = std::fs::OpenOptions::new();
        options.read(true);
        #[cfg(windows)]
        options.custom_flags(0x0020_0000);
        let file = options.open(dir.path.join(name))?;
        if kind_of(&file.metadata()?) != Kind::File {
            return Err(not_plain());
        }
        Ok(file)
    }

    pub(super) fn each(dir: &Dir, each: &mut dyn FnMut(&OsStr, Kind) -> bool) -> io::Result<()> {
        for entry in std::fs::read_dir(&dir.path)? {
            let entry = entry?;
            let kind = entry.metadata().map_or(Kind::Other, |meta| kind_of(&meta));
            if !each(&entry.file_name(), kind) {
                break;
            }
        }
        Ok(())
    }
}

impl Dir {
    /// The folder at `path`: with `follow`, a link on the way or at its end is followed (an
    /// app's own folder, where the lawyer or the app keeps it); without, a link at its end
    /// fails.
    pub(crate) fn open(path: &Path, follow: bool) -> io::Result<Self> {
        imp::open(path, follow)
    }

    /// Its folder `name`, never through a link.
    pub(crate) fn child(&self, name: &OsStr) -> io::Result<Self> {
        imp::child(self, name)
    }

    /// The folder at `rel` below it, each part opened without following a link.
    pub(crate) fn below(&self, rel: &Path) -> io::Result<Self> {
        let mut parts = rel.components();
        let Some(first) = parts.next() else {
            return Err(not_plain());
        };
        let mut dir = self.child(plain_part(first)?)?;
        for part in parts {
            dir = dir.child(plain_part(part)?)?;
        }
        Ok(dir)
    }

    /// Its regular file `name`, open for reading, never through a link.
    pub(crate) fn file(&self, name: &OsStr) -> io::Result<File> {
        imp::file(self, name)
    }

    /// Calls `each` with every name in it and what it is, until `each` answers `false`.
    pub(crate) fn each(&self, each: &mut dyn FnMut(&OsStr, Kind) -> bool) -> io::Result<()> {
        imp::each(self, each)
    }

    /// Where it is.
    pub(crate) fn path(&self) -> &Path {
        &self.path
    }
}

/// One normal part of a relative path; anything else (`..`, a root) is refused.
fn plain_part(part: std::path::Component<'_>) -> io::Result<&OsStr> {
    match part {
        std::path::Component::Normal(name) => Ok(name),
        _ => Err(not_plain()),
    }
}

/// The regular file at `rel` below `root`, every folder on the way and the file itself opened
/// without following a link.
pub(crate) fn file_below(root: &Dir, rel: &Path) -> io::Result<File> {
    let name = rel.file_name().ok_or_else(not_plain)?;
    match rel.parent().filter(|p| !p.as_os_str().is_empty()) {
        Some(parent) => root.below(parent)?.file(name),
        None => root.file(name),
    }
}

/// The regular file at `path`, never through a link at its last part (its folder is where the
/// lawyer picked it).
pub(crate) fn file_at(path: &Path) -> io::Result<File> {
    let name = path.file_name().ok_or_else(not_plain)?;
    let parent = path.parent().ok_or_else(not_plain)?;
    Dir::open(parent, true)?.file(name)
}
