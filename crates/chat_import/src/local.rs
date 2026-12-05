//! The session files Codex and Claude Code keep on this computer, read in place:
//!
//! - Codex: `$CODEX_HOME` (else `~/.codex`), its `sessions/` (`YYYY/MM/DD/rollout-*.jsonl`) and
//!   `archived_sessions/`, with the thread names of `session_index.jsonl`.
//! - Claude Code: `$CLAUDE_CONFIG_DIR` (else `~/.claude`), `projects/<folder>/<session>.jsonl`;
//!   a helper agent's own files below a session's folder are not chats of the lawyer's.
//!
//! The app's own folder is opened where it is (a link to it is followed: the app or the lawyer
//! put it there); below it, no link is ever followed, at `sessions`, `projects` or any folder or
//! file inside them, nor at `session_index.jsonl` (`nofollow.rs`). Only regular files are read,
//! each capped on its open handle: a session file past [`FILE_MAX`] is skipped and counted,
//! the index read to [`INDEX_MAX`] bytes. At most [`FILES_MAX`] session files are listed: those
//! whose name says a chat not brought over yet first, then the newest name; the rest are
//! counted, and listed page by page after the last one listed ([`session_files_after`]).

use std::collections::HashMap;
use std::ffi::OsString;
use std::io::{BufReader, Read as _};
use std::path::{Path, PathBuf};

use crate::nofollow::{Dir, Kind, file_below};
use crate::{App, Chat, FILE_MAX, FILES_MAX, Flow, ReadError, Report, claude_code, codex};

/// The most bytes of Codex's `session_index.jsonl` read.
pub const INDEX_MAX: u64 = 64 * 1024 * 1024;

/// The most folders and files a listing looks at in one app's folder.
const VISITS_MAX: usize = 1_000_000;

/// Where an app keeps its files on this computer: its environment override when that is an
/// absolute path, else its folder in `home`.
pub fn app_folder(app: App, home: &Path, env: &dyn Fn(&str) -> Option<OsString>) -> PathBuf {
    let (var, default) = match app {
        App::Codex => ("CODEX_HOME", ".codex"),
        App::ClaudeCode | App::ChatGpt | App::Claude => ("CLAUDE_CONFIG_DIR", ".claude"),
    };
    env(var)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .unwrap_or_else(|| home.join(default))
}

/// The key a session file's name says its chat has (`codex:<id>`, `claude_code:<stem>`):
/// how a listing puts the chats not brought over yet first, before reading any.
pub fn key_in_name(app: App, name: &str) -> Option<String> {
    let id = match app {
        App::Codex => codex::id_in_name(name)?,
        App::ClaudeCode => name.strip_suffix(".jsonl").filter(|s| !s.is_empty())?,
        App::ChatGpt | App::Claude => return None,
    };
    Some(format!("{}:{id}", app.wire()))
}

/// A session file found, and its place in the listing: the chats not brought over first, then
/// the newest name (then the path, so no two files tie). A listing can start after one
/// ([`session_files_after`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mark {
    done: bool,
    name: String,
    path: PathBuf,
}

impl Mark {
    fn rank(&self) -> (bool, std::cmp::Reverse<&str>, &Path) {
        (
            self.done,
            std::cmp::Reverse(self.name.as_str()),
            self.path.as_path(),
        )
    }
}

impl Ord for Mark {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.rank().cmp(&other.rank())
    }
}

impl PartialOrd for Mark {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

/// One page of a listing: its files in rank order, how many more rank after them, and the last
/// one's place, to list the next page after it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    /// The page's files, in rank order.
    pub files: Vec<PathBuf>,
    /// How many files rank after them.
    pub more: usize,
    /// The last file's place, to list the next page after; `None` for an empty page.
    pub last: Option<Mark>,
}

/// The files found so far, at most [`FILES_MAX`] kept by rank, the rest counted.
struct Listing<'a> {
    app: App,
    max: usize,
    done: &'a dyn Fn(&str) -> bool,
    after: Option<&'a Mark>,
    kept: Vec<Mark>,
    dropped: usize,
    visits: usize,
}

impl Listing<'_> {
    fn add(&mut self, name: &str, path: PathBuf) {
        let done = key_in_name(self.app, name).is_some_and(|key| (self.done)(&key));
        let found = Mark {
            done,
            name: name.to_owned(),
            path,
        };
        if self.after.is_some_and(|after| found <= *after) {
            return;
        }
        self.kept.push(found);
        if self.kept.len() >= self.max.saturating_mul(2).max(1) {
            self.trim();
        }
    }

    /// Keeps the first `max`: not brought over first, then the newest name.
    fn trim(&mut self) {
        self.kept.sort();
        self.dropped += self.kept.len().saturating_sub(self.max);
        self.kept.truncate(self.max);
    }
}

/// The session files of `app` (Codex or Claude Code) under its folder `folder`: at most
/// [`FILES_MAX`], those whose name's key `done` does not take first, then newest name first;
/// and how many more there were.
pub fn session_files(
    app: App,
    folder: &Path,
    done: &dyn Fn(&str) -> bool,
) -> (Vec<PathBuf>, usize) {
    session_files_within(app, folder, done, FILES_MAX)
}

/// [`session_files`], listing at most `max`.
pub fn session_files_within(
    app: App,
    folder: &Path,
    done: &dyn Fn(&str) -> bool,
    max: usize,
) -> (Vec<PathBuf>, usize) {
    let listed = session_files_after(app, folder, done, max, None);
    (listed.files, listed.more)
}

