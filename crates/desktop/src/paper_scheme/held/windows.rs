//! Windows: the matter's folder opened as a handle (`FILE_FLAG_BACKUP_SEMANTICS`, which Windows
//! needs to open a folder at all), then `.clauseo`, `matter.json` and each part of the paper's
//! path opened relative to the handle above it (`NtCreateFile` with `RootDirectory`), never by a
//! path, so a folder renamed or swapped above the matter after it was opened changes nothing.
//! Each part is opened first as itself (`FILE_OPEN_REPARSE_POINT`): a junction or a symbolic link
//! (a name surrogate) is refused; any other reparse point (`OneDrive`'s or `iCloud`'s placeholder
//! of a file kept online) is opened again through its filter, and must be the same file (volume and
//! file index) as the one looked at. The file's identity is read from the open handle. The
//! download mover's write module does the same (`clauseo-mcp`'s `write/windows.rs`).

use std::ffi::OsStr;
use std::fs::File;
use std::io;
use std::os::windows::ffi::OsStrExt as _;
use std::os::windows::io::{AsRawHandle as _, FromRawHandle as _, OwnedHandle};
use std::path::Path;

use clauseo_protocol::MatterId;
use windows::Wdk::Foundation::OBJECT_ATTRIBUTES;
use windows::Wdk::Storage::FileSystem::{
    FILE_DIRECTORY_FILE, FILE_NON_DIRECTORY_FILE, FILE_OPEN, FILE_OPEN_REPARSE_POINT,
    FILE_SYNCHRONOUS_IO_NONALERT, NTCREATEFILE_CREATE_OPTIONS, NtCreateFile,
};
use windows::Win32::Foundation::{HANDLE, OBJ_CASE_INSENSITIVE, UNICODE_STRING};
use windows::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, CreateFileW, FILE_ACCESS_RIGHTS, FILE_ATTRIBUTE_NORMAL,
    FILE_ATTRIBUTE_TAG_INFO, FILE_BASIC_INFO, FILE_FLAG_BACKUP_SEMANTICS, FILE_GENERIC_READ,
    FILE_LIST_DIRECTORY, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_MODE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, FILE_TRAVERSE, FileAttributeTagInfo, FileBasicInfo,
    GetFileInformationByHandle, GetFileInformationByHandleEx, OPEN_EXISTING, SYNCHRONIZE,
};
use windows::Win32::System::IO::IO_STATUS_BLOCK;
use windows::core::{PCWSTR, PWSTR};

use super::Failed;

/// Every sharing mode: a preview never stops Word, a sync client or the lawyer.
const SHARE_ALL: FILE_SHARE_MODE =
    FILE_SHARE_MODE(FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0 | FILE_SHARE_DELETE.0);
/// `FILE_ATTRIBUTE_REPARSE_POINT`.
const REPARSE_POINT: u32 = 0x400;
/// `FILE_ATTRIBUTE_DIRECTORY`.
const DIRECTORY: u32 = 0x10;
/// The bit `IsReparseTagNameSurrogate` tests: the reparse point names another file (a junction,
/// a symbolic link, a mount point).
const NAME_SURROGATE_BIT: u32 = 0x2000_0000;

/// What a part is opened as: a folder on the way down, or the file read at the end.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Folder,
    File,
}

/// A struct's size as the `u32` Win32 takes (every one here is a few dozen bytes).
fn size_u32(size: usize) -> u32 {
    u32::try_from(size).unwrap_or(u32::MAX)
}

