//! `OpenKnownPage`: one page of a closed list by name, its JSON, and a name not on the list
//! refused when it decodes, so no window can name a URL with it.

use clauseo_protocol::{HostCommand, KnownPage};

use super::Validate;
use super::fixtures::round_trips;

#[test]
fn each_known_page_has_its_json_round_trips_and_passes_validate() {
    for (page, name) in [
        (KnownPage::ChatgptDataControls, "chatgpt_data_controls"),
        (KnownPage::ClaudePrivacy, "claude_privacy"),
        (KnownPage::ChatgptPricing, "chatgpt_pricing"),
        (KnownPage::ClaudePricing, "claude_pricing"),
    ] {
        let command = HostCommand::OpenKnownPage { page };
        let json = format!(r#"{{"open_known_page":{{"page":"{name}"}}}}"#);
        assert_eq!(serde_json::to_string(&command).unwrap(), json);
        assert_eq!(serde_json::from_str::<HostCommand>(&json).unwrap(), command);
        round_trips(&command);
        command.validate().unwrap();
    }
}

#[test]
fn a_page_not_on_the_list_or_a_url_does_not_decode() {
    for json in [
        r#"{"open_known_page":{"page":"https://example.com/"}}"#,
        r#"{"open_known_page":{"page":"claude"}}"#,
        r#"{"open_known_page":{"page":"claude_pricing","url":"https://example.com/"}}"#,
        r#"{"open_known_page":{}}"#,
    ] {
        assert!(serde_json::from_str::<HostCommand>(json).is_err(), "{json}");
    }
}
