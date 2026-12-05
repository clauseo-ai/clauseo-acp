//! The private address `clauseo-browser` (decision record 0065): the browser panel's way between
//! the host's panel hub (`clauseo_host::browser_panel::PanelHub`) and the room. Frames are JPEGs
//! of up to a few hundred kilobytes, many a second; they stay off the window's `ipc::Channel`
//! (decision record 0019's 8 KB messages and byte cap) and off Tauri's events, and the hub never
//! touches the host thread.
//!
//! Contract:
//! - Registered once on the builder with `register_asynchronous_uri_scheme_protocol`
//!   ([`register`]): `clauseo-browser://localhost/...` on macOS and Linux,
//!   `https://clauseo-browser.localhost/...` on Windows. It is not a plugin and adds no command
//!   and no permission. The app's CSP names it in `connect-src` only.
//! - It answers the `main` webview alone, and only a request whose `Origin` is exactly the app's
//!   own (`tauri://localhost`, `https://tauri.localhost`, or a development build's `devUrl`
//!   origin): an interactive view's sealed frame (origin `null`, and `connect-src 'none'` in its
//!   policy) and any other window get 404 and 403 as an unknown address would.
//! - `GET /state?after=<n>`: every panel's state as JSON, once the hub's version is past `n`, or
//!   after [`POLL_WAIT`] with what it has.
//! - `GET /frame?thread=<id>&after=<n>`: that thread's latest frame once its number is past
//!   `n`, as `image/jpeg` with its number and metadata in `X-Frame` (JSON); 204 after
//!   [`POLL_WAIT`] with none.
//! - `POST /send?thread=<id>`: one of the window's asks to that thread's guard
//!   (`PanelHub::send` checks its shape and size; the guard every field): 204, or 409 when it
//!   is refused or no guard is connected.
//! - Every answer: `Access-Control-Allow-Origin` with the request's own origin,
//!   `Access-Control-Expose-Headers: X-Frame`, `Cache-Control: no-store`, `nosniff`,
//!   `no-referrer`. Nothing is logged: not a frame, an ask or a state.

use std::borrow::Cow;
use std::str::FromStr as _;
use std::sync::Arc;
use std::time::Duration;

use clauseo_host::browser_panel::{MAX_ASK_BYTES, PanelHub};
use clauseo_protocol::ThreadId;
use futures::future::{Either, select};
use tauri::http::header::{
    ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_EXPOSE_HEADERS, CACHE_CONTROL, CONTENT_TYPE,
    HeaderName, HeaderValue, ORIGIN, REFERRER_POLICY, VARY, X_CONTENT_TYPE_OPTIONS,
};
use tauri::http::{Request, Response, StatusCode};
use tauri::{Manager as _, Runtime, Url};

use crate::MAIN_WINDOW;

/// The scheme's name.
pub(crate) const SCHEME: &str = "clauseo-browser";
/// The hosts it answers: macOS and Linux, then Windows.
const HOSTS: [&str; 2] = ["localhost", "clauseo-browser.localhost"];
/// The app's own origins: macOS and Linux, then Windows.
pub(crate) const APP_ORIGINS: [&str; 2] = ["tauri://localhost", "https://tauri.localhost"];
/// The longest a poll waits before it answers with what there is.
pub(crate) const POLL_WAIT: Duration = Duration::from_secs(25);
/// The frame's header.
const X_FRAME: HeaderName = HeaderName::from_static("x-frame");

/// The panels the scheme serves, managed on the app for the host's start
/// (`HostConfig::with_browser_panels`).
pub(crate) struct BrowserPanels(pub(crate) Arc<PanelHub>);

/// What a request asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Route {
    State { after: u64 },
    Frame { thread: ThreadId, after: u64 },
    Send { thread: ThreadId },
}

/// Why a request gets no answer of its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Refused {
    /// 404: another host, another webview, an unknown path or a bad query.
    NotFound,
    /// 403: not the app's origin.
    Forbidden,
    /// 405: a known path with the wrong method.
    Method,
}

/// Routes a request. Pure, so each refusal has a test. `dev` is a development build's `devUrl`.
pub(crate) fn route(
    method: &str,
    uri: &tauri::http::Uri,
    origin: Option<&str>,
    webview: &str,
    dev: Option<&Url>,
) -> Result<Route, Refused> {
    if webview != MAIN_WINDOW || !uri.host().is_some_and(|host| HOSTS.contains(&host)) {
        return Err(Refused::NotFound);
    }
    let allowed = from_app(origin, dev);
    let query = |name: &str| {
        uri.query()?
            .split('&')
            .find_map(|pair| pair.strip_prefix(name)?.strip_prefix('='))
    };
    let after = || query("after").map_or(Some(0), |after| after.parse::<u64>().ok());
    let thread = || query("thread").and_then(|thread| ThreadId::from_str(thread).ok());
    let (route, wanted) = match uri.path() {
        "/state" => (after().map(|after| Route::State { after }), "GET"),
        "/frame" => (
            thread()
                .zip(after())
                .map(|(thread, after)| Route::Frame { thread, after }),
            "GET",
        ),
        "/send" => (thread().map(|thread| Route::Send { thread }), "POST"),
        _ => return Err(Refused::NotFound),
    };
    if method != wanted {
        return Err(Refused::Method);
    }
    if !allowed {
        return Err(Refused::Forbidden);
    }
    route.ok_or(Refused::NotFound)
}

