//! A `ChatGPT` or Claude data export the lawyer picked: the `.zip` the email links to, the folder
//! it unzips to, or one conversations file. The chats are in `conversations.json` (`ChatGPT`'s
//! newer exports split it into `conversations-000.json`, `conversations-001.json`, ...), at the
//! top or one folder down. Each file is a JSON array of conversations, read one at a time
//! ([`crate::array`]); each element's shape says whose it is (`ChatGPT`'s has `mapping`, Claude's
//! `chat_messages` or `messages`).

use std::collections::HashMap;
use std::ffi::OsString;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

use serde::Deserialize;
use zip::ZipArchive;
use zip::result::ZipError;

use crate::array::{each_element, io_error};
use crate::nofollow::{Dir, Kind, file_at};
use crate::{
    CHAT_MAX, Chat, EXPORT_MAX, Flow, ReadError, Report, ZIP_DIRECTORY_MAX, ZIP_ENTRIES_MAX,
    chatgpt, claude,
};

/// The caps one export is read under.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// The most entries a zip may list, as its end record says, before it is indexed.
    pub entries: u64,
    /// The most bytes of a zip's central directory, as its end record says.
    pub directory_bytes: u64,
    /// The most bytes read out of the whole export: every conversations file together, as
    /// they come out of the zip (decompressed) or off the disk.
    pub bytes: u64,
}

impl Limits {
    /// The caps every export is read under: [`ZIP_ENTRIES_MAX`], [`ZIP_DIRECTORY_MAX`],
    /// [`EXPORT_MAX`].
    pub const DEFAULT: Self = Self {
        entries: ZIP_ENTRIES_MAX,
        directory_bytes: ZIP_DIRECTORY_MAX,
        bytes: EXPORT_MAX,
    };
}

/// Reads every chat in the export at `path`, handing each to `each` until it says
/// [`Flow::Stop`]. See the module for what `path` may be.
pub fn read_export(path: &Path, each: &mut dyn FnMut(Chat) -> Flow) -> Result<Report, ReadError> {
    read_export_within(path, Limits::DEFAULT, each)
}

/// [`read_export`] under `limits`.
pub fn read_export_within(
    path: &Path,
    limits: Limits,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    let meta = std::fs::symlink_metadata(path).map_err(|_gone| ReadError::NotFound)?;
    if meta.file_type().is_symlink() {
        return Err(ReadError::Unsafe);
    }
    if meta.is_dir() {
        let top = Dir::open(path, false).map_err(|_link| ReadError::Unsafe)?;
        return read_folder(&top, limits, each);
    }
    let file = file_at(path).map_err(|error| opened(&error))?;
    let is_json = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"));
    if is_json {
        let mut report = Report::default();
        let mut left = limits.bytes;
        let mut read = Capped::new(BufReader::new(file), &mut left);
        read_conversations(&mut read, &mut report, each)?;
        return finish(report);
    }
    read_zip_within(file, limits, each)
}

/// A failed open of a file the lawyer picked: gone, or a link or no regular file there.
fn opened(error: &std::io::Error) -> ReadError {
    if error.kind() == std::io::ErrorKind::NotFound {
        ReadError::NotFound
    } else if error.kind() == std::io::ErrorKind::InvalidInput {
        ReadError::Unsafe
    } else {
        io_error(error)
    }
}

/// The chats of a zip: its names checked first, then each conversations entry streamed.
pub fn read_zip<R: Read + Seek>(
    reader: R,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    read_zip_within(reader, Limits::DEFAULT, each)
}

