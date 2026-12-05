//! "Bring over from other apps" on the actor (decision record 0066): `OtherApps` and
//! `PreviewChats` answered off the actor, the previews kept under a token for
//! [`PREVIEW_LASTS_MS`], and `ImportChats` sent to the matter's own thread (`chats.rs`), where a
//! turn that starts later waits its `before-turn` checkpoint behind the writes, so that
//! checkpoint records the documents as the lawyer's own change.
//!
//! An export is read only at a path the desktop admitted (one its picker returned this run); an
//! app's files only under the folders the desktop configured (`HostConfig::with_other_apps`).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use clauseo_chat_import::local::session_files;
use clauseo_chat_import::{App, Flow};
use clauseo_protocol::{
    CHATS_SHOWN_MAX, ChatApp, ChatPick, ChatPreview, ChatRow, ChatsFrom, ChatsMatter, ChatsRefusal,
    CommandId, CommandOutcome, ErrorCode, ImportChats, OtherAppsFound, QueryResult, Timestamp,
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
            found.codex_chats = count(session_files(App::Codex, &folders.codex).0.len());
            found.claude_code_chats =
                count(session_files(App::ClaudeCode, &folders.claude).0.len());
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
    let source = match source_of(actor.wiring.other_apps.as_deref(), from) {
        Ok(source) => source,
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
        let answer = list(source, into_folder.as_deref(), &kept, token, at);
        Ok(QueryResult::ChatPreview(answer))
    });
}

/// Where `from` reads: an export at its path, or the app's session files (none listed when the
/// desktop configured no folders).
fn source_of(folders: Option<&AppFolders>, from: ChatsFrom) -> Result<Option<ChatSource>, Error> {
    match from {
        ChatsFrom::Export(path) => {
            let path = PathBuf::from(path);
            if !path.is_absolute() {
                return Err(Error::refused(
                    ErrorCode::CommandInvalid,
                    "an export path is absolute",
                ));
            }
            Ok(Some(ChatSource::Export(path)))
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
            let (files, _more) = session_files(app, &folder);
            Ok(Some(ChatSource::App { app, folder, files }))
        }
    }
}

/// The preview's answer: every chat read, newest first, marked when the matter `into` holds
/// it; kept under `token` unless none.
fn list(
    source: Option<ChatSource>,
    into: Option<&Path>,
    kept: &ChatPreviews,
    token: String,
    at: i64,
) -> ChatPreview {
    let Some(source) = source else {
        return ChatPreview::Refused {
            why: ChatsRefusal::NothingFound,
        };
    };
    let added: HashSet<String> = match into.map(clauseo_matters::added_keys) {
        Some(Ok(keys)) => keys.into_iter().collect(),
        Some(Err(error)) => {
            // The import itself refuses such a record; the list marks nothing meanwhile.
            tracing::warn!(error = %crate::log_file::Cause(&error), "the matter's record of chats brought over does not read");
            HashSet::new()
        }
        None => HashSet::new(),
    };
    let mut rows: Vec<ChatRow> = Vec::new();
    let read = source.read(&mut |chat| {
        let key = chat.key();
        let started = chat.created_ms.or(chat.updated_ms);
        rows.push(ChatRow {
            imported: added.contains(&key),
            key,
            app: wire_app(chat.app),
            title: chat.title,
            started: started.and_then(|ms| Timestamp::new(ms).ok()),
            messages: u32::try_from(chat.messages.len()).unwrap_or(u32::MAX),
        });
        Flow::Go
    });
    let report = match read {
        Ok(report) => report,
        Err(error) => {
            tracing::info!(code = error.code(), "a chats preview found nothing to list");
            return ChatPreview::Refused {
                why: refusal(error),
            };
        }
    };
    if rows.is_empty() {
        return ChatPreview::Refused {
            why: ChatsRefusal::NothingFound,
        };
    }
    rows.sort_by_key(|row| std::cmp::Reverse(row.started));
    let mut seen = HashSet::new();
    rows.retain(|row| seen.insert(row.key.clone()));
    let more = rows.len().saturating_sub(CHATS_SHOWN_MAX);
    rows.truncate(CHATS_SHOWN_MAX);
    let keys = rows.iter().map(|row| row.key.clone()).collect();
    kept.keep(token.clone(), Pending { source, keys, at });
    let left_out = report.empty + report.too_big + report.unknown;
    ChatPreview::Found {
        token,
        chats: rows,
        more: u32::try_from(more).unwrap_or(u32::MAX),
        left_out: u32::try_from(left_out).unwrap_or(u32::MAX),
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
            "a turn, an undo or a restore runs or waits in this matter",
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
    Ok(())
}

/// The matter's thread answered `command`'s import.
pub(super) fn imported(actor: &mut Actor, command: CommandId, reply: MatterReply) {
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
