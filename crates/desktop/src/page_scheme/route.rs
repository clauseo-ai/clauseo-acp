//! Which answer a request to `clauseo-page` gets, from its method, host, path and the webview it
//! came from. Pure, so each refusal has a test.
//!
//! - A path is matched exactly as the request writes it: no percent-decoding, no `.` or `..`
//!   segments, no trailing slash. The query is never read.
//! - The host is `localhost` (macOS, Linux: `clauseo-page://localhost/...`) or
//!   `clauseo-page.localhost` (Windows: `http(s)://clauseo-page.localhost/...`); any other is
//!   404.
//! - `/frame` and the fixed assets answer the `main` window and the check window only; the
//!   check's own routes answer the check window only. Any other webview gets 404, as an unknown
//!   path does, so nothing tells it the route exists.
//! - An unknown path is 404 whatever the method; a known one with the wrong method is 405.

use crate::MAIN_WINDOW;
use crate::view_check::VIEW_CHECK_WINDOW;

/// The sealed frame's starter page.
pub(crate) const FRAME_PATH: &str = "/frame";

/// Where a check's routes start: `/check/<token>`, then `/page` or `/report`.
pub(crate) const CHECK_PREFIX: &str = "/check/";

/// The hosts the scheme answers: macOS and Linux, then Windows.
const HOSTS: [&str; 2] = ["localhost", "clauseo-page.localhost"];

/// The fixed assets the frame loads, from the bundled frontend (`ui/app/dist`), and their kind.
pub(crate) const FIXED_ASSETS: [(&str, AssetKind); 5] = [
    ("/view/frame.js", AssetKind::Script),
    ("/view/kit.js", AssetKind::Script),
    ("/view/tokens.css", AssetKind::Style),
    ("/view/kit.css", AssetKind::Style),
    ("/view/d3.js", AssetKind::Script),
];

/// Where the bundled fonts are: `/fonts/<file>.woff2`.
const FONTS_PREFIX: &str = "/fonts/";

/// The longest font file name served.
const FONT_NAME_MAX: usize = 128;

/// A check token's length: 128 bits as lowercase hex.
pub(crate) const TOKEN_LEN: usize = 32;

/// What a request asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Route<'a> {
    /// `GET /frame`.
    Frame,
    /// `GET /check/<token>`: the check window's top page.
    CheckTop(&'a str),
    /// `GET /check/<token>/page`: the pending check's HTML.
    CheckPage(&'a str),
    /// `POST /check/<token>/report`: one width's findings.
    CheckReport(&'a str),
    /// `GET` of a fixed asset or a font: its path, as the bundle keys it.
    Asset(&'a str, AssetKind),
}

/// A fixed asset's kind, which sets its content type.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum AssetKind {
    /// `text/javascript`.
    Script,
    /// `text/css`.
    Style,
    /// `font/woff2`, sent with `Access-Control-Allow-Origin: *` (the sealed frame's origin is
    /// opaque, and a font load is a CORS request).
    Font,
}

impl AssetKind {
    /// The content type it is sent with, which is also the type Tauri's resolver must have given
    /// it: its fallback for a missing path is `index.html`, which never has one of these.
    pub(crate) const fn content_type(self) -> &'static str {
        match self {
            Self::Script => "text/javascript",
            Self::Style => "text/css",
            Self::Font => "font/woff2",
        }
    }
}

/// Why a request is refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Refused {
    /// 404: no such route, for this host or this webview.
    NotFound,
    /// 405: the route takes another method.
    MethodNotAllowed,
}

/// The route of a request: `method`, the URI's `host`, its `path`, and the label of the webview
/// it came from.
pub(crate) fn route<'a>(
    method: &str,
    host: Option<&str>,
    path: &'a str,
    webview: &str,
) -> Result<Route<'a>, Refused> {
    if !host.is_some_and(|host| HOSTS.contains(&host)) {
        return Err(Refused::NotFound);
    }
    let route = path_route(path).ok_or(Refused::NotFound)?;
    let check = matches!(
        route,
        Route::CheckTop(_) | Route::CheckPage(_) | Route::CheckReport(_)
    );
    let allowed = if check {
        webview == VIEW_CHECK_WINDOW
    } else {
        webview == MAIN_WINDOW || webview == VIEW_CHECK_WINDOW
    };
    if !allowed {
        return Err(Refused::NotFound);
    }
    let wanted = if matches!(route, Route::CheckReport(_)) {
        "POST"
    } else {
        "GET"
    };
    if method == wanted {
        Ok(route)
    } else {
        Err(Refused::MethodNotAllowed)
    }
}

/// The route `path` names, whatever the method; `None` for any other path.
fn path_route(path: &str) -> Option<Route<'_>> {
    if path == FRAME_PATH {
        return Some(Route::Frame);
    }
    if let Some(&(asset, kind)) = FIXED_ASSETS.iter().find(|(asset, _)| *asset == path) {
        return Some(Route::Asset(asset, kind));
    }
    if let Some(name) = path.strip_prefix(FONTS_PREFIX) {
        return is_font_name(name).then_some(Route::Asset(path, AssetKind::Font));
    }
    let rest = path.strip_prefix(CHECK_PREFIX)?;
    let (token, tail) = rest.split_at_checked(TOKEN_LEN)?;
    if !is_token(token) {
        return None;
    }
    match tail {
        "" => Some(Route::CheckTop(token)),
        "/page" => Some(Route::CheckPage(token)),
        "/report" => Some(Route::CheckReport(token)),
        _ => None,
    }
}

/// Whether `token` is a check token: exactly [`TOKEN_LEN`] lowercase hex digits.
pub(crate) fn is_token(token: &str) -> bool {
    token.len() == TOKEN_LEN
        && token
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

/// Whether `path` is one a window may navigate to on this scheme: the frame, or a check's top
/// page. Nothing else (a check's HTML, its report, an asset) is ever a page.
pub(crate) fn is_navigable(path: &str) -> bool {
    matches!(path_route(path), Some(Route::Frame | Route::CheckTop(_)))
}

/// Whether `name` is a font file name: letters, digits, `-`, `_` and `.`, not starting with a
/// dot, ending `.woff2`, at most [`FONT_NAME_MAX`] bytes.
fn is_font_name(name: &str) -> bool {
    name.len() <= FONT_NAME_MAX
        && !name.starts_with('.')
        && name
            .rsplit_once('.')
            .is_some_and(|(stem, extension)| !stem.is_empty() && extension == "woff2")
        && !name.contains("..")
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
}
