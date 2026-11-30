//! Windows: what a drive letter names, by `QueryDosDeviceW` on the letter alone (never
//! `GetDriveTypeW`, which can open a disconnected mapped drive and wait on it); a reparse point's
//! tag, from its folder's listing (`FindFirstFileW`), never by opening it; and a local file's
//! identity, opened without following a link and only once the walk has vouched for its path.
//! Also an open file's attributes and reparse tag, for the papers scan (`revisions/marks.rs`),
//! and its link count and identity, for the guard's record (`write::open_append_record`), and
//! Windows' link policy for a share (`agent/network_matter/reads.rs`), from the registry; and
//! an open file's final path, for a view's page (`views/page/open.rs`).
#![expect(
    unsafe_code,
    reason = "FFI to QueryDosDeviceW, FindFirstFileW, GetShortPathNameW, file identity, an \
              open file's attributes, reparse tag, link count, record identity and final path, \
              and RegGetValueW"
)]

use std::os::windows::ffi::OsStrExt as _;
use std::path::Path;

use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, CreateFileW, FILE_ATTRIBUTE_TAG_INFO, FILE_FLAG_BACKUP_SEMANTICS,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO, FILE_REMOTE_PROTOCOL_INFO, FILE_SHARE_DELETE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_STANDARD_INFO, FileAttributeTagInfo, FileIdInfo,
    FileRemoteProtocolInfo, FileStandardInfo, FindClose, FindFirstFileW,
    GetFileInformationByHandle, GetFileInformationByHandleEx, GetShortPathNameW,
    GetVolumeInformationByHandleW, OPEN_EXISTING, QueryDosDeviceW, WIN32_FIND_DATAW,
};
use windows::Win32::Storage::FileSystem::{
    FILE_NAME_NORMALIZED, GETFINALPATHNAMEBYHANDLE_FLAGS, GetFinalPathNameByHandleW,
    VOLUME_NAME_DOS,
};
use windows::core::{HSTRING, PCWSTR};

use super::file_ids::{INVALID_PARAMETER, file_id_failure, unc_text};
use super::windows_names::drive_is_local;

/// Room for a device name (`QueryDosDeviceW` writes each target NUL-terminated, then a NUL).
const DEVICE_ROOM: usize = 1024;

/// Whether drive `letter` is remote: it does not lead to a local volume
/// ([`drive_is_local`], a `subst` followed), or it can't be asked.
pub(super) fn remote_drive(letter: char) -> bool {
    !drive_is_local(letter, &device_of)
}

/// The first device target `QueryDosDeviceW` names for drive `letter`, `None` when it can't.
fn device_of(letter: char) -> Option<String> {
    let name = HSTRING::from(format!("{letter}:"));
    let mut target = vec![0_u16; DEVICE_ROOM];
    // SAFETY: `name` is a NUL-terminated UTF-16 string, `target` a buffer of its length; the
    // call writes at most that many characters and keeps no pointer to either.
    let written = unsafe { QueryDosDeviceW(&name, Some(&mut target)) };
    if written == 0 {
        return None;
    }
    let end = target.iter().position(|&c| c == 0).unwrap_or(target.len());
    Some(String::from_utf16_lossy(
        target.get(..end).unwrap_or_default(),
    ))
}

/// `path` as a NUL-terminated UTF-16 string.
fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

/// The reparse tag of the reparse point at `path`, from its folder's listing: `FindFirstFileW`
/// reads the entry, never opens it. `None` when it can't be read.
pub(super) fn reparse_tag(path: &Path) -> Option<u32> {
    let path = wide(path);
    let mut data = WIN32_FIND_DATAW::default();
    // SAFETY: `path` is NUL-terminated and outlives the call; `data` is written in place.
    let found = unsafe { FindFirstFileW(PCWSTR(path.as_ptr()), &raw mut data) }.ok()?;
    // SAFETY: `found` is the search handle just opened, closed once.
    let _closed = unsafe { FindClose(found) };
    Some(data.dwReserved0)
}

/// The attributes and reparse tag of the open `file` (`FileAttributeTagInfo`). On a handle opened
/// with `FILE_FLAG_OPEN_REPARSE_POINT` they are the reparse point's own; asking never recalls a
/// cloud file or reads its data.
pub(crate) fn attribute_tag(file: &std::fs::File) -> std::io::Result<(u32, u32)> {
    use std::os::windows::io::AsRawHandle as _;
    let handle = HANDLE(file.as_raw_handle());
    let mut info = FILE_ATTRIBUTE_TAG_INFO::default();
    let size = u32::try_from(size_of::<FILE_ATTRIBUTE_TAG_INFO>()).unwrap_or(0);
    // SAFETY: `file` keeps `handle` open for the call, and closes it itself; `info` is a
    // FILE_ATTRIBUTE_TAG_INFO of `size` bytes written in place.
    unsafe {
        GetFileInformationByHandleEx(handle, FileAttributeTagInfo, (&raw mut info).cast(), size)
    }
    .map_err(|error| std::io::Error::from_raw_os_error(error.code().0 & 0xFFFF))?;
    Ok((info.FileAttributes, info.ReparseTag))
}

