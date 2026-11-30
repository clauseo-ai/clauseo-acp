//! The check window: hidden, labelled [`VIEW_CHECK_WINDOW`], showing one check's top page on
//! `clauseo-page`, retired when its [`CheckWindow`] is dropped: its own web content process
//! ended (`hung.rs`), then the window destroyed ([`retire`]). A drop is every way a check ends,
//! a cancelled or timed-out one and an aborted task included, and `Drop` cannot wait, so the
//! retirement runs as a task of its own on Tauri's runtime.
//!
//! - No capability names the label, so its pages can call no command (a test reads every
//!   capability file). It sets no initialization script and no web-resource hook.
//! - Navigation-guarded like the other windows (`navigation::guard`, which also gives it
//!   Windows' browser arguments, as `WebView2` webviews sharing a profile must match), with the
//!   https scheme like them, so Windows serves it from `https://clauseo-page.localhost`.
//! - Never shown, never focused, no decorations, no taskbar entry; window-state leaves it alone
//!   (`window_size::state_denylist`), and `main`'s destruction destroys it
//!   (`settings_window::closed`).
//! - Tauri's window commands take a label, so the `main` and `settings` pages' grants
//!   (`capabilities/frame.json`: minimise, toggle maximise, close, is-maximised; drag, the
//!   internal maximise toggle, and the settings page's title) reach this window too. What they
//!   can do: close it, which ends the check as hung or unchecked; retitle it; and minimise or
//!   maximise it, which on Windows may show it, a frameless window holding the sealed page and
//!   no command. None reads or changes the page or the report.

use std::future::Future;
use std::time::Duration;

use tauri::{
    AppHandle, LogicalSize, Manager as _, Runtime, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use super::widths::HEIGHT;
use crate::page_scheme::{SCHEME, route::CHECK_PREFIX};

/// The check window's label.
pub(crate) const VIEW_CHECK_WINDOW: &str = "view-check";

/// The check window's title, never shown.
const TITLE: &str = "Clauseo view check";

/// The check window, retired when dropped (a cancelled check included).
pub(super) struct CheckWindow<R: Runtime>(WebviewWindow<R>);

impl<R: Runtime> CheckWindow<R> {
    /// The window.
    pub(super) fn window(&self) -> &WebviewWindow<R> {
        &self.0
    }

    /// Sizes the window to `width` CSS px by the check height. A failure is logged: the next
    /// frame is sized by the check page anyway, only the screenshot would be cut.
    pub(super) fn resize(&self, width: u32) {
        let size = LogicalSize::new(f64::from(width), f64::from(HEIGHT));
        if let Err(error) = self.0.set_size(size) {
            tracing::warn!(%error, "the view check's window was not resized");
        }
    }
}

impl<R: Runtime> Drop for CheckWindow<R> {
    fn drop(&mut self) {
        let window = self.0.clone();
        // Runs on its own: the check's task may be the one being aborted. Nothing waits for it.
        drop(tauri::async_runtime::spawn(async move {
            let app = window.app_handle().clone();
            // The next check window, same label, proves its `WebRTC` off again.
            if let Some(sealed) = app.try_state::<crate::no_webrtc::Sealed>() {
                sealed.remove(window.label());
            }
            retire(super::hung::end(&app, &window), || {
                // Best effort: a window that cannot be destroyed is hidden and holds nothing.
                if let Err(error) = window.destroy() {
                    tracing::warn!(%error, "the view check's window was not destroyed");
                }
            })
            .await;
        }));
    }
}

/// Retires a check window: `end` (its own process ended) first, then `destroy`. In this order
/// because the window's process id can only be asked of a window that still exists.
pub(super) async fn retire(end: impl Future<Output = ()>, destroy: impl FnOnce()) {
    end.await;
    destroy();
}

/// How long a new check waits for the last one's window to be retired.
const RETIRE_WAIT: Duration = Duration::from_secs(5);

/// How often it looks.
const RETIRE_LOOK: Duration = Duration::from_millis(25);

/// Waits until no check window is left from the last check, which retires on a task of its own
/// (at most [`RETIRE_WAIT`]); a window still there then fails the build, and the page is refused.
pub(super) async fn wait_retired<R: Runtime>(app: &AppHandle<R>) {
    wait_until(
        || app.get_webview_window(VIEW_CHECK_WINDOW).is_none(),
        RETIRE_WAIT,
        RETIRE_LOOK,
    )
    .await;
}

/// Waits until `done` says so, looking every `look`, for at most `limit`; whether it did.
pub(super) async fn wait_until(
    mut done: impl FnMut() -> bool,
    limit: Duration,
    look: Duration,
) -> bool {
    let mut waited = Duration::ZERO;
    loop {
        if done() {
            return true;
        }
        if waited >= limit {
            return false;
        }
        async_io::Timer::after(look).await;
        waited += look;
    }
}

/// The check page of `token`, on this platform's form of the scheme.
pub(super) fn page_url(token: &str) -> String {
    if cfg!(any(windows, target_os = "android")) {
        format!("https://{SCHEME}.localhost{CHECK_PREFIX}{token}")
    } else {
        format!("{SCHEME}://localhost{CHECK_PREFIX}{token}")
    }
}

/// Builds the check window at `width` CSS px, showing `token`'s check page. `None`, logged,
/// when it cannot be built (another check's window still there, a closing app): the check
/// then refuses the page (`view_check.rs`).
pub(super) fn build<R: Runtime>(
    app: &AppHandle<R>,
    token: &str,
    width: u32,
) -> Option<CheckWindow<R>> {
    let url = Url::parse(&page_url(token)).ok()?;
    let builder =
        WebviewWindowBuilder::new(app, VIEW_CHECK_WINDOW, WebviewUrl::CustomProtocol(url))
            .title(TITLE)
            .visible(false)
            .focused(false)
            .decorations(false)
            .resizable(false)
            .skip_taskbar(true)
            .use_https_scheme(true)
            .inner_size(f64::from(width), f64::from(HEIGHT));
    let builder = crate::navigation::guard(builder, app);
    match builder.build() {
        Ok(window) => Some(CheckWindow(window)),
        Err(error) => {
            tracing::warn!(%error, "no view check window: the view is refused");
            None
        }
    }
}
