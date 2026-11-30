//! `RecheckBrowserPolicy` on the actor (decision record 0029, the 2026-11-08 amendment): the
//! lawyer's "Try again" on a browser whose policy could not be read. It takes the path a Chrome
//! download's end takes (`browser_install.rs`): the work runs on a thread of its own, its result
//! goes to every app subscriber (`HostEvent::BrowserPolicy`) and into every app catch-up, and no
//! running session changes. The next session started reads the policy again in its launch prep,
//! as every launch does, and gets the browser when nothing blocks it.
//!
//! - The command publishes `Checking`, starts the read (`RdPolicy::recheck`, the launch's rule,
//!   off the actor: the registry and the policy files are never read here) and answers `Done`,
//!   with no receipt and no log line. While one runs it answers `Done` and starts nothing: the
//!   running read's event answers both. On Windows the read asks each installed browser's own
//!   policy (`RdPolicy::recheck_among`), as the launch prep does.
//! - Each read has a number and a deadline on the host clock ([`READ_WAIT`]). A read still
//!   running then (a registry or file read that hangs) ends as `Unreadable`, and the next "Try
//!   again" starts a new read; the late answer, its number no longer current, is dropped.
//! - The read's end: `Unreadable`, `Blocked` or `Clear`. On `Blocked`, every header that showed
//!   `BrowserPolicyUnreadable` shows what the read found blocks it: `BrowserBlockedByPolicy`, or
//!   on Windows `BrowserBlockedEdge` or `BrowserBlockedChrome` (`header_tools::policy_blocked`).
//!   `Unreadable` and `Clear` change no header: each says what its session has.
//! - Once the app has heard a state, each launch that read the policy keeps it current
//!   ([`on_launch_read`]): an earlier `Clear` does not outlive a later read error, nor an
//!   `Unreadable` a later clean read.
//! - The browser's availability (`HostEvent::BrowserAvailability`, run 2), which Settings ›
//!   Privacy's Browser row says: why the browser is not ready for the next conversation, kept
//!   here beside the re-read that can clear it. Each launch's browser entry sets it
//!   ([`launched`]): got the browser, none; left out for a reason of the machine's, that reason;
//!   left out for any other (the switch, a full machine), unchanged. A re-read's end sets it too:
//!   a clean read clears a policy reason, a block or an unreadable place says so. It goes to
//!   every app subscriber when it changes, and into every app catch-up.

use std::sync::Arc;
use std::time::Duration;

use futures::future::AbortHandle;

use clauseo_protocol::{
    BrowserPolicyState, CommandOutcome, HostEvent, ToolAvailability, ToolsUnavailableReason,
};

use super::Actor;
use super::commands::CommandCtx;
use super::input::Input;
use crate::browser::chrome::{self, ChromeRoots};
use crate::error::Error;

/// The read thread's name.
const THREAD_NAME: &str = "clauseo-browser-policy";

/// How long a read may run, on the host clock, before it counts as `Unreadable`.
pub(crate) const READ_WAIT: Duration = Duration::from_secs(10);

/// The re-read's state on the actor.
#[derive(Debug, Default)]
pub(crate) struct PolicyCheck {
    /// The last read's number; each read takes the next.
    last: u64,
    /// The running read: its number and its deadline's timer.
    running: Option<(u64, AbortHandle)>,
    /// The latest state published, in every app catch-up.
    latest: Option<BrowserPolicyState>,
    /// The browser's availability last published, once there is one.
    availability: Option<Said>,
}

/// A published availability: why the browser is not ready, or `None`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Said(Option<ToolsUnavailableReason>);

/// What reaches the actor for a read, by its number.
#[derive(Debug, Clone, Copy)]
pub(crate) enum PolicyInput {
    /// The read ended: why the browser would stay off, or `None`.
    Read {
        read: u64,
        found: Option<ToolsUnavailableReason>,
    },
    /// The read's deadline passed.
    TimedOut { read: u64 },
}

/// `RecheckBrowserPolicy`: the read starts and the command answers; while one runs, it joins.
pub(super) fn recheck(actor: &mut Actor, ctx: &CommandCtx) {
    let result = begin(actor).map(|()| CommandOutcome::Done);
    actor.finish_command(ctx.id, result);
}

fn begin(actor: &mut Actor) -> Result<(), Error> {
    if actor.browser_policy.running.is_some() {
        return Ok(());
    }
    let read = actor.browser_policy.last + 1;
    let rd_policy = Arc::clone(&actor.wiring.rd_policy);
    let allowed_anyway = actor
        .effective
        .settings()
        .browser
        .allow_when_remote_debugging_disabled;
    // On Windows the rule goes per browser over those installed (`browser::rd_policy`), as the
    // launch prep's does; a forced Chrome takes the rule for every browser.
    let roots = actor
        .wiring
        .browser_executable
        .is_none()
        .then(|| actor.wiring.chrome_roots.clone());
    let data = actor.effective.data_dir().to_path_buf();
    let post = actor.post.clone();
    std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            let windows = roots
                .map(|roots| roots.unwrap_or_else(|| ChromeRoots::system(&data)))
                .filter(|roots| roots.platform.is_windows());
            let found = match windows {
                Some(roots) => {
                    let installed = chrome::windows_installed(&roots).usable;
                    rd_policy.recheck_among(allowed_anyway, &installed)
                }
                None => rd_policy.recheck(allowed_anyway),
            };
            let _gone = post.try_send(Input::BrowserPolicy(PolicyInput::Read { read, found }));
        })
        .map_err(|error| Error::Internal(format!("starting {THREAD_NAME}: {error}")))?;
    let deadline = actor.post_after(
        READ_WAIT,
        Input::BrowserPolicy(PolicyInput::TimedOut { read }),
    );
    actor.browser_policy.last = read;
    actor.browser_policy.running = Some((read, deadline));
    publish(actor, BrowserPolicyState::Checking);
    Ok(())
}

