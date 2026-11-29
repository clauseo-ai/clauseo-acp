//! The host's `ViewChecker` in desktop: an interactive view rendered sealed in a hidden window at
//! each width, its findings turned into plain lines for the agent, a screenshot at each width.
//!
//! Contract:
//! - [`with_view_checker`] gives the host [`DesktopViewChecker`] over the checks the
//!   `clauseo-page` scheme serves ([`Checks`], managed on the builder, `page_scheme.rs`).
//! - A check ([`check`]) runs on Tauri's runtime: the host's future is over a oneshot, and
//!   dropping it aborts the task, which drops the window (destroyed) and the pending check (its
//!   token gone). One check at a time in the app: the window has one label.
//! - It opens a pending check of the HTML, builds the check window at the first width showing
//!   `/check/<token>` (`window.rs`), turns its `WebRTC` off (`no_webrtc.rs`; a window where that
//!   is not confirmed refuses the page), and for each width in turn (`widths.rs`: 668, 512 and
//!   1280 CSS px) waits for the check page's report: at most [`FIRST_WAIT`] for the first,
//!   which includes the window's load, and [`WIDTH_WAIT`] for each other; the page's own
//!   budgets (`check.html`: 5 s for ready after load) fit inside. Then it takes a native
//!   snapshot of the webview (`snapshot.rs`, at most [`SNAPSHOT_WAIT`]), cut to the page's
//!   height and scaled to a long edge of at most 1568 px (`image.rs`), resizes the window to
//!   the next width and answers the report with it (`{"next": px}`), or `{"done": true}`.
//! - It stops at the first width that hung, was blank or whose frame never started.
//! - However the check ends (done, hung, timed out, cancelled, the host's future dropped), the
//!   check window's own web content process is ended before the window is destroyed
//!   (`window.rs`'s drop, `hung.rs`: macOS only, never a process another window may run in).
//! - Outcome and lines (`lines.rs`): `Hung` when the page went silent after it was fetched, or
//!   its frame never said ready; `Refused` when the page shows nothing, and when the check could
//!   not run (no token, no window, the check page never fetched the page, no frame started, the
//!   task ended without a report), so the host commits nothing; else `Passed`. Never
//!   `NotChecked`: that is the host's `NoViewChecker` alone. At most 40 lines.
//! - A page's scripts run inside the sealed frame under its own policy (`page_scheme.rs`); the
//!   check page only relays what the frame said, so every string in a line is the agent's own
//!   page's, cleaned.

mod hung;
mod image;
mod lines;
mod snapshot;
#[cfg(test)]
mod tests;
mod widths;
mod window;

use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use clauseo_host::HostConfig;
use clauseo_host::views::{Outcome, ViewCheckReport, ViewCheckRequest, ViewChecker, WidthReport};
use futures::channel::oneshot;
use futures::future::{BoxFuture, Either};
use futures::lock::Mutex;
use tauri::{AppHandle, Manager as _, Runtime};

use crate::page_scheme::{AppChecks, CheckEntry, Posted};
use lines::{Class, Ending, PostedWidth};
use window::CheckWindow;
pub(crate) use window::VIEW_CHECK_WINDOW;

/// The longest wait for the first width's report: the window's build and load, the page's
/// fetch, then what [`WIDTH_WAIT`] covers.
const FIRST_WAIT: Duration = Duration::from_secs(18);

/// The longest wait for each other width's report: the check page's own budgets (`check.html`:
/// 2 s for the frame's hello, 5 s for ready, 1.5 s for the measure), with room for a hidden
/// window's timers, which `WebKit` holds to about one a second.
const WIDTH_WAIT: Duration = Duration::from_secs(12);

/// The longest wait for a snapshot; past it the width has no image.
const SNAPSHOT_WAIT: Duration = Duration::from_secs(3);

/// The checks the scheme serves, managed on the builder, shared with the checker.
pub(crate) struct Checks(pub(crate) Arc<AppChecks>);

/// `config` with the desktop's checker, when the app manages [`Checks`] (it always does after
/// `run` builds it; a test app without them keeps the host's `NoViewChecker`).
pub(crate) fn with_view_checker<R: Runtime>(app: &AppHandle<R>, config: HostConfig) -> HostConfig {
    match app.try_state::<Checks>() {
        Some(checks) => config.with_view_checker(Arc::new(DesktopViewChecker {
            app: app.clone(),
            checks: Arc::clone(&checks.0),
            one_at_a_time: Arc::new(Mutex::new(())),
        })),
        None => config,
    }
}

/// The checker over the app's windows.
pub(crate) struct DesktopViewChecker<R: Runtime> {
    app: AppHandle<R>,
    checks: Arc<AppChecks>,
    /// Held for a whole check: the window has one label.
    one_at_a_time: Arc<Mutex<()>>,
}

impl<R: Runtime> ViewChecker for DesktopViewChecker<R> {
    fn check(&self, request: ViewCheckRequest) -> BoxFuture<'static, ViewCheckReport> {
        let app = self.app.clone();
        let checks = Arc::clone(&self.checks);
        let one_at_a_time = Arc::clone(&self.one_at_a_time);
        on_runtime(async move {
            let _one = one_at_a_time.lock().await;
            check(&app, &checks, request.html).await
        })
    }
}

