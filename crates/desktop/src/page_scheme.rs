//! The private address `clauseo-page`: the custom URI scheme the interactive views are served
//! from, sealed off from the app's own origin.
//!
//! Contract:
//! - Registered once on the builder with `register_asynchronous_uri_scheme_protocol`
//!   ([`register`]). Its pages are `clauseo-page://localhost/...` on macOS and Linux and
//!   `https://clauseo-page.localhost/...` on Windows (every window sets `use_https_scheme(true)`,
//!   which wry applies to each custom scheme). The app's CSP lets its pages frame either
//!   (`frame-src` and `child-src` in `tauri.conf.json`), and the navigation guard lets a window
//!   go only to `/frame` and a check's top page (`navigation.rs`, `route::is_navigable`).
//! - It serves exactly these, and never a file of the matter or the disk (`route.rs`):
//!   - `GET /frame`: the sealed frame's starter page, fixed in the binary (`frame.html`), under
//!     the frame's policy (`respond::FRAME_CSP`), and only to a webview whose `WebRTC` is
//!     confirmed off ([`webrtc_off`], `no_webrtc.rs`), else 404;
//!   - `GET /check/<token>`: the check window's top page, fixed (`check.html`), once;
//!   - `GET /check/<token>/page`: that pending check's HTML, once, as text;
//!   - `POST /check/<token>/report`: one width's findings, at most [`MAX_REPORT_BYTES`], handed
//!     to the waiting checker (`view_check.rs`), which answers it;
//!   - `GET /view/frame.js`, `/view/kit.js`, `/view/tokens.css`, `/view/kit.css`, `/view/d3.js` and
//!     `/fonts/<file>.woff2`: from the bundled frontend through Tauri's asset resolver, only
//!     when the resolver's type is the asset's own (its fallback for a missing path is
//!     `index.html`, which is never served here).
//! - Anything else is 404 (an unknown path, another host, another webview) or 405 (a known path
//!   with the wrong method). The headers are `respond.rs`'s.
//! - A token is 128 random bits from the OS, one per pending check, gone when the check ends
//!   (`checks.rs`).

mod checks;
mod respond;
pub(crate) mod route;
#[cfg(test)]
mod tests;

use std::sync::Arc;

use tauri::http::{Request, StatusCode};
use tauri::{AppHandle, Manager as _, Runtime, UriSchemeResponder};

use crate::no_webrtc::Sealed;

pub(crate) use checks::{CheckEntry, PageChecks, Posted};
pub(crate) use respond::json as json_answer;

use route::{AssetKind, Route};

/// The scheme's name.
pub(crate) const SCHEME: &str = "clauseo-page";

/// The largest report body taken; a larger one is 413. A width's findings are at most a few
/// kilobytes (`check.html` caps the problems, the frame the labels).
pub(crate) const MAX_REPORT_BYTES: usize = 64 * 1024;

/// The sealed frame's starter page: it loads `/view/frame.js`, which does the rest.
const FRAME_HTML: &str = include_str!("page_scheme/frame.html");

/// The check window's top page (see `check.html`).
const CHECK_HTML: &str = include_str!("page_scheme/check.html");

/// The checks the scheme serves, with Tauri's responder as a report's answer.
pub(crate) type AppChecks = PageChecks<UriSchemeResponder>;

/// `builder` with the scheme registered, and the checks it serves managed for the checker
/// (`view_check::Checks`).
pub(crate) fn register<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    let checks = Arc::new(AppChecks::default());
    let builder = builder
        .manage(crate::view_check::Checks(Arc::clone(&checks)))
        .manage(crate::no_webrtc::Sealed::default());
    builder.register_asynchronous_uri_scheme_protocol(SCHEME, move |context, request, responder| {
        answer(
            &checks,
            context.app_handle(),
            context.webview_label(),
            request,
            responder,
        );
    })
}

/// Answers `request`, from the webview labelled `webview`, through `responder`.
fn answer<R: Runtime>(
    checks: &AppChecks,
    app: &AppHandle<R>,
    webview: &str,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let uri = request.uri().clone();
    let routed = route::route(request.method().as_str(), uri.host(), uri.path(), webview);
    match routed {
        Err(refused) => responder.respond(respond::refused(refused)),
        Ok(Route::Frame) => {
            if !webrtc_off(app.try_state::<Sealed>().as_deref(), webview) {
                responder.respond(respond::status(StatusCode::NOT_FOUND));
                return;
            }
            let dev = crate::navigation::dev_url(app.config().build.dev_url.as_ref());
            responder.respond(respond::frame(FRAME_HTML, dev));
        }
        Ok(Route::CheckTop(token)) => responder.respond(if checks.take_top(token) {
            respond::check_page(CHECK_HTML)
        } else {
            respond::status(StatusCode::NOT_FOUND)
        }),
        Ok(Route::CheckPage(token)) => responder.respond(match checks.take_page(token) {
            Some(html) => respond::pending_html(&html),
            None => respond::status(StatusCode::NOT_FOUND),
        }),
        Ok(Route::CheckReport(token)) => {
            let body = request.into_body();
            if body.len() > MAX_REPORT_BYTES {
                responder.respond(respond::status(StatusCode::PAYLOAD_TOO_LARGE));
                return;
            }
            let posted = Posted {
                body,
                answer: responder,
            };
            if let Err(posted) = checks.deliver(token, posted) {
                posted.answer.respond(respond::status(StatusCode::CONFLICT));
            }
        }
        Ok(Route::Asset(path, kind)) => {
            let path = path.to_owned();
            let app = app.clone();
            // Off the thread that called: the resolver decompresses the asset.
            drop(tauri::async_runtime::spawn_blocking(move || {
                responder.respond(match bundled(&app, path, kind) {
                    Some(bytes) => respond::asset(bytes, kind),
                    None => respond::status(StatusCode::NOT_FOUND),
                });
            }));
        }
    }
}

/// Whether the webview `webview` has `WebRTC` confirmed off (`no_webrtc.rs`): the frame's starter
/// page is served to no other, so no view runs where a page could open a peer connection.
pub(crate) fn webrtc_off(sealed: Option<&Sealed>, webview: &str) -> bool {
    sealed.is_some_and(|sealed| sealed.contains(webview))
}

/// The bundled asset at `path`, when the resolver has it with `kind`'s own type.
fn bundled<R: Runtime>(app: &AppHandle<R>, path: String, kind: AssetKind) -> Option<Vec<u8>> {
    let asset = app.asset_resolver().get(path)?;
    is_kind(&asset.mime_type, kind).then_some(asset.bytes)
}

/// Whether the resolver's `mime` (Tauri's, with any parameter) is `kind`'s type.
fn is_kind(mime: &str, kind: AssetKind) -> bool {
    mime.split(';')
        .next()
        .is_some_and(|media| media.trim().eq_ignore_ascii_case(kind.content_type()))
}