/// The next page of [`session_files`]: at most `max` files ranked after `after` (from the
/// first with `None`), with how many more rank after them. A preview reads page after page
/// until its list is full, so files that hold no chat never hide older ones.
pub fn session_files_after(
    app: App,
    folder: &Path,
    done: &dyn Fn(&str) -> bool,
    max: usize,
    after: Option<&Mark>,
) -> Listed {
    let mut listing = Listing {
        app,
        max,
        done,
        after,
        kept: Vec::new(),
        dropped: 0,
        visits: 0,
    };
    if let Ok(root) = Dir::open(folder, true) {
        match app {
            App::Codex => {
                for sub in ["sessions", "archived_sessions"] {
                    if let Ok(dir) = root.child(sub.as_ref()) {
                        walk(&dir, 4, &mut listing, &|name| {
                            name.starts_with("rollout-") && has_jsonl(name)
                        });
                    }
                }
            }
            App::ClaudeCode => {
                if let Ok(projects) = root.child("projects".as_ref()) {
                    let mut folders: Vec<OsString> = Vec::new();
                    let _unread = projects.each(&mut |name, kind| {
                        if kind == Kind::Folder && !is_hidden(name) {
                            folders.push(name.to_owned());
                        }
                        folders.len() < VISITS_MAX
                    });
                    for name in folders {
                        if let Ok(project) = projects.child(&name) {
                            walk(&project, 1, &mut listing, &has_jsonl);
                        }
                    }
                }
            }
            App::ChatGpt | App::Claude => {}
        }
    }
    listing.trim();
    let last = listing.kept.last().cloned();
    let files = listing.kept.into_iter().map(|found| found.path).collect();
    Listed {
        files,
        more: listing.dropped,
        last,
    }
}

/// Adds the files in `dir` (down `depth` levels of folders) whose name `wanted` takes. Links,
/// hidden names and anything but folders and regular files are passed over.
fn walk(dir: &Dir, depth: usize, listing: &mut Listing<'_>, wanted: &dyn Fn(&str) -> bool) {
    if depth == 0 {
        return;
    }
    let mut folders: Vec<OsString> = Vec::new();
    let _unread = dir.each(&mut |name, kind| {
        listing.visits += 1;
        if let Some(text) = name.to_str()
            && !text.starts_with('.')
        {
            match kind {
                Kind::Folder => folders.push(name.to_owned()),
                Kind::File if wanted(text) => listing.add(text, dir.path().join(name)),
                Kind::File | Kind::Other => {}
            }
        }
        listing.visits < VISITS_MAX
    });
    for name in folders {
        if let Ok(sub) = dir.child(&name) {
            walk(&sub, depth - 1, listing, wanted);
        }
    }
}

fn is_hidden(name: &std::ffi::OsStr) -> bool {
    name.to_str().is_none_or(|text| text.starts_with('.'))
}

/// Codex's thread names, from `session_index.jsonl` in its folder: a regular file, never a
/// link, read to [`INDEX_MAX`] bytes. None when it does not open.
fn thread_names(root: &Dir) -> HashMap<String, String> {
    root.file("session_index.jsonl".as_ref())
        .map(|file| codex::names(&mut BufReader::new(file.take(INDEX_MAX))))
        .unwrap_or_default()
}

/// Reads the chats in `files` (from [`session_files`] for `app`), handing each to `each` until
/// it says [`Flow::Stop`]. `folder` is the app's folder (Codex's thread names are there); every
/// file is opened below it without following a link. A file that does not open, or is too
/// big, is counted and skipped.
pub fn read_sessions(
    app: App,
    folder: &Path,
    files: &[PathBuf],
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    let mut report = Report::default();
    let Ok(root) = Dir::open(folder, true) else {
        report.unknown = files.len() as u64;
        return Ok(report);
    };
    let names = if app == App::Codex {
        thread_names(&root)
    } else {
        HashMap::new()
    };
    for path in files {
        let opened = path
            .strip_prefix(folder)
            .ok()
            .and_then(|rel| file_below(&root, rel).ok());
        let Some(file) = opened else {
            report.unknown += 1;
            continue;
        };
        if file.metadata().map_or(true, |meta| meta.len() > FILE_MAX) {
            report.too_big += 1;
            continue;
        }
        let mut read = BufReader::new(file.take(FILE_MAX));
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        let read_one = match app {
            App::Codex => {
                let id = codex::id_in_name(name);
                let title = id.and_then(|id| names.get(id)).map(String::as_str);
                codex::chat(&mut read, id, title)
            }
            App::ClaudeCode => claude_code::chat(&mut read, name.strip_suffix(".jsonl")),
            App::ChatGpt | App::Claude => return Err(ReadError::NotFound),
        };
        let (chat, _long_lines) = match read_one {
            Ok(read) => read,
            Err(ReadError::Io) => {
                report.unknown += 1;
                continue;
            }
            Err(error) => return Err(error),
        };
        match chat {
            None => report.unknown += 1,
            Some(chat) if chat.messages.is_empty() => report.empty += 1,
            Some(chat) => {
                report.chats += 1;
                if each(chat) == Flow::Stop {
                    break;
                }
            }
        }
    }
    Ok(report)
}

/// Whether `name` ends in `.jsonl`, in any case.
fn has_jsonl(name: &str) -> bool {
    std::path::Path::new(name)
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("jsonl"))
}
