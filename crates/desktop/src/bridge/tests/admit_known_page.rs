//! `OpenKnownPage`: the settings window and `main` may name a page of the closed list, which
//! desktop opens itself (`Bridge::known_page`, then `commands::dispatch`); any other window is
//! refused, a name not on the list never decodes, and the host refuses one sent past desktop.

use clauseo_protocol::KnownPage;
use serde_json::json;

use super::*;

/// Every page, as the page writes it, is admitted from the settings window and `main`, and
/// refused from any other label with `command.invalid`.
#[test]
fn a_known_page_is_admitted_from_settings_and_main_only() {
    let scratch = Scratch::new("admit-known-page", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    for (name, page) in [
        ("chatgpt_data_controls", KnownPage::ChatgptDataControls),
        ("claude_privacy", KnownPage::ClaudePrivacy),
        ("chatgpt_pricing", KnownPage::ChatgptPricing),
        ("claude_pricing", KnownPage::ClaudePricing),
        ("source_code", KnownPage::SourceCode),
    ] {
        let open: HostCommand =
            serde_json::from_value(json!({"open_known_page": {"page": name}})).unwrap();
        for label in [SETTINGS, MAIN] {
            bridge.admit(label, &open).unwrap();
            let known = bridge.known_page(label, &envelope(open.clone())).unwrap();
            assert_eq!(known, Some(page), "{label} {name}");
        }
        let refused = bridge.known_page("other", &envelope(open)).unwrap_err();
        assert_eq!(refused.code(), ErrorCode::CommandInvalid);
    }
}

/// A URL, or a page name not on the list, fails to decode, so it never reaches `admit`; and a
/// command that is not `OpenKnownPage` is left to `dispatch`.
#[test]
fn nothing_but_a_page_of_the_list_is_a_known_page() {
    let scratch = Scratch::new("admit-known-page-other", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    for page in ["https://example.com/", "claude_settings", ""] {
        let body = json!({"command_id": Uuid::now_v7(),
            "command": {"open_known_page": {"page": page}}});
        assert!(
            serde_json::from_value::<CommandEnvelope>(body).is_err(),
            "{page}"
        );
    }
    let other: HostCommand =
        serde_json::from_value(json!({"set_ui_settings": {"patch": {"theme": "dark"}}})).unwrap();
    assert_eq!(bridge.known_page(SETTINGS, &envelope(other)).unwrap(), None);
}

/// Sent past desktop's own open, the host refuses it with `command.invalid` and opens nothing.
#[test]
fn the_host_refuses_a_known_page() {
    let scratch = Scratch::new("admit-known-page-host", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let open = HostCommand::OpenKnownPage {
        page: KnownPage::ClaudePricing,
    };
    let refused = block_on(bridge.dispatch(SETTINGS, envelope(open))).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::CommandInvalid);
}
