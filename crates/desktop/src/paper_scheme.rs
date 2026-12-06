//! The private address `clauseo-paper` (decision record 0068): how a paper's bytes reach the
//! main window for its preview (a PDF, a Word document). A file of many megabytes stays off the
//! window's `ipc::Channel` (decision record 0019's 8 KB messages) and off Tauri's events, and no
//! command reads a file into the page.
//!
//! Contract:
//! - Registered once on the builder with `register_asynchronous_uri_scheme_protocol`
//!   ([`register`]): `clauseo-paper://localhost/...` on macOS and Linux,
//!   `https://clauseo-paper.localhost/...` on Windows. It is not a plugin and adds no command
//!   and no permission. The app's CSP names it in `connect-src` only.
//! - It answers the `main` webview alone, and only a request whose `Origin` is exactly the app's
//!   own (`browser_scheme::from_app`): an interactive view's sealed frame (origin `null`) and any
//!   other window get 404 and 403 as an unknown address would (`route.rs`).
//! - `GET /file?ref=<file ref>[&tag=<tag>]`, with or without one `Range: bytes=...`. A paper is
//!   named by the file ref its matter's papers list gave it, as `open_file` names one, never by
//!   a path: the host refuses a ref it did not issue, and the file must still be inside its
//!   matter's folder, that folder still the matter's (its marker), and of a type that previews
//!   (`read::PREVIEW_TYPES`). The folder, its marker and the file are opened once and checked
//!   on what was opened (`held.rs`): no symlink below the folder is followed, and a marker that
//!   cannot be read is a refusal. Every refusal of that kind is 404 with no body, so an answer
//!   never tells a page whether a path exists.
//! - A range is answered 206 with `Content-Range`; no range, 200 with the whole file up to
//!   [`read::WHOLE_MAX`]. Only the bytes asked for are read, so a 1,000-page PDF opens without
//!   the whole file read. Every answer carries `ETag`, the open file's identity (`held.rs`), read
//!   before and after its bytes; a request with `tag` that no longer matches gets 412, and so
//!   does a read the file changed under, so a view never joins bytes of two versions of a file.
//! - The reads run on a thread of their own, never on the async runtime, at most four at once in
//!   one matter's folder, each counted until its thread ends (`reads.rs`): a stalled share holds
//!   up only its own matter. A request past them waits its turn; the wait and the read share one
//!   bound, `open::FOLDER_WAIT`, past which the answer is 503 (the folder did not answer). More
//!   than 64 waiting in one folder: 429, try that range again.
//! - Every answer: `Access-Control-Allow-Origin` with the app's origin, the headers a reader
//!   needs exposed, `Cache-Control: no-store`, `nosniff`, `no-referrer`. Nothing is logged: not a
//!   name, a path or a byte.

mod held;
mod read;
mod reads;
mod route;
#[cfg(test)]
mod tests;

use std::borrow::Cow;
use std::time::{Duration, Instant};

use clauseo_protocol::ErrorCode;
use tauri::http::header::{
    ACCEPT_RANGES, ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS,
    ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_EXPOSE_HEADERS, CACHE_CONTROL, CONTENT_RANGE,
    CONTENT_TYPE, ETAG, HeaderValue, ORIGIN, RANGE, REFERRER_POLICY, VARY, X_CONTENT_TYPE_OPTIONS,
};
use tauri::http::{Response, StatusCode};
use tauri::{Manager as _, Runtime};

use crate::bridge::Bridge;
use crate::open::{Locate, LocatedFile};

use read::{Failed, Served};
pub(crate) use reads::{READS, Reads};
use route::Asked;

/// The scheme's name.
pub(crate) const SCHEME: &str = "clauseo-paper";

/// Why a request gets no answer of its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Refused {
    /// 404: another host, another webview, an unknown path or a bad query.
    NotFound,
    /// 403: not the app's origin.
    Forbidden,
    /// 405: the path with another method.
    Method,
    /// 416: a `Range` that is not one range of bytes.
    BadRange,
    /// 204: the app's page asking first (a CORS preflight): `GET` and `Range` allowed.
    Preflight,
}

