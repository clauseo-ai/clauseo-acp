//! "Bring over from other apps" on the actor (decision record 0066): `OtherApps` and
//! `PreviewChats` answered off the actor, the previews kept under a token for
//! [`PREVIEW_LASTS_MS`], and `ImportChats` sent to the matter's own thread (`chats.rs`), where a
//! turn that starts later waits its `before-turn` checkpoint behind the writes, so that
//! checkpoint records the documents as the lawyer's own change. The import holds the matter's
//! writer from its send until the thread answers, whatever the answer (`turn::hold_for_import`):
//! a relocate, an undo, a restore, a bring-in, another import and `ForgetMatter` are refused
//! meanwhile, so none joins the matter's thread on the actor while the import runs.
//!
//! An export is read only at a path the desktop admitted (one its picker returned this run); an
//! app's files only under the folders the desktop configured (`HostConfig::with_other_apps`).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use clauseo_chat_import::local::{read_sessions, session_files, session_files_after};
use clauseo_chat_import::{App, FILES_MAX, Flow, ReadError, Report};
use clauseo_protocol::{
    ChatApp, ChatPick, ChatPreview, ChatsFrom, ChatsMatter, ChatsRefusal, CommandId,
    CommandOutcome, ErrorCode, ImportChats, OtherAppsFound, QueryResult,
};
use futures::task::LocalSpawnExt as _;

use super::Actor;
use super::commands::CommandCtx;
use super::input::{MatterTag, Reply};
use crate::agent::codex::prepare::{Job, off_actor};
use crate::chats::{ChatSource, ChatsJob, refusal};
use crate::config::other_apps::AppFolders;
use crate::error::Error;
use crate::matter_worker::{MatterJob, MatterReply};

mod rows;

#[cfg(test)]
mod pages_tests;

/// How long a preview's token lasts.
pub(crate) const PREVIEW_LASTS_MS: i64 = 30 * 60 * 1000;

/// A preview or a count: an export of hundreds of MB is read whole, one chat at a time.
const READ_JOB: Job = Job {
    what: "chats preview",
    matter: None,
    wait: Duration::from_mins(15),
};

/// The previews not yet used, by token.
#[derive(Debug, Default, Clone)]
pub(crate) struct ChatPreviews(Arc<Mutex<HashMap<String, Pending>>>);

/// A preview's source and the keys it listed.
#[derive(Debug)]
struct Pending {
    source: ChatSource,
    keys: Vec<String>,
    at: i64,
}

impl ChatPreviews {
    fn keep(&self, token: String, pending: Pending) {
        let mut map = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let now = pending.at;
        map.retain(|_, kept| now.saturating_sub(kept.at) <= PREVIEW_LASTS_MS);
        map.insert(token, pending);
    }

    /// The preview `token` at `now`, if it is known and fresh; kept for another import.
    fn get(&self, token: &str, now: i64) -> Option<(ChatSource, Vec<String>)> {
        let map = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let pending = map.get(token)?;
        (now.saturating_sub(pending.at) <= PREVIEW_LASTS_MS)
            .then(|| (pending.source.clone(), pending.keys.clone()))
    }
}

/// The app of a wire `ChatApp`.
const fn app_of(app: ChatApp) -> App {
    match app {
        ChatApp::Chatgpt => App::ChatGpt,
        ChatApp::Claude => App::Claude,
        ChatApp::ClaudeCode => App::ClaudeCode,
        ChatApp::Codex => App::Codex,
    }
}

/// The wire's `ChatApp` of an app.
const fn wire_app(app: App) -> ChatApp {
    match app {
        App::ChatGpt => ChatApp::Chatgpt,
        App::Claude => ChatApp::Claude,
        App::ClaudeCode => ChatApp::ClaudeCode,
        App::Codex => ChatApp::Codex,
    }
}

/// The known matters' folders, with their names and how the rail shows the folder.
fn matter_folders(actor: &Actor) -> Vec<ChatsMatter> {
    actor
        .matters
        .values()
        .map(|entry| ChatsMatter {
            matter: entry.row.id,
            name: entry.row.name.clone(),
            folder: entry.row.folder_path.clone(),
        })
        .collect()
}

/// The first of `matters` whose folder records documents brought over, as the rail shows it.
fn chats_matter(matters: Vec<ChatsMatter>, homes: &[PathBuf]) -> Option<ChatsMatter> {
    matters
        .into_iter()
        .find(|m| clauseo_matters::has_added(Path::new(&m.folder)))
        .map(|m| ChatsMatter {
            folder: super::rail::folder_display(Path::new(&m.folder), homes),
            ..m
        })
}

