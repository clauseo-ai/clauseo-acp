//! What the check page posted, read, and turned into the report's outcome and plain English
//! lines for the agent. Pure.
//!
//! - Every string the frame sent (labels, problems) came from a page the agent wrote, so it is
//!   cleaned before it reaches a line: control characters become spaces, runs of space one,
//!   and it is cut to its limit with an ellipsis ([`clean`]).
//! - A finding seen at several widths is one line naming them all, in the order checked.
//! - At most [`MAX_LINES`] lines, each at most [`MAX_LINE`] characters: past that the last line
//!   counts what was left out.

use clauseo_host::views::{MAX_REPORT_LINE_CHARS, MAX_REPORT_LINES, Outcome};
use serde::Deserialize;

/// The most lines a report has (the host's limit).
pub(super) const MAX_LINES: usize = MAX_REPORT_LINES;

/// The longest line, in characters (the host's limit).
pub(super) const MAX_LINE: usize = MAX_REPORT_LINE_CHARS;

/// The longest label quoted, in characters (the frame sends at most 40).
const MAX_LABEL: usize = 40;

/// The line of a check that could not run here (no token, no window, a check page or frame that
/// never started). The page is refused, never shown unchecked: `NotChecked` is the host's
/// `NoViewChecker`'s alone.
pub(super) const COULD_NOT_CHECK: &str =
    "Clauseo couldn't check the page this time, so it isn't shown. Call show_view again.";

/// The body the check page posts: `{ widths: [...] }`, one entry per post.
#[derive(Debug, Default, Deserialize)]
pub(super) struct Posted {
    /// The widths this post reports; one, or none when the page could not be fetched.
    #[serde(default)]
    pub(super) widths: Vec<PostedWidth>,
}

/// One width, as the check page saw it.
#[derive(Debug, Default, Clone, Deserialize)]
pub(super) struct PostedWidth {
    /// The frame said hello and was sent the page.
    #[serde(default)]
    pub(super) started: bool,
    /// The frame said the page's scripts ran (or sent its measure).
    #[serde(default)]
    pub(super) ready: bool,
    /// The page's last height, CSS px (0: none came).
    #[serde(default)]
    pub(super) height: f64,
    /// The frame's layout findings, when they came.
    #[serde(default)]
    pub(super) report: Option<Measure>,
    /// Script errors and blocked capabilities, as the frame worded them.
    #[serde(default)]
    pub(super) problems: Vec<String>,
}

/// The frame's `measure` report (the shared contract's "Check mode").
#[derive(Debug, Default, Clone, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub(super) struct Measure {
    /// The page's height, CSS px.
    pub(super) height: f64,
    /// The page's scroll width, CSS px.
    pub(super) scroll_width: f64,
    /// Pairs of overlapping labels.
    pub(super) overlaps: Vec<(String, String)>,
    /// Visible text past the left or right edge.
    pub(super) off_edge: Vec<String>,
    /// Text set under 11 px.
    pub(super) tiny: Vec<String>,
    /// No visible text or graphic.
    pub(super) blank: bool,
}

/// What one width came to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Class {
    /// The frame never said hello: the check itself failed.
    NotStarted,
    /// The frame started but the page never said ready.
    Hung,
    /// The page shows nothing.
    Blank,
    /// The page ran; its findings are in the lines.
    Ran,
}

impl PostedWidth {
    /// This width's class.
    pub(super) fn class(&self) -> Class {
        if !self.started {
            Class::NotStarted
        } else if !self.ready {
            Class::Hung
        } else if self.report.as_ref().is_some_and(|report| report.blank) {
            Class::Blank
        } else {
            Class::Ran
        }
    }

    /// The page's height in whole CSS px, from the measure or the last height message, at most
    /// 20000.
    pub(super) fn height_px(&self) -> u32 {
        let measured = self.report.as_ref().map_or(0.0, |report| report.height);
        whole(measured.max(self.height)).min(20_000)
    }
}

/// How a check ended, beside the widths that posted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Ending {
    /// Every width posted (the last may have hung or been blank: its class says).
    Posted,
    /// The check page never fetched the page or never posted: the check could not run.
    NotStarted,
    /// The check page fetched the page, then went silent at `width`: the page's scripts hold
    /// its thread.
    Silent(u32),
}