/// `builder` with the scheme registered.
pub(crate) fn register<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.register_asynchronous_uri_scheme_protocol(SCHEME, move |context, request, responder| {
        let app = context.app_handle().clone();
        let dev = crate::navigation::dev_url(app.config().build.dev_url.as_ref()).cloned();
        let header = |name| {
            request
                .headers()
                .get(name)
                .and_then(|value: &HeaderValue| value.to_str().ok())
                .map(str::to_owned)
        };
        let origin = header(ORIGIN);
        let routed = route::route(
            request.method().as_str(),
            request.uri(),
            origin.as_deref(),
            context.webview_label(),
            dev.as_ref(),
            header(RANGE).as_deref(),
        );
        let origin = origin.unwrap_or_default();
        match routed {
            Err(refused) => responder.respond(refusal(refused, &origin)),
            Ok(asked) => {
                // the request's bound runs from its arrival, the host's start included
                let start = now();
                drop(tauri::async_runtime::spawn(async move {
                    let bridge = app.state::<Bridge>();
                    let answer = match bridge.host().await {
                        Ok(host) => {
                            answer_since(host, &asked, start, crate::open::FOLDER_WAIT, &READS)
                                .await
                        }
                        Err(_late) => Err(Failed::Late),
                    };
                    responder.respond(respond(answer, &origin));
                }));
            }
        }
    })
}

/// The time now: the scheme's one clock read, the start of a request's bound.
#[expect(
    clippy::disallowed_methods,
    reason = "a paper read's one clock read: the wait for a place and the read share one bound"
)]
fn now() -> Instant {
    Instant::now()
}

/// What `asked` gets: the file's owner from the host's records (nothing on disk is read for it:
/// the read opens and checks the file by handle), then the file read off the async runtime, by
/// at most [`reads::READS_MAX`] reads at once in its matter's folder, the owner asked again once
/// the place is its. The host's start, the owner, the wait for a place and the read share one
/// bound, `wait`, from `start`, when the request came: no request starts a thread on a folder
/// before it has a place there.
pub(crate) async fn answer_since(
    locate: &dyn Locate,
    asked: &Asked,
    start: Instant,
    wait: Duration,
    reads: &'static Reads,
) -> Result<Served, Failed> {
    answer_by(locate, asked, start, wait, reads, read::read).await
}

/// [`answer_since`] for a request that comes now (the tests').
#[cfg(test)]
pub(crate) async fn answer(
    locate: &dyn Locate,
    asked: &Asked,
    wait: Duration,
    reads: &'static Reads,
) -> Result<Served, Failed> {
    answer_since(locate, asked, now(), wait, reads).await
}

/// [`answer_since`], with the read the place is held for given (the tests' stalled read).
pub(crate) async fn answer_by(
    locate: &dyn Locate,
    asked: &Asked,
    start: Instant,
    wait: Duration,
    reads: &'static Reads,
    read: impl FnOnce(&LocatedFile, &Asked) -> Result<Served, Failed> + Send + 'static,
) -> Result<Served, Failed> {
    let left = |start: Instant| wait.saturating_sub(now().saturating_duration_since(start));
    let owner = futures::future::select(
        locate.file_owner(asked.file),
        async_io::Timer::after(left(start)),
    )
    .await;
    let located = match owner {
        futures::future::Either::Left((owner, _)) => owner.map_err(|_refused| Failed::Gone)?,
        futures::future::Either::Right(_) => return Err(Failed::Late),
    };
    let place =
        reads
            .place(&located.folder, left(start))
            .await
            .map_err(|refusal| match refusal {
                reads::Refusal::Busy => Failed::Busy,
                reads::Refusal::Late => Failed::Late,
            })?;
    // the wait for a place may have been long: the file's owner is asked again, before any byte
    // is read, so a matter forgotten or moved meanwhile gives nothing (its marker may still be on
    // disk)
    let again = futures::future::select(
        locate.file_owner(asked.file),
        async_io::Timer::after(left(start)),
    )
    .await;
    match again {
        futures::future::Either::Left((Ok(now), _)) if now == located => {}
        futures::future::Either::Left(_) => return Err(Failed::Gone),
        futures::future::Either::Right(_) => return Err(Failed::Late),
    }
    let left = left(start);
    if left.is_zero() {
        return Err(Failed::Late);
    }
    let owned = asked.clone();
    let read = crate::open::bounded(
        "paper read",
        left,
        ErrorCode::MatterFolderMissing,
        move || {
            // held by the read's own thread: a read the waiter gave up on still counts
            let _place = place;
            Ok(read(&located, &owned))
        },
    )
    .await;
    match read {
        Ok(read) => read,
        Err(_late) => Err(Failed::Late),
    }
}

