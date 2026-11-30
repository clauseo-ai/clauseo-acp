//! The MCP result a `show_view` call gets: "Shown to the lawyer as <title>, version N.", the
//! check's lines, then each screenshot as image content after the line that names its size.
//! A page the check stopped gets an `isError` result that says why and what to fix. Built on the
//! relay's thread, so the screenshots' base64 never runs on the host thread.

use base64::Engine as _;
use serde_json::{Value, json};

use super::{
    MAX_REPORT_LINE_CHARS, MAX_REPORT_LINES, MAX_SCREENSHOT_EDGE, MAX_SCREENSHOTS, Outcome,
    ViewCheckReport, WidthReport,
};

/// Why nothing was shown, when the page did not load in time.
pub(crate) const HUNG: &str = "Clauseo did not show the page: it did not finish loading in \
     time. Make its scripts finish quickly, with no endless loops and no waiting on the network, \
     then call show_view again.";
/// Why nothing was shown, when the check refused the page.
pub(crate) const REFUSED: &str = "Clauseo did not show the page: its check refused it. Fix what \
     the lines below say, then call show_view again.";

/// The launch ended before the view was shown.
pub(crate) const ENDED: &str = "The view was not shown: this conversation's session has ended.";
/// No turn runs, so there is no answer to show it in.
pub(crate) const NO_TURN: &str =
    "The view was not shown: show_view works only while you answer the lawyer.";
/// Too many `show_view` calls wait for their check in this launch.
pub(crate) const BUSY: &str = "The view was not shown: Clauseo is still checking your earlier \
     views. Wait for their results, then call show_view again.";
/// The view could not be saved.
pub(crate) const NOT_SAVED: &str = "Clauseo could not save the view. Call show_view again.";

/// What the host thread answers a call it showed: the title and version, and the check.
pub(crate) struct Shown {
    /// The title as logged.
    pub(crate) title: String,
    /// The version logged.
    pub(crate) version: u32,
    /// What the check found.
    pub(crate) report: ViewCheckReport,
}

/// The result of a shown page, as the `result` of a `tools/call`, kept within `max_bytes` of
/// JSON: screenshots that would pass it are left out, last first.
pub(crate) fn shown(shown: &Shown, max_bytes: usize) -> Value {
    let head = format!(
        "Shown to the lawyer as {}, version {}.",
        shown.title, shown.version
    );
    let mut content = vec![text(&head)];
    content.extend(lines(&shown.report.lines));
    let images: Vec<[Value; 2]> = shown
        .report
        .widths
        .iter()
        .filter_map(image)
        .take(MAX_SCREENSHOTS)
        .collect();
    let mut kept = images.len();
    loop {
        let mut all = content.clone();
        for pair in images.iter().take(kept) {
            all.extend(pair.iter().cloned());
        }
        let result = json!({"content": all, "isError": false});
        let fits = serde_json::to_vec(&result).map_or(0, |bytes| bytes.len()) <= max_bytes;
        if fits || kept == 0 {
            return result;
        }
        kept -= 1;
    }
}

/// The `isError` result of a page the check stopped (`Hung` or `Refused`), with its lines.
pub(crate) fn stopped(report: &ViewCheckReport) -> Value {
    let why = match report.outcome {
        Outcome::Hung => HUNG,
        Outcome::Refused | Outcome::Passed | Outcome::NotChecked => REFUSED,
    };
    let mut content = vec![text(why)];
    content.extend(lines(&report.lines));
    json!({"content": content, "isError": true})
}

/// The `isError` result for `why`.
pub(crate) fn refused(why: &str) -> Value {
    json!({"content": [text(why)], "isError": true})
}

/// The report's lines as one text block, at most [`MAX_REPORT_LINES`] of at most
/// [`MAX_REPORT_LINE_CHARS`] characters; none when there are none.
fn lines(lines: &[String]) -> Option<Value> {
    let kept: Vec<String> = lines
        .iter()
        .map(|line| line.trim())
        .filter(|line| !line.is_empty())
        .take(MAX_REPORT_LINES)
        .map(|line| line.chars().take(MAX_REPORT_LINE_CHARS).collect())
        .collect();
    (!kept.is_empty()).then(|| text(&kept.join("\n")))
}

/// The line naming a width's size and its screenshot, when it has a PNG within
/// [`MAX_SCREENSHOT_EDGE`].
fn image(width: &WidthReport) -> Option<[Value; 2]> {
    let png = width.png.as_deref()?;
    let (w, h) = png_size(png)?;
    if w.max(h) > MAX_SCREENSHOT_EDGE {
        return None;
    }
    let label = format!("At {} px wide, {} px tall:", width.width, width.height);
    let data = base64::engine::general_purpose::STANDARD.encode(png);
    Some([
        text(&label),
        json!({"type": "image", "data": data, "mimeType": "image/png"}),
    ])
}

/// A PNG's width and height from its header; none for anything that is not a PNG.
fn png_size(png: &[u8]) -> Option<(u32, u32)> {
    const SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n'];
    if png.get(..8)? != SIGNATURE || png.get(12..16)? != b"IHDR" {
        return None;
    }
    let word = |at: usize| -> Option<u32> {
        let bytes: [u8; 4] = png.get(at..at + 4)?.try_into().ok()?;
        Some(u32::from_be_bytes(bytes))
    };
    Some((word(16)?, word(20)?))
}

fn text(text: &str) -> Value {
    json!({"type": "text", "text": text})
}

#[cfg(test)]
mod tests;