/// The outcome and the lines of a check that saw `seen` (each width and what it posted, in
/// order) and ended as `ending`. A width whose frame never started says nothing of the page,
/// so it is left out; with none left, the check could not run, and the page is refused: only a
/// host with no checker shows a page unchecked.
pub(super) fn summarize(seen: &[(u32, PostedWidth)], ending: Ending) -> (Outcome, Vec<String>) {
    if let Ending::Silent(width) = ending {
        return (Outcome::Hung, vec![hung(width)]);
    }
    let seen: Vec<(u32, PostedWidth)> = seen
        .iter()
        .filter(|(_, posted)| posted.class() != Class::NotStarted)
        .cloned()
        .collect();
    let last = seen.last().map(|(width, posted)| (*width, posted.class()));
    if ending == Ending::NotStarted || last.is_none() {
        return (Outcome::Refused, vec![COULD_NOT_CHECK.to_owned()]);
    }
    let seen = seen.as_slice();
    let mut lines = Lines::default();
    let outcome = match last {
        Some((width, Class::Hung)) => {
            lines.push(&hung(width));
            Outcome::Hung
        }
        Some((width, Class::Blank)) => {
            lines.push(&format!(
                "At {width} px the page shows nothing: no visible text or graphic, so it isn't \
                 shown. Put its content in the HTML, or check the script that draws it."
            ));
            Outcome::Refused
        }
        _ => Outcome::Passed,
    };
    let mut problems: Vec<String> = Vec::new();
    for (_, posted) in seen {
        for problem in &posted.problems {
            let line = clean(problem, MAX_LINE);
            if !line.is_empty() && !problems.contains(&line) {
                problems.push(line);
            }
        }
    }
    let findings = findings(seen);
    let clear = problems.is_empty() && findings.is_empty();
    for line in problems.iter().chain(&findings) {
        lines.push(line);
    }
    if clear && outcome == Outcome::Passed {
        let widths: Vec<u32> = seen.iter().map(|(width, _)| *width).collect();
        lines.push(&format!("No layout problems at {}.", at(&widths)));
    }
    (outcome, lines.finish())
}

/// The line of a page that never said ready at `width`.
fn hung(width: u32) -> String {
    format!(
        "At {width} px the page didn't finish loading within 5 seconds, so it isn't shown. Look \
         for a script that loops or waits, then show it again."
    )
}

/// The layout findings of every width that ran: each a line, widths merged per finding.
fn findings(seen: &[(u32, PostedWidth)]) -> Vec<String> {
    let mut grouped: Vec<(String, Vec<u32>)> = Vec::new();
    let mut lines = Vec::new();
    for (width, posted) in seen {
        if posted.class() != Class::Ran {
            continue;
        }
        let Some(report) = &posted.report else {
            lines.push(format!(
                "At {width} px the page's layout couldn't be measured."
            ));
            continue;
        };
        let scroll = whole(report.scroll_width);
        if scroll > *width {
            lines.push(format!(
                "At {width} px the page is {scroll} px wide, so it scrolls sideways."
            ));
        }
        let mut found = Vec::new();
        for (a, b) in &report.overlaps {
            found.push(format!("labels overlap: {} and {}.", quote(a), quote(b)));
        }
        for text in &report.off_edge {
            found.push(format!("text runs past the page's edge: {}.", quote(text)));
        }
        for text in &report.tiny {
            found.push(format!("text is smaller than 11 px: {}.", quote(text)));
        }
        for finding in found {
            match grouped.iter_mut().find(|(seen, _)| *seen == finding) {
                Some((_, widths)) if !widths.contains(width) => widths.push(*width),
                Some(_) => {}
                None => grouped.push((finding, vec![*width])),
            }
        }
    }
    lines.extend(
        grouped
            .into_iter()
            .map(|(finding, widths)| format!("At {} {finding}", at(&widths))),
    );
    lines
}

/// `[668]` as "668 px", `[668, 358]` as "668 and 358 px", more as "668, 358 and 1280 px".
fn at(widths: &[u32]) -> String {
    let names: Vec<String> = widths.iter().map(u32::to_string).collect();
    match names.as_slice() {
        [] => "no width".to_owned(),
        [one] => format!("{one} px"),
        [rest @ .., last] => format!("{} and {last} px", rest.join(", ")),
    }
}

/// `text` cleaned to [`MAX_LABEL`] and set in curly quotes.
fn quote(text: &str) -> String {
    format!("\u{201c}{}\u{201d}", clean(text, MAX_LABEL))
}

/// `text` with control characters as spaces, runs of whitespace as one space, trimmed, and cut
/// to `max` characters, the last an ellipsis when it was cut.
pub(super) fn clean(text: &str, max: usize) -> String {
    let spaced: String = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let joined = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    cut(&joined, max)
}

/// `text` cut to `max` characters, the last an ellipsis when it was cut.
fn cut(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let mut kept: String = text.chars().take(max.saturating_sub(1)).collect();
    kept.push('\u{2026}');
    kept
}

/// A CSS length as whole px: rounded, never negative, `0` for a value that is not a number.
fn whole(px: f64) -> u32 {
    if !px.is_finite() || px <= 0.0 {
        return 0;
    }
    let rounded = px.round().min(f64::from(u32::MAX));
    // In range by the line above, and whole.
    format!("{rounded:.0}").parse().unwrap_or(0)
}

/// The lines, kept to [`MAX_LINES`] of [`MAX_LINE`] characters.
#[derive(Default)]
struct Lines {
    kept: Vec<String>,
    left_out: usize,
}

impl Lines {
    fn push(&mut self, line: &str) {
        if self.kept.len() < MAX_LINES {
            self.kept.push(cut(line, MAX_LINE));
        } else {
            self.left_out += 1;
        }
    }

    fn finish(mut self) -> Vec<String> {
        if self.left_out > 0 {
            let left_out = self.left_out + 1;
            self.kept.truncate(MAX_LINES - 1);
            self.kept
                .push(format!("And {left_out} more findings like these."));
        }
        self.kept
    }
}
