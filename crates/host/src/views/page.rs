//! Reading the page a `show_view` call names, off the host thread. The path is relative to the
//! session's work folder, or a full path inside it (taken as the part after the folder, as the
//! folder is given or with its links followed), and must stay in it, links followed; the file is a
//! regular `.html` or `.htm` file of one link (no second name) of at most [`MAX_PAGE_BYTES`] of
//! UTF-8. Each refusal is a fixed English text the agent reads, so it can fix the call.
//!
//! The path is checked first, its links resolved; then the checked path is opened following no link
//! at all (`open.rs`), and the open file itself is checked, so a link an agent swaps in between is
//! never followed, and a pipe named like a page never blocks the read.

use std::fs::File;
use std::io::{self, Read as _};
use std::path::{Path, PathBuf};

use super::MAX_PAGE_BYTES;

/// The path was empty.
pub(crate) const EMPTY: &str = "Give the page's path inside your work folder, like \
     views/chronology.html.";
/// The path was a full path outside the work folder, or named a drive.
pub(crate) const NOT_RELATIVE: &str = "The path must be inside your work folder: give it from the \
     folder, like views/chronology.html, or as a full path inside it.";
/// The path held `..`.
pub(crate) const PARENT: &str = "The path must stay inside your work folder: leave out `..`.";
/// The path was over [`MAX_PATH_BYTES`].
pub(crate) const TOO_LONG: &str = "The path is too long. Use a shorter one inside views/.";
/// The name does not end `.html` or `.htm`.
pub(crate) const NOT_HTML: &str = "The page must be an .html or .htm file.";
/// Nothing is at the path.
pub(crate) const MISSING: &str = "There is no file at that path in your work folder. Write the \
     page first, then call show_view.";
/// The path leads out of the work folder through a link.
pub(crate) const OUTSIDE: &str = "The path leads outside your work folder. Write the page itself \
     in your work folder.";
/// The path is a folder or another kind of file.
pub(crate) const NOT_FILE: &str = "The path is not a file. Give the path of the page itself.";
/// The page is over [`MAX_PAGE_BYTES`].
pub(crate) const TOO_BIG: &str = "The page is over 1.5 MB. Make it smaller: keep the data it \
     needs and leave out the rest, then call show_view again.";
/// The page is not UTF-8.
pub(crate) const NOT_UTF8: &str = "The page is not valid UTF-8 text. Save it as UTF-8, then call \
     show_view again.";
/// A folder or the page became a link between the check and the open.
pub(crate) const CHANGED: &str = "The page changed while Clauseo was reading it. Write it once \
     more in your work folder, then call show_view again.";
/// The page is a second name (a hard link) of a file.
pub(crate) const LINKED: &str = "The page has a second name (a hard link). Write the page itself \
     in your work folder, then call show_view again.";
/// The page could not be read.
pub(crate) const UNREADABLE: &str = "Clauseo could not read the page. Write it again, then call \
     show_view.";

/// The longest path a call may name, in bytes.
pub(crate) const MAX_PATH_BYTES: usize = 1024;

/// A page read from the work folder.
pub(crate) struct Page {
    /// The view's name: the path's parts joined with `/`, lower-cased.
    pub(crate) name: String,
    /// The page.
    pub(crate) html: String,
}

/// Reads the page at `path` under `work`, or the refusal for the first rule it breaks.
pub(crate) fn read(work: &Path, path: &str) -> Result<Page, &'static str> {
    read_with(work, path, || {})
}

/// [`read`], running `between` after the path is checked and before the file is opened: the
/// window an agent could swap a link in (tests).
fn read_with(work: &Path, path: &str, between: impl FnOnce()) -> Result<Page, &'static str> {
    if path.len() > MAX_PATH_BYTES {
        return Err(TOO_LONG);
    }
    let root = dunce::canonicalize(work).map_err(|_gone| UNREADABLE)?;
    let inside = within(&[work, &root], path);
    let parts = parts(inside.as_deref().unwrap_or(path))?;
    let name = parts.join("/").to_lowercase();
    if !is_page_name(&name) {
        return Err(NOT_HTML);
    }
    let joined = parts
        .iter()
        .fold(root.clone(), |path, part| path.join(part));
    let resolved = resolve(&joined)?;
    if !resolved.starts_with(&root) {
        return Err(OUTSIDE);
    }
    let resolved_name = resolved.to_string_lossy().to_lowercase();
    if !is_page_name(&resolved_name) {
        return Err(NOT_HTML);
    }
    between();
    let file = open::open_inside(&root, &resolved)?;
    let html = read_capped(file)?;
    Ok(Page { name, html })
}

