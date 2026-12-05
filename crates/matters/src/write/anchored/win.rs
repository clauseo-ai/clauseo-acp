//! Windows: [`super::Folder`] as a handle (`write/anchored.rs`). Every step names one child
//! relative to a folder's open handle, never a path resolved again, as the mcp crate's
//! `write/windows.rs` does for its downloads:
//!
//! - a folder: `CreateFileW` with `FILE_FLAG_BACKUP_SEMANTICS` (the matter folder itself), or
//!   `NtCreateFile` with `RootDirectory` the parent's handle, `FILE_DIRECTORY_FILE` and
//!   `FILE_OPEN_REPARSE_POINT` (a junction or symlink at the name is opened itself, never
//!   followed); a handle whose attributes say a reparse point, or no folder, is refused;
//! - a file: `NtCreateFile` relative to its folder's handle, `FILE_NON_DIRECTORY_FILE |
//!   FILE_OPEN_REPARSE_POINT`, `FILE_CREATE` to make one (never replaces);
//! - a name: `NtSetInformationFile(FileRenameInformation)` on the staged file's own handle with
//!   `RootDirectory` the destination folder's handle and `ReplaceIfExists` false (true only for
//!   Clauseo's own ledger); a taken name is `STATUS_OBJECT_NAME_COLLISION`, `AlreadyExists`;
//! - a removal: `FileDispositionInfo` on a handle opened relative to the folder;
//! - a listing: `GetFileInformationByHandleEx(FileFullDirectoryInfo)` on the folder's handle.
//!
//! Not run on Windows here: compile-checked only.
#![expect(
    unsafe_code,
    reason = "NtCreateFile, NtSetInformationFile, SetFileInformationByHandle and \
              GetFileInformationByHandleEx relative to folder handles; std has none of them"
)]

use std::ffi::OsString;
use std::fs::File;
use std::io;
use std::os::windows::ffi::{OsStrExt as _, OsStringExt as _};
use std::os::windows::fs::{MetadataExt as _, OpenOptionsExt as _};
use std::os::windows::io::{AsRawHandle as _, FromRawHandle as _, OwnedHandle, RawHandle};
use std::path::Path;

use windows::Wdk::Foundation::OBJECT_ATTRIBUTES;
use windows::Wdk::Storage::FileSystem::{
    FILE_CREATE, FILE_DIRECTORY_FILE, FILE_NON_DIRECTORY_FILE, FILE_OPEN, FILE_OPEN_IF,
    FILE_OPEN_REPARSE_POINT, FILE_RENAME_INFORMATION, FILE_SYNCHRONOUS_IO_NONALERT,
    FileRenameInformation, NTCREATEFILE_CREATE_DISPOSITION, NTCREATEFILE_CREATE_OPTIONS,
    NtCreateFile, NtSetInformationFile,
};
use windows::Win32::Foundation::{
    HANDLE, NTSTATUS, OBJ_CASE_INSENSITIVE, RtlNtStatusToDosError, UNICODE_STRING,
};
use windows::Win32::Storage::FileSystem::{
    DELETE, FILE_ACCESS_RIGHTS, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_NORMAL,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_DISPOSITION_INFO, FILE_FLAG_BACKUP_SEMANTICS,
    FILE_FULL_DIR_INFO, FILE_GENERIC_READ, FILE_GENERIC_WRITE, FILE_LIST_DIRECTORY,
    FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_MODE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    FILE_TRAVERSE, FileDispositionInfo, FileFullDirectoryInfo, FileFullDirectoryRestartInfo,
    GetFileInformationByHandleEx, SYNCHRONIZE, SetFileInformationByHandle,
};
use windows::Win32::System::IO::IO_STATUS_BLOCK;
use windows::core::PWSTR;

use super::{Folder, not_a_folder};
use windows::Win32::Storage::FileSystem::{BY_HANDLE_FILE_INFORMATION, GetFileInformationByHandle};

/// Every sharing mode: these handles never stop the lawyer, Word or a sync client.
const SHARE_ALL: FILE_SHARE_MODE =
    FILE_SHARE_MODE(FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0 | FILE_SHARE_DELETE.0);

/// What a folder's handle is opened for: listing, opening children, its attributes, and
/// deleting it (an emptied staging folder).
const FOLDER_ACCESS: FILE_ACCESS_RIGHTS = FILE_ACCESS_RIGHTS(
    FILE_LIST_DIRECTORY.0 | FILE_TRAVERSE.0 | FILE_READ_ATTRIBUTES.0 | SYNCHRONIZE.0,
);

/// A struct's size as the `u32` Win32 takes.
fn size_u32(size: usize) -> u32 {
    u32::try_from(size).unwrap_or(u32::MAX)
}