/// The open `file`'s final path (`GetFinalPathNameByHandleW`, normalized, its `\\?\` prefix
/// taken off where it can be): where the handle really is, whatever links led to it.
pub(crate) fn final_path(file: &std::fs::File) -> std::io::Result<std::path::PathBuf> {
    use std::os::windows::ffi::OsStringExt as _;
    use std::os::windows::io::AsRawHandle as _;
    let flags = GETFINALPATHNAMEBYHANDLE_FLAGS(FILE_NAME_NORMALIZED.0 | VOLUME_NAME_DOS.0);
    let mut buffer = vec![0u16; 512];
    loop {
        // SAFETY: `file` keeps its handle open for the call, and `buffer` is a writable slice
        // of the length the call is given.
        let length =
            unsafe { GetFinalPathNameByHandleW(HANDLE(file.as_raw_handle()), &mut buffer, flags) };
        let length = usize::try_from(length).unwrap_or(0);
        if length == 0 {
            return Err(std::io::Error::last_os_error());
        }
        if length < buffer.len() {
            buffer.truncate(length);
            let path = std::path::PathBuf::from(std::ffi::OsString::from_wide(&buffer));
            return Ok(dunce::simplified(&path).to_path_buf());
        }
        buffer.resize(length.saturating_add(1), 0);
    }
}

/// How many links (names) the open `file` has (`FileStandardInfo`'s `NumberOfLinks`): a hard
/// link planted at the guard's record makes two.
pub(crate) fn link_count(file: &std::fs::File) -> std::io::Result<u32> {
    use std::os::windows::io::AsRawHandle as _;
    let handle = HANDLE(file.as_raw_handle());
    let mut info = FILE_STANDARD_INFO::default();
    let size = u32::try_from(size_of::<FILE_STANDARD_INFO>()).unwrap_or(0);
    // SAFETY: `file` keeps `handle` open for the call, and closes it itself; `info` is a
    // FILE_STANDARD_INFO of `size` bytes written in place.
    unsafe { GetFileInformationByHandleEx(handle, FileStandardInfo, (&raw mut info).cast(), size) }
        .map_err(|error| std::io::Error::from_raw_os_error(error.code().0 & 0xFFFF))?;
    Ok(info.NumberOfLinks)
}

/// The identity of the open `file` for the guard's record (`write::RecordId`): its volume's
/// serial number and 128-bit file ID (`FileIdInfo`), or, where the file system does not answer
/// that, `GetFileInformationByHandle`'s volume serial number and 64-bit file index. The host
/// that made the file and the guard that opens it ask the same file system, so take the same way.
pub(crate) fn record_identity(file: &std::fs::File) -> std::io::Result<(u64, u128)> {
    use std::os::windows::io::AsRawHandle as _;
    let handle = HANDLE(file.as_raw_handle());
    let mut id = FILE_ID_INFO::default();
    let size = u32::try_from(size_of::<FILE_ID_INFO>()).unwrap_or(0);
    // SAFETY: `file` keeps `handle` open for the call, and closes it itself; `id` is a
    // FILE_ID_INFO of `size` bytes written in place.
    let queried =
        unsafe { GetFileInformationByHandleEx(handle, FileIdInfo, (&raw mut id).cast(), size) };
    if queried.is_ok() {
        let file = u128::from_le_bytes(id.FileId.Identifier);
        return Ok((id.VolumeSerialNumber, file));
    }
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: as above; `info` is a BY_HANDLE_FILE_INFORMATION written in place.
    unsafe { GetFileInformationByHandle(handle, &raw mut info) }
        .map_err(|error| std::io::Error::from_raw_os_error(error.code().0 & 0xFFFF))?;
    let index = (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow);
    Ok((u64::from(info.dwVolumeSerialNumber), u128::from(index)))
}

/// The identity of the local file or folder at `path`: its volume's serial number and its
/// 128-bit file ID, opened with no access, without following a link at it. A UNC path never
/// counts as having no file IDs ([`handle_identity`]).
pub(super) fn identity(path: &Path) -> std::io::Result<(u64, u128)> {
    // A long local name keeps its verbatim `\\?\X:\` form here (`dunce` drops it only under
    // 260 characters, and `CreateFileW` needs it past that): opened as it is, read as local.
    let unc = unc_text(&path.to_string_lossy());
    let path = wide(path);
    // SAFETY: `path` is NUL-terminated and outlives the call; no access is asked, every share
    // mode is allowed, and a link at the path is opened itself, never followed.
    let handle: HANDLE = unsafe {
        CreateFileW(
            PCWSTR(path.as_ptr()),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            None,
        )
    }
    .map_err(|error| std::io::Error::from_raw_os_error(error.code().0 & 0xFFFF))?;
    let read = handle_identity(handle, unc);
    // SAFETY: `handle` was opened above and is closed once.
    let _closed = unsafe { CloseHandle(handle) };
    read
}