/// [`read_zip`] under `limits`: the end record's entry count and directory size are checked
/// before the zip is indexed, a name listed twice is [`ReadError::Unsafe`], and the entries
/// read share one budget of [`Limits::bytes`].
pub fn read_zip_within<R: Read + Seek>(
    mut reader: R,
    limits: Limits,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    preflight(&mut reader, limits)?;
    let mut archive = ZipArchive::new(reader).map_err(|error| zip_error(&error))?;
    if archive.len() as u64 > limits.entries {
        return Err(ReadError::TooBig);
    }
    if archive.has_duplicate_names() {
        return Err(ReadError::Unsafe);
    }
    let mut found: Vec<(String, usize)> = Vec::new();
    for index in 0..archive.len() {
        let name = archive
            .name_for_index(index)
            .ok_or(ReadError::Damaged)?
            .map_err(|error| zip_error(&error))?
            .into_owned();
        if !is_safe_name(&name) {
            return Err(ReadError::Unsafe);
        }
        if is_conversations(&name) {
            found.push((name, index));
        }
    }
    if found.is_empty() {
        return Err(ReadError::NotFound);
    }
    found.sort();
    let mut report = Report::default();
    let mut left = limits.bytes;
    for (_, index) in found {
        let entry = archive.by_index(index).map_err(|error| zip_error(&error))?;
        if entry.encrypted() || entry.is_symlink() {
            return Err(ReadError::Unsafe);
        }
        if entry.size() > left {
            return Err(ReadError::TooBig);
        }
        let mut read = Capped::new(entry, &mut left);
        if read_conversations(&mut read, &mut report, each)? == Flow::Stop {
            break;
        }
    }
    finish(report)
}

/// The end of central directory signature, and the zip64 locator's and record's.
const EOCD: [u8; 4] = [0x50, 0x4b, 0x05, 0x06];
const EOCD64_LOCATOR: [u8; 4] = [0x50, 0x4b, 0x06, 0x07];
const EOCD64: [u8; 4] = [0x50, 0x4b, 0x06, 0x06];

/// How far back from a zip's end its end record may start: its 22 bytes and a 64 KiB comment,
/// as the zip reader searches.
const EOCD_SEARCH: u64 = 22 + 4 + (1 << 16);

/// Refuses a zip whose end record (any candidate the zip reader might take, zip64's included)
/// says more than [`Limits::entries`] entries or a central directory past
/// [`Limits::directory_bytes`], before anything is indexed.
fn preflight<R: Read + Seek>(reader: &mut R, limits: Limits) -> Result<(), ReadError> {
    let io = |error: std::io::Error| io_error(&error);
    let len = reader.seek(SeekFrom::End(0)).map_err(io)?;
    let start = len.saturating_sub(EOCD_SEARCH);
    reader.seek(SeekFrom::Start(start)).map_err(io)?;
    let mut tail = Vec::new();
    reader
        .by_ref()
        .take(EOCD_SEARCH)
        .read_to_end(&mut tail)
        .map_err(io)?;
    let u16_at = |b: &[u8], at: usize| {
        b.get(at..at + 2)
            .and_then(|s| s.try_into().ok())
            .map_or(0, |s| u64::from(u16::from_le_bytes(s)))
    };
    let u32_at = |b: &[u8], at: usize| {
        b.get(at..at + 4)
            .and_then(|s| s.try_into().ok())
            .map_or(0, |s| u64::from(u32::from_le_bytes(s)))
    };
    let u64_at = |b: &[u8], at: usize| {
        b.get(at..at + 8)
            .and_then(|s| s.try_into().ok())
            .map_or(0, u64::from_le_bytes)
    };
    for at in (0..tail.len().saturating_sub(21)).rev() {
        if tail.get(at..at + 4) != Some(&EOCD[..]) {
            continue;
        }
        let record = tail.get(at..).unwrap_or_default();
        let (on_disk, total) = (u16_at(record, 8), u16_at(record, 10));
        let (size, offset) = (u32_at(record, 12), u32_at(record, 16));
        let mut entries = on_disk.max(total);
        let mut directory = size;
        if on_disk == 0xFFFF || total == 0xFFFF || size == 0xFFFF_FFFF || offset == 0xFFFF_FFFF {
            let here = start + at as u64;
            if let Some((count, bytes)) = zip64_end(reader, here, &u64_at).map_err(io)? {
                entries = entries.max(count);
                directory = directory.max(bytes);
            }
        }
        if entries > limits.entries || directory > limits.directory_bytes {
            return Err(ReadError::TooBig);
        }
    }
    Ok(())
}

