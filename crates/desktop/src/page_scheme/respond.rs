//! The responses `clauseo-page` sends: their status, headers and the two policies. Pure; each
//! response is built without a fallible step, so none can fail to build.
//!
//! - Every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
//!   `X-DNS-Prefetch-Control: off`, and `Cache-Control: no-store`, but `no-cache` for the fixed
//!   assets.
//! - `/frame`: [`FRAME_CSP`] (one home: the frame's policy is written here alone). A development
//!   build adds the `devUrl` origin to `frame-ancestors`, since its main window is served from
//!   Vite's server there ([`frame_csp`]).
//! - `/check/<token>`: [`CHECK_CSP`], the check window's top page, which may fetch its own
//!   routes and hold the frame.
//! - `/check/<token>/page`: `text/plain`, under a policy that runs nothing, so the page's HTML
//!   never renders as a page of this origin.
//! - Fonts: `Access-Control-Allow-Origin: *`.

use std::borrow::Cow;

use tauri::Url;
use tauri::http::header::{
    ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, HeaderName,
    HeaderValue, REFERRER_POLICY, X_CONTENT_TYPE_OPTIONS, X_DNS_PREFETCH_CONTROL,
};
use tauri::http::{Response, StatusCode};

use super::route::{AssetKind, Refused};

/// The origins this scheme is served from: macOS and Linux, then Windows (every window sets
/// `use_https_scheme(true)`). Never `http://clauseo-page.localhost`: nothing serves it, and a
/// `*.localhost` name reaches 127.0.0.1, so a policy naming it would let a page load from any
/// local port-80 listener.
#[cfg(test)]
pub(crate) const PAGE_ORIGINS: &str = "clauseo-page: https://clauseo-page.localhost";

/// The sealed frame's policy, exactly: its own inline code and the scheme's scripts, styles and
/// fonts; images and media from `data:` and `blob:` only; no connection, frame, worker, object,
/// base or form; framed only by the app's pages or the check page. Its one home is
/// `frame-csp.txt`, which the `WebKit` probe of a hostile page reads too
/// (`ui/app/scripts/view-probe.swift`); the tests hold it to [`PAGE_ORIGINS`] and the app origins.
pub(crate) const FRAME_CSP: &str = include_str!("frame-csp.txt").trim_ascii_end();

/// The check page's policy: its own inline code and style, fetches to its own routes, the frame
/// from this scheme, nothing else; framed by nothing. Its one home is `check-csp.txt`.
pub(crate) const CHECK_CSP: &str = include_str!("check-csp.txt").trim_ascii_end();

/// The pending page's policy: it is text, and if anything ever renders it, it runs nothing.
const TEXT_CSP: &str = "default-src 'none'; sandbox";

/// How a response may be cached.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Cache {
    /// `no-store`: every page and answer.
    NoStore,
    /// `no-cache`: the fixed assets.
    NoCache,
}

/// The frame's policy for a build whose `devUrl` is `dev` (`navigation::dev_url`: `None` in any
/// build made with `custom-protocol`): [`FRAME_CSP`], with `dev`'s origin added to
/// `frame-ancestors` when there is one.
pub(crate) fn frame_csp(dev: Option<&Url>) -> Cow<'static, str> {
    match dev.map(|dev| dev.origin().ascii_serialization()) {
        Some(origin) if origin != "null" => Cow::Owned(format!("{FRAME_CSP} {origin}")),
        _ => Cow::Borrowed(FRAME_CSP),
    }
}

/// A response: `status`, `body` and the headers every response carries, with `cache`.
fn base(
    status: StatusCode,
    body: Cow<'static, [u8]>,
    cache: Cache,
) -> Response<Cow<'static, [u8]>> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    headers.insert(X_DNS_PREFETCH_CONTROL, HeaderValue::from_static("off"));
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static(match cache {
            Cache::NoStore => "no-store",
            Cache::NoCache => "no-cache",
        }),
    );
    response
}

/// `response` with `name: value`.
fn with(
    mut response: Response<Cow<'static, [u8]>>,
    name: HeaderName,
    value: HeaderValue,
) -> Response<Cow<'static, [u8]>> {
    response.headers_mut().insert(name, value);
    response
}

/// A fixed HTML page under `csp`.
fn html(body: &'static str, csp: HeaderValue) -> Response<Cow<'static, [u8]>> {
    let response = base(
        StatusCode::OK,
        Cow::Borrowed(body.as_bytes()),
        Cache::NoStore,
    );
    let response = with(
        response,
        CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    with(response, CONTENT_SECURITY_POLICY, csp)
}

/// `/frame`: the starter page under [`frame_csp`] for `dev`.
pub(crate) fn frame(body: &'static str, dev: Option<&Url>) -> Response<Cow<'static, [u8]>> {
    let csp = HeaderValue::from_str(&frame_csp(dev))
        .unwrap_or_else(|_| HeaderValue::from_static(FRAME_CSP));
    html(body, csp)
}

/// `/check/<token>`: the check page under [`CHECK_CSP`].
pub(crate) fn check_page(body: &'static str) -> Response<Cow<'static, [u8]>> {
    html(body, HeaderValue::from_static(CHECK_CSP))
}

/// `/check/<token>/page`: the pending check's HTML, as text.
pub(crate) fn pending_html(html: &str) -> Response<Cow<'static, [u8]>> {
    let response = base(
        StatusCode::OK,
        Cow::Owned(html.as_bytes().to_vec()),
        Cache::NoStore,
    );
    let response = with(
        response,
        CONTENT_TYPE,
        HeaderValue::from_static("text/plain; charset=utf-8"),
    );
    with(
        response,
        CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(TEXT_CSP),
    )
}

/// The answer to a report: `json`, a fixed shape the checker writes.
pub(crate) fn json(json: String) -> Response<Cow<'static, [u8]>> {
    let response = base(
        StatusCode::OK,
        Cow::Owned(json.into_bytes()),
        Cache::NoStore,
    );
    with(
        response,
        CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    )
}

/// A fixed asset of `kind`.
pub(crate) fn asset(bytes: Vec<u8>, kind: AssetKind) -> Response<Cow<'static, [u8]>> {
    let response = base(StatusCode::OK, Cow::Owned(bytes), Cache::NoCache);
    let response = with(
        response,
        CONTENT_TYPE,
        HeaderValue::from_static(kind.content_type()),
    );
    match kind {
        AssetKind::Font => with(
            response,
            ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_static("*"),
        ),
        AssetKind::Script | AssetKind::Style => response,
    }
}

/// An empty answer with `status`.
pub(crate) fn status(status: StatusCode) -> Response<Cow<'static, [u8]>> {
    base(status, Cow::Borrowed(&[]), Cache::NoStore)
}

/// The answer to a refused request.
pub(crate) fn refused(refused: Refused) -> Response<Cow<'static, [u8]>> {
    status(match refused {
        Refused::NotFound => StatusCode::NOT_FOUND,
        Refused::MethodNotAllowed => StatusCode::METHOD_NOT_ALLOWED,
    })
}
