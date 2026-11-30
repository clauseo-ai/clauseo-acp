//! The words of the confirm before a tool's browser sign-in opens its page
//! (`super::LaunchConfirm::confirm_sign_in`), in English and Hindi by the app's language. Their
//! review home is `ui/app/src/review/registry-uc-tool-sign-in-confirm.tsx` (UC-1666 to
//! UC-1669), where the Hindi is provisional; a test fails when the two disagree. Cancel is A1's
//! (UC-217). `{service}` is the sign-in page's host and `{tool}` the tool's, as the URLs hold
//! them (a name in another script in its `xn--` form), written out as the host's shown text
//! (`mcp_shown::address`). The line warning that the service is on another site than the tool
//! shows only then.

use clauseo_connectors::ToolSignInService;
use clauseo_host::mcp_shown;
use clauseo_protocol::Language;

use super::LaunchWords;
use super::words::table;
use crate::dialogs::words::fill;

/// One language's words for the sign-in's confirm.
pub(super) struct SignInTable {
    /// UC-1666: the title.
    pub(super) title: &'static str,
    /// UC-1667: the message; `{service}` is where the browser goes, `{tool}` the tool's host.
    pub(super) message: &'static str,
    /// UC-1668: the line under it when the service is on another site than the tool.
    pub(super) other_site: &'static str,
    /// UC-1669: the button that opens the browser.
    pub(super) ok: &'static str,
}

pub(super) const EN: SignInTable = SignInTable {
    title: "Sign in to this tool?",
    message: "Your browser will open “{service}” to sign you in to the tool at “{tool}”.",
    other_site: "“{service}” is a different website from “{tool}”. Only continue if you trust \
                 this tool: it will be able to use the account you sign in to there.",
    ok: "Open browser",
};

/// Provisional Hindi, for the copy review (module docs).
pub(super) const HI: SignInTable = SignInTable {
    title: "इस टूल में साइन इन करें?",
    message: "आपको “{tool}” के टूल में साइन इन कराने के लिए आपका ब्राउज़र “{service}” खोलेगा।",
    other_site: "“{service}” और “{tool}” अलग-अलग वेबसाइटें हैं। आगे तभी बढ़ें जब आपको इस टूल पर \
                 भरोसा हो: यह उस खाते का उपयोग कर सकेगा जिसमें आप वहाँ साइन इन करेंगे।",
    ok: "ब्राउज़र खोलें",
};

/// The table for `language`.
pub(super) fn sign_in_table(language: Language) -> &'static SignInTable {
    match language {
        Language::En => &EN,
        Language::Hi => &HI,
    }
}

/// The words for a sign-in that goes to `service`, in `language`: the message, then the
/// warning when the service is on another site. Each slot is filled once ([`fill`]).
pub(crate) fn sign_in_words(service: &ToolSignInService, language: Language) -> LaunchWords {
    let words = sign_in_table(language);
    let slots = [
        ("service", mcp_shown::address(&service.service_host)),
        ("tool", mcp_shown::address(&service.tool_host)),
    ];
    let slots = slots.each_ref().map(|(name, text)| (*name, text.as_str()));
    let mut message = fill(words.message, &slots);
    if service.other_site {
        message.push_str("\n\n");
        message.push_str(&fill(words.other_site, &slots));
    }
    LaunchWords {
        title: words.title.to_owned(),
        message,
        ok: words.ok.to_owned(),
        cancel: table(language).cancel.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dialogs::words::OFF_VOICE;

    fn service(other_site: bool) -> ToolSignInService {
        ToolSignInService {
            tool_host: "mcp.dropbox.com".to_owned(),
            service_host: if other_site {
                "login.example.net".to_owned()
            } else {
                "www.dropbox.com".to_owned()
            },
            other_site,
        }
    }

    #[test]
    fn mcp_sign_in_words_name_the_service_and_warn_only_of_another_site() {
        let same = sign_in_words(&service(false), Language::En);
        assert_eq!(same.title, "Sign in to this tool?");
        assert_eq!(
            same.message,
            "Your browser will open “www.dropbox.com” to sign you in to the tool at \
             “mcp.dropbox.com”."
        );
        assert_eq!(
            (same.ok.as_str(), same.cancel.as_str()),
            ("Open browser", "Cancel")
        );
        let other = sign_in_words(&service(true), Language::En);
        assert_eq!(
            other.message,
            "Your browser will open “login.example.net” to sign you in to the tool at \
             “mcp.dropbox.com”.\n\n“login.example.net” is a different website from \
             “mcp.dropbox.com”. Only continue if you trust this tool: it will be able to use \
             the account you sign in to there."
        );
        let hindi = sign_in_words(&service(true), Language::Hi);
        assert!(
            hindi.message.contains("login.example.net"),
            "{}",
            hindi.message
        );
        assert!(
            hindi.message.contains("अलग-अलग वेबसाइटें"),
            "{}",
            hindi.message
        );
        assert_eq!(hindi.cancel, "रद्द करें");
    }

    #[test]
    fn mcp_sign_in_words_keep_the_apps_voice() {
        for words in [&EN, &HI] {
            for text in [words.title, words.message, words.other_site, words.ok] {
                assert!(!text.contains('!'), "{text}");
                assert_eq!(text.trim(), text);
                assert!(!text.contains("  "), "{text}");
                let lower = text.to_lowercase();
                for word in OFF_VOICE {
                    assert!(!lower.contains(word), "{text}");
                }
            }
            assert!(words.message.contains("{service}") && words.message.contains("{tool}"));
            assert!(words.other_site.contains("{service}") && words.other_site.contains("{tool}"));
        }
    }

    /// Every word here, in both languages, is in its review home under its id.
    #[test]
    fn mcp_sign_in_words_are_the_reviewed_copy() {
        let registry = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../ui/app/src/review/registry-uc-tool-sign-in-confirm.tsx");
        let registry = std::fs::read_to_string(&registry).unwrap();
        let column = |words: &SignInTable| [words.title, words.message, words.other_site, words.ok];
        for (n, (en, hi)) in (1666..).zip(column(&EN).into_iter().zip(column(&HI))) {
            let id = format!("\"UC-{n}\"");
            assert!(registry.contains(&id), "no {id}");
            for words in [en, hi] {
                let quoted = format!("\"{words}\"");
                assert!(registry.contains(&quoted), "{id} lacks {quoted}");
            }
        }
    }
}
