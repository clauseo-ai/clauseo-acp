//! The usage counts' desktop half (decision record 0036, "The desktop"). The counts themselves,
//! their files and the sender's schedule are `clauseo-counts`; the host counts its own call sites
//! into the same handle (`HostConfig::with_counts`). Here:
//!
//! - Opening ([`open`]), on the host's start thread before the host starts (`lib.rs`): with
//!   `privacy.counts` after policy ([`counts_on`]: off when the user's settings file did not
//!   read whole, since the default would turn counts back on), whether
//!   `<data_dir>/first_act_done` exists, the envelope values ([`about`]) and a seed from the OS
//!   random source. A machine the schema cannot describe (an OS version or a CPU it has no value
//!   for) gets no counts this run: nothing is counted, saved, sent or deleted.
//! - The tick task ([`spawn_ticker`]): one task on Tauri's runtime that every 60 s saves the
//!   counts (on a blocking thread) and makes the POST that is due (`send_due`). Just before, it
//!   asks the host for `privacy.counts` after policy ([`host_counts_on`], the value the host
//!   switches by), so an off sends nothing and deletes the counts folder. A host that did not
//!   start, has shut down or does not answer gives no value, and the tick then changes nothing:
//!   no switch, no POST. An off read before the switch last moved is stale and turns nothing off
//!   ([`tick_once`]). The exit stops the task before it stops the host
//!   ([`CountsState::stop_ticker`]), then saves once more ([`CountsState::save`]), and once the
//!   spawn gate has closed makes the send at quit ([`CountsState::send_at_quit`]: the open day
//!   so far and the closed days waiting, given at most [`QUIT_SEND_WAIT`]). The clock is read
//!   here and nowhere else.
//! - `time_open`: the foreground time of the `main` and `settings` windows, through
//!   `Counts::set_foreground` ([`on_window_event`]).
//! - `count_ui`'s events ([`UiCount`]): only what the webview alone sees.
//! - The setup pump's `agent_install` and `sign_in` ([`AppCounts`], `CountsState::bump`).
//! - The upload ([`upload`]): HTTPS only, to the endpoint of the build.
//! - Crash reports ([`crashes`], decision record 0060): opened with the counts, taken in and sent
//!   by the same tick after the counts' half ([`crash_tick`]), which asks the host for
//!   `privacy.counts` and whether policy locks `privacy.crash_reports` off, and asks it afresh
//!   just before the POST. Counts turned off while that POST is in flight cancel it. The main
//!   window's first focus marks later crashes `after_launch`.
//!
//! `app_opened` (`cold`) is the host's: it counts it once it has started (`actor/counting.rs`),
//! so desktop adds none. R23 adds `after_update`.

mod about;
mod crashes;
mod ui;
mod upload;

use std::future::Future;
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::time::Duration;

use clauseo_counts::schema::RendererGoneReason;
use clauseo_counts::schema::{Event, Time};
use clauseo_counts::{
    About, Counts, Crashes, Switch, Upload, send_at_quit, send_crash_due, send_due,
};
use clauseo_protocol::{HostQuery, Principal, QueryResult};
use clauseo_settings::{Effective, Locations, Origin, WarningKind};
use futures::future::{Either, select};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Manager as _, Runtime, WindowEvent};

use crate::host_start::HostCell;

pub use about::about;
#[cfg(windows)]
pub(crate) use about::under_program_files;
#[cfg(target_os = "macos")]
pub(crate) use crashes::on_renderer_gone;
pub(crate) use crashes::watch_renderer;
pub(crate) use ui::UiCount;
pub(crate) use upload::HttpsUpload;

/// How often the task ticks.
const TICK: Duration = Duration::from_secs(60);

/// How long the quit gives the send at quit, connecting included. One that has not ended by then
/// is dropped, and every day stays as it was: the open day in `today.json`, the closed days
/// queued. It runs after the host has stopped, with the windows hidden, and fits Windows'
/// session-end wait (`quit::SESSION_END_WAIT`, 3.5 s) when nothing else held the quit.
pub(crate) const QUIT_SEND_WAIT: Duration = Duration::from_secs(2);

