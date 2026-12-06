//! A paper opened once and checked on what was opened, never by a path name resolved before:
//! the matter's marker and the file are both read through the matter's folder as it was opened,
//! so a symlink or a folder swapped in between a check and an open cannot hand the webview bytes
//! from outside the matter.
//!
//! - Unix: the folder is opened, then `.clauseo/matter.json` and each part of the file's path are
//!   opened relative to it with `O_NOFOLLOW` (a symlink anywhere below the folder is refused),
//!   and `..` or any other part that is not a plain name is refused before anything opens. A
//!   marker that cannot be read, or names another matter, is a refusal: the opener's check
//!   (`clauseo_host::check_matter_folder`) lets a marker it cannot read through, which is the
//!   opener's choice and not this scheme's.
//! - Windows (`held/windows.rs`, run by Windows CI only): the same, by handle: the folder opened
//!   with `FILE_FLAG_BACKUP_SEMANTICS`, then the marker and each part opened relative to the
//!   handle above it (`NtCreateFile`), a junction or symbolic link anywhere below refused, a cloud
//!   placeholder opened through its filter and held to the same file.
//!
//! The tag is the open file's identity, read from the open handle before and after the bytes:
//! on Unix its device, inode, length, and modification and change times in nanoseconds (the
//! change time no program can set, so a rewrite in place with the same length and an old
//! modification time still changes it, and a replacement is another inode); on Windows its
//! volume, file index, length and its write and change times.

use std::fs::File;
use std::io::Read as _;
use std::path::{Component, Path};

use clauseo_protocol::MatterId;

use super::read::{Failed, PREVIEW_TYPES};

/// The most of a marker read: a `matter.json` is a few dozen bytes.
const MARKER_MAX: u64 = 64 * 1024;

/// The open paper: its handle, its media type, and its tag as read from the handle.
#[derive(Debug)]
pub(crate) struct Held {
    pub(crate) file: File,
    pub(crate) media: &'static str,
    pub(crate) tag: String,
    pub(crate) len: u64,
}

/// The media type a file named `name` is served as, or [`Failed::NotPreviewed`].
fn media_of(name: &Path) -> Result<&'static str, Failed> {
    let kind = name
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    PREVIEW_TYPES
        .iter()
        .find(|(known, _)| *known == kind)
        .map(|(_, media)| *media)
        .ok_or(Failed::NotPreviewed)
}

/// The path of `path` below `folder`, each part a plain name; anything else is [`Failed::Gone`].
fn below<'a>(folder: &Path, path: &'a Path) -> Result<Vec<&'a std::ffi::OsStr>, Failed> {
    let relative = path.strip_prefix(folder).map_err(|_outside| Failed::Gone)?;
    let mut parts = Vec::new();
    for part in relative.components() {
        match part {
            Component::Normal(name) => parts.push(name),
            Component::CurDir
            | Component::ParentDir
            | Component::RootDir
            | Component::Prefix(_) => return Err(Failed::Gone),
        }
    }
    if parts.is_empty() {
        return Err(Failed::Gone);
    }
    Ok(parts)
}

/// Whether the marker's bytes, read from `reader`, name `matter`.
fn names(reader: impl std::io::Read, matter: MatterId) -> bool {
    let mut bytes = Vec::new();
    reader.take(MARKER_MAX).read_to_end(&mut bytes).is_ok()
        && clauseo_host::marker_names(&bytes) == Some(matter)
}

/// Opens `path`, a file of matter `matter` inside `folder`, as this module says.
pub(crate) fn open(folder: &Path, path: &Path, matter: MatterId) -> Result<Held, Failed> {
    let parts = below(folder, path)?;
    let last = parts.last().copied().ok_or(Failed::Gone)?;
    let media = media_of(Path::new(last))?;
    let file = os::below(os::root(folder)?, &parts, matter)?;
    let metadata = file.metadata().map_err(|_refused| Failed::Gone)?;
    if !metadata.is_file() {
        return Err(Failed::Gone);
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        use std::os::unix::fs::PermissionsExt as _;
        // as `open::check_document`: a file marked as a program is not a document here
        if metadata.permissions().mode() & 0o111 != 0 {
            return Err(Failed::Gone);
        }
    }
    // the length served and the tag's from one look at the handle: a file that grows between two
    // looks is never served at one length under the other's tag
    let (len, tag) = look(&file)?;
    Ok(Held {
        len,
        file,
        media,
        tag,
    })
}

