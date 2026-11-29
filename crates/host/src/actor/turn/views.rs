//! A `show_view` call on the host thread (`views/relay.rs` hands it over). The call must come
//! from the thread's live launch while a turn runs; then the `ViewChecker` checks the page on
//! the pool, never on the actor, and when it answers, while the same turn still runs, a page
//! the check passed or could not check is committed as a blob with `InteractiveViewShown` (its
//! version one past the name's latest in the thread's view), and the call is answered once the
//! commit is durable. A page the check stopped (`Hung`, `Refused`), or whose turn ended while it
//! was checked, commits nothing. A launch that ends aborts its check.

use std::sync::Arc;

use clauseo_protocol::{
    CompactString, InteractiveViewShown, StreamId, ThreadId, TurnId, ViewChecked,
};
use clauseo_store::BlobIn;
use futures::channel::oneshot;
use futures::future::Abortable;

use super::super::Actor;
use super::super::input::Input;
use super::out::Out;
use super::{Then, state};
use crate::config::SessionKey;
use crate::pipeline::Failure;
use crate::views::{
    ENDED, NO_TURN, NOT_SAVED, Outcome, ShowAnswer, ShowCall, Shown, ViewCheckReport,
    ViewCheckRequest,
};

/// What the view path posts to the actor.
pub(crate) enum ViewInput {
    /// A relay's `show_view` call.
    Show(ShowCall),
    /// A check answered (`None`: the launch ended and aborted it).
    Checked {
        pending: Pending,
        report: Option<ViewCheckReport>,
    },
}

/// A call whose check runs: what its commit needs.
pub(crate) struct Pending {
    session: SessionKey,
    turn: TurnId,
    name: String,
    title: String,
    blob: BlobIn,
    reply: oneshot::Sender<ShowAnswer>,
}

/// A commit of a view waiting to be durable, and its answer.
pub(crate) struct Committing {
    reply: oneshot::Sender<ShowAnswer>,
    shown: Shown,
}

impl std::fmt::Debug for Committing {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Committing")
            .field("version", &self.shown.version)
            .finish_non_exhaustive()
    }
}

/// One input of the view path.
pub(crate) fn on_input(actor: &mut Actor, input: ViewInput) {
    match input {
        ViewInput::Show(call) => show(actor, call),
        ViewInput::Checked { pending, report } => checked(actor, pending, report),
    }
}

/// A call: refused unless it is the live launch's and a turn runs; else checked on the pool.
fn show(actor: &mut Actor, call: ShowCall) {
    let ShowCall {
        session,
        name,
        title,
        html,
        blob,
        cancel,
        reply,
    } = call;
    if !live(actor, session) {
        answer(reply, ShowAnswer::Refused(ENDED));
        return;
    }
    let Some(turn) = super::running_turn(actor, session.thread) else {
        answer(reply, ShowAnswer::Refused(NO_TURN));
        return;
    };
    let request = ViewCheckRequest {
        html,
        title: title.clone(),
    };
    let check = Arc::clone(&actor.wiring.view_checker).check(request);
    let pending = Pending {
        session,
        turn,
        name,
        title,
        blob,
        reply,
    };
    actor.spawn_post(async move {
        let report = Abortable::new(check, cancel).await.ok();
        Input::View(Box::new(ViewInput::Checked { pending, report }))
    });
}

/// A check answered: the page is committed unless the check stopped it or the launch ended.
fn checked(actor: &mut Actor, pending: Pending, report: Option<ViewCheckReport>) {
    let Some(report) = report else {
        answer(pending.reply, ShowAnswer::Refused(ENDED));
        return;
    };
    let checked = match report.outcome {
        Outcome::Hung | Outcome::Refused => {
            answer(pending.reply, ShowAnswer::Stopped(report));
            return;
        }
        Outcome::Passed => ViewChecked::Checked,
        Outcome::NotChecked => ViewChecked::NotChecked,
    };
    if !live(actor, pending.session) {
        answer(pending.reply, ShowAnswer::Refused(ENDED));
        return;
    }
    let thread = pending.session.thread;
    // The view belongs to the turn it was asked in: one that ended (or gave way to another)
    // while the page was checked gets nothing.
    if super::running_turn(actor, thread) != Some(pending.turn) {
        answer(pending.reply, ShowAnswer::Refused(NO_TURN));
        return;
    }
    let Some(latest) = latest_version(actor, thread, &pending.name) else {
        answer(pending.reply, ShowAnswer::Refused(NOT_SAVED));
        return;
    };
    let version = latest.saturating_add(1);
    match event(actor, &pending, version, checked) {
        Ok(event) => {
            let shown = Shown {
                title: pending.title,
                version,
                report,
            };
            let committing = Committing {
                reply: pending.reply,
                shown,
            };
            send(actor, thread, event, pending.blob, committing);
        }
        Err(()) => answer(pending.reply, ShowAnswer::Refused(NOT_SAVED)),
    }
}

/// The event of this version, with a new view id.
fn event(
    actor: &mut Actor,
    pending: &Pending,
    version: u32,
    checked: ViewChecked,
) -> Result<InteractiveViewShown, ()> {
    let view = actor
        .ids
        .mint(actor.clock.now().wall)
        .map_err(|_bad_id| ())?;
    Ok(InteractiveViewShown {
        view,
        turn: pending.turn,
        name: CompactString::from(pending.name.as_str()),
        version,
        title: CompactString::from(pending.title.as_str()),
        html: pending.blob.blob_ref(),
        checked,
    })
}

/// Sends the commit of `event` and its page; the answer goes when it returns.
fn send(
    actor: &mut Actor,
    thread: ThreadId,
    event: InteractiveViewShown,
    blob: BlobIn,
    committing: Committing,
) {
    let mut out = match Out::new(actor, thread, None) {
        Ok(out) => out,
        Err(_blocked) => {
            answer(committing.reply, ShowAnswer::Refused(NOT_SAVED));
            return;
        }
    };
    if out.push(actor, event).is_err() {
        answer(committing.reply, ShowAnswer::Refused(NOT_SAVED));
        return;
    }
    out.draft.blobs(vec![blob]);
    let sent = out.send(actor, Then::ViewShown(Box::new(committing)));
    if let Err(error) = sent {
        // The answer went with the tag, so the agent hears nothing more: it gave up waiting.
        tracing::warn!(
            %thread,
            error = %crate::log_file::Cause(&error),
            "an interactive view was not committed"
        );
    }
}

/// The commit of a view returned: shown once durable, else not saved.
pub(super) fn committed(committing: Committing, outcome: Result<(), &Failure>) {
    let Committing { reply, shown } = committing;
    match outcome {
        Ok(()) => answer(reply, ShowAnswer::Shown(shown)),
        Err(_failed) => answer(reply, ShowAnswer::Refused(NOT_SAVED)),
    }
}

/// Whether `session` is still its thread's live launch.
fn live(actor: &mut Actor, session: SessionKey) -> bool {
    state(actor, session.thread)
        .and_then(|state| state.run.as_ref())
        .is_some_and(|run| run.key == session)
}

/// The latest version of `name` in `thread`'s loaded view (0 for none); none when the stream
/// is not loaded, which a live launch keeps it.
fn latest_version(actor: &Actor, thread: ThreadId, name: &str) -> Option<u32> {
    let loaded = actor.loaded(StreamId::Thread(thread))?;
    Some(loaded.state.as_thread()?.view_version(name))
}

fn answer(reply: oneshot::Sender<ShowAnswer>, answer: ShowAnswer) {
    // The relay may have given up (its launch ended); nobody is left to tell.
    let _gone = reply.send(answer);
}
