//! The blocking part of an answer: the file opened once inside its matter's folder, checked on
//! the open handle (`held.rs`), its tag, and the bytes asked for. Runs on a thread of its own,
//! bounded (`open::bounded`), never on the async runtime.

use std::io::{Read as _, Seek as _, SeekFrom};

use super::held;
use super::route::Asked;
use crate::open::LocatedFile;

/// The types a preview reads, lower case, without the dot, with the media type each is served
/// as. Every one is also in `open::DOCUMENT_TYPES`, the types `open_file` opens.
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
    /// 429: the folder's reads are all taken and its queue full; the same request may come again.
    Busy,
}

/// Reads what `asked` wants of the located file: opened once and checked on the open handle
/// (`held.rs`), its tag taken from the handle before the bytes and again after them, so a file
/// changed while it was read is [`Failed::Changed`], never a mix of two versions.
pub(crate) fn read(located: &LocatedFile, asked: &Asked) -> Result<Served, Failed> {
    read_with(located, asked, || {})
}

/// [`read`], with `between` run after the first sample of the tag and before the bytes are read
/// (the tests' rewrite while a range is read).
pub(crate) fn read_with(
    located: &LocatedFile,
    asked: &Asked,
    between: impl FnOnce(),
) -> Result<Served, Failed> {
    let held = held::open(&located.folder, &located.path, located.matter)?;
    let (mut file, len, tag) = (held.file, held.len, held.tag);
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
    between();
    let (start, count) = range.map_or((0, len), |(start, end)| (start, end - start + 1));
    let mut bytes = vec![0; usize::try_from(count).map_err(|_refused| Failed::TooLarge)?];
    file.seek(SeekFrom::Start(start))
        .map_err(|_refused| Failed::Gone)?;
    // a file cut short since its length was read has changed under the window
    file.read_exact(&mut bytes)
        .map_err(|_refused| Failed::Changed)?;
    // and one written to while it was read has another identity now
    if held::tag_of(&file)? != tag {
        return Err(Failed::Changed);
    }
    Ok(Served {
        media: held.media,
        len,
        tag,
        range,
        bytes,
    })
}