/// The zip64 end record's entry count and directory size, through the locator just before the
/// end record at `eocd`; `None` when there is none.
fn zip64_end<R: Read + Seek>(
    reader: &mut R,
    eocd: u64,
    u64_at: &dyn Fn(&[u8], usize) -> u64,
) -> std::io::Result<Option<(u64, u64)>> {
    let Some(at) = eocd.checked_sub(20) else {
        return Ok(None);
    };
    let mut locator = [0u8; 20];
    reader.seek(SeekFrom::Start(at))?;
    if reader.read_exact(&mut locator).is_err() || locator.get(..4) != Some(&EOCD64_LOCATOR[..]) {
        return Ok(None);
    }
    let mut record = [0u8; 56];
    reader.seek(SeekFrom::Start(u64_at(&locator, 8)))?;
    if reader.read_exact(&mut record).is_err() || record.get(..4) != Some(&EOCD64[..]) {
        return Ok(None);
    }
    let entries = u64_at(&record, 24).max(u64_at(&record, 32));
    Ok(Some((entries, u64_at(&record, 40))))
}

/// The chats of an unzipped export's folder: its conversations files at the top or one folder
/// down, links never followed.
fn read_folder(
    top: &Dir,
    limits: Limits,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    // (where, its name): where is `None` for the top, else the folder's name.
    let mut found: Vec<(Option<OsString>, OsString)> = Vec::new();
    let mut folders: Vec<OsString> = Vec::new();
    let mut seen = 0usize;
    let mut look = |dir: &Dir, under: Option<&OsString>, folders: Option<&mut Vec<OsString>>| {
        let mut folders = folders;
        let _unread = dir.each(&mut |name, kind| {
            seen += 1;
            let text = name.to_string_lossy();
            match kind {
                Kind::Folder if !text.starts_with('.') => {
                    if let Some(folders) = folders.as_deref_mut() {
                        folders.push(name.to_owned());
                    }
                }
                Kind::File if is_conversations(&text) => {
                    found.push((under.cloned(), name.to_owned()));
                }
                Kind::Folder | Kind::File | Kind::Other => {}
            }
            seen < 10_000
        });
    };
    look(top, None, Some(&mut folders));
    for name in &folders {
        if let Ok(dir) = top.child(name) {
            look(&dir, Some(name), None);
        }
    }
    if found.is_empty() {
        return Err(ReadError::NotFound);
    }
    found.sort();
    let mut report = Report::default();
    let mut left = limits.bytes;
    for (under, name) in found {
        let file: File = match &under {
            Some(folder) => top.child(folder).and_then(|dir| dir.file(&name)),
            None => top.file(&name),
        }
        .map_err(|error| opened(&error))?;
        let mut read = Capped::new(BufReader::new(file), &mut left);
        if read_conversations(&mut read, &mut report, each)? == Flow::Stop {
            break;
        }
    }
    finish(report)
}

/// No chat found where conversations were: a shape Clauseo does not know.
fn finish(report: Report) -> Result<Report, ReadError> {
    if report.chats == 0 && report.empty == 0 && report.unknown > 0 {
        return Err(ReadError::UnknownShape);
    }
    Ok(report)
}

/// Whether a zip entry's name stays inside the folder it unpacks to: `/`-separated, relative,
/// no `\`, no `:`, no empty (but a folder's trailing), `.` or `..` part.
pub fn is_safe_name(name: &str) -> bool {
    if name.is_empty() || name.starts_with('/') || name.contains(['\\', ':', '\0']) {
        return false;
    }
    let trimmed = name.strip_suffix('/').unwrap_or(name);
    trimmed
        .split('/')
        .all(|part| !part.is_empty() && part != "." && part != "..")
}

