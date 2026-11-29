//! The check window: hidden, labelled [`VIEW_CHECK_WINDOW`], showing one check's top page on
//! `clauseo-page`, destroyed when its [`CheckWindow`] is dropped.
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

use tauri::{
    AppHandle, LogicalSize, Runtime, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use super::widths::HEIGHT;
use crate::page_scheme::{SCHEME, route::CHECK_PREFIX};

/// The check window's label.
pub(crate) const VIEW_CHECK_WINDOW: &str = "view-check";

/// The check window's title, never shown.
const TITLE: &str = "Clauseo view check";

/// The check window, destroyed when dropped (a cancelled check included).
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
        // Best effort: a window that cannot be destroyed is hidden and holds nothing.
        if let Err(error) = self.0.destroy() {
            tracing::warn!(%error, "the view check's window was not destroyed");
        }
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
/// when it cannot be built (another check's window still there, a closing app).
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
            tracing::warn!(%error, "no view check window: the view is shown unchecked");
            None
        }
    }
}
