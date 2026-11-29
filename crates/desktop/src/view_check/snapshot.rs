//! A native snapshot of the check window's webview, as the platform's PNG: what the page drew,
//! not a copy of the screen, so a hidden window works.
//!
//! - macOS (`macos.rs`): `WKWebView`'s `takeSnapshotWithConfiguration:completionHandler:`, the
//!   `NSImage` it answers with turned into PNG through `NSBitmapImageRep`. A probe (2026-11-29,
//!   macOS 27.2) found a `WKWebView` in a window that was never ordered in, or ordered out, gives a
//!   whole, current image; its page's timers run, but past its first second `WebKit` holds the
//!   ones with a delay to about one a second (zero-delay timers and messages are not held).
//!   A window on screen at alpha 0 ran at full speed only while nothing covered it, so the
//!   check window stays hidden.
//! - Windows (`windows.rs`): `WebView2`'s `CapturePreview` as PNG into a stream on global memory.
//!   Not run on a hidden window yet: `WebView2` may paint nothing for one.
//! - Linux: none. `WebKitGTK`'s `snapshot` answers with a cairo surface, and reading its pixels
//!   would add cairo-rs as a dependency of its own for a platform Clauseo does not ship; the
//!   check still runs there, its report has no images.
//!
//! The image is the whole webview at its scale (2 px a CSS px on a Retina screen); the caller
//! cuts it to the page and scales it (`image.rs`).

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

use futures::channel::oneshot;
use tauri::{Runtime, WebviewWindow};

/// The webview of `window` as PNG; `None` when the platform has no snapshot or it failed.
pub(super) async fn take<R: Runtime>(window: &WebviewWindow<R>) -> Option<Vec<u8>> {
    let (sender, receiver) = oneshot::channel();
    if !start(window, sender) {
        return None;
    }
    receiver.await.ok().flatten()
}

/// Starts the snapshot, which answers on `done`; false when it could not start.
#[cfg(target_os = "macos")]
fn start<R: Runtime>(window: &WebviewWindow<R>, done: oneshot::Sender<Option<Vec<u8>>>) -> bool {
    macos::start(window, done)
}

/// Starts the snapshot, which answers on `done`; false when it could not start.
#[cfg(windows)]
fn start<R: Runtime>(window: &WebviewWindow<R>, done: oneshot::Sender<Option<Vec<u8>>>) -> bool {
    windows::start(window, done)
}

/// No snapshot on this platform (see the module's notes).
#[cfg(not(any(target_os = "macos", windows)))]
fn start<R: Runtime>(window: &WebviewWindow<R>, done: oneshot::Sender<Option<Vec<u8>>>) -> bool {
    drop((window, done));
    false
}
