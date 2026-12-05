//! `PreviewBringIn` and `BringIn`: bringing a file or folder from elsewhere on the computer into
//! a matter (protocol `bring_in.rs`, matters `bring_in.rs`). The preview plans off the actor
//! and keeps the ready items under a fresh token for [`PREVIEW_LASTS_MS`]; `BringIn` takes them
//! once, refuses while the matter's writer is busy (a turn, an undo or a restore running or
//! waiting: a copy made during a turn would count as the agent's), and copies on the matter's
//! thread, where a turn that starts later waits its `before-turn` checkpoint behind the copy,
//! so that checkpoint records the copies as the lawyer's own change.
//!
//! The sources are checked here against the host's refused folders (the configured ones and the
//! data folder), every other matter's folder it knows, and the home folder; the desktop admits
//! `BringIn` only after its own native confirm (`crates/desktop/src/bring_in.rs`), so
//! nothing the page or the agent writes copies a file without the lawyer's yes. `PickBringIn`
//! (`bring_in/pick.rs`) previews the files the lawyer chose in the native file picker; its token
//! copies with no second confirm, since the page can neither fill the picker nor change what a
//! token holds.

mod pick;

pub(super) use pick::pick;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use clauseo_matters::{BringInPlace, Planned, PlannedSource, plan_bring_in};
use clauseo_protocol::{
    BringInItem, BringInPlan, BringInPreview, CommandId, CommandOutcome, ErrorCode, MatterId,
    QueryResult, check_bring_in_sources,
};
use futures::task::LocalSpawnExt as _;

use super::Actor;
use super::commands::CommandCtx;
use super::input::{Input, MatterTag, Reply};
use super::matters::{claimed_folders, refused_folders, settings_of};
use crate::agent::codex::prepare::{Job, off_actor};
use crate::config::bring_in::{BringInAsk, BringInAskItem};
use crate::error::Error;
use crate::matter_worker::{MatterJob, MatterReply};

/// How long a preview's token lasts.
pub(crate) const PREVIEW_LASTS_MS: i64 = 10 * 60 * 1000;

/// The job a preview runs as: a walk of at most `BRING_IN_FILES_MAX` files' stats.
const PREVIEW_JOB: Job = Job {
    what: "bring-in preview",
    matter: None,
    wait: Duration::from_secs(60),
};

/// The previews not yet used, by token, shared with the preview's thread that adds one, and
/// whether a file picker is open (one at a time).
#[derive(Debug, Default, Clone)]
pub(crate) struct BringIns(Arc<Mutex<HashMap<String, Pending>>>, Arc<AtomicBool>);

/// A preview's ready items.
#[derive(Debug)]
struct Pending {
    matter: MatterId,
    /// When it was made, in ms since the epoch.
    at: i64,
    items: Vec<Planned>,
    /// Whether its paths came from the native file picker, so no second confirm is asked.
    picked: bool,
}

impl BringIns {
    /// Keeps `pending` under `token`, dropping every preview over [`PREVIEW_LASTS_MS`] old.
    fn keep(&self, token: String, pending: Pending) {
        let mut map = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let now = pending.at;
        map.retain(|_, kept| now.saturating_sub(kept.at) <= PREVIEW_LASTS_MS);
        map.insert(token, pending);
    }

    /// Takes `token`'s items for `matter` at `now`, once, with whether the file picker chose
    /// them: `None` for a token unknown, used, another matter's or over [`PREVIEW_LASTS_MS`] old.
    fn take(&self, token: &str, matter: MatterId, now: i64) -> Option<(Vec<Planned>, bool)> {
        let mut map = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let pending = map.remove(token)?;
        let fresh = now.saturating_sub(pending.at) <= PREVIEW_LASTS_MS;
        (pending.matter == matter && fresh).then_some((pending.items, pending.picked))
    }
}

/// Where sources may not come from, as the actor knows it now, for `matter`.
struct Fences {
    settings: clauseo_matters::Settings,
    folder: PathBuf,
    refused: Vec<PathBuf>,
    others: Vec<PathBuf>,
    home: Option<PathBuf>,
}

