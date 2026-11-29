//! Ending a hung page's process. A page whose script never returns (`while (true) {}`) keeps its
//! web content process spinning after its window is destroyed: a probe (2026-11-29, macOS 27.2)
//! saw it at 100% CPU for as long as it watched, and `WebKit`'s own `_killWebContentProcess` did
//! not end it. The same probe found each `WKWebView` built as Tauri builds a window gets a process
//! of its own (the main window's timers ran on time, 53 ms apart at most, while the check's spun),
//! and that SIGKILL of the check's process ends it and leaves the main window running.
//!
//! - macOS: the check window's `WKWebView` names its process (`_webProcessIdentifier`, asked only
//!   when the view answers to it); [`end`] sends that PID SIGKILL, never when it is 0 or below, or
//!   the process of the `main` or `settings` window, so a shared process is never ended.
//! - Elsewhere nothing is ended: `WebView2` ends a closed webview's renderer itself, and nothing
//!   has shown it keeps a spinning one (not run yet); Linux ships no Clauseo.

#[cfg(target_os = "macos")]
mod macos;

use tauri::{AppHandle, Runtime, WebviewWindow};

/// Ends `window`'s web content process when it is its own (see the module's notes). Called only
/// for a page that went silent, before the window is destroyed.
pub(super) async fn end<R: Runtime>(app: &AppHandle<R>, window: &WebviewWindow<R>) {
    #[cfg(target_os = "macos")]
    macos::end(app, window).await;
    #[cfg(not(target_os = "macos"))]
    drop((app, window));
}

/// Whether `pid` may be ended: a real process id that no other window of the app runs in.
pub(super) fn endable(pid: i32, others: &[Option<i32>]) -> bool {
    pid > 0 && others.iter().all(|other| *other != Some(pid))
}
