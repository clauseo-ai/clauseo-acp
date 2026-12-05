//! The session files Codex and Claude Code keep on this computer, read in place:
//!
//! - Codex: `$CODEX_HOME` (else `~/.codex`), its `sessions/` (`YYYY/MM/DD/rollout-*.jsonl`) and
//!   `archived_sessions/`, with the thread names of `session_index.jsonl`.
//! - Claude Code: `$CLAUDE_CONFIG_DIR` (else `~/.claude`), `projects/<folder>/<session>.jsonl`;
//!   a helper agent's own files below a session's folder are not chats of the lawyer's.
//!
//! Links are never followed; a file past [`FILE_MAX`] is skipped and counted; at most
//! [`FILES_MAX`] files are read, newest name first.

use std::ffi::OsString;
use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};

use crate::{App, Chat, FILE_MAX, FILES_MAX, Flow, ReadError, Report, claude_code, codex};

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

/// The session files of `app` (Codex or Claude Code) under its folder `folder`, newest name
/// first, at most [`FILES_MAX`]; and how many more there were.
pub fn session_files(app: App, folder: &Path) -> (Vec<PathBuf>, usize) {
    let mut files = Vec::new();
    match app {
        App::Codex => {
            for sub in ["sessions", "archived_sessions"] {
                walk(&folder.join(sub), 4, &mut files, &|name| {
                    name.starts_with("rollout-") && has_jsonl(name)
                });
            }
        }
        App::ClaudeCode => {
            let Ok(projects) = std::fs::read_dir(folder.join("projects")) else {
                return (files, 0);
            };
            for project in projects.flatten() {
                if project.file_type().is_ok_and(|t| t.is_dir()) {
                    walk(&project.path(), 1, &mut files, &|name| has_jsonl(name));
                }
            }
        }
        App::ChatGpt | App::Claude => {}
    }
    files.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
    let more = files.len().saturating_sub(FILES_MAX);
    files.truncate(FILES_MAX);
    (files, more)
}

/// Adds the files under `dir` (down `depth` levels) whose name `wanted` takes. Links and
/// hidden names are skipped.
fn walk(dir: &Path, depth: usize, files: &mut Vec<PathBuf>, wanted: &dyn Fn(&str) -> bool) {
    if depth == 0 || files.len() > FILES_MAX * 2 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name.starts_with('.') || kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            walk(&entry.path(), depth - 1, files, wanted);
        } else if kind.is_file() && wanted(name) {
            files.push(entry.path());
        }
    }
}

/// Reads the chats in `files` (from [`session_files`] for `app`), handing each to `each` until
/// it says [`Flow::Stop`]. `folder` is the app's folder (Codex's thread names are there). A
/// file that does not open, or is too big, is counted and skipped.
pub fn read_sessions(
    app: App,
    folder: &Path,
    files: &[PathBuf],
    each: &mut dyn FnMut(Chat) -> Flow,
) -> Result<Report, ReadError> {
    let names = if app == App::Codex {
        File::open(folder.join("session_index.jsonl"))
            .map(|file| codex::names(&mut BufReader::new(file)))
            .unwrap_or_default()
    } else {
        std::collections::HashMap::new()
    };
    let mut report = Report::default();
    for path in files {
        let Ok(meta) = std::fs::symlink_metadata(path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        if meta.len() > FILE_MAX {
            report.too_big += 1;
            continue;
        }
        let Ok(file) = File::open(path) else {
            report.unknown += 1;
            continue;
        };
        let mut read = BufReader::new(file);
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
