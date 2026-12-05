//! The document a chat becomes, and its file name.
//!
//! ```text
//! ---
//! title: "Lease review"
//! from: `ChatGPT`
//! started: 2025-03-04 10:02 UTC
//! imported: 2026-12-05
//! chat: chatgpt:6828a…
//! ---
//!
//! # Lease review
//!
//! A chat from `ChatGPT`, started 2025-03-04 10:02 UTC, brought over on 2026-12-05. 4 messages.
//!
//! ## You · 2025-03-04 10:02 UTC
//!
//! Can you review this lease?
//!
//! Attached: lease.pdf
//!
//! ## `ChatGPT` · 2025-03-04 10:02 UTC
//!
//! Here is what I found…
//! ```
//!
//! The front matter is plain `key: value` lines (the title quoted as a JSON string), so an
//! agent or a person can read where the chat came from; `chat:` is its stable key. The words of
//! each message are as the app kept them, Markdown mostly. A heading line inside a message is
//! kept as it is: a document is read, never parsed back.
//!
//! The file name is `<date> <title>.md` (`Undated <title>.md` with no date): a name every OS
//! can hold (no `/ \ : * ? " < > |`, no control character, no leading or trailing dot or space,
//! no Windows device name), at most [`NAME_MAX`] characters before `.md` and [`NAME_BYTES_MAX`]
//! UTF-8 bytes in all, cut at a character's boundary, so a numbered name still fits a path
//! segment.

use std::fmt::Write as _;

use crate::text::one_line;
use crate::time::{date, date_time};
use crate::{Chat, Role};

/// The most characters of a file name before `.md`.
pub const NAME_MAX: usize = 90;

/// The most UTF-8 bytes of a file name, `.md` included: a path segment holds 255, and the
/// matter's numbered name for a taken one adds up to ` (999)`.
pub const NAME_BYTES_MAX: usize = 255 - " (999)".len();

/// The document of `chat`, brought over on the day `today_ms` falls on.
pub fn document(chat: &Chat, today_ms: i64) -> String {
    let app = chat.app.name();
    let started = chat.created_ms.map(|ms| format!("{} UTC", date_time(ms)));
    let today = date(today_ms);
    let mut out = String::with_capacity(
        chat.messages
            .iter()
            .map(|m| m.text.len() + 64)
            .sum::<usize>()
            + 512,
    );
    let title = serde_json::to_string(&chat.title).unwrap_or_else(|_bad| "\"\"".to_owned());
    let _w = writeln!(out, "---\ntitle: {title}\nfrom: {app}");
    if let Some(started) = &started {
        let _w = writeln!(out, "started: {started}");
    }
    let _w = writeln!(out, "imported: {today}\n{}\n---\n", marker(chat));
    let _w = writeln!(out, "# {}\n", one_line(&chat.title));
    let count = chat.messages.len();
    let plural = if count == 1 { "message" } else { "messages" };
    let _w = match &started {
        Some(started) => writeln!(
            out,
            "A chat from {app}, started {started}, brought over on {today}. {count} {plural}.\n"
        ),
        None => writeln!(
            out,
            "A chat from {app}, brought over on {today}. {count} {plural}.\n"
        ),
    };
    for message in &chat.messages {
        let who = match message.role {
            Role::You => "You",
            Role::Assistant => chat.app.assistant(),
        };
        let _w = match message.at_ms {
            Some(at) => writeln!(out, "## {who} · {} UTC\n", date_time(at)),
            None => writeln!(out, "## {who}\n"),
        };
        if !message.text.trim().is_empty() {
            let _w = writeln!(out, "{}\n", message.text.trim_end());
        }
        if !message.attachments.is_empty() {
            let names: Vec<String> = message.attachments.iter().map(|a| one_line(a)).collect();
            let _w = writeln!(out, "Attached: {}\n", names.join(", "));
        }
    }
    out.truncate(out.trim_end().len());
    out.push('\n');
    out
}

/// The line of `chat`'s document that names it, `chat: <key>`, in its front matter: how a
/// matter finds the document again after a write was cut short (`clauseo_matters`).
pub fn marker(chat: &Chat) -> String {
    format!("chat: {}", chat.key())
}