/// `name` in the folder `root` holds, opened relative to its handle: with `own`, the name itself
/// even where it is a reparse point (`FILE_OPEN_REPARSE_POINT`); without, through its filter.
fn nt_open(root: &OwnedHandle, name: &OsStr, kind: Kind, own: bool) -> io::Result<OwnedHandle> {
    let access: FILE_ACCESS_RIGHTS = match kind {
        Kind::Folder => FILE_TRAVERSE | FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES,
        Kind::File => FILE_GENERIC_READ | FILE_READ_ATTRIBUTES,
    };
    let mut options = FILE_SYNCHRONOUS_IO_NONALERT.0
        | match kind {
            Kind::Folder => FILE_DIRECTORY_FILE.0,
            Kind::File => FILE_NON_DIRECTORY_FILE.0,
        };
    if own {
        options |= FILE_OPEN_REPARSE_POINT.0;
    }
    let mut wide: Vec<u16> = name.encode_wide().collect();
    let bytes = u16::try_from(wide.len() * size_of::<u16>()).map_err(io::Error::other)?;
    let unicode = UNICODE_STRING {
        Length: bytes,
        MaximumLength: bytes,
        Buffer: PWSTR(wide.as_mut_ptr()),
    };
    let attributes = OBJECT_ATTRIBUTES {
        Length: size_u32(size_of::<OBJECT_ATTRIBUTES>()),
        RootDirectory: HANDLE(root.as_raw_handle()),
        ObjectName: &raw const unicode,
        Attributes: OBJ_CASE_INSENSITIVE,
        ..OBJECT_ATTRIBUTES::default()
    };
    let mut opened = HANDLE::default();
    let mut status_block = IO_STATUS_BLOCK::default();
    // SAFETY: every pointer is to a live local that outlives the call (`unicode` points into
    // `wide`); `root` is open for the call. On success the call gives `opened`, a handle this
    // function then owns.
    let status = unsafe {
        NtCreateFile(
            &raw mut opened,
            access | SYNCHRONIZE,
            &raw const attributes,
            &raw mut status_block,
            None,
            FILE_ATTRIBUTE_NORMAL,
            SHARE_ALL,
            FILE_OPEN,
            NTCREATEFILE_CREATE_OPTIONS(options),
            None,
            0,
        )
    };
    if status.is_err() {
        return Err(io::Error::other(format!("NtCreateFile: {status:?}")));
    }
    // SAFETY: the call succeeded, so `opened` is a new handle nothing else owns.
    Ok(unsafe { OwnedHandle::from_raw_handle(opened.0) })
}

/// The open handle's volume and file index: which file it is, whatever its name.
fn file_id(handle: &OwnedHandle) -> io::Result<(u32, u64)> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: `handle` is open for the call; `info` is a live local of the type it writes.
    unsafe { GetFileInformationByHandle(HANDLE(handle.as_raw_handle()), &raw mut info)? };
    Ok((
        info.dwVolumeSerialNumber,
        (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow),
    ))
}

/// The open handle's attributes and reparse tag.
fn tag_info(handle: &OwnedHandle) -> io::Result<FILE_ATTRIBUTE_TAG_INFO> {
    let mut info = FILE_ATTRIBUTE_TAG_INFO::default();
    // SAFETY: `handle` is open for the call; `info` is a live local of the type the class writes,
    // and its size is the one passed.
    unsafe {
        GetFileInformationByHandleEx(
            HANDLE(handle.as_raw_handle()),
            FileAttributeTagInfo,
            (&raw mut info).cast(),
            size_u32(size_of::<FILE_ATTRIBUTE_TAG_INFO>()),
        )?;
    }
    Ok(info)
}

/// `name` below `dir`, as the module says: opened as itself, a link refused, a placeholder
/// opened through its filter and held to the same file, and of the kind asked for.
fn part(dir: &OwnedHandle, name: &OsStr, kind: Kind) -> io::Result<OwnedHandle> {
    // a stream (`name:stream`) or anything but a plain name is no part of a paper's path
    if name
        .encode_wide()
        .any(|c| c == u16::from(b':') || c == u16::from(b'\\'))
    {
        return Err(io::Error::other("not a plain name"));
    }
    let own = nt_open(dir, name, kind, true)?;
    let info = tag_info(&own)?;
    let is_folder = info.FileAttributes & DIRECTORY != 0;
    if is_folder != (kind == Kind::Folder) {
        return Err(io::Error::other("not the kind asked for"));
    }
    if info.FileAttributes & REPARSE_POINT == 0 {
        return Ok(own);
    }
    if info.ReparseTag & NAME_SURROGATE_BIT != 0 {
        return Err(io::Error::other("a junction or a link; never followed"));
    }
    let through = nt_open(dir, name, kind, false)?;
    if file_id(&through)? != file_id(&own)? {
        return Err(io::Error::other("another file came through the filter"));
    }
    Ok(through)
}

/// The matter's folder by its path, read only (`CreateFileW`, `OPEN_EXISTING`), with the flag
/// Windows needs to open a folder at all.
fn open_folder(folder: &Path) -> io::Result<OwnedHandle> {
    let wide: Vec<u16> = folder.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: `wide` is a NUL-terminated path that outlives the call; the call returns a new
    // handle this function then owns, or an error.
    let handle = unsafe {
        CreateFileW(
            PCWSTR(wide.as_ptr()),
            (FILE_TRAVERSE | FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES | SYNCHRONIZE).0,
            SHARE_ALL,
            None,
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS,
            None,
        )?
    };
    // SAFETY: the call succeeded, so `handle` is a new handle nothing else owns.
    Ok(unsafe { OwnedHandle::from_raw_handle(handle.0) })
}