/// `OtherApps`: counts off the actor.
pub(super) fn other_apps(actor: &Actor, reply: Reply<QueryResult>) {
    let folders = actor.wiring.other_apps.clone();
    let matters = matter_folders(actor);
    let homes = actor.home_spellings.clone();
    let place = super::documents::default_matters_dir(actor)
        .map(|dir| super::rail::folder_display(dir, &homes));
    spawn(actor, reply, READ_JOB, move || {
        let mut found = OtherAppsFound {
            into: chats_matter(matters, &homes),
            new_matter_place: place,
            ..OtherAppsFound::default()
        };
        if let Some(folders) = folders {
            let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
            let chats = |app, folder: &Path| {
                let (files, more) = session_files(app, folder, &|_| false);
                count(files.len().saturating_add(more))
            };
            found.codex_chats = chats(App::Codex, &folders.codex);
            found.claude_code_chats = chats(App::ClaudeCode, &folders.claude);
            let skills = super::settings::add_skills::app_skills;
            found.codex_skills = count(skills(&folders, clauseo_protocol::SkillApp::Codex).len());
            found.claude_code_skills =
                count(skills(&folders, clauseo_protocol::SkillApp::ClaudeCode).len());
        }
        Ok(QueryResult::OtherApps(found))
    });
}

/// `PreviewChats`: reads the source off the actor and lists its chats under a token.
pub(super) fn preview(actor: &mut Actor, from: ChatsFrom, reply: Reply<QueryResult>) {
    let wanted = match wanted(actor.wiring.other_apps.as_deref(), from) {
        Ok(wanted) => wanted,
        Err(error) => {
            let _gone = reply.send(Err(error));
            return;
        }
    };
    let token = match actor.ids.mint::<uuid::Uuid>(actor.now().wall) {
        Ok(token) => token.simple().to_string(),
        Err(error) => {
            let _gone = reply.send(Err(error));
            return;
        }
    };
    let at = actor.now().wall.as_millis();
    let kept = actor.chat_previews.clone();
    let into = chats_matter(matter_folders(actor), &[]);
    let into_folder = into.map(|m| PathBuf::from(&m.folder));
    spawn(actor, reply, READ_JOB, move || {
        let added = added_in(into_folder.as_deref());
        let answer = list(wanted, &added, &kept, token, at);
        Ok(QueryResult::ChatPreview(answer))
    });
}

/// What a preview reads, before any disk is touched.
enum Wanted {
    /// An export at its path.
    Export(PathBuf),
    /// An app's session files under its folder.
    App { app: App, folder: PathBuf },
}

/// Where `from` reads: an export at its path, or the app's session files (`None` when the
/// desktop configured no folders).
fn wanted(folders: Option<&AppFolders>, from: ChatsFrom) -> Result<Option<Wanted>, Error> {
    match from {
        ChatsFrom::Export(path) => {
            let path = PathBuf::from(path);
            if !path.is_absolute() {
                return Err(Error::refused(
                    ErrorCode::CommandInvalid,
                    "an export path is absolute",
                ));
            }
            Ok(Some(Wanted::Export(path)))
        }
        ChatsFrom::App(ChatApp::Chatgpt | ChatApp::Claude) => Err(Error::refused(
            ErrorCode::CommandInvalid,
            "ChatGPT's and Claude's chats come from their export",
        )),
        ChatsFrom::App(app @ (ChatApp::ClaudeCode | ChatApp::Codex)) => {
            let Some(folders) = folders else {
                return Ok(None);
            };
            let app = app_of(app);
            let folder = if app == App::Codex {
                folders.codex.clone()
            } else {
                folders.claude.clone()
            };
            Ok(Some(Wanted::App { app, folder }))
        }
    }
}

/// The keys the matter `into` holds; none when it is unknown or its record does not read (the
/// import itself refuses such a record).
fn added_in(into: Option<&Path>) -> HashSet<String> {
    match into.map(clauseo_matters::added_keys) {
        Some(Ok(keys)) => keys.into_iter().collect(),
        Some(Err(error)) => {
            tracing::warn!(
                error = %crate::log_file::Cause(&error),
                "the matter's record of chats brought over does not read"
            );
            HashSet::new()
        }
        None => HashSet::new(),
    }
}

/// The preview's answer: the chats read, at most [`clauseo_protocol::CHATS_SHOWN_MAX`]
/// ([`rows::Rows`]), marked when the matter holds them; kept under `token` unless none. An
/// app's session files are read page by page ([`app_pages`]).
fn list(
    wanted: Option<Wanted>,
    added: &HashSet<String>,
    kept: &ChatPreviews,
    token: String,
    at: i64,
) -> ChatPreview {
    let mut rows = rows::Rows::new();
    let (source, read) = match wanted {
        None => {
            return ChatPreview::Refused {
                why: ChatsRefusal::NothingFound,
            };
        }
        Some(Wanted::Export(path)) => {
            let source = ChatSource::Export(path);
            let read = source.read(&mut |chat| {
                rows.add(chat, &|key| added.contains(key));
                Flow::Go
            });
            (source, read)
        }
        Some(Wanted::App { app, folder }) => {
            let (files, read) = app_pages(app, &folder, added, FILES_MAX, &mut rows);
            (ChatSource::App { app, folder, files }, read)
        }
    };
    let report = match read {
        Ok(report) => report,
        Err(error) => {
            tracing::info!(code = error.code(), "a chats preview found nothing to list");
            return ChatPreview::Refused {
                why: refusal(error),
            };
        }
    };
    let (rows, more, long) = rows.finish();
    if rows.is_empty() {
        return ChatPreview::Refused {
            why: ChatsRefusal::NothingFound,
        };
    }
    let keys = rows.iter().map(|row| row.key.clone()).collect();
    kept.keep(token.clone(), Pending { source, keys, at });
    let left_out = report.empty + report.too_big + report.unknown + long;
    ChatPreview::Found {
        token,
        chats: rows,
        more: u32::try_from(more).unwrap_or(u32::MAX),
        left_out: u32::try_from(left_out).unwrap_or(u32::MAX),
    }
}

