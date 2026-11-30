//! The macOS side of [`super::turn_off`]: `WKPreferences`' `_setPeerConnectionEnabled:` on the
//! window's `WKWebView`, on the main thread, then `_peerConnectionEnabled` read back; and the
//! lookahead switches (`_setDNSPrefetchingEnabled:`, and [`super::LOOKAHEAD_FEATURES`] through
//! `_setEnabled:forFeature:`), each read back, those left on logged (see `super`'s contract).

#![expect(
    unsafe_code,
    reason = "WebKit's private WebRTC and lookahead switches on wry's WKWebView's preferences"
)]

use futures::channel::oneshot;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, NSObjectProtocol as _};
use objc2::{ClassType as _, msg_send, sel};
use objc2_foundation::NSString;
use objc2_web_kit::{WKPreferences, WKWebView};
use tauri::{Runtime, WebviewWindow};

/// Whether `WebRTC` is off in `window` after asking: false when the preferences do not answer to
/// the switch or its getter, the getter still says on, or the call could not be made.
pub(super) async fn turn_off<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    let (sender, receiver) = oneshot::channel();
    let asked = window.with_webview(move |webview| {
        // SAFETY: wry's `inner()` on macOS is its `WKWebView`, alive for this call, which Tauri
        // runs on the main thread.
        let view = unsafe { webview.inner().cast::<WKWebView>().as_ref() };
        let off = view.is_some_and(|view| {
            // SAFETY: a live view's configuration and its preferences, on the main thread. The
            // configuration is a copy, but it holds the view's own preferences object.
            let preferences = unsafe { view.configuration().preferences() };
            let left_on = super::left_on(&lookahead_off(&preferences));
            if !left_on.is_empty() {
                tracing::warn!(?left_on, "some of WebKit's lookahead switches are still on");
            }
            if !preferences.respondsToSelector(sel!(_setPeerConnectionEnabled:))
                || !preferences.respondsToSelector(sel!(_peerConnectionEnabled))
            {
                return false;
            }
            // SAFETY: the preferences answer to both selectors: a BOOL setter and its getter.
            let enabled: Bool = unsafe {
                let () = msg_send![&*preferences, _setPeerConnectionEnabled: Bool::NO];
                msg_send![&*preferences, _peerConnectionEnabled]
            };
            !enabled.as_bool()
        });
        // An Err is the caller no longer waiting: nothing to tell.
        let _unheard = sender.send(off);
    });
    asked.is_ok() && receiver.await.unwrap_or(false)
}

/// Turns off `DNS` prefetching and each of [`super::LOOKAHEAD_FEATURES`] in `preferences`, and
/// reads each back: `(name, Some(on))`, or `None` when this `WebKit` has no such switch.
fn lookahead_off(preferences: &WKPreferences) -> Vec<(&'static str, Option<bool>)> {
    let mut read = Vec::new();
    let dns = if preferences.respondsToSelector(sel!(_setDNSPrefetchingEnabled:))
        && preferences.respondsToSelector(sel!(_dnsPrefetchingEnabled))
    {
        // SAFETY: the preferences answer to both: a BOOL setter and its getter.
        let on: Bool = unsafe {
            let () = msg_send![preferences, _setDNSPrefetchingEnabled: Bool::NO];
            msg_send![preferences, _dnsPrefetchingEnabled]
        };
        Some(on.as_bool())
    } else {
        None
    };
    read.push((super::DNS_PREFETCHING, dns));
    let features = features();
    let can_set = preferences.respondsToSelector(sel!(_setEnabled:forFeature:))
        && preferences.respondsToSelector(sel!(_isEnabledForFeature:));
    for key in super::LOOKAHEAD_FEATURES {
        let feature = features.iter().find(|feature| key_is(feature, key));
        let on = feature.filter(|_| can_set).map(|feature| {
            // SAFETY: the preferences answer to both selectors; `feature` is one of WebKit's own
            // `_WKFeature`s from `+[WKPreferences _features]`.
            let on: Bool = unsafe {
                let () = msg_send![preferences, _setEnabled: Bool::NO, forFeature: &**feature];
                msg_send![preferences, _isEnabledForFeature: &**feature]
            };
            on.as_bool()
        });
        read.push((key, on));
    }
    read
}

/// `+[WKPreferences _features]`, `WebKit`'s list of `_WKFeature`s; empty when the class does not
/// answer to it.
fn features() -> Vec<Retained<AnyObject>> {
    let class = WKPreferences::class();
    if !class.metaclass().responds_to(sel!(_features)) {
        return Vec::new();
    }
    // SAFETY: the class answers to `_features`, which returns an NSArray of `_WKFeature`.
    let list: Option<Retained<AnyObject>> = unsafe { msg_send![class, _features] };
    let Some(list) = list else {
        return Vec::new();
    };
    // SAFETY: NSArray's `count`.
    let count: usize = unsafe { msg_send![&*list, count] };
    (0..count)
        .filter_map(|index| {
            // SAFETY: NSArray's `objectAtIndex:`, within its count.
            let item: Option<Retained<AnyObject>> =
                unsafe { msg_send![&*list, objectAtIndex: index] };
            item
        })
        .collect()
}

/// Whether `feature`'s `key` is `key`.
fn key_is(feature: &AnyObject, key: &str) -> bool {
    // SAFETY: a `_WKFeature` answers to `key` with an NSString.
    let own: Option<Retained<NSString>> = unsafe { msg_send![feature, key] };
    own.is_some_and(|own| own.to_string() == key)
}