fn fences(actor: &Actor, matter: MatterId) -> Result<Fences, Error> {
    let folder = PathBuf::from(&actor.check_matter(matter)?.row.folder_path);
    let others = claimed_folders(actor)
        .into_iter()
        .filter(|claimed| claimed.matter != matter)
        .map(|claimed| claimed.folder)
        .collect();
    Ok(Fences {
        settings: settings_of(actor),
        folder,
        refused: refused_folders(actor),
        others,
        home: actor.home.clone(),
    })
}

/// `PreviewBringIn`: plans `from` off the actor and answers `QueryResult::BringInPreview`.
pub(super) fn preview(
    actor: &mut Actor,
    matter: MatterId,
    from: Vec<String>,
    reply: Reply<QueryResult>,
) {
    let started = (|| {
        check_bring_in_sources(&from).map_err(|error| {
            Error::refused(
                ErrorCode::CommandInvalid,
                format!("PreviewBringIn: {error}"),
            )
        })?;
        let fences = fences(actor, matter)?;
        let now = actor.now().wall;
        let token: uuid::Uuid = actor.ids.mint(now)?;
        Ok((fences, token.to_string(), now.as_millis()))
    })();
    let (fences, token, at) = match started {
        Ok(started) => started,
        Err(error) => {
            let _gone = reply.send(Err(error));
            return;
        }
    };
    let kept = actor.bring_ins.clone();
    let clock = Arc::clone(&actor.clock);
    let work = move || {
        let place = BringInPlace {
            settings: &fences.settings,
            folder: &fences.folder,
            refused: &fences.refused,
            others: &fences.others,
            home: fences.home.as_deref(),
        };
        let planned = plan_bring_in(&place, &from);
        Ok(QueryResult::BringInPreview(answer(
            &kept, matter, token, at, planned, false,
        )))
    };
    let job = Job {
        matter: Some(matter),
        ..PREVIEW_JOB
    };
    let spawned = actor.spawner.spawn_local(async move {
        let _gone = reply.send(off_actor(clock, job, work).await);
    });
    if let Err(error) = spawned {
        tracing::error!(%error, "the host pool refused a bring-in preview");
    }
}

/// The preview's answer, keeping its ready items under `token`, `picked` when the file picker
/// chose them; with none ready it gives no token and nothing is kept.
fn answer(
    kept: &BringIns,
    matter: MatterId,
    token: String,
    at: i64,
    planned: Vec<PlannedSource>,
    picked: bool,
) -> BringInPreview {
    let mut ready = Vec::new();
    let items = planned
        .into_iter()
        .map(|source| {
            let plan = match source.plan {
                Ok(item) => {
                    let plan = BringInPlan::Ready {
                        to: item.to.clone(),
                        folder: item.folder,
                        files: item.files,
                        bytes: clauseo_protocol::Count::clamped(item.bytes),
                        left_out: item.left_out,
                        left_out_big: item.left_out_big,
                        left_out_names: item.left_out_names,
                    };
                    ready.push(item);
                    plan
                }
                Err(why) => BringInPlan::Refused { why },
            };
            BringInItem {
                from: source.named,
                name: source.name,
                plan,
            }
        })
        .collect();
    let token = (!ready.is_empty()).then(|| {
        kept.keep(
            token.clone(),
            Pending {
                matter,
                at,
                items: ready,
                picked,
            },
        );
        token
    });
    BringInPreview { token, items }
}

/// `BringIn`: the preview's items, once the desktop's confirm allows them off the actor
/// ([`on_confirmed`]), or at once for the file picker's, copied on the matter's thread;
/// answered by [`brought_in`].
pub(super) fn bring_in(actor: &mut Actor, ctx: &CommandCtx, matter: MatterId, token: &str) {
    if let Err(error) = ask(actor, ctx.id, matter, token) {
        actor.finish_command(ctx.id, Err(error));
    }
}

/// Refused while the matter's writer is busy: a copy made during a turn would be the agent's.
fn check_free(actor: &Actor, matter: MatterId) -> Result<(), Error> {
    if super::turn::writer_busy(actor, matter) {
        return Err(Error::refused(
            ErrorCode::MatterTurnRunning,
            "a turn, an undo or a restore runs or waits in this matter",
        ));
    }
    Ok(())
}

