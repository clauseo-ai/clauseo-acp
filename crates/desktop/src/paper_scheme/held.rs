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
//! - Windows (not run here): the file is opened by its path, and the path Windows resolved for the
//!   open handle (`GetFinalPathNameByHandleW`) must stand inside the folder's own; the marker is
//!   read by its path and must name the matter. A folder swapped for another between the marker
//!   read and the open is not caught there.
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
    let file = os::open(folder, &parts, matter)?;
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
    let tag = tag_of(&file)?;
    Ok(Held {
        len: metadata.len(),
        file,
        media,
        tag,
    })
}

/// The open file's tag, from its handle: see the module.
pub(crate) fn tag_of(file: &File) -> Result<String, Failed> {
    os::identity(file).map_err(|_refused| Failed::Gone)
}

#[cfg(unix)]
#[expect(
    unsafe_code,
    reason = "openat with O_NOFOLLOW, which std has no way to ask for"
)]
mod os {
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

    pub(super) fn open(folder: &Path, parts: &[&OsStr], matter: MatterId) -> Result<File, Failed> {
        let gone = |_refused: io::Error| Failed::Gone;
        let root = File::open(folder).map_err(gone)?;
        if !root.metadata().is_ok_and(|m| m.is_dir()) {
            return Err(Failed::Gone);
        }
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

    pub(super) fn identity(file: &File) -> io::Result<String> {
        let m = file.metadata()?;
        Ok(format!(
            "{:x}-{:x}-{:x}-{:x}-{:x}-{:x}-{:x}",
            m.len(),
            m.dev(),
            m.ino(),
            m.mtime(),
            m.mtime_nsec(),
            m.ctime(),
            m.ctime_nsec()
        ))
    }
}

#[cfg(windows)]
#[expect(
    unsafe_code,
    reason = "the open handle's final path and file identity, which std does not give"
)]
mod os {
    use std::ffi::OsStr;
    use std::fs::File;
    use std::io;
    use std::os::windows::ffi::OsStringExt as _;
    use std::os::windows::fs::MetadataExt as _;
    use std::os::windows::io::AsRawHandle as _;
    use std::path::{Path, PathBuf};

    use clauseo_protocol::MatterId;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, FILE_BASIC_INFO, FILE_NAME_NORMALIZED, FileBasicInfo,
        GetFileInformationByHandle, GetFileInformationByHandleEx, GetFinalPathNameByHandleW,
    };

    use super::Failed;

    /// The path Windows resolved for an open handle.
    fn final_path(file: &File) -> io::Result<PathBuf> {
        let handle = HANDLE(file.as_raw_handle());
        let mut buffer = vec![0u16; 1024];
        loop {
            // SAFETY: `handle` is open for the call's length and `buffer` is a live slice the
            // call writes at most its length into.
            let written =
                unsafe { GetFinalPathNameByHandleW(handle, &mut buffer, FILE_NAME_NORMALIZED) };
            let written = usize::try_from(written).map_err(io::Error::other)?;
            if written == 0 {
                return Err(io::Error::last_os_error());
            }
            if written < buffer.len() {
                buffer.truncate(written);
                return Ok(PathBuf::from(std::ffi::OsString::from_wide(&buffer)));
            }
            buffer.resize(written + 1, 0);
        }
    }

    pub(super) fn open(folder: &Path, parts: &[&OsStr], matter: MatterId) -> Result<File, Failed> {
        let gone = |_refused: io::Error| Failed::Gone;
        let root = File::open(folder).map_err(gone)?;
        let root = final_path(&root).map_err(gone)?;
        let marker = File::open(root.join(".clauseo").join("matter.json")).map_err(gone)?;
        if !super::names(&marker, matter) {
            return Err(Failed::Gone);
        }
        let path = parts
            .iter()
            .fold(root.clone(), |path, part| path.join(part));
        let file = File::open(&path).map_err(gone)?;
        let opened = final_path(&file).map_err(gone)?;
        if !opened.starts_with(&root) || opened == root {
            return Err(Failed::Gone);
        }
        Ok(file)
    }

    pub(super) fn identity(file: &File) -> io::Result<String> {
        let handle = HANDLE(file.as_raw_handle());
        let mut info = BY_HANDLE_FILE_INFORMATION::default();
        let mut basic = FILE_BASIC_INFO::default();
        let size =
            u32::try_from(std::mem::size_of::<FILE_BASIC_INFO>()).map_err(io::Error::other)?;
        // SAFETY: `handle` is open for the calls' length; each pointer is to a live local of the
        // type the call writes, and `size` is that type's size.
        unsafe {
            GetFileInformationByHandle(handle, &raw mut info)?;
            GetFileInformationByHandleEx(handle, FileBasicInfo, (&raw mut basic).cast(), size)?;
        }
        let m = file.metadata()?;
        Ok(format!(
            "{:x}-{:x}-{:x}{:08x}-{:x}-{:x}",
            m.file_size(),
            info.dwVolumeSerialNumber,
            info.nFileIndexHigh,
            info.nFileIndexLow,
            basic.LastWriteTime,
            basic.ChangeTime
        ))
    }
}