/// The counts once open, and which of the app's windows has the focus. Managed from setup on,
/// before any window exists; the counts arrive from the host's start thread.
#[derive(Debug, Default)]
pub(crate) struct CountsState {
    counts: OnceLock<Counts>,
    /// The crash reports, which arrive with the counts.
    crashes: OnceLock<Crashes>,
    /// Whether `main` and `settings` have the focus. Its lock also orders the counts' arrival
    /// against focus changes, so neither misses the other.
    focus: Mutex<[bool; 2]>,
    /// The tick task, once started, and whether the exit has stopped it.
    ticker: Mutex<Ticker>,
    /// The upload the tick task sends through, for the send at quit.
    upload: OnceLock<Arc<HttpsUpload>>,
}

/// The tick task's place in [`CountsState`].
#[derive(Debug, Default)]
struct Ticker {
    task: Option<JoinHandle<()>>,
    stopped: bool,
}

impl CountsState {
    /// Puts `counts` and `crashes` in place (once) and tells the counts whether a window has the
    /// focus already, and the crashes whether the main window had it.
    pub(crate) fn start(&self, counts: Counts, crashes: Crashes) {
        let focus = self.focus.lock().unwrap_or_else(PoisonError::into_inner);
        if focus.first().copied().unwrap_or(false) {
            crashes.set_launched();
        }
        let _first = self.crashes.set(crashes);
        if self.counts.set(counts).is_ok()
            && let Some(counts) = self.counts.get()
        {
            counts.set_foreground(focus.contains(&true), now());
        }
    }

    /// The window `label` gained or lost the focus.
    fn focused(&self, label: &str, focused: bool) {
        let place = match label {
            crate::MAIN_WINDOW => 0,
            crate::settings_window::SETTINGS_WINDOW => 1,
            _ => return,
        };
        let mut focus = self.focus.lock().unwrap_or_else(PoisonError::into_inner);
        let before = focus.contains(&true);
        if let Some(slot) = focus.get_mut(place) {
            *slot = focused;
        }
        let after = focus.contains(&true);
        if place == 0
            && focused
            && let Some(crashes) = self.crashes.get()
        {
            crashes.set_launched();
        }
        if before != after
            && let Some(counts) = self.counts.get()
        {
            counts.set_foreground(after, now());
        }
    }

    /// Counts one of the webview's events. Before the counts open (they open before the host
    /// starts, and `count_ui` waits for the host's start) or without counts, nothing.
    pub(crate) fn count(&self, event: UiCount) {
        let Some(counts) = self.counts.get() else {
            tracing::debug!("a webview count with no usage counts to go to");
            return;
        };
        counts.bump(event.event());
    }

    /// A webview's renderer went: its crash report, while recording.
    pub(crate) fn renderer_gone(&self, reason: RendererGoneReason) {
        if let Some(crashes) = self.crashes.get()
            && let Err(err) = crashes.record_renderer_gone(reason, now())
        {
            tracing::debug!(kind = %err.kind(), "a renderer gone was not recorded");
        }
    }

    /// Counts one of the app's own events (the setup pump's, `setup/backend/count.rs`). Before
    /// the counts open, or without counts, nothing.
    pub(crate) fn bump(&self, event: Event) {
        if let Some(counts) = self.counts.get() {
            counts.bump(event);
        }
    }

    /// Starts the tick task with `spawn`, unless the exit has stopped it already.
    pub(crate) fn run_ticker(&self, spawn: impl FnOnce() -> JoinHandle<()>) {
        let mut ticker = self.ticker.lock().unwrap_or_else(PoisonError::into_inner);
        if !ticker.stopped {
            ticker.task = Some(spawn());
        }
    }

    /// Stops the tick task for good (the exit calls it before it stops the host), and returns
    /// it, aborted, when it had started. A tick under way stops at its next wait; one already
    /// asking the host gets no answer from a host shutting down, and changes nothing.
    pub(crate) fn stop_ticker(&self) -> Option<JoinHandle<()>> {
        let mut ticker = self.ticker.lock().unwrap_or_else(PoisonError::into_inner);
        ticker.stopped = true;
        let task = ticker.task.take();
        if let Some(task) = &task {
            task.abort();
        }
        task
    }

    /// Saves the counts at exit.
    pub(crate) fn save(&self) {
        if let Some(counts) = self.counts.get()
            && let Err(err) = counts.tick(now())
        {
            tracing::debug!(kind = %err.kind(), "the usage counts were not all saved at exit");
        }
    }

