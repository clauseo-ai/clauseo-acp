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
/// The most runs the redactor holds at once; past it the oldest goes, so the redactor's work
/// per line stays bounded and the newest typing is always hidden.
const MAX_RUNS: usize = 200;

/// The field being typed in, shared with the guard's relay so a reply that goes out while the
/// lawyer is still typing is cleaned of it too ([`Live::hide`]), and the runs given.
#[derive(Debug, Default)]
pub(crate) struct Typed {
    run: Live,
    given: std::collections::VecDeque<Vec<Secrets>>,
}

/// The run being typed, as the relay reads it.
#[derive(Debug, Default, Clone)]
pub(crate) struct Live(std::sync::Arc<std::sync::Mutex<String>>);

impl Live {
    fn lock(&self) -> std::sync::MutexGuard<'_, String> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// `line` without the run being typed, when it is long enough to be taken out; none when
    /// nothing in it matched.
    pub(crate) fn hide(&self, line: &[u8]) -> Option<Vec<u8>> {
        let run = self.lock().trim().to_owned();
        if run.chars().count() < MIN_CHARS {
            return None;
        }
        let secrets: Vec<Secrets> = forms(&run)
            .iter()
            .map(|form| Secrets::whole(form.as_bytes()))
            .collect();
        redact::with(line, &secrets)
    }
}

impl Typed {
    /// The run being typed, for the relay.
    pub(crate) fn live(&self) -> Live {
        self.run.clone()
    }

    /// Adds typed or pasted text.
    pub(crate) fn push(&mut self, text: &str) {
        let mut run = self.run.lock();
        for c in text.chars() {
            if run.chars().count() < MAX_CHARS {
                run.push(c);
            }
        }
    }

    /// Takes the last character off.
    pub(crate) fn backspace(&mut self) {
        self.run.lock().pop();
    }

    /// The typing in this field ended: a long enough run goes to the redactor.
    pub(crate) fn end(&mut self) {
        // Given before the live run empties, so no reply in between goes out with neither.
        let run = self.run.lock().clone();
        self.give(&run);
        self.run.lock().clear();
    }

    /// Gives `text` to the redactor now, if long enough (a dialog's prompt answer).
    pub(crate) fn give(&mut self, text: &str) {
        let text = text.trim();
        if text.chars().count() < MIN_CHARS {
            return;
        }
        let secrets: Vec<Secrets> = forms(text)
            .iter()
            .map(|form| Secrets::whole(form.as_bytes()))
            .collect();
        for secret in &secrets {
            redact::remember(secret);
        }
        self.given.push_back(secrets);
        while self.given.len() > MAX_RUNS {
            for old in self.given.pop_front().into_iter().flatten() {
                // The same text typed again later stays taken out.
                if !self.given.iter().flatten().any(|kept| *kept == old) {
                    redact::forget(&old);
                }
            }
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
    fn what_is_still_being_typed_is_hidden_from_a_reply_that_goes_out_meanwhile() {
        let mut typed = Typed::default();
        let live = typed.live();
        typed.push("Zq7-hold");
        let out = live.hide(br#"{"text":"value=Zq7-hold"}"#).unwrap();
        assert!(!String::from_utf8_lossy(&out).contains("Zq7-hold"));
        assert!(live.hide(b"nothing typed here").is_none());
    }

    #[test]
    fn past_the_cap_the_oldest_run_is_forgotten_and_the_newest_kept() {
        let mut typed = Typed::default();
        for n in 0..=super::MAX_RUNS {
            typed.give(&format!("run-{n:04}-x"));
        }
        assert!(redact::line(b"run-0000-x").is_none(), "the oldest went");
        assert!(redact::line(b"run-0200-x").is_some(), "the newest stays");
    }

    #[test]
    fn a_password_typed_again_stays_hidden_when_its_first_run_is_forgotten() {
        let mut typed = Typed::default();
        typed.give("same-Pw-9");
        for n in 0..super::MAX_RUNS - 1 {
            typed.give(&format!("other-{n:04}"));
        }
        typed.give("same-Pw-9");
        typed.give("one-more-run");
        assert!(
            redact::line(b"same-Pw-9").is_some(),
            "the newer run still hides it"
        );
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
