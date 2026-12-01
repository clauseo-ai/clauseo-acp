//! `OpenKnownPage`: one page of a closed list by name, its JSON, and a name not on the list
//! refused when it decodes, so no window can name a URL with it. A suggested tool's key page by
//! the tool's id, and an id not on the list or a URL refused the same way.

use clauseo_protocol::{HostCommand, KnownPage, McpSuggestionId};

use super::Validate;
use super::fixtures::round_trips;

#[test]
fn each_known_page_has_its_json_round_trips_and_passes_validate() {
    for (page, name) in [
        (KnownPage::ChatgptDataControls, "chatgpt_data_controls"),
        (KnownPage::ClaudePrivacy, "claude_privacy"),
        (KnownPage::ChatgptPricing, "chatgpt_pricing"),
        (KnownPage::ClaudePricing, "claude_pricing"),
        (KnownPage::SourceCode, "source_code"),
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
fn a_tool_key_page_names_the_tool_by_id() {
    let command = HostCommand::OpenKnownPage {
        page: KnownPage::ToolKeyPage {
            tool: McpSuggestionId::GovinfoUs,
        },
    };
    let json = r#"{"open_known_page":{"page":{"tool_key_page":{"tool":"govinfo_us"}}}}"#;
    assert_eq!(serde_json::to_string(&command).unwrap(), json);
    assert_eq!(serde_json::from_str::<HostCommand>(json).unwrap(), command);
    round_trips(&command);
    command.validate().unwrap();
}

#[test]
fn a_page_not_on_the_list_or_a_url_does_not_decode() {
    for json in [
        r#"{"open_known_page":{"page":"https://example.com/"}}"#,
        r#"{"open_known_page":{"page":"claude"}}"#,
        r#"{"open_known_page":{"page":"claude_pricing","url":"https://example.com/"}}"#,
        r#"{"open_known_page":{}}"#,
        r#"{"open_known_page":{"page":{"tool_key_page":{"tool":"no_such_tool"}}}}"#,
        r#"{"open_known_page":{"page":{"tool_key_page":{"tool":"https://example.com/"}}}}"#,
        r#"{"open_known_page":{"page":{"tool_key_page":{"tool":"govinfo_us","url":"https://example.com/"}}}}"#,
        r#"{"open_known_page":{"page":{"tool_key_page":{}}}}"#,
    ] {
        assert!(serde_json::from_str::<HostCommand>(json).is_err(), "{json}");
    }
}