    /// The send at quit, after [`CountsState::save`], on the quit's own thread (never in the
    /// async runtime: it blocks on it). Waits at most [`QUIT_SEND_WAIT`]. Nothing while counts are
    /// off or before the first act: `Counts::at_quit` gives no POST then.
    pub(crate) fn send_at_quit(&self) {
        let (Some(counts), Some(upload)) = (self.counts.get(), self.upload.get()) else {
            return;
        };
        let send = quit_send(counts, upload.as_ref(), now(), QUIT_SEND_WAIT);
        if !tauri::async_runtime::block_on(send) {
            tracing::debug!("the usage counts' send at quit got no answer in time; kept for later");
        }
    }
}

/// The app's counts as the setup pump sees them: `app`'s [`CountsState`], looked up per count
/// (nothing when it is not managed or the counts are absent).
pub(crate) struct AppCounts<R: Runtime>(pub(crate) AppHandle<R>);

impl<R: Runtime> crate::setup::SetupCounts for AppCounts<R> {
    fn bump(&self, event: Event) {
        if let Some(state) = self.0.try_state::<CountsState>() {
            state.bump(event);
        }
    }
}

/// The counts and the crash reports beside them.
pub(crate) type Opened = (Counts, Crashes);

/// Opens the counts of `locations`' data folder with the effective settings, for an app whose
/// executable is `exe`, and the crash reports beside them ([`crashes::open`]); none when the
/// schema cannot describe this machine ([`about`]).
pub fn open(
    locations: &Locations,
    effective: &Effective,
    exe: Option<&Path>,
) -> Option<(Counts, Crashes)> {
    let about = about(effective, exe)?;
    let counts = open_with(locations, effective, about);
    let crashes = crashes::open(locations, effective, about, &counts);
    Some((counts, crashes))
}

/// [`open`] with the envelope given.
pub fn open_with(locations: &Locations, effective: &Effective, about: About) -> Counts {
    let data_dir = locations.data_dir();
    let consented = data_dir.join(clauseo_counts::FIRST_ACT).exists();
    Counts::open(
        data_dir,
        about,
        counts_on(effective),
        consented,
        clauseo_counts::os_seed(),
    )
}

/// `privacy.counts` after policy, for opening the counts: off too when the user's settings file
/// exists but could not be read, is not valid JSON, or holds a `privacy` value that does not
/// type. `Effective::load` takes the defaults then, and the default (on) would resume counts the
/// lawyer may have turned off; the other settings keep their defaults as usual.
pub fn counts_on(effective: &Effective) -> bool {
    let settings_file = effective.locations().settings_file();
    let damaged = effective.warnings().iter().any(|warning| {
        let ours = matches!(&warning.origin, Origin::File { path, .. } if path == settings_file);
        let lost = match &warning.kind {
            WarningKind::Unreadable { .. } | WarningKind::Syntax { .. } => true,
            WarningKind::InvalidValue { key, .. } => key.starts_with("privacy"),
            _ => false,
        };
        ours && lost
    });
    effective.settings().privacy.counts && !damaged
}

/// `privacy.counts` after policy as the host holds it now (`GetSettings`): the value its
/// `SetPrivacySettings` and `FirstAct` switch the counts by, answered between commands. None
/// when the host did not start, has shut down (`Closed`) or answers anything else: no value,
/// never an off.
pub(crate) async fn host_counts_on(cell: &HostCell) -> Option<bool> {
    let host = cell.host().await.ok()?;
    match host
        .query(Principal::LocalDesktop, HostQuery::GetSettings)
        .await
    {
        Ok(QueryResult::Settings(view)) => Some(view.privacy.counts),
        _ => None,
    }
}

/// Puts the counts and crash reports in `app`'s `CountsState` and starts their task, which asks
/// the bridge's host for the switches.
pub(crate) fn start<R: Runtime>(app: &AppHandle<R>, opened: Opened) {
    let (Some(state), Some(bridge)) = (
        app.try_state::<CountsState>(),
        app.try_state::<crate::bridge::Bridge>(),
    ) else {
        return;
    };
    state.start(opened.0.clone(), opened.1.clone());
    let cell = bridge.cell();
    let upload = Arc::clone(state.upload.get_or_init(|| Arc::new(HttpsUpload::new())));
    state.run_ticker(|| spawn_ticker(opened, upload, cell));
}