/// Whether the open `file`'s own attributes say a reparse point (a junction or a symlink).
fn is_reparse(file: &File) -> io::Result<bool> {
    Ok(file.metadata()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0)
}

/// `file` as a folder, refused when it is a reparse point or no folder.
fn as_folder(file: File, path: std::path::PathBuf) -> io::Result<Folder> {
    if is_reparse(&file)? || !file.metadata()?.is_dir() {
        return Err(not_a_folder());
    }
    Ok(Folder {
        path,
        handle: OwnedHandle::from(file),
    })
}

pub(super) fn open(path: &Path) -> io::Result<Folder> {
    // The matter folder itself: where the lawyer keeps it, a link on the way followed.
    let file = std::fs::OpenOptions::new()
        .access_mode(FOLDER_ACCESS.0)
        .share_mode(SHARE_ALL.0)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0)
        .open(path)?;
    as_folder(file, path.to_path_buf())
}

pub(super) fn child(folder: &Folder, name: &str, create: bool) -> io::Result<Folder> {
    let disposition = if create { FILE_OPEN_IF } else { FILE_OPEN };
    let file = nt_open(
        &folder.handle,
        name,
        FOLDER_ACCESS | DELETE,
        disposition,
        FILE_DIRECTORY_FILE.0 | FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)?;
    as_folder(file, folder.path.join(name))
}

pub(super) fn child_to_look_in(folder: &Folder, name: &str) -> io::Result<Folder> {
    // No DELETE: a firm's folder may let the lawyer list it but not remove it.
    let file = nt_open(
        &folder.handle,
        name,
        FOLDER_ACCESS,
        FILE_OPEN,
        FILE_DIRECTORY_FILE.0 | FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)?;
    as_folder(file, folder.path.join(name))
}

pub(super) fn create_file(folder: &Folder, name: &str) -> io::Result<File> {
    nt_open(
        &folder.handle,
        name,
        FILE_GENERIC_READ | FILE_GENERIC_WRITE | DELETE,
        FILE_CREATE,
        FILE_NON_DIRECTORY_FILE.0 | FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)
}

pub(super) fn open_file(folder: &Folder, name: &str) -> io::Result<File> {
    let file = nt_open(
        &folder.handle,
        name,
        FILE_GENERIC_READ,
        FILE_OPEN,
        FILE_NON_DIRECTORY_FILE.0 | FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)?;
    if is_reparse(&file)? || !file.metadata()?.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "a link or no plain file",
        ));
    }
    Ok(file)
}

/// The plain file `name` in `folder`, opened to be renamed or deleted.
fn open_to_move(folder: &Folder, name: &str) -> io::Result<File> {
    let file = nt_open(
        &folder.handle,
        name,
        DELETE | FILE_READ_ATTRIBUTES,
        FILE_OPEN,
        FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)?;
    Ok(file)
}

pub(super) fn place(from: &Folder, name: &str, to: &Folder, dest: &str) -> io::Result<bool> {
    let file = open_to_move(from, name)?;
    if is_reparse(&file)? || !file.metadata()?.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "a staged document is no plain file",
        ));
    }
    match rename_into(&file, to, dest, false) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => Ok(false),
        Err(error) => Err(error),
    }
}

pub(super) fn replace(folder: &Folder, temp: &str, name: &str) -> io::Result<()> {
    let file = open_to_move(folder, temp)?;
    rename_into(&file, folder, name, true)
}

pub(super) fn remove_file(folder: &Folder, name: &str) -> io::Result<()> {
    // A link at the name is opened itself and removed, never followed.
    delete_by_handle(&open_to_move(folder, name)?)
}

pub(super) fn remove_dir(folder: &Folder, name: &str) -> io::Result<()> {
    let dir = nt_open(
        &folder.handle,
        name,
        DELETE | FILE_READ_ATTRIBUTES,
        FILE_OPEN,
        FILE_DIRECTORY_FILE.0 | FILE_OPEN_REPARSE_POINT.0,
    )
    .map(File::from)
    .map_err(nt_error)?;
    delete_by_handle(&dir)
}

