//! What the lawyer types in the panel never reaches the agent (decision record 0065).
//!
//! The guard keeps, in memory only, the text of the field the lawyer is typing in: each typed
//! or pasted piece is added and a Backspace takes a character off. When the typing in that
//! field ends (a click, Enter, Tab, another tab, the hand back), a run of [`MIN_CHARS`] or more
//! characters is given to the redactor (`relay/redact.rs`), which from then on takes it out of
//! everything agent-browser sends the agent (a snapshot, a field's value, page text) and of the
//! guard's own notes, whole and in any case. So is its JSON-escaped form, and for a run of
//! digits (a card or account number) the same digits in groups of four with spaces or hyphens,
//! as payment pages show them. Text the lawyer types in a dialog's prompt is given too.
//!
//! Limits: a page that rewrites the text in some other form (masked, reformatted otherwise) is
//! not matched; a screenshot the agent takes later shows what the page shows.

use super::super::relay::redact::{self, Secrets};

/// The fewest characters of a run that is taken out (a one-time code is at least four).
pub(crate) const MIN_CHARS: usize = 4;
/// The most characters kept for one field.
const MAX_CHARS: usize = 4096;
/// The most runs given to the redactor in one guard's life; later ones are not, so the
/// redactor's work per line stays bounded.
const MAX_RUNS: usize = 200;

/// The field being typed in, and how many runs were given.
#[derive(Debug, Default)]
pub(crate) struct Typed {
    run: String,
    given: usize,
}

impl Typed {
    /// Adds typed or pasted text.
    pub(crate) fn push(&mut self, text: &str) {
        for c in text.chars() {
            if self.run.chars().count() < MAX_CHARS {
                self.run.push(c);
            }
        }
    }

    /// Takes the last character off.
    pub(crate) fn backspace(&mut self) {
        self.run.pop();
    }

    /// The typing in this field ended: a long enough run goes to the redactor.
    pub(crate) fn end(&mut self) {
        let run = std::mem::take(&mut self.run);
        self.give(&run);
    }

    /// Gives `text` to the redactor now, if long enough (a dialog's prompt answer).
    pub(crate) fn give(&mut self, text: &str) {
        let text = text.trim();
        if text.chars().count() < MIN_CHARS || self.given >= MAX_RUNS {
            return;
        }
        self.given += 1;
        for form in forms(text) {
            redact::remember(&Secrets::whole(form.as_bytes()));
        }
    }
}

/// Every form of `text` taken out: itself, JSON-escaped, and for digits, grouped.
pub(crate) fn forms(text: &str) -> Vec<String> {
    let mut forms = vec![text.to_owned()];
    let escaped = serde_json::to_string(text).unwrap_or_default();
    let inner = escaped
        .strip_prefix('"')
        .and_then(|rest| rest.strip_suffix('"'))
        .unwrap_or_default();
    if inner != text && !inner.is_empty() {
        forms.push(inner.to_owned());
    }
    let digits: String = text.chars().filter(char::is_ascii_digit).collect();
    let only_digits = text
        .chars()
        .all(|c| c.is_ascii_digit() || c == ' ' || c == '-');
    if only_digits && digits.len() >= 8 {
        forms.push(digits.clone());
        let groups: Vec<&str> = digits
            .as_bytes()
            .chunks(4)
            .filter_map(|chunk| std::str::from_utf8(chunk).ok())
            .collect();
        forms.push(groups.join(" "));
        forms.push(groups.join("-"));
    }
    forms.sort();
    forms.dedup();
    forms
}

#[cfg(test)]
mod tests {
    use super::super::super::relay::redact;
    use super::{Typed, forms};

    #[test]
    fn a_typed_run_is_taken_out_of_what_the_agent_reads_once_the_field_ends() {
        let mut typed = Typed::default();
        typed.push("hunter2-");
        typed.backspace();
        typed.push("Q9z");
        let line = br#"{"text":"textbox \"Password\" value=hunter2Q9z"}"#;
        // Still being typed: nothing yet.
        assert!(redact::line(b"hunter2Q9z-not-it").is_none());
        typed.end();
        let out = redact::line(line).unwrap();
        assert!(
            !String::from_utf8_lossy(&out).contains("hunter2"),
            "{out:?}"
        );
        // A short run (a single letter answer) is no secret.
        typed.push("ok");
        typed.end();
        assert!(redact::line(b"ok then").is_none());
    }

    #[test]
    fn a_card_number_is_matched_as_payment_pages_group_it() {
        let all = forms("4111 1111 1111 1111");
        for form in [
            "4111111111111111",
            "4111 1111 1111 1111",
            "4111-1111-1111-1111",
        ] {
            assert!(all.contains(&form.to_owned()), "{all:?}");
        }
        assert!(forms("a\"b\\c").contains(&r#"a\"b\\c"#.to_owned()));
    }
}
