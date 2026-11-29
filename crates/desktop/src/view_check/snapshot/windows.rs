//! The Windows snapshot: `WebView2`'s `CapturePreview` as PNG into a stream on global memory, read
//! back when `WebView2` calls the handler (on the main thread).

#![expect(unsafe_code, reason = "WebView2's and COM's calls")]

use std::cell::Cell;

use futures::channel::oneshot;
use tauri::{Runtime, WebviewWindow};
use webview2_com::CapturePreviewCompletedHandler;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, ICoreWebView2Controller,
};
use windows::Win32::Foundation::HGLOBAL;
use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
use windows::Win32::System::Com::{IStream, STREAM_SEEK_SET};

/// The most a capture is read: far past any screenshot of the check window.
const MAX_BYTES: usize = 64 * 1024 * 1024;

/// Asks `window`'s `WebView2` for a capture of what it shows, answered on `done`. False when the
/// call could not be made.
pub(super) fn start<R: Runtime>(
    window: &WebviewWindow<R>,
    done: oneshot::Sender<Option<Vec<u8>>>,
) -> bool {
    window
        .with_webview(move |webview| {
            let done = Cell::new(Some(done));
            if capture(&webview.controller(), &done).is_err()
                && let Some(done) = done.take()
            {
                // The checker stopped waiting: nothing to tell.
                drop(done.send(None));
            }
        })
        .is_ok()
}

/// Starts the capture; the handler answers on `done` (taken from it when it is set up).
fn capture(
    controller: &ICoreWebView2Controller,
    done: &Cell<Option<oneshot::Sender<Option<Vec<u8>>>>>,
) -> windows::core::Result<()> {
    // SAFETY: wry's controller, on the main thread, where Tauri runs this.
    let webview = unsafe { controller.CoreWebView2() }?;
    // SAFETY: a new stream on memory it allocates and frees on release.
    let stream = unsafe { CreateStreamOnHGlobal(HGLOBAL::default(), true) }?;
    let read_from = stream.clone();
    let Some(sender) = done.take() else {
        return Ok(());
    };
    let handler = CapturePreviewCompletedHandler::create(Box::new(move |result| {
        let png = result.ok().and_then(|()| read_all(&read_from));
        // The checker stopped waiting: nothing to tell.
        drop(sender.send(png));
        Ok(())
    }));
    // SAFETY: the webview, stream and handler are live COM objects; WebView2 holds its own
    // references until it calls the handler.
    unsafe {
        webview.CapturePreview(
            COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
            &stream,
            &handler,
        )
    }
}

/// Everything `stream` holds, from its start; `None` on a failed read or past [`MAX_BYTES`].
fn read_all(stream: &IStream) -> Option<Vec<u8>> {
    // SAFETY: a live stream; no new position is asked for.
    unsafe { stream.Seek(0, STREAM_SEEK_SET, None) }.ok()?;
    let mut bytes = Vec::new();
    let mut chunk = vec![0_u8; 64 * 1024];
    loop {
        let mut read = 0_u32;
        let size = u32::try_from(chunk.len()).ok()?;
        // SAFETY: `chunk` holds `size` writable bytes, and `read` is a live u32.
        let status = unsafe { stream.Read(chunk.as_mut_ptr().cast(), size, Some(&raw mut read)) };
        if status.is_err() {
            return None;
        }
        let read = usize::try_from(read).ok()?;
        bytes.extend_from_slice(chunk.get(..read)?);
        if read == 0 || bytes.len() > MAX_BYTES {
            break;
        }
    }
    (!bytes.is_empty() && bytes.len() <= MAX_BYTES).then_some(bytes)
}