pub(super) fn names(folder: &Folder) -> io::Result<Vec<(String, bool)>> {
    const LISTING_BYTES: usize = 64 * 1024;
    let mut names = Vec::new();
    let mut buffer = vec![0_u64; LISTING_BYTES / size_of::<u64>()];
    let mut class = FileFullDirectoryRestartInfo;
    loop {
        // SAFETY: `buffer` is writable for the size passed and the folder's handle is open for
        // the call.
        let read = unsafe {
            GetFileInformationByHandleEx(
                handle(folder.handle.as_raw_handle()),
                class,
                buffer.as_mut_ptr().cast(),
                size_u32(LISTING_BYTES),
            )
        };
        if let Err(error) = read {
            // `ERROR_NO_MORE_FILES` ends the listing; any other failure is an error, never a
            // listing cut short taken for the whole.
            let code = windows::Win32::Foundation::WIN32_ERROR::from_error(&error).map(|c| c.0);
            return super::listing_end(code).map(|()| names);
        }
        class = FileFullDirectoryInfo;
        // SAFETY: `buffer` holds `LISTING_BYTES` initialised bytes, read as bytes while the
        // slice lives, and nothing writes it meanwhile.
        let bytes =
            unsafe { std::slice::from_raw_parts(buffer.as_ptr().cast::<u8>(), LISTING_BYTES) };
        listed(bytes, &mut names);
    }
}

/// The names in `bytes`, a chain of `FILE_FULL_DIR_INFO` entries read field by field with every
/// offset checked against the buffer's end, each with whether it is a plain file (no folder, no
/// reparse point); `.` and `..` and names that are not UTF-8 left out.
fn listed(bytes: &[u8], names: &mut Vec<(String, bool)>) {
    let header = std::mem::offset_of!(FILE_FULL_DIR_INFO, FileName);
    let length_at = std::mem::offset_of!(FILE_FULL_DIR_INFO, FileNameLength);
    let next_at = std::mem::offset_of!(FILE_FULL_DIR_INFO, NextEntryOffset);
    let attributes_at = std::mem::offset_of!(FILE_FULL_DIR_INFO, FileAttributes);
    let u32_at = |at: usize| -> Option<u32> {
        let field: [u8; 4] = bytes.get(at..at + 4)?.try_into().ok()?;
        Some(u32::from_ne_bytes(field))
    };
    let mut offset = 0_usize;
    loop {
        let (Some(next), Some(length), Some(attributes)) = (
            u32_at(offset + next_at),
            u32_at(offset + length_at),
            u32_at(offset + attributes_at),
        ) else {
            return;
        };
        let length = usize::try_from(length).unwrap_or(usize::MAX);
        let Some(name) = bytes.get(offset + header..offset.saturating_add(header + length)) else {
            return;
        };
        let wide: Vec<u16> = name
            .as_chunks::<2>()
            .0
            .iter()
            .map(|pair| u16::from_ne_bytes(*pair))
            .collect();
        if let Ok(name) = OsString::from_wide(&wide).into_string()
            && name != "."
            && name != ".."
        {
            let plain =
                attributes & (FILE_ATTRIBUTE_DIRECTORY.0 | FILE_ATTRIBUTE_REPARSE_POINT.0) == 0;
            names.push((name, plain));
        }
        if next == 0 {
            return;
        }
        offset = offset.saturating_add(usize::try_from(next).unwrap_or(usize::MAX));
    }
}

#[expect(
    clippy::unnecessary_wraps,
    reason = "Windows has no folder sync; the Unix step's signature is kept"
)]
pub(super) fn sync(_folder: &Folder) -> io::Result<()> {
    Ok(())
}

/// The volume and file id of `handle`.
fn file_id(handle: &OwnedHandle) -> io::Result<(u32, u32, u32)> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the handle is open for the whole call; `info` is a live, writable struct the call
    // fills and nothing else borrows.
    unsafe { GetFileInformationByHandle(self::handle(handle.as_raw_handle()), &raw mut info) }
        .map_err(|error| io::Error::other(error.to_string()))?;
    Ok((
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
    ))
}

pub(super) fn same_as(folder: &Folder, other: &Folder) -> io::Result<bool> {
    Ok(file_id(&folder.handle)? == file_id(&other.handle)?)
}

pub(super) fn has_plain_file(folder: &Folder, name: &str) -> io::Result<bool> {
    match nt_open(
        &folder.handle,
        name,
        FILE_READ_ATTRIBUTES,
        FILE_OPEN,
        FILE_OPEN_REPARSE_POINT.0,
    ) {
        Ok(handle) => {
            let file = File::from(handle);
            Ok(!is_reparse(&file)? && file.metadata()?.is_file())
        }
        Err(status) => {
            let error = nt_error(status);
            if error.kind() == io::ErrorKind::NotFound {
                Ok(false)
            } else {
                Err(error)
            }
        }
    }
}

