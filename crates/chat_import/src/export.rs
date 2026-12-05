//! A `ChatGPT` or Claude data export the lawyer picked: the `.zip` the email links to, the folder
//! it unzips to, or one conversations file. The chats are in `conversations.json` (`ChatGPT`'s
//! newer exports split it into `conversations-000.json`, `conversations-001.json`, ...), at the
//! top or one folder down. Each file is a JSON array of conversations, read one at a time
//! ([`crate::array`]); each element's shape says whose it is (`ChatGPT`'s has `mapping`, Claude's
//! `chat_messages` or `messages`).

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

use serde::Deserialize;
use zip::ZipArchive;
use zip::result::ZipError;

use crate::array::{each_element, io_error};
use crate::{CHAT_MAX, Chat, ENTRY_MAX, Flow, ReadError, Report, ZIP_ENTRIES_MAX, chatgpt, claude};

/// Reads every chat in the export at `path`, handing each to `each` until it says
/// [`Flow::Stop`]. See the module for what `path` may be.
pub fn read_export(path: &Path, each: &mut dyn FnMut(Chat) -> Flow) -> Result<Report, ReadError> {
    let meta = std::fs::symlink_metadata(path).map_err(|_gone| ReadError::NotFound)?;
    if meta.file_type().is_symlink() {
        return Err(ReadError::Unsafe);
    }
    if meta.is_dir() {
        return read_folder(path, each);
    }
    let file = File::open(path).map_err(|_gone| ReadError::NotFound)?;
    let is_json = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"));
    if is_json {
        let mut report = Report::default();
        let mut read = Capped::new(BufReader::new(file));
        read_conversations(&mut read, &mut report, each)?;
        return finish(report);
    }
    read_zip(file, each)
}

/// The chats of a zip: its names checked first, then each conversations entry streamed.
pub fn read_zip<R: Read + std::io::Seek>(
    reader: R,
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    let mut archive = ZipArchive::new(reader).map_err(|error| zip_error(&error))?;
    if archive.len() > ZIP_ENTRIES_MAX {
        return Err(ReadError::TooBig);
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
    for (_, index) in found {
        let entry = archive.by_index(index).map_err(|error| zip_error(&error))?;
        if entry.encrypted() || entry.is_symlink() {
            return Err(ReadError::Unsafe);
        }
        if entry.size() > ENTRY_MAX {
            return Err(ReadError::TooBig);
        }
        let mut read = Capped::new(entry);
        if read_conversations(&mut read, &mut report, each)? == Flow::Stop {
            break;
        }
    }
    finish(report)
}

/// The chats of an unzipped export's folder: its conversations files at the top or one folder
/// down, links never followed.
fn read_folder(top: &Path, each: &mut dyn FnMut(Chat) -> Flow) -> Result<Report, ReadError> {
    let mut found: Vec<PathBuf> = Vec::new();
    let mut folders = vec![(top.to_path_buf(), 0)];
    while let Some((dir, depth)) = folders.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten().take(10_000) {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let name = entry.file_name().to_string_lossy().into_owned();
            if kind.is_dir() && depth == 0 && !name.starts_with('.') {
                folders.push((entry.path(), 1));
            } else if kind.is_file() && is_conversations(&name) {
                found.push(entry.path());
            }
        }
    }
    if found.is_empty() {
        return Err(ReadError::NotFound);
    }
    found.sort();
    let mut report = Report::default();
    for path in found {
        let file = File::open(&path).map_err(|error| io_error(&error))?;
        let mut read = Capped::new(BufReader::new(file));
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

/// A reader that fails past [`ENTRY_MAX`] bytes, counted as they come out.
struct Capped<R> {
    inner: R,
    seen: u64,
}

impl<R> Capped<R> {
    const fn new(inner: R) -> Self {
        Self { inner, seen: 0 }
    }
}

impl<R: Read> Read for Capped<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.seen = self.seen.saturating_add(n as u64);
        if self.seen > ENTRY_MAX {
            return Err(std::io::Error::from(std::io::ErrorKind::FileTooLarge));
        }
        Ok(n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_that_leave_the_folder_are_unsafe() {
        for name in [
            "../x.json",
            "a/../../x",
            "/etc/x",
            "C:/x",
            "a\\b",
            "a//b",
            "./a",
        ] {
            assert!(!is_safe_name(name), "{name}");
        }
        for name in ["conversations.json", "export/", "a/b/c.png"] {
            assert!(is_safe_name(name), "{name}");
        }
    }

    #[test]
    fn conversations_files_by_name() {
        for name in [
            "conversations.json",
            "x/Conversations-000.json",
            "conversations_1.json",
        ] {
            assert!(is_conversations(name), "{name}");
        }
        for name in [
            "a/b/conversations.json",
            "conversations-.json",
            "__MACOSX/conversations.json",
        ] {
            assert!(!is_conversations(name), "{name}");
        }
    }
}