/// The file name of `chat`'s document, `.md` included.
pub fn file_name(chat: &Chat) -> String {
    let when = chat
        .created_ms
        .or(chat.updated_ms)
        .map_or_else(|| "Undated".to_owned(), date);
    let mut title = String::new();
    for c in one_line(&chat.title).chars() {
        let c = match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => ' ',
            c if c.is_control() => ' ',
            c => c,
        };
        if c == ' ' && title.ends_with(' ') {
            continue;
        }
        title.push(c);
    }
    let room = NAME_MAX.saturating_sub(when.chars().count() + 1);
    let bytes = NAME_BYTES_MAX.saturating_sub(when.len() + 1 + ".md".len());
    let mut title = fit(&title, room, bytes);
    while title.ends_with([' ', '.']) || title.starts_with([' ', '.']) {
        title = title.trim_matches([' ', '.']).to_owned();
    }
    if title.is_empty() {
        "Untitled chat".clone_into(&mut title);
    }
    format!("{when} {title}.md")
}

/// The first characters of `text`: at most `chars` of them and `bytes` UTF-8 bytes, cut at a
/// character's boundary.
fn fit(text: &str, chars: usize, bytes: usize) -> String {
    let mut out = String::new();
    for c in text.chars().take(chars) {
        if out.len() + c.len_utf8() > bytes {
            break;
        }
        out.push(c);
    }
    out
}

/// `name` with ` (n)` before its extension: the n-th try at a free name.
pub fn numbered(name: &str, n: u32) -> String {
    match name.rsplit_once('.') {
        Some((stem, ext)) => format!("{stem} ({n}).{ext}"),
        None => format!("{name} ({n})"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{App, Message};

    fn chat(title: &str) -> Chat {
        Chat {
            app: App::ChatGpt,
            id: "c1".to_owned(),
            title: title.to_owned(),
            created_ms: Some(1_741_082_523_123),
            updated_ms: None,
            messages: vec![
                Message {
                    role: Role::You,
                    text: "Review this lease".to_owned(),
                    at_ms: Some(1_741_082_523_123),
                    attachments: vec!["lease.pdf".to_owned()],
                },
                Message {
                    role: Role::Assistant,
                    text: "Clause 4 is unusual.".to_owned(),
                    at_ms: None,
                    attachments: Vec::new(),
                },
            ],
        }
    }

    #[test]
    fn a_document_says_where_it_came_from_and_who_said_what() {
        let text = document(&chat("Lease \"review\""), 1_764_892_800_000);
        assert!(text.starts_with("---\ntitle: \"Lease \\\"review\\\"\"\nfrom: ChatGPT\n"));
        assert!(text.contains("chat: chatgpt:c1\n---\n"));
        assert!(text.contains("## You · 2025-03-04 10:02 UTC\n\nReview this lease\n"));
        assert!(text.contains("Attached: lease.pdf\n"));
        assert!(text.contains("## ChatGPT\n\nClause 4 is unusual.\n"));
        assert!(text.contains("2 messages."));
    }

    #[test]
    fn file_names_hold_on_every_os() {
        assert_eq!(
            file_name(&chat("a/b: c? *d*")),
            "2025-03-04 a b c d .md".replace(" .md", ".md")
        );
        assert_eq!(file_name(&chat(" ..  ")), "2025-03-04 Untitled chat.md");
        let long = file_name(&chat(&"x".repeat(300)));
        assert_eq!(long.chars().count(), NAME_MAX + 3);
        let mut undated = chat("Notes");
        undated.created_ms = None;
        assert_eq!(file_name(&undated), "Undated Notes.md");
        assert_eq!(
            numbered("2025-03-04 Notes.md", 2),
            "2025-03-04 Notes (2).md"
        );
    }

    #[test]
    fn long_non_latin_titles_fit_a_path_segment_even_numbered() {
        for title in [
            "契約書の見直し".repeat(30),
            "📄⚖️".repeat(80),
            "법률 검토 ".repeat(40),
        ] {
            let name = file_name(&chat(&title));
            assert!(name.len() <= NAME_BYTES_MAX, "{} bytes: {name}", name.len());
            assert!(
                name.rsplit_once('.').is_some_and(|(_, ext)| ext == "md"),
                "{name}"
            );
            let last = numbered(&name, 999);
            assert!(last.len() <= 255, "{} bytes: {last}", last.len());
        }
        // a short one keeps every character
        assert_eq!(file_name(&chat("契約書")), "2025-03-04 契約書.md");
    }
}
