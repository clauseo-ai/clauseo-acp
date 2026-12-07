//! The host's check that a write from the page decides or answers what the page showed
//! (decision record 0068). A decision says, for each change, what the page showed of it
//! ([`ShownChange`]); a comment write says the same of its thread ([`ShownThread`]). The write
//! goes ahead only where stetdoc lists exactly that for those ids in the bytes about to be
//! written; anything else is `word.not_as_shown`, before stetdoc's edit, so the file stays as it
//! was.
//!
//! For a change, every one of stetdoc's changes that a shown id belongs to must be covered by
//! the shown ids exactly (a change shown in part, or an id the page never showed, refuses), and
//! its kind, author, part and words must be the ones shown. A page entry may cover part of one
//! of stetdoc's changes (several entries then make it up, their words in the order sent), never
//! parts of two. Accept all ([`WholeSet`]) must also show every change of its set: everyone's, or
//! one person's. Words are compared without their spacing (the page draws a tab or a break as
//! stetdoc does not); where stetdoc cut its words (`…` at 1,000 characters), its words must
//! begin the page's.

use std::collections::{BTreeMap, BTreeSet};

use clauseo_protocol::{
    ErrorCode, MAX_SHOWN_TEXT_CHARS, RevisionKind, ShownChange, ShownThread, WholeSet,
};

use super::parse::{Listed, every_change, unbrace};
use crate::error::Error;

/// How long stetdoc's ledger lets a change's words run before it cuts them with `…`.
const LEDGER_CUT_CHARS: usize = 1_000;

/// How long stetdoc's thread view lets a thread's anchored words run; longer ones are cut, with
/// no mark.
const ANCHOR_CUT_CHARS: usize = 100;

/// The refusal: nothing is written.
fn unlike(why: &str) -> Error {
    Error::refused(
        ErrorCode::WordNotAsShown,
        format!("the file does not hold what the page showed: {why}"),
    )
}

/// `text` without its spacing.
fn bare(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

/// Whether the page's `shown` words are stetdoc's `listed` ones, which stetdoc cut where they ran
/// past `cut` characters (with `marked`, a cut ends in `…`), and the page cut at
/// [`MAX_SHOWN_TEXT_CHARS`].
fn same_words(listed: &str, shown: &str, cut: usize, marked: bool) -> bool {
    let chars = listed.chars().count();
    let (listed, was_cut) = match listed.strip_suffix('…') {
        Some(head) if marked && chars >= cut => (head, true),
        _ => (listed, !marked && chars >= cut),
    };
    let page_cut = shown.chars().count() >= MAX_SHOWN_TEXT_CHARS;
    let (listed, shown) = (bare(listed), bare(shown));
    if was_cut && page_cut {
        // both cut: the shorter begins the longer
        shown.starts_with(&listed) || listed.starts_with(&shown)
    } else if was_cut {
        shown.starts_with(&listed)
    } else if page_cut {
        listed.starts_with(&shown)
    } else {
        shown == listed
    }
}

/// Refuses unless `shown` is what `listed` (stetdoc's changes in the bytes being written) holds
/// for its ids, and, with `whole`, the whole set.
pub(super) fn changes_as_shown(
    listed: &[Listed],
    shown: &[ShownChange],
    whole: Option<&WholeSet>,
) -> Result<(), Error> {
    let mut of_id: BTreeMap<u32, usize> = BTreeMap::new();
    for (at, change) in listed.iter().enumerate() {
        for id in &change.ids {
            of_id.insert(*id, at);
        }
    }
    // each listed change touched, with the entries that make it up, in the order sent
    let mut touched: BTreeMap<usize, Vec<&ShownChange>> = BTreeMap::new();
    for entry in shown {
        let mut at = None;
        for id in &entry.ids {
            let Some(&this) = of_id.get(id) else {
                return Err(unlike("an id the file does not list"));
            };
            if at.is_some_and(|at| at != this) {
                return Err(unlike("one change shown is two in the file"));
            }
            at = Some(this);
        }
        let Some(at) = at else {
            return Err(unlike("a change shown with no id"));
        };
        touched.entry(at).or_default().push(entry);
    }
    for (&at, entries) in &touched {
        let Some(change) = listed.get(at) else {
            return Err(unlike("a change the file does not list"));
        };
        let ids: BTreeSet<u32> = entries.iter().flat_map(|e| e.ids.iter().copied()).collect();
        if ids != change.ids.iter().copied().collect::<BTreeSet<u32>>() {
            return Err(unlike("a change shown only in part"));
        }
        let kind = change.kind;
        if kind == RevisionKind::Unknown
            || entries
                .iter()
                .any(|e| e.kind != kind || e.author != change.author || e.place != change.place)
        {
            return Err(unlike("another kind, author or part"));
        }
        let words: String = entries.iter().map(|e| e.text.as_str()).collect();
        let listed_words = change.text.as_deref().unwrap_or_default();
        if !same_words(listed_words, &words, LEDGER_CUT_CHARS, true) {
            return Err(unlike("other words"));
        }
    }
    if let Some(whole) = whole {
        let set = listed.iter().enumerate().filter(|(_, change)| {
            whole
                .author
                .as_ref()
                .is_none_or(|author| *author == change.author)
        });
        if set.map(|(at, _)| at).collect::<BTreeSet<usize>>()
            != touched.keys().copied().collect::<BTreeSet<usize>>()
        {
            return Err(unlike(
                "Accept all would decide changes the page did not show",
            ));
        }
    }
    Ok(())
}

/// Refuses unless the changes `after` (stetdoc's check of the edited copy) holds are exactly
/// those of `before` less the ones holding a `named` id, each compared whole (author, kind, date,
/// ids), so a change taken along whose id another change also carries is still missed: an edit
/// that took a change it was not named with it writes nothing.
pub(super) fn left_as_named(
    before: &serde_json::Value,
    after: &serde_json::Value,
    named: &[u32],
) -> Result<(), Error> {
    let named: BTreeSet<u32> = named.iter().copied().collect();
    let expected: Vec<_> = every_change(before)?
        .into_iter()
        .filter(|(_, _, _, ids)| !ids.iter().any(|id| named.contains(id)))
        .collect();
    if every_change(after)? != expected {
        return Err(unlike("the edit would change more than the changes shown"));
    }
    Ok(())
}

/// A thread as stetdoc's thread view (`view --comments --all`) lists it: its first comment's
/// author code and day, its words, and the words it is anchored to.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct Thread {
    pub(super) author: String,
    pub(super) day: Option<String>,
    pub(super) words: String,
    pub(super) anchor: String,
    /// Every comment of it, by Word's id.
    pub(super) ids: Vec<u32>,
}