/// The identity of the open `file`: its volume's serial number and its 128-bit file ID
/// (`FileIdInfo`), as [`identity`] reads it for a path.
pub(crate) fn file_identity(file: &std::fs::File) -> std::io::Result<(u64, u128)> {
    use std::os::windows::io::AsRawHandle as _;
    // `file` keeps the handle open for the call, and closes it itself
    handle_identity(HANDLE(file.as_raw_handle()), false)
}

/// The volume serial number and 128-bit file ID of the open `handle` (`FileIdInfo`). When the
/// query fails with `ERROR_INVALID_PARAMETER`, the volume's file system name and whether the
/// handle is on a network redirector (`FileRemoteProtocolInfo` answers, or `unc`) decide
/// whether the object has no file IDs ([`super::file_ids::no_file_ids`]).
fn handle_identity(handle: HANDLE, unc: bool) -> std::io::Result<(u64, u128)> {
    let mut info = FILE_ID_INFO::default();
    let size = u32::try_from(size_of::<FILE_ID_INFO>()).unwrap_or(0);
    // SAFETY: the caller keeps `handle` open; `info` is a FILE_ID_INFO of `size` bytes written
    // in place.
    let queried =
        unsafe { GetFileInformationByHandleEx(handle, FileIdInfo, (&raw mut info).cast(), size) };
    if let Err(error) = queried {
        let code = error.code().0 & 0xFFFF;
        if code != INVALID_PARAMETER {
            return Err(std::io::Error::from_raw_os_error(code));
        }
        let remote = unc || remote_handle(handle);
        return Err(file_id_failure(
            code,
            file_system(handle).as_deref(),
            remote,
        ));
    }
    Ok((
        info.VolumeSerialNumber,
        u128::from_le_bytes(info.FileId.Identifier),
    ))
}

/// The name of the file system of the open `handle`'s volume (`NTFS`, `exFAT`), `None` when
/// it can't be read.
fn file_system(handle: HANDLE) -> Option<String> {
    let mut name = [0_u16; 64];
    // SAFETY: the caller keeps `handle` open; `name` is written in place, at most its length;
    // every other output is left out.
    unsafe { GetVolumeInformationByHandleW(handle, None, None, None, None, Some(&mut name)) }
        .ok()?;
    let end = name.iter().position(|&c| c == 0)?;
    String::from_utf16(name.get(..end)?).ok()
}

/// Whether the open `handle` is on a network redirector: `FileRemoteProtocolInfo` answers only
/// for a remote file.
fn remote_handle(handle: HANDLE) -> bool {
    let mut info = FILE_REMOTE_PROTOCOL_INFO::default();
    let size = u32::try_from(size_of::<FILE_REMOTE_PROTOCOL_INFO>()).unwrap_or(0);
    // SAFETY: the caller keeps `handle` open; `info` is a FILE_REMOTE_PROTOCOL_INFO of `size`
    // bytes written in place.
    unsafe {
        GetFileInformationByHandleEx(handle, FileRemoteProtocolInfo, (&raw mut info).cast(), size)
    }
    .is_ok()
}

/// The 8.3 short form of the local path `path` (`GetShortPathNameW`), asked only of the data
/// folder once it is proven local. `None` when it can't be read.
pub(crate) fn short_path(path: &Path) -> Option<std::path::PathBuf> {
    use std::os::windows::ffi::OsStringExt as _;
    let path = wide(path);
    let mut room = vec![0_u16; 512];
    for _ in 0..2 {
        // SAFETY: `path` is NUL-terminated and outlives the call; `room` is written in place,
        // at most its length.
        let written = unsafe { GetShortPathNameW(PCWSTR(path.as_ptr()), Some(&mut room)) };
        let written = usize::try_from(written).ok()?;
        if written == 0 {
            return None;
        }
        if written < room.len() {
            let short = room.get(..written)?;
            return Some(std::ffi::OsString::from_wide(short).into());
        }
        room.resize(written.saturating_add(1), 0);
    }
    None
}

/// A drive letter defined for one test (`DefineDosDeviceW`, as `subst` does) on a free letter,
/// removed when dropped.
#[cfg(test)]
pub(crate) struct TestDrive {
    /// The drive letter.
    pub(crate) letter: char,
    /// The raw device target it names (`\??\D:\folder`, `\??\UNC\server\share`).
    target: String,
}

