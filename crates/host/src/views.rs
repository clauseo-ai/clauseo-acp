//! Interactive views: a page the agent writes in its work folder and shows the lawyer inline
//! through its `show_view` tool.
//!
//! - [`ViewChecker`] is the seam that renders a page sealed and reports on it
//!   (`HostConfig::with_view_checker`; desktop's window does it). [`NoViewChecker`], the
//!   default, checks nothing: each page is shown as written, `ViewChecked::NotChecked`.
//! - `relay.rs`: one small loopback relay per agent launch, its token in a file of the run
//!   folder, reached by `clauseo-mcp connector views` with the case-law relay's hello. It
//!   answers MCP's `initialize`, `ping`, `tools/list` and `tools/call` itself (`mcp.rs`); a
//!   `tools/call` of `show_view` reads the page (`page.rs`, each refusal a fixed English text)
//!   and hands it to the host thread, which runs the check off the thread, commits the page as
//!   a blob with `InteractiveViewShown`, and answers (`actor/turn/views.rs`).
//! - `answer.rs`: the MCP result the agent gets back, its screenshots as image content.
//!
//! Nothing here logs a page, a path or a token: logs name the session and the step only.

mod answer;
mod mcp;
mod page;
mod relay;

use std::fmt;
use std::sync::Arc;

use futures::future::BoxFuture;

pub(crate) use answer::{ENDED, NO_TURN, NOT_SAVED, Shown};
#[cfg(feature = "test-support")]
pub use relay::ViewRelayTap;
pub(crate) use relay::{ShowAnswer, ShowCall, ShowSink, ViewRelay, open as open_relay};

/// The most bytes of a page: 1.5 MiB.
pub const MAX_PAGE_BYTES: u64 = 1_572_864;
/// The most lines of a report the agent gets.
pub const MAX_REPORT_LINES: usize = 40;
/// The most characters of one report line; a longer one is cut.
pub const MAX_REPORT_LINE_CHARS: usize = 300;
/// The most screenshots the agent gets.
pub const MAX_SCREENSHOTS: usize = 3;
/// The longest edge of a screenshot the agent gets, in pixels; a larger one is left out.
pub const MAX_SCREENSHOT_EDGE: u32 = 1568;
/// The line [`NoViewChecker`] reports.
pub const NOT_CHECKED_LINE: &str =
    "Clauseo couldn't check the page this time; it is shown as written.";

/// Renders a page sealed and reports on it. `host` holds an `Arc<dyn ViewChecker>` and calls it
/// off the host thread, one check at a time per launch; a launch that ends drops its check.
pub trait ViewChecker: Send + Sync {
    /// Renders `html` sealed, at each of `widths` CSS px, and reports. Never panics; a failure to
    /// render at all is `Outcome::NotChecked`.
    fn check(&self, request: ViewCheckRequest) -> BoxFuture<'static, ViewCheckReport>;
}

/// One page to check.
#[derive(Clone)]
pub struct ViewCheckRequest {
    /// The page as the agent wrote it, valid UTF-8, at most [`MAX_PAGE_BYTES`].
    pub html: Arc<str>,
    /// The title the agent gave it.
    pub title: String,
}

impl fmt::Debug for ViewCheckRequest {
    // The page is the lawyer's work: only its size goes in a log.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ViewCheckRequest")
            .field("html_bytes", &self.html.len())
            .finish_non_exhaustive()
    }
}

/// What a check found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ViewCheckReport {
    /// How it went.
    pub outcome: Outcome,
    /// Plain English lines for the agent, at most [`MAX_REPORT_LINES`], each at most
    /// [`MAX_REPORT_LINE_CHARS`] characters; the host keeps to both whatever the checker sent.
    pub lines: Vec<String>,
    /// One per width the checker used.
    pub widths: Vec<WidthReport>,
}

/// How a check went.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// The page rendered; its problems, if any, are in the lines. It is shown, checked.
    Passed,
    /// The page did not finish loading in time. Nothing is shown.
    Hung,
    /// The checker refused the page. Nothing is shown.
    Refused,
    /// The page could not be checked (no window). It is shown as written, not checked.
    NotChecked,
}

/// One width a page was rendered at.
#[derive(Clone, PartialEq, Eq)]
pub struct WidthReport {
    /// The width, in CSS px.
    pub width: u32,
    /// The page's height at that width, in CSS px.
    pub height: u32,
    /// A PNG screenshot, its long edge at most [`MAX_SCREENSHOT_EDGE`] px; none when the
    /// checker took none.
    pub png: Option<Vec<u8>>,
}

impl fmt::Debug for WidthReport {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("WidthReport")
            .field("width", &self.width)
            .field("height", &self.height)
            .field("png_bytes", &self.png.as_ref().map(Vec::len))
            .finish()
    }
}

/// The default checker: it checks nothing, so every page is shown as written.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoViewChecker;

impl ViewChecker for NoViewChecker {
    fn check(&self, _request: ViewCheckRequest) -> BoxFuture<'static, ViewCheckReport> {
        Box::pin(futures::future::ready(ViewCheckReport {
            outcome: Outcome::NotChecked,
            lines: vec![NOT_CHECKED_LINE.to_owned()],
            widths: Vec::new(),
        }))
    }
}

#[cfg(test)]
mod tests;