/// `NtSetInformationFile(FileRenameInformation)`: the open `file` takes the name `name` in the
/// folder `dir` holds, replacing a file there only with `replace`. Not kernel32's
/// `SetFileInformationByHandle(FileRenameInfo)`, which refuses a `RootDirectory`.
fn rename_into(file: &File, dir: &Folder, name: &str, replace: bool) -> io::Result<()> {
    let wide: Vec<u16> = std::ffi::OsStr::new(name).encode_wide().collect();
    let name_bytes = wide.len() * size_of::<u16>();
    let offset = std::mem::offset_of!(FILE_RENAME_INFORMATION, FileName);
    let size = size_of::<FILE_RENAME_INFORMATION>() + name_bytes;
    // `u64`s, so the buffer is aligned for `FILE_RENAME_INFORMATION` (8 bytes at most).
    let mut buffer = vec![0_u64; size.div_ceil(size_of::<u64>())];
    let info = buffer.as_mut_ptr().cast::<FILE_RENAME_INFORMATION>();
    let length = u32::try_from(name_bytes).map_err(io::Error::other)?;
    let size = u32::try_from(size).map_err(io::Error::other)?;
    let mut status_block = IO_STATUS_BLOCK::default();
    // SAFETY: `buffer` is zeroed, aligned and at least `size` bytes, which holds the header and
    // the name after `FileName`'s offset; the writes stay inside it. The call reads `size`
    // bytes and both handles are open for its length; `status_block` outlives it.
    let status = unsafe {
        (*info).Anonymous.ReplaceIfExists = replace;
        (*info).RootDirectory = handle(dir.handle.as_raw_handle());
        (*info).FileNameLength = length;
        let name_at = info.cast::<u8>().add(offset);
        std::ptr::copy_nonoverlapping(wide.as_ptr().cast::<u8>(), name_at, name_bytes);
        NtSetInformationFile(
            handle(file.as_raw_handle()),
            &raw mut status_block,
            info.cast(),
            size,
            FileRenameInformation,
        )
    };
    if status.is_ok() {
        Ok(())
    } else {
        Err(nt_error(status))
    }
}

/// Deletes the open `file` (opened with `DELETE`) once every handle to it is closed.
fn delete_by_handle(file: &File) -> io::Result<()> {
    let info = FILE_DISPOSITION_INFO { DeleteFile: true };
    // SAFETY: `info` is a valid `FILE_DISPOSITION_INFO` that outlives the call, and its size is
    // the one passed; `file`'s handle is open for the call.
    unsafe {
        SetFileInformationByHandle(
            handle(file.as_raw_handle()),
            FileDispositionInfo,
            std::ptr::from_ref(&info).cast(),
            size_u32(size_of::<FILE_DISPOSITION_INFO>()),
        )
    }
    .map_err(|error| io::Error::other(error.to_string()))
}

/// `NtCreateFile` of `name` relative to `root`, case-insensitive as Win32 names are, for
/// synchronous I/O (std's `File` needs it), sharing everything; the status on failure.
fn nt_open(
    root: &OwnedHandle,
    name: &str,
    access: FILE_ACCESS_RIGHTS,
    disposition: NTCREATEFILE_CREATE_DISPOSITION,
    options: u32,
) -> Result<OwnedHandle, NTSTATUS> {
    let mut wide: Vec<u16> = std::ffi::OsStr::new(name).encode_wide().collect();
    let bytes = u16::try_from(wide.len() * size_of::<u16>())
        .map_err(|_too_long| windows::Win32::Foundation::STATUS_OBJECT_NAME_INVALID)?;
    let unicode = UNICODE_STRING {
        Length: bytes,
        MaximumLength: bytes,
        Buffer: PWSTR(wide.as_mut_ptr()),
    };
    let attributes = OBJECT_ATTRIBUTES {
        Length: size_u32(size_of::<OBJECT_ATTRIBUTES>()),
        RootDirectory: handle(root.as_raw_handle()),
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
            disposition,
            NTCREATEFILE_CREATE_OPTIONS(options | FILE_SYNCHRONOUS_IO_NONALERT.0),
            None,
            0,
        )
    };
    if status.is_ok() {
        // SAFETY: the call succeeded, so `opened` is a new handle nothing else owns.
        Ok(unsafe { OwnedHandle::from_raw_handle(opened.0) })
    } else {
        Err(status)
    }
}

/// A raw handle as the `windows` crate's `HANDLE`.
fn handle(raw: RawHandle) -> HANDLE {
    HANDLE(raw)
}

/// `status` as std's own OS error through its Win32 code, so `kind()` is right
/// (`STATUS_OBJECT_NAME_COLLISION` reads as `AlreadyExists`, not found as `NotFound`).
fn nt_error(status: NTSTATUS) -> io::Error {
    // SAFETY: a pure lookup of a status code.
    let code = unsafe { RtlNtStatusToDosError(status) };
    match i32::try_from(code) {
        Ok(code) => io::Error::from_raw_os_error(code),
        Err(_) => io::Error::other(format!("NTSTATUS {:#010x}", status.0.cast_unsigned())),
    }
}
