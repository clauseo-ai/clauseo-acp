//! `open_known_page`: each page opens its own URL through the opener with no confirm, and the
//! open goes through `open_external`'s gate. A tool that takes no key has no key page: refused,
//! and nothing opens.

use clauseo_protocol::{KnownPage, McpSuggestionId};

use super::*;
use crate::open::known_page::{known_page_url, source_page};

/// The source page is this release's tag only in a `release` build; a test, dry, unknown or
/// unset mode (a dev or CI build) opens the repository, which no tag pins.
#[test]
fn the_source_page_is_the_release_tag_only_in_a_release_build() {
    let tag = format!(
        "https://github.com/clauseo-ai/clauseo-acp/tree/v{}",
        env!("CARGO_PKG_VERSION")
    );
    assert_eq!(source_page(Some("release")), tag);
    for mode in [None, Some("test"), Some("dry"), Some("Release"), Some("")] {
        assert_eq!(
            source_page(mode),
            "https://github.com/clauseo-ai/clauseo-acp",
            "{mode:?}"
        );
    }
}

/// Each page opens its URL, as written, with no confirm.
#[test]
fn each_known_page_opens_its_own_url_with_no_confirm() {
    for (page, url) in [
        (
            KnownPage::ChatgptDataControls,
            "https://chatgpt.com/#settings/DataControls",
        ),
        (
            KnownPage::ClaudePrivacy,
            "https://claude.ai/settings/data-privacy-controls",
        ),
        (KnownPage::ChatgptPricing, "https://chatgpt.com/pricing"),
        (KnownPage::ClaudePricing, "https://claude.com/pricing"),
        // the repository in a test build; a release build's tag (the test above)
        (
            KnownPage::SourceCode,
            source_page(crate::commands::RELEASE_MODE_ENV),
        ),
        // A suggested tool's key page, by its id: a web tool's, then a program's.
        (
            KnownPage::ToolKeyPage {
                tool: McpSuggestionId::GovinfoUs,
            },
            "https://api.data.gov/signup/",
        ),
        (
            KnownPage::ToolKeyPage {
                tool: McpSuggestionId::CompaniesHouse,
            },
            "https://developer.company-information.service.gov.uk/",
        ),
    ] {
        assert_eq!(known_page_url(page).unwrap(), url);
        let confirm = FakeConfirm::new(false);
        let opener = FakeOpener::default();
        let gate = gate::Gate::default();
        let clock = Clock::new();
        block_on(open_known_page(
            &confirm,
            &opener,
            &gate,
            &|| clock.now(),
            Language::En,
            page,
        ))
        .unwrap();
        assert_eq!(opener.opened(), [Opened::Url(url.to_owned())], "{page:?}");
        assert_eq!(confirm.shown(), [], "{page:?}");
    }
}

/// A known page holds the next open for `BETWEEN_OPENS`, as a plain link does, so script in the
/// page cannot open a stream of tabs with it.
#[test]
fn a_known_page_goes_through_the_gate() {
    let confirm = FakeConfirm::new(true);
    let opener = FakeOpener::default();
    let gate = gate::Gate::default();
    let clock = Clock::new();
    let run = || {
        block_on(open_known_page(
            &confirm,
            &opener,
            &gate,
            &|| clock.now(),
            Language::En,
            KnownPage::ClaudePricing,
        ))
    };
    run().unwrap();
    assert_eq!(code(run()), ErrorCode::CommandConflict);
    clock.advance(BETWEEN_OPENS);
    run().unwrap();
    assert_eq!(opener.opened().len(), 2);
}

/// A suggested tool that takes no key has no key page: `command.invalid`, with no confirm and
/// nothing opened.
#[test]
fn a_tool_with_no_key_page_is_refused_and_nothing_opens() {
    for tool in [McpSuggestionId::ChanceryLane, McpSuggestionId::SgEli] {
        let confirm = FakeConfirm::new(true);
        let opener = FakeOpener::default();
        let gate = gate::Gate::default();
        let clock = Clock::new();
        let refused = block_on(open_known_page(
            &confirm,
            &opener,
            &gate,
            &|| clock.now(),
            Language::En,
            KnownPage::ToolKeyPage { tool },
        ));
        assert_eq!(code(refused), ErrorCode::CommandInvalid, "{tool:?}");
        assert_eq!(opener.opened(), [], "{tool:?}");
        assert_eq!(confirm.shown(), [], "{tool:?}");
    }
}
