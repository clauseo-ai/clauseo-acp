//! Bringing a file or folder from elsewhere on the computer into a matter, on the desktop side:
//!
//! - the native confirm the host asks before it copies anything ([`with_bring_in_confirm`]),
//!   drawn by Rust as the MCP tools' is (`mcp.rs`), over the main window, Cancel first and
//!   default, so a script in the page can't press it. It names the matter and each item by its
//!   full path, the only parts that come from outside its words; at most one is open at a time
//!   (another ask meanwhile is declined at once). Its words are in [`words`];
//! - the native file picker behind the composer's Attach files ([`with_bring_in_picker`],
//!   `picker.rs`), over the main window, many files at once, titled with the matter's name. The
//!   host copies what it returns with no second confirm (decision record 0067);
//! - the drop of files or folders on the main window ([`on_drop`]): the OS gives Rust their
//!   paths (the webview's own drop gives the page no path), and Rust hands them to the page as a
//!   `clauseo-drop` event, JSON-encoded, so the page previews them (`HostQuery::PreviewBringIn`).
//!   No capability is granted for it: the script runs from Rust, as the menu's does
//!   (`menu.rs`). Handing paths to the page gives it nothing it could not name already: every
//!   copy still waits for the confirm.

mod picker;
mod words;

pub(crate) use picker::with_bring_in_picker;

use std::sync::{Arc, Mutex};

use clauseo_host::{BringInAsk, BringInConfirm, HostConfig};
use clauseo_protocol::Language;
use tauri::{AppHandle, DragDropEvent, Manager as _, Runtime, Window};

use crate::MAIN_WINDOW;
use crate::bridge::{Bridge, lock};
use crate::dialogs::{BoxFuture, DefaultButton, Owner};

pub(crate) use words::BringInWords;

/// `config` with the native confirm on `app`.
pub(crate) fn with_bring_in_confirm<R: Runtime>(
    config: HostConfig,
    app: AppHandle<R>,
) -> HostConfig {
    config.with_bring_in_confirm(Arc::new(NativeConfirm::new(NativeDrawer { app })))
}

/// Draws the confirm, so tests answer without a window.
pub(crate) trait Drawer: Send + Sync {
    /// The app's language (`ui.language`), which the words follow.
    fn language(&self) -> BoxFuture<'_, Language>;
    /// Draws `words`: `true` for Bring in; Cancel, Escape, closing, and a dialog that never
    /// answers are `false`.
    fn draw(&self, words: BringInWords) -> BoxFuture<'_, bool>;
}

/// The host's [`BringInConfirm`] over `D`, one dialog at a time.
pub(crate) struct NativeConfirm<D> {
    drawer: D,
    open: Mutex<bool>,
}

impl<D> NativeConfirm<D> {
    pub(crate) fn new(drawer: D) -> Self {
        Self {
            drawer,
            open: Mutex::new(false),
        }
    }
}

impl<D: Drawer> BringInConfirm for NativeConfirm<D> {
    /// Blocks the host's confirm thread (never the actor, never a runtime thread) until the
    /// lawyer answers; declined at once while another is open.
    fn confirm(&self, ask: &BringInAsk) -> bool {
        {
            let mut open = lock(&self.open);
            if *open {
                return false;
            }
            *open = true;
        }
        let drawer = &self.drawer;
        let allowed = tauri::async_runtime::block_on(async {
            let language = drawer.language().await;
            drawer.draw(BringInWords::new(ask, language)).await
        });
        *lock(&self.open) = false;
        allowed
    }
}

/// The confirm drawn by Rust with `dialogs::confirm`, over the main window.
pub(crate) struct NativeDrawer<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> Drawer for NativeDrawer<R> {
    fn language(&self) -> BoxFuture<'_, Language> {
        Box::pin(async move {
            match self.app.try_state::<Bridge>() {
                Some(bridge) => bridge.language().await,
                None => Language::En,
            }
        })
    }

    fn draw(&self, words: BringInWords) -> BoxFuture<'_, bool> {
        crate::dialogs::confirm(
            &self.app,
            Owner::Main,
            DefaultButton::Cancel,
            rfd::MessageLevel::Info,
            words.title,
            words.message,
            words.ok,
            &words.cancel,
        )
    }
}

/// The event the page hears a drop by, with its paths in `detail.paths`, and the one it hears
/// a drag over the window by (`detail.over`, true while files are over it), for its drop zone.
const DROP_EVENT: &str = "clauseo-drop";
const DRAG_EVENT: &str = "clauseo-drag";

/// The most paths one drop hands the page: a preview names at most 20
/// (`BRING_IN_SOURCES_MAX`); more are dropped here, and the page says so.
const DROP_PATHS_MAX: usize = clauseo_protocol::BRING_IN_SOURCES_MAX + 1;

/// A drag or drop on a window: on `main` only, the page hears it ([`script`]). Paths that are
/// not UTF-8 are left out (the wire carries text).
pub(crate) fn on_drop<R: Runtime>(window: &Window<R>, event: &DragDropEvent) {
    if window.label() != MAIN_WINDOW {
        return;
    }
    let Some(webview) = window.app_handle().get_webview_window(MAIN_WINDOW) else {
        return;
    };
    let Some(js) = script(event) else {
        return;
    };
    if let Err(error) = webview.eval(&js) {
        tracing::warn!(%error, "the page could not hear a drop");
    }
}

/// The script that tells the page of `event`, or `None` for one it needs not hear (a move of
/// the drag over the window). The paths go in as JSON, a JavaScript literal, never as code.
pub(crate) fn script(event: &DragDropEvent) -> Option<String> {
    let (name, detail) = match event {
        DragDropEvent::Enter { .. } => (DRAG_EVENT, serde_json::json!({ "over": true })),
        DragDropEvent::Leave => (DRAG_EVENT, serde_json::json!({ "over": false })),
        DragDropEvent::Drop { paths, .. } => {
            let paths: Vec<&str> = paths
                .iter()
                .filter_map(|path| path.to_str())
                .take(DROP_PATHS_MAX)
                .collect();
            (DROP_EVENT, serde_json::json!({ "paths": paths }))
        }
        // Over: no news for the page. Any later kind: none either.
        _ => return None,
    };
    Some(format!(
        "window.dispatchEvent(new CustomEvent({}, {{detail: {detail}}}))",
        serde_json::Value::from(name)
    ))
}

#[cfg(test)]
mod tests;