/// A full `path` inside one of `folders` (the work folder as given, then with its links
/// followed), as the part after the folder: its parts as they came, so a `..` among them is
/// still refused. None for any other path, which the rules then take as it is.
fn within(folders: &[&Path], path: &str) -> Option<String> {
    let full = Path::new(path);
    if !full.is_absolute() {
        return None;
    }
    folders.iter().find_map(|folder| {
        let rest = full.strip_prefix(folder).ok()?;
        let parts: Option<Vec<&str>> = rest.iter().map(|part| part.to_str()).collect();
        Some(parts?.join("/"))
    })
}

/// The path's parts: `/` and `\` both separate them, and empty and `.` parts drop out.
fn parts(path: &str) -> Result<Vec<&str>, &'static str> {
    if path.len() > MAX_PATH_BYTES {
        return Err(TOO_LONG);
    }
    if path.trim().is_empty() {
        return Err(EMPTY);
    }
    if path.starts_with(['/', '\\']) {
        return Err(NOT_RELATIVE);
    }
    let mut parts = Vec::new();
    for part in path.split(['/', '\\']) {
        match part {
            "" | "." => {}
            ".." => return Err(PARENT),
            // A drive (`C:`), a Windows stream (`a:b`) or a device prefix.
            part if part.contains(':') => return Err(NOT_RELATIVE),
            part if part.contains('\0') => return Err(MISSING),
            part => parts.push(part),
        }
    }
    if parts.is_empty() {
        return Err(EMPTY);
    }
    Ok(parts)
}

/// Whether `name` (lower-cased) ends `.html` or `.htm`, with something before it.
fn is_page_name(name: &str) -> bool {
    let file = name.rsplit(['/', '\\']).next().unwrap_or(name);
    [".html", ".htm"]
        .iter()
        .any(|end| file.len() > end.len() && file.ends_with(end))
}

/// `path` with every link followed: [`MISSING`] when nothing is there (a dangling link too).
fn resolve(path: &Path) -> Result<PathBuf, &'static str> {
    dunce::canonicalize(path).map_err(|error| {
        let kind = error.kind();
        if kind == io::ErrorKind::NotFound || kind == io::ErrorKind::NotADirectory {
            MISSING
        } else {
            UNREADABLE
        }
    })
}

/// The open `file`, when it is a regular file of one link, read at most one byte past
/// [`MAX_PAGE_BYTES`], as UTF-8.
fn read_capped(file: File) -> Result<String, &'static str> {
    let meta = file.metadata().map_err(|_unread| UNREADABLE)?;
    if !meta.is_file() {
        return Err(NOT_FILE);
    }
    #[cfg(unix)]
    let links = std::os::unix::fs::MetadataExt::nlink(&meta);
    #[cfg(windows)]
    let links = u64::from(crate::network_paths::link_count(&file).map_err(|_unread| UNREADABLE)?);
    if links != 1 {
        return Err(LINKED);
    }
    if meta.len() > MAX_PAGE_BYTES {
        return Err(TOO_BIG);
    }
    let mut bytes = Vec::with_capacity(usize::try_from(meta.len()).unwrap_or(0));
    // The file may grow after the size check: read no more than the cap allows.
    file.take(MAX_PAGE_BYTES.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(|_unread| UNREADABLE)?;
    if u64::try_from(bytes.len()).unwrap_or(u64::MAX) > MAX_PAGE_BYTES {
        return Err(TOO_BIG);
    }
    String::from_utf8(bytes).map_err(|_not_text| NOT_UTF8)
}

mod open;

#[cfg(test)]
mod tests;