/// A read's end or its deadline. Only the running read's counts: a late answer is dropped.
pub(super) fn on_input(actor: &mut Actor, input: PolicyInput) {
    let (read, found) = match input {
        PolicyInput::Read { read, found } => (read, found),
        PolicyInput::TimedOut { read } => {
            (read, Some(ToolsUnavailableReason::BrowserPolicyUnreadable))
        }
    };
    if actor.browser_policy.running.as_ref().map(|(n, _)| *n) != Some(read) {
        return;
    }
    if let Some((_, deadline)) = actor.browser_policy.running.take() {
        deadline.abort();
    }
    settle(actor, found);
}

/// A launch prep read the firm's browser policy and found `found` (why it blocks, or `None`):
/// once the app has heard a state, and no re-read runs, that state follows the launch's read.
pub(crate) fn on_launch_read(actor: &mut Actor, found: Option<ToolsUnavailableReason>) {
    if actor.browser_policy.running.is_some() || actor.browser_policy.latest.is_none() {
        return;
    }
    if actor.browser_policy.latest != Some(state_of(found)) {
        settle(actor, found);
    }
}

/// The state a read found (`found`, why the browser stays off), published; on `Blocked`, the
/// headers that said the policy was not read say what blocks it.
fn settle(actor: &mut Actor, found: Option<ToolsUnavailableReason>) {
    let state = state_of(found);
    publish(actor, state);
    let next = match found {
        // A clean read lifts a policy reason; any other stands until a launch says otherwise.
        None => match actor.browser_policy.availability {
            Some(Said(Some(reason))) if is_policy(reason) => None,
            Some(Said(other)) => other,
            None => None,
        },
        Some(reason) if is_machine(reason) => Some(reason),
        Some(_) => Some(ToolsUnavailableReason::BrowserPolicyUnreadable),
    };
    set_availability(actor, next);
    if let (BrowserPolicyState::Blocked, Some(reason)) = (state, found) {
        super::header_tools::policy_blocked(actor, reason);
    }
    if matches!(state, BrowserPolicyState::Clear) {
        super::browser_install::after_clean_read(actor);
    }
}

/// The state for a read's verdict. A false names the browsers it blocks on Windows
/// (`BrowserBlockedEdge`, `BrowserBlockedChrome`); a per-user Chrome alone is no policy block, so
/// clear.
fn state_of(found: Option<ToolsUnavailableReason>) -> BrowserPolicyState {
    match found {
        None | Some(ToolsUnavailableReason::BrowserPerUserChromeOnly) => BrowserPolicyState::Clear,
        Some(
            ToolsUnavailableReason::BrowserBlockedByPolicy
            | ToolsUnavailableReason::BrowserBlockedEdge
            | ToolsUnavailableReason::BrowserBlockedChrome,
        ) => BrowserPolicyState::Blocked,
        // `RdPolicy` gives only the policy reasons; any other keeps the browser off too.
        Some(_) => BrowserPolicyState::Unreadable,
    }
}

fn publish(actor: &mut Actor, state: BrowserPolicyState) {
    actor.browser_policy.latest = Some(state);
    super::app::publish(actor, &HostEvent::BrowserPolicy { state });
}

/// The app catch-up's part: the latest state, and the browser's availability, each when there
/// is one.
pub(super) fn current(actor: &Actor) -> Vec<HostEvent> {
    let state = actor
        .browser_policy
        .latest
        .map(|state| HostEvent::BrowserPolicy { state });
    let availability = actor
        .browser_policy
        .availability
        .map(|Said(reason)| HostEvent::BrowserAvailability { reason });
    state.into_iter().chain(availability).collect()
}

/// Whether `reason` is the machine's, one the browser's availability says.
fn is_machine(reason: ToolsUnavailableReason) -> bool {
    is_policy(reason)
        || matches!(
            reason,
            ToolsUnavailableReason::BrowserNotInstalled
                | ToolsUnavailableReason::BrowserPerUserChromeOnly
        )
}

/// Whether `reason` is the firm's policy's, which a clean re-read lifts.
fn is_policy(reason: ToolsUnavailableReason) -> bool {
    matches!(
        reason,
        ToolsUnavailableReason::BrowserBlockedByPolicy
            | ToolsUnavailableReason::BrowserPolicyUnreadable
            | ToolsUnavailableReason::BrowserBlockedEdge
            | ToolsUnavailableReason::BrowserBlockedChrome
    )
}

/// A launch worked out the browser's entry: got it, the availability clears; left out for the
/// machine's reason, it says that; left out for any other, it stands.
pub(crate) fn launched(actor: &mut Actor, browser: &ToolAvailability) {
    match browser {
        ToolAvailability::Available => set_availability(actor, None),
        ToolAvailability::Unavailable { reason } if is_machine(*reason) => {
            set_availability(actor, Some(*reason));
        }
        ToolAvailability::Unavailable { .. } | ToolAvailability::Unknown { .. } => {}
    }
}

/// The browser's availability is `reason`: published when it changed.
pub(crate) fn set_availability(actor: &mut Actor, reason: Option<ToolsUnavailableReason>) {
    if actor.browser_policy.availability == Some(Said(reason)) {
        return;
    }
    actor.browser_policy.availability = Some(Said(reason));
    super::app::publish(actor, &HostEvent::BrowserAvailability { reason });
}
