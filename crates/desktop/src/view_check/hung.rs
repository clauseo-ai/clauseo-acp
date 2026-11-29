//! Ending a hung page's process. A page whose script never returns (`while (true) {}`) keeps its
//! web content process spinning after its window is destroyed: a probe (2026-11-29, macOS 27.2)
//! saw it at 100% CPU for as long as it watched, and `WebKit`'s own `_killWebContentProcess` did
//! not end it. The same probe found each `WKWebView` built as Tauri builds a window gets a process
//! of its own (the main window's timers ran on time, 53 ms apart at most, while the check's spun),
//! and that SIGKILL of the check's process ends it and leaves the main window running.
//!
//! - macOS: the check window's `WKWebView` names its process (`_webProcessIdentifier`, asked only
//!   when the view answers to it); [`end`] sends that PID SIGKILL, never when it is 0 or below,
//!   the process of any other window of the app, or when any other window's process is unknown
//!   ([`endable`]), so a shared process is never ended.
//! - The check window ends its process whenever it is dropped, before it is destroyed
//!   (`window.rs`): a page can start spinning after its last report as well as before it.
//! - Elsewhere nothing is ended: `WebView2` ends a closed webview's renderer itself, and nothing
//!   has shown it keeps a spinning one (not run yet); Linux ships no Clauseo.

#[cfg(target_os = "macos")]
mod macos;

use tauri::{AppHandle, Runtime, WebviewWindow};

/// Ends `window`'s web content process when it is its own (see the module's notes). Called as the
/// check window is dropped, before it is destroyed.
#[cfg(target_os = "macos")]
pub(super) async fn end<R: Runtime>(app: &AppHandle<R>, window: &WebviewWindow<R>) {
    macos::end(app, window).await;
}

/// Nothing is ended off macOS (see the module's notes).
#[cfg(not(target_os = "macos"))]
#[expect(
    clippy::unused_async,
    reason = "one signature on every OS; only macOS's awaits"
)]
pub(super) async fn end<R: Runtime>(_app: &AppHandle<R>, _window: &WebviewWindow<R>) {}

/// Whether `pid` may be ended: a real process id, every other window's process known, and none
/// of them `pid`. An unknown one may be `pid`, so it refuses.
#[cfg(any(target_os = "macos", test))]
pub(super) fn endable(pid: i32, others: &[Option<i32>]) -> bool {
    pid > 0
        && others
            .iter()
            .all(|other| other.is_some_and(|other| other != pid))
}