/// Whether `name` (a path in a zip, or a file name) is a conversations file at most one
/// folder down: `conversations.json`, or `conversations` then `-` or `_` and digits, `.json`.
pub fn is_conversations(name: &str) -> bool {
    let parts: Vec<&str> = name.split('/').collect();
    if parts.len() > 2
        || parts
            .iter()
            .any(|p| p.starts_with("__MACOSX") || p.starts_with('.'))
    {
        return false;
    }
    let Some(file) = parts.last() else {
        return false;
    };
    let lower = file.to_ascii_lowercase();
    let Some(stem) = lower.strip_suffix(".json") else {
        return false;
    };
    let Some(rest) = stem.strip_prefix("conversations") else {
        return false;
    };
    rest.is_empty()
        || rest
            .strip_prefix(['-', '_'])
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// One conversations file's chats.
fn read_conversations(
    read: &mut dyn Read,
    report: &mut Report,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Flow, ReadError> {
    let mut flow = Flow::Go;
    let mut on_element = |bytes: &[u8]| {
        match parse_element(bytes) {
            Parsed::Chat(chat) if chat.messages.is_empty() => report.empty += 1,
            Parsed::Chat(chat) => {
                report.chats += 1;
                flow = each(*chat);
            }
            Parsed::Unknown => report.unknown += 1,
        }
        flow
    };
    let split = each_element(read, CHAT_MAX, &mut on_element)?;
    report.too_big += split.too_big;
    report.unknown += split.scalars;
    Ok(flow)
}

/// One element, read.
enum Parsed {
    Chat(Box<Chat>),
    Unknown,
}

/// Both apps' fields, so one parse tells whose an element is.
#[derive(Deserialize)]
struct Element {
    // ChatGPT
    #[serde(default)]
    mapping: Option<HashMap<String, chatgpt::Node>>,
    #[serde(default)]
    current_node: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    create_time: Option<f64>,
    #[serde(default)]
    update_time: Option<f64>,
    #[serde(default)]
    conversation_id: Option<String>,
    #[serde(default)]
    id: Option<String>,
    // Claude
    #[serde(default)]
    uuid: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    created_at: Option<String>,
    #[serde(default)]
    updated_at: Option<String>,
    #[serde(default)]
    chat_messages: Option<Vec<claude::Msg>>,
    #[serde(default)]
    messages: Option<Vec<claude::Msg>>,
}

fn parse_element(bytes: &[u8]) -> Parsed {
    let Ok(element) = serde_json::from_slice::<Element>(bytes) else {
        return Parsed::Unknown;
    };
    let chat = if let Some(mapping) = &element.mapping {
        let head = chatgpt::Head {
            id: element.conversation_id.as_deref().or(element.id.as_deref()),
            title: element.title.as_deref(),
            created: element.create_time,
            updated: element.update_time,
            current: element.current_node.as_deref(),
        };
        chatgpt::chat(&head, mapping)
    } else if let Some(msgs) = element.chat_messages.as_ref().or(element.messages.as_ref()) {
        let head = claude::Head {
            id: element.uuid.as_deref(),
            title: element.name.as_deref(),
            created: element.created_at.as_deref(),
            updated: element.updated_at.as_deref(),
        };
        claude::chat(&head, msgs)
    } else {
        None
    };
    chat.map_or(Parsed::Unknown, |chat| Parsed::Chat(Box::new(chat)))
}

/// A zip's failure as [`ReadError`].
fn zip_error(error: &ZipError) -> ReadError {
    match error {
        ZipError::Io(error) => io_error(error),
        ZipError::UnsupportedArchive(why) if why.contains("assword") => ReadError::Unsafe,
        ZipError::InvalidPassword => ReadError::Unsafe,
        _ => ReadError::Damaged,
    }
}

/// A reader that fails once the export's budget, shared by every file it reads, is spent.
struct Capped<'a, R> {
    inner: R,
    left: &'a mut u64,
}

impl<'a, R> Capped<'a, R> {
    const fn new(inner: R, left: &'a mut u64) -> Self {
        Self { inner, left }
    }
}

impl<R: Read> Read for Capped<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.inner.read(buf)?;
        let Some(left) = self.left.checked_sub(n as u64) else {
            *self.left = 0;
            return Err(std::io::Error::from(std::io::ErrorKind::FileTooLarge));
        };
        *self.left = left;
        Ok(n)
    }
}

#[cfg(test)]
#[path = "export_tests.rs"]
mod tests;
