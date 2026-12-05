//! The blocking part of an answer: the matter's marker, the file inside its folder and of a
//! type that previews, its tag, and the bytes asked for. Runs on a thread of its own, bounded
//! (`open::bounded`), never on the async runtime.

use std::io::{Read as _, Seek as _, SeekFrom};
use std::time::UNIX_EPOCH;

use super::route::Asked;
use crate::open::{LocatedFile, MarkerCheck, check_document};

/// The types a preview reads, lower case, without the dot, with the media type each is served
/// as. Every one is also in `open::DOCUMENT_TYPES`, which `check_document` holds a file to.
/// The window's own list (`ui/app/src/room/preview/which.ts`) is checked against this one.
pub(crate) const PREVIEW_TYPES: [(&str, &str); 2] = [
    ("pdf", "application/pdf"),
    (
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
];

/// The largest file served whole, with no range asked: a Word document is read whole.
pub(crate) const WHOLE_MAX: u64 = 64 * 1024 * 1024;

/// The longest range served in one answer.
pub(crate) const RANGE_MAX: u64 = 16 * 1024 * 1024;

/// What a request gets: the file's media type, length and tag, the range served (`None`: all
/// of it) and its bytes.
#[derive(Debug)]
pub(crate) struct Served {
    pub(crate) media: &'static str,
    pub(crate) len: u64,
    pub(crate) tag: String,
    pub(crate) range: Option<(u64, u64)>,
    pub(crate) bytes: Vec<u8>,
}

/// Why a routed request gets no bytes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Failed {
    /// 404: not a paper the host knows, not in its matter's folder, or not there now.
    Gone,
    /// 415: a paper of a type no preview reads.
    NotPreviewed,
    /// 412: the file changed since the window took its tag.
    Changed,
    /// 416: the range is not in the file, or longer than [`RANGE_MAX`]; the file's length.
    BadRange(u64),
    /// 413: too large to serve whole.
    TooLarge,
    /// 503: the folder did not answer in time.
    Late,
}

/// The file's tag: its length and its modification time in nanoseconds, in hex. A save, an
/// accept or the agent's edit changes it.
pub(crate) fn tag_of(len: u64, modified_ns: u128) -> String {
    format!("{len:x}-{modified_ns:x}")
}

/// Reads what `asked` wants of the located file, after `check` (the matter's marker).
pub(crate) fn read(
    located: &LocatedFile,
    check: &MarkerCheck,
    asked: &Asked,
) -> Result<Served, Failed> {
    check(&located.folder, located.matter).map_err(|_refused| Failed::Gone)?;
    let document =
        check_document(&located.path, &located.folder).map_err(|_refused| Failed::Gone)?;
    let media = PREVIEW_TYPES
        .iter()
        .find(|(kind, _)| *kind == document.kind)
        .map(|(_, media)| *media)
        .ok_or(Failed::NotPreviewed)?;
    let mut file = std::fs::File::open(&document.path).map_err(|_refused| Failed::Gone)?;
    let metadata = file.metadata().map_err(|_refused| Failed::Gone)?;
    let len = metadata.len();
    let modified_ns = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_nanos());
    let tag = tag_of(len, modified_ns);
    if asked.tag.as_ref().is_some_and(|asked| *asked != tag) {
        return Err(Failed::Changed);
    }
    let range = match asked.want {
        None if len > WHOLE_MAX => return Err(Failed::TooLarge),
        None => None,
        Some(want) => {
            let (start, end) = want.resolve(len).ok_or(Failed::BadRange(len))?;
            if end - start + 1 > RANGE_MAX {
                return Err(Failed::BadRange(len));
            }
            Some((start, end))
        }
    };
    let (start, count) = range.map_or((0, len), |(start, end)| (start, end - start + 1));
    let mut bytes = vec![0; usize::try_from(count).map_err(|_refused| Failed::TooLarge)?];
    file.seek(SeekFrom::Start(start))
        .map_err(|_refused| Failed::Gone)?;
    // a file cut short since its length was read has changed under the window
    file.read_exact(&mut bytes)
        .map_err(|_refused| Failed::Changed)?;
    Ok(Served {
        media,
        len,
        tag,
        range,
        bytes,
    })
}
