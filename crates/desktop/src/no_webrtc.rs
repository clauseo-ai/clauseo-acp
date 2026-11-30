//! `WebRTC` off in the windows that show interactive views (`main` and the view check's), and
//! `WebKit`'s lookahead (preconnect, prefetch, preload, `DNS` prefetching) with it. The
//! CSP does not cover `WebRTC`: a page's `RTCPeerConnection` with a TURN server and a username of
//! its choosing sends that name out over UDP with no click. This is the real control; the frame's
//! starter deleting `RTCPeerConnection` is only a second one.
//!
//! Contract:
//! - macOS (`macos.rs`): the window's `WKPreferences` get `WebKit`'s own switch,
//!   `_setPeerConnectionEnabled:` (its feature `PeerConnectionEnabled`, "WebRTC Peer
//!   Connection"), called only when the preferences answer to it and to `_peerConnectionEnabled`,
//!   which is read back. A probe (2026-11-30, macOS 27.2) found that with it off,
//!   `RTCPeerConnection`, `RTCDataChannel` and `webkitRTCPeerConnection` are undefined in the top
//!   page and in a sealed subframe (`sandbox="allow-scripts"` on a custom scheme), set before the
//!   view was made, after, or right after its load began; with it on, the same frame made an
//!   offer for a TURN server with a username of its own and set it.
//! - Windows: no engine switch removes `RTCPeerConnection`; the browser arguments stop UDP
//!   (`navigation/browser_args.rs`, `NO_WEBRTC_UDP`), which leaves TCP. [`turn_off`] reports it
//!   done there, since that is all there is.
//! - Linux: `WebKitGTK`'s `enable-webrtc` setting is off by default and nothing in Clauseo or wry
//!   turns it on. Not run.
//! - [`Sealed`] holds the labels whose `WebRTC` [`turn_off`] confirmed off. `clauseo-page` serves
//!   the frame's starter page only to a webview in it (`page_scheme.rs`), so a window where the
//!   switch failed shows no view; a check window whose switch failed refuses the page
//!   (`view_check.rs`), and leaves the set as it goes (`view_check/window.rs`).
//! - The lookahead switches, set in the same call on macOS and read back (`macos.rs`):
//!   `_setDNSPrefetchingEnabled:` ([`DNS_PREFETCHING`]) and [`LOOKAHEAD_FEATURES`] through
//!   `_setEnabled:forFeature:`; any left on, or missing, is logged. A probe (2026-11-30, macOS
//!   27.2, mDNSResponder's log matched by name hash, a sealed subframe) found, with them off:
//!   `<link rel=preconnect>`, in the markup or added by script, made no lookup (it did with them
//!   on); `<link rel=prefetch>` made none either way; `<link rel=dns-prefetch>`, in the markup or
//!   added by script, was still looked up, though `_dnsPrefetchingEnabled` read back off, set
//!   before the view was made or after. So no switch of this `WebKit` is known to close
//!   `dns-prefetch`, and the frame gate stays on `WebRTC` alone: a read-back is no proof here.

#[cfg(target_os = "macos")]
mod macos;
#[cfg(test)]
mod tests;

use std::collections::HashSet;
use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::{Manager as _, Runtime, WebviewWindow};

/// The name [`turn_off`]'s log gives `DNS` prefetching (`_setDNSPrefetchingEnabled:`).
#[cfg(any(target_os = "macos", test))]
pub(crate) const DNS_PREFETCHING: &str = "DNSPrefetching";

/// `WebKit`'s features (`+[WKPreferences _features]` keys) that start a connection or a lookup
/// ahead of a load: `<link rel=preconnect>`, its form in early hints, `<link rel=prefetch>`, and
/// speculation rules' prefetch. Each is turned off where `WebRTC` is. `<link rel=preload>`
/// (`LinkPreloadEnabled`) stays on: the frame's policy refuses a preload to any outside host
/// before a request, and the main window's own module preloads may count under it.
#[cfg(any(target_os = "macos", test))]
pub(crate) const LOOKAHEAD_FEATURES: [&str; 4] = [
    "LinkPreconnect",
    "LinkPreconnectEarlyHintsEnabled",
    "LinkPrefetchEnabled",
    "SpeculationRulesPrefetchEnabled",
];

/// The switches of `read` (each name and whether it reads back on; `None`: no such switch) that
/// are not confirmed off.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn left_on<'a>(read: &[(&'a str, Option<bool>)]) -> Vec<&'a str> {
    read.iter()
        .filter(|(_, on)| *on != Some(false))
        .map(|(name, _)| *name)
        .collect()
}

/// The labels of the webviews whose `WebRTC` is off.
#[derive(Debug, Default)]
pub(crate) struct Sealed(Mutex<HashSet<String>>);

impl Sealed {
    fn lock(&self) -> MutexGuard<'_, HashSet<String>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Records `label`'s `WebRTC` as off.
    pub(crate) fn insert(&self, label: &str) {
        self.lock().insert(label.to_owned());
    }

    /// Forgets `label`: its webview is going.
    pub(crate) fn remove(&self, label: &str) {
        self.lock().remove(label);
    }

    /// Whether `label`'s `WebRTC` is off.
    pub(crate) fn contains(&self, label: &str) -> bool {
        self.lock().contains(label)
    }
}

/// Turns the engine's switches off in `window` and says whether `WebRTC` reads back off.
#[cfg(target_os = "macos")]
async fn engine_off<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    macos::turn_off(window).await
}

/// No switch to turn off here (see the contract): `WebView2`'s are browser arguments, and
/// `WebKitGTK` has `WebRTC` off by default.
#[cfg(not(target_os = "macos"))]
#[expect(
    clippy::unused_async,
    reason = "one signature on every OS; only macOS's awaits"
)]
async fn engine_off<R: Runtime>(_window: &WebviewWindow<R>) -> bool {
    true
}

/// Turns `WebRTC` off in `window` (see the contract) and, when that is confirmed, records it in
/// the app's [`Sealed`]. Whether it is off.
pub(crate) async fn turn_off<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    let off = engine_off(window).await;
    if off {
        if let Some(sealed) = window.app_handle().try_state::<Sealed>() {
            sealed.insert(window.label());
        }
    } else {
        tracing::error!(
            window = window.label(),
            "WebRTC could not be turned off: no interactive view is shown in this window"
        );
    }
    off
}
