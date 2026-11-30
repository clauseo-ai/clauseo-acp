//! The macOS snapshot: `WKWebView`'s `takeSnapshotWithConfiguration:completionHandler:` on the
//! main thread, its `NSImage` as PNG (TIFF, then `NSBitmapImageRep`'s PNG).

#![expect(
    unsafe_code,
    reason = "WebKit's and AppKit's Objective-C calls on wry's WKWebView"
)]

use std::cell::Cell;

use block2::RcBlock;
use futures::channel::oneshot;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
use objc2_foundation::{NSDictionary, NSError};
use objc2_web_kit::{WKSnapshotConfiguration, WKWebView};
use tauri::{Runtime, WebviewWindow};

/// Asks `window`'s `WKWebView` for a snapshot of its whole bounds, answered on `done` (on the main
/// thread, when `WebKit` calls back). False when the call could not be made.
pub(super) fn start<R: Runtime>(
    window: &WebviewWindow<R>,
    done: oneshot::Sender<Option<Vec<u8>>>,
) -> bool {
    window
        .with_webview(move |webview| {
            let done = Cell::new(Some(done));
            let Some(main) = MainThreadMarker::new() else {
                return;
            };
            // SAFETY: wry's `inner()` on macOS is its `WKWebView`, alive for this call, which Tauri
            // runs on the main thread (checked above).
            let Some(view) = (unsafe { webview.inner().cast::<WKWebView>().as_ref() }) else {
                return;
            };
            // SAFETY: a new configuration, on the main thread; its default rect is the bounds.
            let config = unsafe { WKSnapshotConfiguration::new(main) };
            let answered = RcBlock::new(move |image: *mut NSImage, _error: *mut NSError| {
                // SAFETY: `WebKit` passes an NSImage or null.
                let png = unsafe { image.as_ref() }.and_then(png_of);
                if let Some(done) = done.take() {
                    // The checker stopped waiting: nothing to tell.
                    drop(done.send(png));
                }
            });
            // SAFETY: the view and configuration are live; `WebKit` copies the block and calls it
            // once, on the main thread.
            unsafe {
                view.takeSnapshotWithConfiguration_completionHandler(Some(&config), &answered);
            }
        })
        .is_ok()
}

/// `image` as PNG bytes: its TIFF form read as a bitmap, written as PNG.
fn png_of(image: &NSImage) -> Option<Vec<u8>> {
    let tiff = image.TIFFRepresentation()?;
    let bitmap = NSBitmapImageRep::imageRepWithData(&tiff)?;
    // SAFETY: an empty property dictionary is a valid `properties` argument.
    let png = unsafe {
        bitmap.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())
    }?;
    Some(png.to_vec())
}