/// Whether a request's `Origin` is exactly the app's own: [`APP_ORIGINS`], or a development
/// build's `devUrl` origin. An interactive view's frame (`null`), another page and no origin at
/// all are not. The private addresses that answer the main window alone share this rule
/// (`paper_scheme.rs` too).
pub(crate) fn from_app(origin: Option<&str>, dev: Option<&Url>) -> bool {
    let dev_origin = dev.map(|dev| dev.origin().ascii_serialization());
    origin.is_some_and(|origin| {
        APP_ORIGINS.contains(&origin) || dev_origin.as_deref() == Some(origin)
    })
}

/// `builder` with the scheme registered and the panels managed.
pub(crate) fn register<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    let hub = Arc::new(PanelHub::default());
    let served = Arc::clone(&hub);
    builder
        .manage(BrowserPanels(hub))
        .register_asynchronous_uri_scheme_protocol(SCHEME, move |context, request, responder| {
            let app = context.app_handle();
            let dev = crate::navigation::dev_url(app.config().build.dev_url.as_ref()).cloned();
            let origin = request
                .headers()
                .get(ORIGIN)
                .and_then(|origin| origin.to_str().ok())
                .map(str::to_owned);
            let routed = route(
                request.method().as_str(),
                request.uri(),
                origin.as_deref(),
                context.webview_label(),
                dev.as_ref(),
            );
            let hub = Arc::clone(&served);
            let origin = origin.unwrap_or_default();
            match routed {
                Err(refused) => responder.respond(refusal(refused, &origin)),
                Ok(route) => {
                    // The waits are futures on the async runtime, never a blocked thread.
                    drop(tauri::async_runtime::spawn(async move {
                        responder.respond(answer(&hub, route, request, &origin).await);
                    }));
                }
            }
        })
}

/// The panels the host's start hands to its config.
pub(crate) fn panels<R: Runtime>(app: &tauri::AppHandle<R>) -> Option<Arc<PanelHub>> {
    app.try_state::<BrowserPanels>()
        .map(|panels| Arc::clone(&panels.0))
}

/// The answer to a routed request.
async fn answer(
    hub: &PanelHub,
    route: Route,
    request: Request<Vec<u8>>,
    origin: &str,
) -> Response<Cow<'static, [u8]>> {
    match route {
        Route::State { after } => {
            if let Some(changed) = hub.changed_after(after) {
                drop(select(changed, async_io::Timer::after(POLL_WAIT)).await);
            }
            let body = hub.snapshot().to_string().into_bytes();
            let mut response = base(StatusCode::OK, Cow::Owned(body), origin);
            response
                .headers_mut()
                .insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
            response
        }
        Route::Frame { thread, after } => {
            if let Some(next) = hub.frame_after(thread, after) {
                let waited = select(next, async_io::Timer::after(POLL_WAIT)).await;
                if matches!(waited, Either::Right(_)) {
                    return base(StatusCode::NO_CONTENT, Cow::Borrowed(&[]), origin);
                }
            }
            let Some(frame) = hub.frame(thread).filter(|frame| frame.seq > after) else {
                return base(StatusCode::NO_CONTENT, Cow::Borrowed(&[]), origin);
            };
            let mut meta = frame.meta.clone();
            meta["seq"] = serde_json::json!(frame.seq);
            let mut response = base(StatusCode::OK, Cow::Owned(frame.jpeg.to_vec()), origin);
            let headers = response.headers_mut();
            headers.insert(CONTENT_TYPE, HeaderValue::from_static("image/jpeg"));
            if let Ok(value) = HeaderValue::from_str(&meta.to_string()) {
                headers.insert(X_FRAME, value);
            }
            response
        }
        Route::Send { thread } => {
            let body = request.into_body();
            let status = if body.len() <= MAX_ASK_BYTES && hub.send(thread, &body) {
                StatusCode::NO_CONTENT
            } else {
                StatusCode::CONFLICT
            };
            base(status, Cow::Borrowed(&[]), origin)
        }
    }
}

/// A refusal's response.
fn refusal(refused: Refused, origin: &str) -> Response<Cow<'static, [u8]>> {
    let status = match refused {
        Refused::NotFound => StatusCode::NOT_FOUND,
        Refused::Forbidden => StatusCode::FORBIDDEN,
        Refused::Method => StatusCode::METHOD_NOT_ALLOWED,
    };
    // A refusal names no origin back.
    let mut response = base(status, Cow::Borrowed(&[]), origin);
    response.headers_mut().remove(ACCESS_CONTROL_ALLOW_ORIGIN);
    response
}

/// A response with the headers every answer carries; the origin is echoed only when it is the
/// app's (the router already checked it for an answer).
fn base(
    status: StatusCode,
    body: Cow<'static, [u8]>,
    origin: &str,
) -> Response<Cow<'static, [u8]>> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(VARY, HeaderValue::from_static("Origin"));
    headers.insert(
        ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("x-frame"),
    );
    if let Ok(origin) = HeaderValue::from_str(origin) {
        headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    response
}

#[cfg(test)]
#[path = "browser_scheme/tests.rs"]
mod tests;
