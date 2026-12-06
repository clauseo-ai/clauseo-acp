//! Which answer a request to `clauseo-paper` gets, from its method, host, path, query, origin,
//! `Range` header and the webview it came from. Pure, so each refusal has a test.
//!
//! - The host is `localhost` (macOS, Linux) or `clauseo-paper.localhost` (Windows); the webview
//!   is `main`; anything else is 404, as an unknown path is.
//! - `/file?ref=<file ref>` is the one path; `tag=<tag>` may follow. `OPTIONS` from the app is a
//!   CORS preflight, answered 204 with `GET` and `Range` allowed; another method is 405.
//! - The origin is the app's own (`browser_scheme::from_app`), or 403.
//! - `Range` is one range of bytes (`bytes=a-b`, `bytes=a-`, `bytes=-n`); several ranges, another
//!   unit or a malformed one is 416. A range is resolved against the file's length when it is
//!   read ([`Want::resolve`]).

use std::str::FromStr as _;

use clauseo_protocol::FileRefId;
use tauri::Url;

use super::Refused;
use crate::MAIN_WINDOW;

/// The hosts it answers: macOS and Linux, then Windows.
const HOSTS: [&str; 2] = ["localhost", "clauseo-paper.localhost"];

/// The longest tag a request may carry; the scheme's own (`held.rs`) are at most 102 bytes: seven
/// numbers of at most 16 hex digits and six dashes.
const TAG_MAX: usize = 128;

/// What a request asks for: a paper by its file ref, all of it or one range, and the tag the
/// window already holds, if any.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Asked {
    pub(crate) file: FileRefId,
    pub(crate) want: Option<Want>,
    pub(crate) tag: Option<String>,
}

/// One range of bytes as a `Range` header writes it, before the file's length is known.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Want {
    /// `bytes=a-b` (inclusive) or `bytes=a-` (to the end).
    From { start: u64, end: Option<u64> },
    /// `bytes=-n`: the last `n` bytes.
    Last(u64),
}

impl Want {
    /// The range in a file of `len` bytes, as `(start, end)` inclusive, the end held to the
    /// file's last byte; `None` when nothing of it is in the file (416).
    pub(crate) fn resolve(self, len: u64) -> Option<(u64, u64)> {
        let last = len.checked_sub(1)?;
        match self {
            Self::From { start, end } => {
                let end = end.map_or(last, |end| end.min(last));
                (start <= end).then_some((start, end))
            }
            Self::Last(0) => None,
            Self::Last(n) => Some((len.saturating_sub(n), last)),
        }
    }
}

/// A `Range` header's one range of bytes, or `None` for anything else.
pub(crate) fn want(header: &str) -> Option<Want> {
    let spec = header.trim().strip_prefix("bytes=")?.trim();
    if spec.contains(',') {
        return None;
    }
    let (start, end) = spec.split_once('-')?;
    let number = |text: &str| -> Option<u64> {
        let text = text.trim();
        if text.is_empty() || !text.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        text.parse().ok()
    };
    if start.trim().is_empty() {
        return number(end).map(Want::Last);
    }
    let start = number(start)?;
    if end.trim().is_empty() {
        return Some(Want::From { start, end: None });
    }
    let end = number(end)?;
    (start <= end).then_some(Want::From {
        start,
        end: Some(end),
    })
}

/// Routes a request. `dev` is a development build's `devUrl`; `range` the `Range` header.
pub(crate) fn route(
    method: &str,
    uri: &tauri::http::Uri,
    origin: Option<&str>,
    webview: &str,
    dev: Option<&Url>,
    range: Option<&str>,
) -> Result<Asked, Refused> {
    if webview != MAIN_WINDOW || !uri.host().is_some_and(|host| HOSTS.contains(&host)) {
        return Err(Refused::NotFound);
    }
    if uri.path() != "/file" {
        return Err(Refused::NotFound);
    }
    if method != "GET" && method != "OPTIONS" {
        return Err(Refused::Method);
    }
    if !crate::browser_scheme::from_app(origin, dev) {
        return Err(Refused::Forbidden);
    }
    // a CORS preflight from the app's own page (a WebView that does not count a one-range
    // `Range` as safe asks first): answered with what a read may send, never with bytes
    if method == "OPTIONS" {
        return Err(Refused::Preflight);
    }
    let query = |name: &str| {
        uri.query()?
            .split('&')
            .find_map(|pair| pair.strip_prefix(name)?.strip_prefix('='))
    };
    let file = query("ref")
        .and_then(|file| FileRefId::from_str(file).ok())
        .ok_or(Refused::NotFound)?;
    let tag = match query("tag") {
        None => None,
        Some(tag)
            if tag.len() <= TAG_MAX
                && tag.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') =>
        {
            Some(tag.to_owned())
        }
        Some(_) => return Err(Refused::NotFound),
    };
    let want = match range {
        None => None,
        Some(header) => Some(want(header).ok_or(Refused::BadRange)?),
    };
    Ok(Asked { file, want, tag })
}