/// The response to an answer.
pub(crate) fn respond(
    answer: Result<Served, Failed>,
    origin: &str,
) -> Response<Cow<'static, [u8]>> {
    let served = match answer {
        Ok(served) => served,
        Err(failed) => {
            let status = match failed {
                Failed::Gone => StatusCode::NOT_FOUND,
                Failed::NotPreviewed => StatusCode::UNSUPPORTED_MEDIA_TYPE,
                Failed::Changed => StatusCode::PRECONDITION_FAILED,
                Failed::BadRange(_) => StatusCode::RANGE_NOT_SATISFIABLE,
                Failed::TooLarge => StatusCode::PAYLOAD_TOO_LARGE,
                Failed::Late => StatusCode::SERVICE_UNAVAILABLE,
                Failed::Busy => StatusCode::TOO_MANY_REQUESTS,
            };
            let mut response = base(status, Cow::Borrowed(&[]), origin);
            if let Failed::BadRange(len) = failed
                && let Ok(value) = HeaderValue::from_str(&format!("bytes */{len}"))
            {
                response.headers_mut().insert(CONTENT_RANGE, value);
            }
            return response;
        }
    };
    let Served {
        media,
        len,
        tag,
        range,
        bytes,
    } = served;
    let status = if range.is_some() {
        StatusCode::PARTIAL_CONTENT
    } else {
        StatusCode::OK
    };
    let mut response = base(status, Cow::Owned(bytes), origin);
    let headers = response.headers_mut();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(media));
    headers.insert(ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    if let Ok(value) = HeaderValue::from_str(&format!("\"{tag}\"")) {
        headers.insert(ETAG, value);
    }
    if let Some((start, end)) = range
        && let Ok(value) = HeaderValue::from_str(&format!("bytes {start}-{end}/{len}"))
    {
        headers.insert(CONTENT_RANGE, value);
    }
    response
}

/// A refusal's response: no body, and no origin named back.
fn refusal(refused: Refused, origin: &str) -> Response<Cow<'static, [u8]>> {
    let status = match refused {
        Refused::NotFound => StatusCode::NOT_FOUND,
        Refused::Forbidden => StatusCode::FORBIDDEN,
        Refused::Method => StatusCode::METHOD_NOT_ALLOWED,
        Refused::BadRange => StatusCode::RANGE_NOT_SATISFIABLE,
        Refused::Preflight => StatusCode::NO_CONTENT,
    };
    let mut response = base(status, Cow::Borrowed(&[]), origin);
    let headers = response.headers_mut();
    match refused {
        Refused::Preflight => {
            headers.insert(
                ACCESS_CONTROL_ALLOW_METHODS,
                HeaderValue::from_static("GET"),
            );
            headers.insert(
                ACCESS_CONTROL_ALLOW_HEADERS,
                HeaderValue::from_static("range"),
            );
        }
        Refused::BadRange => {}
        Refused::NotFound | Refused::Forbidden | Refused::Method => {
            headers.remove(ACCESS_CONTROL_ALLOW_ORIGIN);
        }
    }
    response
}

/// A response with the headers every answer carries; the origin is echoed as the router checked
/// it.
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
        HeaderValue::from_static("content-range, etag, accept-ranges"),
    );
    if let Ok(origin) = HeaderValue::from_str(origin) {
        headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    response
}