/// Reads an app's session files page by page (`session_files_after`), the chats not brought
/// over first, until the list is full or no file is left, so files that hold no chat (empty,
/// too big, another shape) never stand in front of older chats; answers the files read, for the
/// import to read again, and the read's report. Files left unread count in the rows' `more`.
fn app_pages(
    app: App,
    folder: &Path,
    added: &HashSet<String>,
    page: usize,
    rows: &mut rows::Rows,
) -> (Vec<PathBuf>, Result<Report, ReadError>) {
    let done = |key: &str| added.contains(key);
    let mut files: Vec<PathBuf> = Vec::new();
    let mut report = Report::default();
    let mut after = None;
    loop {
        let page = session_files_after(app, folder, &done, page, after.as_ref());
        let read = read_sessions(app, folder, &page.files, &mut |chat| {
            rows.add(chat, &done);
            Flow::Go
        });
        match read {
            Ok(got) => {
                report.chats += got.chats;
                report.empty += got.empty;
                report.too_big += got.too_big;
                report.unknown += got.unknown;
            }
            Err(error) => return (files, Err(error)),
        }
        files.extend(page.files);
        if page.more == 0 || page.last.is_none() || rows.full() {
            rows.unread(page.more);
            return (files, Ok(report));
        }
        after = page.last;
    }
}

/// Runs `work` off the actor and sends its answer to `reply`.
fn spawn(
    actor: &Actor,
    reply: Reply<QueryResult>,
    job: Job,
    work: impl FnOnce() -> Result<QueryResult, Error> + Send + 'static,
) {
    let clock = Arc::clone(&actor.clock);
    let spawned = actor.spawner.spawn_local(async move {
        let _gone = reply.send(off_actor(clock, job, work).await);
    });
    if let Err(error) = spawned {
        tracing::error!(%error, "the host pool refused a chats read");
    }
}

/// `ImportChats`: the preview's picked chats, written on the matter's thread; answered by
/// [`imported`].
pub(super) fn import(actor: &mut Actor, ctx: &CommandCtx, import: ImportChats) {
    if let Err(error) = send(actor, ctx.id, import) {
        actor.finish_command(ctx.id, Err(error));
    }
}

fn send(actor: &mut Actor, command: CommandId, import: ImportChats) -> Result<(), Error> {
    actor.check_matter(import.matter)?;
    if super::turn::writer_busy(actor, import.matter) {
        return Err(Error::refused(
            ErrorCode::MatterTurnRunning,
            "a turn, an undo, a restore or another import runs or waits in this matter",
        ));
    }
    let now = actor.now().wall.as_millis();
    let (source, listed) = actor.chat_previews.get(&import.token, now).ok_or_else(|| {
        Error::refused(
            ErrorCode::ChatsPreviewExpired,
            "the chats' preview is unknown or too old",
        )
    })?;
    let picked: HashSet<String> = match import.pick {
        ChatPick::All => listed.into_iter().collect(),
        ChatPick::Keys(keys) => {
            let listed: HashSet<String> = listed.into_iter().collect();
            keys.into_iter()
                .filter(|key| listed.contains(key))
                .collect()
        }
    };
    let job = MatterJob::ImportChats(Box::new(ChatsJob {
        source,
        picked,
        today_ms: now,
    }));
    actor
        .matter_worker(import.matter)?
        .send(job, MatterTag::ImportChats(command))?;
    actor.work.matter_jobs += 1;
    // Held until the matter's thread answers, whatever it answers (`imported`).
    super::turn::hold_for_import(actor, import.matter, command);
    Ok(())
}

/// The matter's thread answered `command`'s import.
pub(super) fn imported(actor: &mut Actor, command: CommandId, reply: MatterReply) {
    super::turn::release_import(actor, command);
    let result = if let MatterReply::ChatsImported(result) = reply {
        result.map(CommandOutcome::ChatsImported)
    } else {
        Err(Error::Internal(format!(
            "an import of chats got another job's reply: {}",
            reply.name()
        )))
    };
    if let Err(error) = &result {
        tracing::warn!(error = %crate::log_file::Cause(error), "an import of chats failed");
    }
    actor.finish_command(command, result);
}
