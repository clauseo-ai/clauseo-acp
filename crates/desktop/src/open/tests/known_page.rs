//! `open_known_page`: each page opens its own URL through the opener with no confirm, and the
//! open goes through `open_external`'s gate.

use clauseo_protocol::KnownPage;

use super::*;
use crate::open::known_page::known_page_url;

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
    ] {
        assert_eq!(known_page_url(page), url);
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