/// The crash switch as the host holds it now (`GetSettings`, through
/// `clauseo_host::crash::crash_switch`); none as [`host_counts_on`] gives none.
pub(crate) async fn host_switch(cell: &HostCell) -> Option<Switch> {
    let host = cell.host().await.ok()?;
    match host
        .query(Principal::LocalDesktop, HostQuery::GetSettings)
        .await
    {
        Ok(QueryResult::Settings(view)) => Some(clauseo_host::crash::crash_switch(&view)),
        _ => None,
    }
}

/// Starts the task that ticks `counts` and `crashes` every 60 s and makes the POSTs that are
/// due through `upload`, asking the host in `cell` for the switches before each half. It never
/// ends by itself: the exit aborts it ([`CountsState::stop_ticker`]).
pub(crate) fn spawn_ticker(
    (counts, crashes): Opened,
    upload: Arc<HttpsUpload>,
    cell: Arc<HostCell>,
) -> JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        loop {
            tick_once(&counts, upload.as_ref(), now(), host_counts_on(&cell)).await;
            let cell = &cell;
            crash_tick(&crashes, &counts, upload.as_ref(), now(), move || {
                host_switch(cell)
            })
            .await;
            async_io::Timer::after(TICK).await;
        }
    })
}

/// The crash half of a tick at `now`: reads `switch` (no value: nothing changes, nothing is
/// sent), then takes in new crash reports, deletes what the switch no longer allows, and sends
/// the report due ([`send_crash_due`]), calling `switch` again for a fresh read of the host's
/// settings just before the POST.
pub(crate) async fn crash_tick<F, Fut>(
    crashes: &Crashes,
    counts: &Counts,
    upload: &dyn Upload,
    now: Time,
    switch: F,
) where
    F: Fn() -> Fut,
    Fut: Future<Output = Option<Switch>>,
{
    send_crash_due(crashes, counts, upload, now, switch).await;
}

/// One tick at `now`: saves on a blocking thread, then reads `effective_on` and makes the POST
/// that is due, if any. A save that fails is tried again on the next tick.
///
/// No value from `effective_on` (the host is gone or did not answer) ends the tick there: no
/// switch and no POST, so a host shutting down never reads as an off. The switch's generation
/// is taken before `effective_on` is read. An off read while the switch moved (the host turned
/// counts on, and its settings write had not landed when the read was answered) is older than
/// the switch, so it turns nothing off this tick.
pub async fn tick_once(
    counts: &Counts,
    upload: &dyn Upload,
    now: Time,
    effective_on: impl Future<Output = Option<bool>>,
) {
    let saving = counts.clone();
    match tauri::async_runtime::spawn_blocking(move || saving.tick(now)).await {
        Ok(Ok(())) => {}
        // The kind alone: the error's text could hold a path.
        Ok(Err(err)) => {
            tracing::debug!(kind = %err.kind(), "the usage counts were not all saved; the next tick tries again");
        }
        Err(err) => {
            tracing::debug!(%err, "the usage counts' save thread did not finish; the next tick tries again");
        }
    }
    let since = counts.switch_generation();
    let Some(on) = effective_on.await else {
        tracing::debug!(
            "no answer from the host about the usage counts: this tick sends and switches nothing"
        );
        return;
    };
    send_due(counts, upload, now, &|| {
        on || counts.switch_generation() != since
    })
    .await;
}

/// The send at quit at `now` through `upload` (`clauseo_counts::send_at_quit`), dropped once
/// `wait` has passed. True when it ended in time, with or without a POST; a dropped send changes
/// no day.
pub(crate) async fn quit_send(
    counts: &Counts,
    upload: &dyn Upload,
    now: Time,
    wait: Duration,
) -> bool {
    let send = std::pin::pin!(send_at_quit(counts, upload, now));
    matches!(
        select(send, async_io::Timer::after(wait)).await,
        Either::Left(_)
    )
}

/// The focus of `main` or the `settings` window, for `time_open`.
pub(crate) fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    let focused = match event {
        WindowEvent::Focused(focused) => *focused,
        // A window closed while it had the focus may not say it lost it.
        WindowEvent::Destroyed => false,
        _ => return,
    };
    if let Some(state) = window.app_handle().try_state::<CountsState>() {
        state.focused(window.label(), focused);
    }
}

/// UTC now, the one clock read of the counts (`clauseo-counts` takes time as an input).
#[expect(
    clippy::disallowed_methods,
    reason = "the counts' clock: the tick task, the focus and the exit read it here alone"
)]
fn now() -> Time {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    Time::from_unix_secs(secs)
}

#[cfg(test)]
mod tests;