#[cfg(test)]
impl TestDrive {
    /// A free letter (`Y` down to `M`) defined to the raw device target `target`; `None` when no
    /// letter is free or the definition fails.
    pub(crate) fn define(target: &str) -> Option<Self> {
        use windows::Win32::Storage::FileSystem::{
            DDD_NO_BROADCAST_SYSTEM, DDD_RAW_TARGET_PATH, DefineDosDeviceW, GetLogicalDrives,
        };
        // SAFETY: no arguments; it returns a bit mask of the drives in use.
        let used = unsafe { GetLogicalDrives() };
        let letter = ('M'..='Y').rev().find(|letter| {
            let bit = u32::from(*letter) - u32::from('A');
            used & (1 << bit) == 0
        })?;
        let name = HSTRING::from(format!("{letter}:"));
        let raw = HSTRING::from(target);
        // SAFETY: both strings are NUL-terminated and outlive the call, which keeps neither.
        unsafe { DefineDosDeviceW(DDD_RAW_TARGET_PATH | DDD_NO_BROADCAST_SYSTEM, &name, &raw) }
            .ok()?;
        Some(Self {
            letter,
            target: target.to_owned(),
        })
    }
}

#[cfg(test)]
impl Drop for TestDrive {
    fn drop(&mut self) {
        use windows::Win32::Storage::FileSystem::{
            DDD_EXACT_MATCH_ON_REMOVE, DDD_NO_BROADCAST_SYSTEM, DDD_RAW_TARGET_PATH,
            DDD_REMOVE_DEFINITION, DefineDosDeviceW,
        };
        let name = HSTRING::from(format!("{}:", self.letter));
        let raw = HSTRING::from(self.target.as_str());
        let flags = DDD_REMOVE_DEFINITION
            | DDD_EXACT_MATCH_ON_REMOVE
            | DDD_RAW_TARGET_PATH
            | DDD_NO_BROADCAST_SYSTEM;
        // SAFETY: both strings are NUL-terminated and outlive the call, which keeps neither.
        if let Err(error) = unsafe { DefineDosDeviceW(flags, &name, &raw) } {
            eprintln!("removing the test drive {}: {error}", self.letter);
        }
    }
}

/// The registry values of Windows' link policy (`fsutil behavior set SymlinkEvaluation`, and the
/// group policy "Selectively allow the evaluation of a symbolic link"), each a key and a value.
/// R2R lets a link on a share lead to another server; R2L, to this computer's own disks.
const LINK_POLICY: [(&str, &str); 4] = [
    (
        r"SYSTEM\CurrentControlSet\Control\FileSystem",
        "SymlinkRemoteToRemoteEvaluation",
    ),
    (
        r"SYSTEM\CurrentControlSet\Control\FileSystem",
        "SymlinkRemoteToLocalEvaluation",
    ),
    (
        r"SOFTWARE\Policies\Microsoft\Windows\Filesystems\NTFS",
        "SymlinkRemoteToRemoteEvaluation",
    ),
    (
        r"SOFTWARE\Policies\Microsoft\Windows\Filesystems\NTFS",
        "SymlinkRemoteToLocalEvaluation",
    ),
];

/// Windows' link policy values ([`LINK_POLICY`]) in HKLM's 64-bit view, each as a `REG_DWORD`:
/// `None` when not set, `Err` when it can't be read or is of another type
/// (`agent::network_matter::reads::links_followed`). Reads the registry only, never a path.
pub(crate) fn link_policy() -> Vec<Result<Option<u32>, ()>> {
    LINK_POLICY
        .iter()
        .map(|(key, value)| registry_dword(key, value))
        .collect()
}

/// One `REG_DWORD` of HKLM's `key`, its `value`.
fn registry_dword(key: &str, value: &str) -> Result<Option<u32>, ()> {
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{
        HKEY_LOCAL_MACHINE, REG_ROUTINE_FLAGS, RRF_RT_REG_DWORD, RRF_SUBKEY_WOW6464KEY,
        RegGetValueW,
    };
    let mut data = 0u32;
    let mut len = u32::try_from(std::mem::size_of::<u32>()).map_err(drop)?;
    let flags = REG_ROUTINE_FLAGS(RRF_RT_REG_DWORD.0 | RRF_SUBKEY_WOW6464KEY.0);
    // SAFETY: the key and value names are NUL-terminated wide strings that outlive the call;
    // `data` is a writable `u32`, `len` holds its size in bytes.
    let code = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            &HSTRING::from(key),
            &HSTRING::from(value),
            flags,
            None,
            Some((&raw mut data).cast()),
            Some(&raw mut len),
        )
    };
    if code == ERROR_SUCCESS {
        Ok(Some(data))
    } else if clauseo_settings::chromium_policy::registry_missing(code.0) {
        Ok(None)
    } else {
        Err(())
    }
}
