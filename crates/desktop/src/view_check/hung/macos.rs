//! The macOS side of [`super::end`]: each window's `WKWebView` asked for its process id on the
//! main thread, then SIGKILL for the check window's own.

#![expect(
    unsafe_code,
    reason = "WebKit's _webProcessIdentifier on wry's WKWebView, and kill(2)"
)]

use futures::channel::oneshot;
use objc2::runtime::NSObjectProtocol as _;
use objc2::{msg_send, sel};
use objc2_web_kit::WKWebView;
use tauri::{AppHandle, Manager as _, Runtime, WebviewWindow};

/// The windows whose processes are never ended.
const OTHERS: [&str; 2] = ["main", "settings"];

pub(super) async fn end<R: Runtime>(app: &AppHandle<R>, window: &WebviewWindow<R>) {
    let Some(pid) = pid_of(window).await else {
        tracing::warn!("a hung view's process id is unknown: it is left running");
        return;
    };
    let mut others = Vec::new();
    for label in OTHERS {
        if let Some(other) = app.get_webview_window(label) {
            others.push(pid_of(&other).await);
        }
    }
    if !super::endable(pid, &others) {
        tracing::warn!("a hung view's process is shared or unknown: it is left running");
        return;
    }
    // SAFETY: kill(2) with a process id WebKit named for this window's own web content
    // process, checked above to be positive and no other window's.
    let ended = unsafe { libc::kill(pid, libc::SIGKILL) };
    if ended != 0 {
        tracing::warn!("a hung view's process could not be ended");
    }
}

/// `window`'s web content process id, asked on the main thread; `None` when the view does not
/// answer to `_webProcessIdentifier` or the call could not be made.
async fn pid_of<R: Runtime>(window: &WebviewWindow<R>) -> Option<i32> {
    let (sender, receiver) = oneshot::channel();
    let asked = window.with_webview(move |webview| {
        // SAFETY: wry's `inner()` on macOS is its `WKWebView`, alive for this call on the main
        // thread.
        let view = unsafe { webview.inner().cast::<WKWebView>().as_ref() };
        let pid = view.and_then(|view| {
            if !view.respondsToSelector(sel!(_webProcessIdentifier)) {
                return None;
            }
            // SAFETY: the view answers to the selector, which returns a pid_t (int).
            let pid: i32 = unsafe { msg_send![view, _webProcessIdentifier] };
            Some(pid)
        });
        // An Err is the caller no longer waiting: nothing to tell.
        let _unheard = sender.send(pid);
    });
    if asked.is_err() {
        return None;
    }
    receiver.await.ok().flatten()
}