/// Checks `html` (see the module's contract).
async fn check<R: Runtime>(
    app: &AppHandle<R>,
    checks: &Arc<AppChecks>,
    html: Arc<str>,
) -> ViewCheckReport {
    let widths = widths::widths();
    let Some(entry) = checks.open(html) else {
        tracing::warn!("no random token for the view check: the view is refused");
        return could_not_check();
    };
    let mut waiting = Some(entry.arm());
    window::wait_retired(app).await;
    let (build_app, token, first) = (app.clone(), entry.token().to_owned(), widths[0]);
    let built =
        tauri::async_runtime::spawn_blocking(move || window::build(&build_app, &token, first));
    let Ok(Some(window)) = built.await else {
        return could_not_check();
    };
    if !crate::no_webrtc::turn_off(window.window()).await {
        // Dropped: retired like any other. The frame is not served there anyway.
        return could_not_check();
    }
    let mut seen: Vec<(u32, PostedWidth)> = Vec::new();
    let mut shots = Vec::new();
    let mut ending = Ending::Posted;
    for (index, &width) in widths.iter().enumerate() {
        let wait = if index == 0 { FIRST_WAIT } else { WIDTH_WAIT };
        let Some(receiver) = waiting.take() else {
            break;
        };
        let Some(posted) = within(wait, receiver).await.and_then(Result::ok) else {
            ending = silent(&entry, width);
            break;
        };
        let body: lines::Posted = serde_json::from_slice(&posted.body).unwrap_or_default();
        let Some(this) = body.widths.into_iter().next() else {
            answer(posted, None);
            ending = Ending::NotStarted;
            break;
        };
        let class = this.class();
        let height = this.height_px();
        let png = if class == Class::Ran {
            shot(&window, height).await
        } else {
            None
        };
        shots.push(WidthReport { width, height, png });
        seen.push((width, this));
        let next = widths
            .get(index + 1)
            .copied()
            .filter(|_| class == Class::Ran);
        if let Some(next) = next {
            waiting = Some(entry.arm());
            window.resize(next);
        }
        answer(posted, next);
        if next.is_none() {
            break;
        }
    }
    // Its drop ends the window's own process, then destroys it (`window.rs`, `hung.rs`).
    drop(window);
    let (outcome, lines) = lines::summarize(&seen, ending);
    ViewCheckReport {
        outcome,
        lines,
        widths: shots,
    }
}

/// How a check that heard nothing at `width` ended: the page's scripts went silent when the
/// check page had fetched it, else the check never ran.
fn silent(entry: &CheckEntry<tauri::UriSchemeResponder>, width: u32) -> Ending {
    if entry.page_served() {
        Ending::Silent(width)
    } else {
        Ending::NotStarted
    }
}

/// Answers a report: the next width, or the end.
fn answer(posted: Posted<tauri::UriSchemeResponder>, next: Option<u32>) {
    let json = match next {
        Some(next) => format!("{{\"next\":{next}}}"),
        None => "{\"done\":true}".to_owned(),
    };
    posted.answer.respond(crate::page_scheme::json_answer(json));
}

/// The screenshot of `window`, the page `height` CSS px tall: the snapshot, cut and scaled off
/// the async workers. `None` when there is none in time.
async fn shot<R: Runtime>(window: &CheckWindow<R>, height: u32) -> Option<Vec<u8>> {
    let raw = within(SNAPSHOT_WAIT, snapshot::take(window.window()))
        .await
        .flatten()?;
    tauri::async_runtime::spawn_blocking(move || image::fit_png(&raw, height, widths::HEIGHT))
        .await
        .ok()
        .flatten()
}

/// `future`'s output, or `None` when `limit` passes first.
async fn within<T>(limit: Duration, future: impl Future<Output = T>) -> Option<T> {
    let future = std::pin::pin!(future);
    match futures::future::select(future, async_io::Timer::after(limit)).await {
        Either::Left((output, _)) => Some(output),
        Either::Right(_) => None,
    }
}

/// The report of a check that could not run: the page is refused (see the contract).
fn could_not_check() -> ViewCheckReport {
    ViewCheckReport {
        outcome: Outcome::Refused,
        lines: vec![lines::COULD_NOT_CHECK.to_owned()],
        widths: Vec::new(),
    }
}

/// Runs `work` on Tauri's runtime and returns a future over its report; dropping that future
/// aborts the task. A task that ended without a report is [`could_not_check`].
fn on_runtime(
    work: impl Future<Output = ViewCheckReport> + Send + 'static,
) -> BoxFuture<'static, ViewCheckReport> {
    let (report, reported) = oneshot::channel();
    let task = tauri::async_runtime::spawn(async move {
        // The host stopped waiting: nothing to tell.
        drop(report.send(work.await));
    });
    let abort = AbortOnDrop(task);
    Box::pin(async move {
        let _abort = abort;
        reported.await.unwrap_or_else(|_canceled| could_not_check())
    })
}

/// Aborts its task when dropped (a no-op once the task has ended).
struct AbortOnDrop(tauri::async_runtime::JoinHandle<()>);

impl Drop for AbortOnDrop {
    fn drop(&mut self) {
        self.0.abort();
    }
}