/// The authors' codes in the view's `{authors: AR "Asha Rao" · BS "Bina Shah"}` line: each a
/// code, a space and a JSON string, read one after another, so a name holding " · " stays whole.
fn authors(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let Some(mut rest) = text
        .lines()
        .find_map(|l| l.trim().strip_prefix("{authors: "))
    else {
        return out;
    };
    while let Some((code, after)) = rest.split_once(' ') {
        let mut names = serde_json::Deserializer::from_str(after).into_iter::<String>();
        let Some(Ok(name)) = names.next() else {
            break;
        };
        out.insert(code.to_owned(), name);
        let Some(next) = after.get(names.byte_offset()..) else {
            break;
        };
        match next.strip_prefix(" · ") {
            Some(more) => rest = more,
            None => break,
        }
    }
    out
}

/// A thread view's words as the comment holds them: stetdoc escapes `{`, `}` and `\` with a
/// backslash there, and prints the rest as it is.
fn unescape_words(words: &str) -> String {
    let mut out = String::with_capacity(words.len());
    let mut chars = words.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some(next @ ('{' | '}' | '\\')) => out.push(next),
            Some(next) => {
                out.push(c);
                out.push(next);
            }
            None => out.push(c),
        }
    }
    out
}

/// The threads of stetdoc's thread view, each with its first comment's author's full name.
pub(super) fn threads(view: &serde_json::Value) -> Vec<Thread> {
    let text = view
        .get("text")
        .and_then(serde_json::Value::as_str)
        .unwrap_or_default();
    let names = authors(text);
    let mut out: Vec<Thread> = Vec::new();
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        let line = line.trim_start();
        if let Some(head) = line.strip_prefix("{thread ") {
            // `{thread c20 open · on p2 "in advance"}`
            let anchor = head
                .find(" \"")
                .and_then(|at| head.get(at + 1..))
                .map(|quoted| quoted.strip_suffix('}').unwrap_or(quoted))
                .and_then(|quoted| serde_json::from_str::<String>(&unbrace(quoted)).ok())
                .unwrap_or_default();
            out.push(Thread {
                anchor,
                ..Thread::default()
            });
            continue;
        }
        // `{c20 AR 2026-12-05} words`, or `{c30 AR} words` where the file has no date
        let Some(rest) = line.strip_prefix("{c") else {
            continue;
        };
        let Some((head, words)) = rest.split_once('}') else {
            continue;
        };
        let mut fields = head.split(' ');
        let Some(id) = fields.next().and_then(|id| id.parse::<u32>().ok()) else {
            continue;
        };
        let Some(thread) = out.last_mut() else {
            continue;
        };
        // a long comment goes on over the lines after, each line but the last ending in ` \`
        let mut words = words.trim_start().to_owned();
        while let Some(head) = words.strip_suffix(" \\") {
            words = format!("{head} {}", lines.next().unwrap_or_default());
        }
        if thread.ids.is_empty() {
            let code = fields.next().unwrap_or_default();
            thread.author = names.get(code).cloned().unwrap_or_else(|| code.to_owned());
            thread.day = fields.next().map(str::to_owned);
            thread.words = unescape_words(&words);
        }
        thread.ids.push(id);
    }
    out
}

/// Refuses unless the thread holding comment `comment` in `view` is the one `shown` describes.
pub(super) fn thread_as_shown(
    view: &serde_json::Value,
    comment: u32,
    shown: &ShownThread,
) -> Result<(), Error> {
    let threads = threads(view);
    let Some(thread) = threads.iter().find(|t| t.ids.contains(&comment)) else {
        return Err(unlike("no thread holds the comment"));
    };
    let day = shown.at.as_deref().and_then(|at| at.get(..10));
    if thread.author != shown.author
        || thread.day.as_deref() != day
        || !same_words(&thread.words, &shown.words, LEDGER_CUT_CHARS, true)
        || !same_words(&thread.anchor, &shown.anchor, ANCHOR_CUT_CHARS, false)
    {
        return Err(unlike("another thread"));
    }
    Ok(())
}

#[cfg(test)]
#[path = "shown_tests.rs"]
mod tests;