/// The matter's folder, opened once.
pub(crate) type Root = OwnedHandle;

/// The matter's folder by its path, as the host located it (as on Unix): a folder, opened with
/// the flag Windows needs to open one.
pub(crate) fn root(folder: &Path) -> Result<Root, Failed> {
    let gone = |_refused: io::Error| Failed::Gone;
    let root = open_folder(folder).map_err(gone)?;
    if !File::from(root.try_clone().map_err(gone)?)
        .metadata()
        .is_ok_and(|m| m.is_dir())
    {
        return Err(Failed::Gone);
    }
    Ok(root)
}

/// The marker checked and the paper opened below `root`, each name relative to the handle above
/// it, never by a path.
pub(crate) fn below(root: Root, parts: &[&OsStr], matter: MatterId) -> Result<File, Failed> {
    let gone = |_refused: io::Error| Failed::Gone;
    let clauseo = part(&root, OsStr::new(".clauseo"), Kind::Folder).map_err(gone)?;
    let marker = File::from(part(&clauseo, OsStr::new("matter.json"), Kind::File).map_err(gone)?);
    if !super::names(&marker, matter) {
        return Err(Failed::Gone);
    }
    let (last, dirs) = parts.split_last().ok_or(Failed::Gone)?;
    let mut dir = root;
    for name in dirs {
        dir = part(&dir, name, Kind::Folder).map_err(gone)?;
    }
    Ok(File::from(part(&dir, last, Kind::File).map_err(gone)?))
}

/// How many times [`identity`] looks again when the file changed while it looked.
const LOOKS: usize = 3;

/// The open handle's volume, index, size and write time (`GetFileInformationByHandle`), and its
/// write and change times (`FileBasicInfo`).
fn sample(handle: HANDLE) -> io::Result<(BY_HANDLE_FILE_INFORMATION, FILE_BASIC_INFO)> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    let mut basic = FILE_BASIC_INFO::default();
    // SAFETY: `handle` is open for the calls' length; each pointer is to a live local of the
    // type the call writes, and the size passed is that type's size.
    unsafe {
        GetFileInformationByHandle(handle, &raw mut info)?;
        GetFileInformationByHandleEx(
            handle,
            FileBasicInfo,
            (&raw mut basic).cast(),
            size_u32(size_of::<FILE_BASIC_INFO>()),
        )?;
    }
    Ok((info, basic))
}

/// The size and write time `GetFileInformationByHandle` gave.
fn size_and_write(info: &BY_HANDLE_FILE_INFORMATION) -> (u32, u32, u32, u32) {
    (
        info.nFileSizeHigh,
        info.nFileSizeLow,
        info.ftLastWriteTime.dwHighDateTime,
        info.ftLastWriteTime.dwLowDateTime,
    )
}

/// The file's length and its tag, as one consistent look at the handle. Windows gives them in two
/// calls (no user-mode call returns the size with the change time), so the first call is made
/// again after the second, and the look stands only when both give the same size and write time:
/// a file written between them is looked at again, at most [`LOOKS`] times, then an error.
pub(super) fn identity(file: &File) -> io::Result<(u64, String)> {
    let handle = HANDLE(file.as_raw_handle());
    for _ in 0..LOOKS {
        let (info, basic) = sample(handle)?;
        let mut after = BY_HANDLE_FILE_INFORMATION::default();
        // SAFETY: as in `sample`.
        unsafe { GetFileInformationByHandle(handle, &raw mut after)? };
        if size_and_write(&info) != size_and_write(&after) {
            continue;
        }
        let len = (u64::from(info.nFileSizeHigh) << 32) | u64::from(info.nFileSizeLow);
        let tag = format!(
            "{:x}-{:x}-{:x}{:08x}-{:x}-{:x}",
            len,
            info.dwVolumeSerialNumber,
            info.nFileIndexHigh,
            info.nFileIndexLow,
            basic.LastWriteTime,
            basic.ChangeTime
        );
        return Ok((len, tag));
    }
    Err(io::Error::other(
        "the file kept changing while it was looked at",
    ))
}