/// The open file's length and tag, from one look at its handle: see the module.
pub(crate) fn look(file: &File) -> Result<(u64, String), Failed> {
    os::identity(file).map_err(|_refused| Failed::Gone)
}

/// The open file's tag, from its handle: see the module.
pub(crate) fn tag_of(file: &File) -> Result<String, Failed> {
    look(file).map(|(_, tag)| tag)
}

#[cfg(unix)]
#[expect(
    unsafe_code,
    reason = "openat with O_NOFOLLOW, which std has no way to ask for"
)]
pub(crate) mod os {
    use std::ffi::{CString, OsStr};
    use std::fs::File;
    use std::io;
    use std::os::fd::{AsRawFd as _, FromRawFd as _};
    use std::os::unix::ffi::OsStrExt as _;
    use std::os::unix::fs::MetadataExt as _;
    use std::path::Path;

    use clauseo_protocol::MatterId;

    use super::Failed;

    const DIRECTORY: libc::c_int =
        libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC;
    const PLAIN: libc::c_int =
        libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_NONBLOCK | libc::O_CLOEXEC;

    /// `name` opened relative to `dir` with `flags`; a symlink is refused (`ELOOP`).
    fn at(dir: &File, name: &OsStr, flags: libc::c_int) -> io::Result<File> {
        let name = CString::new(name.as_bytes()).map_err(io::Error::other)?;
        // SAFETY: `dir` is an open directory for the call's length, `name` a NUL-terminated
        // string that lives across it; `openat` reads both and returns a new descriptor or -1.
        let fd = unsafe { libc::openat(dir.as_raw_fd(), name.as_ptr(), flags) };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: `fd` was just returned by `openat`, is open and owned by nothing else.
        Ok(unsafe { File::from_raw_fd(fd) })
    }

    /// The matter's folder, opened once.
    pub(crate) type Root = File;

    /// The matter's folder by its path, as the host located it: a folder.
    pub(crate) fn root(folder: &Path) -> Result<Root, Failed> {
        let root = File::open(folder).map_err(|_refused| Failed::Gone)?;
        if !root.metadata().is_ok_and(|m| m.is_dir()) {
            return Err(Failed::Gone);
        }
        Ok(root)
    }

    /// The marker checked and the paper opened below `root`, by name relative to each folder's
    /// descriptor, never by a path.
    pub(crate) fn below(root: Root, parts: &[&OsStr], matter: MatterId) -> Result<File, Failed> {
        let gone = |_refused: io::Error| Failed::Gone;
        let clauseo = at(&root, OsStr::new(".clauseo"), DIRECTORY).map_err(gone)?;
        let marker = at(&clauseo, OsStr::new("matter.json"), PLAIN).map_err(gone)?;
        if !marker.metadata().is_ok_and(|m| m.is_file()) || !super::names(&marker, matter) {
            return Err(Failed::Gone);
        }
        let (last, dirs) = parts.split_last().ok_or(Failed::Gone)?;
        let mut dir = root;
        for part in dirs {
            dir = at(&dir, part, DIRECTORY).map_err(gone)?;
        }
        at(&dir, last, PLAIN).map_err(gone)
    }

    /// The file's length and its tag, from one `fstat`.
    pub(super) fn identity(file: &File) -> io::Result<(u64, String)> {
        let m = file.metadata()?;
        let tag = format!(
            "{:x}-{:x}-{:x}-{:x}-{:x}-{:x}-{:x}",
            m.len(),
            m.dev(),
            m.ino(),
            m.mtime(),
            m.mtime_nsec(),
            m.ctime(),
            m.ctime_nsec()
        );
        Ok((m.len(), tag))
    }
}

#[cfg(windows)]
#[expect(
    unsafe_code,
    reason = "NtCreateFile relative to a folder's handle, and the open handle's identity and \
              reparse tag, which std does not give"
)]
#[path = "held/windows.rs"]
pub(crate) mod os;
