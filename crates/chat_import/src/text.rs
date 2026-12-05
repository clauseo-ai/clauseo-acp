//! Small text rules every reader shares: a title on one line, a title from a first message,
//! each message kept as the app kept it (pieces of one message joined only where the app marks
//! them so), and the prompts an app writes for itself.

use crate::{Message, Role};

/// The most characters of a title.
pub(crate) const TITLE_MAX: usize = 120;

/// `text` on one line: every run of whitespace or control characters one space, trimmed, cut
/// to [`TITLE_MAX`] characters (with `…` when cut).
pub(crate) fn one_line(text: &str) -> String {
    let mut out = String::new();
    let mut space = false;
    let mut count = 0;
    for c in text.chars() {
        if c.is_whitespace() || c.is_control() {
            space = !out.is_empty();
            continue;
        }
        if count >= TITLE_MAX {
            out.push('…');
            return out;
        }
        if space {
            out.push(' ');
            count += 1;
            space = false;
        }
        out.push(c);
        count += 1;
    }
    out
}

/// The chat's title: `given` when it shows anything, else the first words of its first
/// message, else "Untitled chat".
pub(crate) fn title_of(given: Option<&str>, messages: &[Message]) -> String {
    let given = given.map(one_line).unwrap_or_default();
    if !given.is_empty() {
        return given;
    }
    let first = messages
        .iter()
        .find(|m| m.role == Role::You && !m.text.trim().is_empty())
        .or_else(|| messages.first())
        .map(|m| one_line(m.text.lines().find(|l| !l.trim().is_empty()).unwrap_or("")))
        .unwrap_or_default();
    let cut: String = first.chars().take(80).collect();
    if cut.is_empty() {
        "Untitled chat".to_owned()
    } else if cut.chars().count() < first.chars().count() {
        format!("{}…", cut.trim_end())
    } else {
        cut
    }
}

/// Adds `message` as a message of its own, as the app kept it; dropped when it says nothing
/// and attaches nothing.
pub(crate) fn push(messages: &mut Vec<Message>, mut message: Message) {
    if message.text.trim().is_empty() && message.attachments.is_empty() {
        return;
    }
    let end = message.text.trim_end().len();
    message.text.truncate(end);
    messages.push(message);
}

/// Adds `part`, one piece of the last message as the app stored it (Claude Code keeps an
/// answer's blocks on lines of their own, under one message id), to that message: its words
/// after a blank line, its attachments after the others. The first piece is [`push`]ed.
pub(crate) fn push_part(messages: &mut Vec<Message>, part: Message) {
    let Some(last) = messages.last_mut().filter(|last| last.role == part.role) else {
        push(messages, part);
        return;
    };
    if !part.text.trim().is_empty() {
        if !last.text.is_empty() {
            last.text.push_str("\n\n");
        }
        last.text.push_str(part.text.trim_end());
    }
    last.attachments.extend(part.attachments);
}

/// Whether a "user" message is text the app wrote for itself: its instructions, the
/// folder's context, a command's output, an interruption note.
pub(crate) fn is_app_prompt(text: &str) -> bool {
    const STARTS: [&str; 12] = [
        "<environment_context>",
        "<user_instructions>",
        "<INSTRUCTIONS>",
        "# AGENTS.md instructions",
        "<turn_aborted>",
        "<command-name>",
        "<command-message>",
        "<local-command-stdout>",
        "<local-command-stderr>",
        "<system-reminder>",
        "Caveat: The messages below were generated",
        "[Request interrupted",
    ];
    let text = text.trim_start();
    STARTS.iter().any(|start| text.starts_with(start))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(role: Role, text: &str) -> Message {
        Message {
            role,
            text: text.to_owned(),
            at_ms: None,
            attachments: Vec::new(),
        }
    }

    #[test]
    fn titles_stay_on_one_line_and_fall_back_to_the_first_words() {
        assert_eq!(one_line("  Lease\n\treview \u{7} "), "Lease review");
        let messages = [said(Role::You, "\n Draft a notice to quit\nfor the tenant")];
        assert_eq!(title_of(Some("  "), &messages), "Draft a notice to quit");
        assert_eq!(title_of(None, &[]), "Untitled chat");
        let long = "word ".repeat(40);
        assert!(title_of(None, &[said(Role::You, &long)]).ends_with('…'));
    }

    #[test]
    fn each_message_stays_its_own_and_only_marked_parts_join() {
        let mut messages = Vec::new();
        push(&mut messages, said(Role::Assistant, "First answer."));
        push(&mut messages, said(Role::Assistant, "Second answer.\n"));
        push(&mut messages, said(Role::You, "   "));
        push(&mut messages, said(Role::You, "Thanks"));
        push_part(&mut messages, said(Role::You, "and one more line"));
        let texts: Vec<&str> = messages.iter().map(|m| m.text.as_str()).collect();
        assert_eq!(
            texts,
            [
                "First answer.",
                "Second answer.",
                "Thanks\n\nand one more line"
            ]
        );
    }
}
