//! A zip's end records, checked before the zip reader indexes anything (`export.rs`). One
//! layout is accepted, the one `ChatGPT`'s and Claude's exports have, and anything else is
//! refused, so the reader can never pick a record this check did not:
//!
//! - exactly one end-of-central-directory signature in the zip's last 128 KiB, about twice the
//!   window the reader searches, whose comment ends exactly at the end of the file;
//! - one disk; with ZIP64, its locator just before that record and its ZIP64 record just
//!   before the locator, 56 bytes with no extensible data (the reader would take any record
//!   reaching the locator, extensible data and all);
//! - the central directory ending exactly where the (ZIP64) end record starts, at the offset
//!   the record names: no bytes prepended to the archive;
//! - its entry count and directory size within [`Limits`].
//!
//! The reader then must have indexed that very directory (`confirm`).

use std::io::{Read, Seek, SeekFrom};

use crate::ReadError;
use crate::array::io_error;
use crate::export::Limits;

/// The end of central directory signature, and the ZIP64 locator's and record's.
const EOCD: [u8; 4] = [0x50, 0x4b, 0x05, 0x06];
const LOCATOR: [u8; 4] = [0x50, 0x4b, 0x06, 0x07];
const EOCD64: [u8; 4] = [0x50, 0x4b, 0x06, 0x06];

/// The end record's fixed bytes, the locator's, and a ZIP64 record with no extensible data.
const EOCD_LEN: usize = 22;
const LOCATOR_LEN: u64 = 20;
const EOCD64_LEN: u64 = 56;

/// How far back from a zip's end this check looks for end records: 128 KiB, about twice the
/// window the zip reader searches (an end record's 22 bytes, a comment of up to 64 KiB, and a
/// few bytes the reader adds by its own reckoning), so no record the reader could fall back on
/// lies outside it. The whole file when it is smaller.
const SEARCH: u64 = 128 * 1024;

/// The central directory the end records name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Directory {
    pub(crate) start: u64,
    pub(crate) entries: u64,
}

fn le<const N: usize>(bytes: &[u8], at: usize) -> Option<[u8; N]> {
    bytes.get(at..at + N)?.try_into().ok()
}

fn u16_at(bytes: &[u8], at: usize) -> Option<u64> {
    le::<2>(bytes, at).map(|b| u64::from(u16::from_le_bytes(b)))
}

fn u32_at(bytes: &[u8], at: usize) -> Option<u64> {
    le::<4>(bytes, at).map(|b| u64::from(u32::from_le_bytes(b)))
}

fn u64_at(bytes: &[u8], at: usize) -> Option<u64> {
    le::<8>(bytes, at).map(u64::from_le_bytes)
}

/// The central directory of the zip `reader` holds, when its end records have the one layout
/// accepted (see the module): [`ReadError::Damaged`] for any other layout,
/// [`ReadError::TooBig`] past `limits`.
pub(crate) fn check<R: Read + Seek>(
    reader: &mut R,
    limits: Limits,
) -> Result<Directory, ReadError> {
    let io = |error: std::io::Error| io_error(&error);
    let bad = Err(ReadError::Damaged);
    let len = reader.seek(SeekFrom::End(0)).map_err(io)?;
    let start = len.saturating_sub(SEARCH);
    reader.seek(SeekFrom::Start(start)).map_err(io)?;
    let mut tail = Vec::new();
    reader
        .by_ref()
        .take(SEARCH)
        .read_to_end(&mut tail)
        .map_err(io)?;
    let found: Vec<usize> = (0..tail.len().saturating_sub(3))
        .filter(|&at| tail.get(at..at + 4) == Some(&EOCD[..]))
        .collect();
    let [at] = found[..] else {
        return bad;
    };
    let record = tail.get(at..).unwrap_or_default();
    let field16 = |at| u16_at(record, at).ok_or(ReadError::Damaged);
    let (disk, cd_disk) = (field16(4)?, field16(6)?);
    let (on_disk, total) = (field16(8)?, field16(10)?);
    let size = u32_at(record, 12).ok_or(ReadError::Damaged)?;
    let offset = u32_at(record, 16).ok_or(ReadError::Damaged)?;
    let comment = field16(20)?;
    if (at + EOCD_LEN) as u64 + comment != tail.len() as u64 || disk != 0 || cd_disk != 0 {
        return bad;
    }
    let eocd_at = start + at as u64;
    let zip64 =
        on_disk == 0xFFFF || total == 0xFFFF || size == 0xFFFF_FFFF || offset == 0xFFFF_FFFF;
    let (entries, directory, cd_start, cd_end) = if zip64 {
        let (record_at, entries, directory, cd_start) = zip64_record(reader, eocd_at)?;
        (entries, directory, cd_start, record_at)
    } else {
        if on_disk != total {
            return bad;
        }
        (total, size, offset, eocd_at)
    };
    if entries > limits.entries || directory > limits.directory_bytes {
        return Err(ReadError::TooBig);
    }
    if cd_start.checked_add(directory) != Some(cd_end) {
        return bad;
    }
    Ok(Directory {
        start: cd_start,
        entries,
    })
}

/// The ZIP64 record before the locator before the end record at `eocd_at`: where it starts, its
/// entry count, directory size and directory offset.
fn zip64_record<R: Read + Seek>(
    reader: &mut R,
    eocd_at: u64,
) -> Result<(u64, u64, u64, u64), ReadError> {
    let io = |error: std::io::Error| io_error(&error);
    let locator_at = eocd_at.checked_sub(LOCATOR_LEN).ok_or(ReadError::Damaged)?;
    let mut locator = [0u8; 20];
    reader.seek(SeekFrom::Start(locator_at)).map_err(io)?;
    reader.read_exact(&mut locator).map_err(io)?;
    let record_at = u64_at(&locator, 8).ok_or(ReadError::Damaged)?;
    let disks = u32_at(&locator, 16).ok_or(ReadError::Damaged)?;
    if locator.get(..4) != Some(&LOCATOR[..])
        || u32_at(&locator, 4) != Some(0)
        || disks > 1
        || record_at.checked_add(EOCD64_LEN) != Some(locator_at)
    {
        return Err(ReadError::Damaged);
    }
    let mut record = [0u8; 56];
    reader.seek(SeekFrom::Start(record_at)).map_err(io)?;
    reader.read_exact(&mut record).map_err(io)?;
    let field = |at| u64_at(&record, at).ok_or(ReadError::Damaged);
    let (on_disk, total) = (field(24)?, field(32)?);
    if record.get(..4) != Some(&EOCD64[..])
        || field(4)? != EOCD64_LEN - 12
        || u32_at(&record, 16) != Some(0)
        || u32_at(&record, 20) != Some(0)
        || on_disk != total
    {
        return Err(ReadError::Damaged);
    }
    Ok((record_at, total, field(40)?, field(48)?))
}

/// Whether the reader indexed the directory [`check`] found: from the zip's first byte (no
/// prepended bytes), at that start, holding that many entries.
pub(crate) fn confirm(
    directory: Directory,
    offset: u64,
    start: u64,
    entries: usize,
) -> Result<(), ReadError> {
    if offset == 0 && start == directory.start && entries as u64 == directory.entries {
        Ok(())
    } else {
        Err(ReadError::Damaged)
    }
}