/// Takes the preview's items and asks the confirm about them on a thread of its own, which
/// posts [`Input::BringIn`] with the answer.
fn ask(actor: &mut Actor, command: CommandId, matter: MatterId, token: &str) -> Result<(), Error> {
    let name = actor.check_matter(matter)?.row.name.clone();
    check_free(actor, matter)?;
    let now = actor.now().wall.as_millis();
    let (items, picked) = actor.bring_ins.take(token, matter, now).ok_or_else(|| {
        Error::refused(
            ErrorCode::MatterBringInStale,
            "the preview is unknown, used, another matter's or too old",
        )
    })?;
    // The lawyer chose these in the native picker: asking again would ask the same thing.
    if picked {
        return send(actor, command, matter, items);
    }
    let ask = BringInAsk {
        matter: name,
        items: items
            .iter()
            .map(|item| BringInAskItem {
                from: item.from.display().to_string(),
                to: item.to.as_str().to_owned(),
                folder: item.folder,
                files: item.files,
            })
            .collect(),
    };
    let confirm = actor.wiring.bring_in_confirm.clone();
    let post = actor.post.clone();
    std::thread::Builder::new()
        .name("clauseo-bring-in-confirm".to_owned())
        .spawn(move || {
            // No confirm wired: nothing is copied unseen. A thread that dies first posts the
            // same decline as it unwinds, so the command never hangs.
            let mut answer = Answer {
                post,
                confirmed: Some(Confirmed {
                    command,
                    matter,
                    allowed: false,
                    items,
                }),
            };
            let allowed = confirm.is_some_and(|confirm| confirm.confirm(&ask));
            if let Some(confirmed) = &mut answer.confirmed {
                confirmed.allowed = allowed;
            }
        })
        .map_err(|error| Error::Internal(format!("starting the bring-in confirm: {error}")))?;
    Ok(())
}

/// A bring-in's confirm, answered.
#[derive(Debug)]
pub(crate) struct Confirmed {
    command: CommandId,
    matter: MatterId,
    allowed: bool,
    items: Vec<Planned>,
}

/// Posts its [`Confirmed`] when dropped: at the confirm thread's end, or as it unwinds.
struct Answer {
    post: async_channel::Sender<Input>,
    confirmed: Option<Confirmed>,
}

impl Drop for Answer {
    fn drop(&mut self) {
        if let Some(confirmed) = self.confirmed.take() {
            let _gone = self.post.try_send(Input::BringIn(Box::new(confirmed)));
        }
    }
}

/// The confirm answered: declined, `matter.bring_in_declined`; allowed, the writer is checked
/// again (a turn may have started while the dialog was open) and the copy sent.
pub(crate) fn on_confirmed(actor: &mut Actor, confirmed: Confirmed) {
    let Confirmed {
        command,
        matter,
        allowed,
        items,
    } = confirmed;
    let sent = if allowed {
        send(actor, command, matter, items)
    } else {
        Err(Error::refused(
            ErrorCode::MatterBringInDeclined,
            "the lawyer chose Cancel in the confirm",
        ))
    };
    if let Err(error) = sent {
        actor.finish_command(command, Err(error));
    }
}

fn send(
    actor: &mut Actor,
    command: CommandId,
    matter: MatterId,
    items: Vec<Planned>,
) -> Result<(), Error> {
    let fences = fences(actor, matter)?;
    check_free(actor, matter)?;
    let job = MatterJob::BringIn {
        items,
        refused: fences.refused,
        others: fences.others,
        home: fences.home,
    };
    actor
        .matter_worker(matter)?
        .send(job, MatterTag::BringIn(command))?;
    actor.work.matter_jobs += 1;
    Ok(())
}

/// The matter's thread answered `command`'s copy.
pub(super) fn brought_in(actor: &mut Actor, command: CommandId, reply: MatterReply) {
    let result = if let MatterReply::BroughtIn(result) = reply {
        result.map(|()| CommandOutcome::Done)
    } else {
        Err(Error::Internal(format!(
            "a bring-in got another job's reply: {}",
            reply.name()
        )))
    };
    if let Err(error) = &result {
        tracing::warn!(error = %crate::log_file::Cause(error), "a bring-in failed");
    }
    actor.finish_command(command, result);
}
