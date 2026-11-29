//! The lawyer's MCP server commands (Settings › Tools) are the settings window's alone: an
//! import, like a save, adds programs that run as the lawyer, so the window that shows agent
//! output may not send it. The suggested tool commands (0063), which name an entry of the
//! host's built-in list by id only, come from `main` (first start) and the settings window.
//! Split from `admit.rs` for its length.

use serde_json::json;

use super::*;

/// A command as the page writes it.
fn command(body: serde_json::Value) -> HostCommand {
    let text = body.to_string();
    serde_json::from_value(body).unwrap_or_else(|err| panic!("{text}: {err}"))
}

/// `import` for each app, `remove_server`, and a program tool's `add_suggested_program` and
/// `cancel_suggested_program`, pass from the settings window and are refused
/// from `main` and any other label with `command.invalid`, before the host sees them.
#[test]
fn the_mcp_import_comes_from_the_settings_window_only() {
    let scratch = Scratch::new("admit-mcp", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let mut commands: Vec<HostCommand> = ["claude_desktop", "claude_code", "codex"]
        .into_iter()
        .map(|source| command(json!({"mcp": {"import": {"source": source}}})))
        .collect();
    commands.push(command(
        json!({"mcp": {"remove_server": {"name": "github"}}}),
    ));
    // A program tool's install and its cancel (0063's amendment): the settings window's alone.
    commands.push(command(
        json!({"mcp": {"add_suggested_program": {"id": "companies_house", "key": "k"}}}),
    ));
    commands.push(command(
        json!({"mcp": {"cancel_suggested_program": {"id": "eur_lex"}}}),
    ));
    for mcp in &commands {
        assert!(bridge.admit(SETTINGS, mcp).is_ok(), "{mcp:?}");
        for label in [MAIN, "other"] {
            let refused = bridge.admit(label, mcp).unwrap_err();
            assert_eq!(refused.code(), ErrorCode::CommandInvalid, "{label} {mcp:?}");
        }
        let refusal = block_on(bridge.dispatch(MAIN, envelope(mcp.clone()))).unwrap_err();
        assert_eq!(refusal.code(), ErrorCode::CommandInvalid, "{mcp:?}");
    }
}

/// `suggested_tool`'s three commands pass from `main` and the settings window, and are refused
/// from any other label; `main` still may not send `mcp`.
#[test]
fn the_suggested_tool_commands_come_from_main_and_settings() {
    let scratch = Scratch::new("admit-suggested", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let commands = [
        json!({"suggested_tool": {"add": {"id": "lex_uk"}}}),
        json!({"suggested_tool": {"sign_in": {"id": "courtlistener_us"}}}),
        json!({"suggested_tool": {"cancel_sign_in": {"id": "courtlistener_us"}}}),
    ];
    for body in commands {
        let suggested = command(body.clone());
        assert!(bridge.admit(MAIN, &suggested).is_ok(), "{body}");
        assert!(bridge.admit(SETTINGS, &suggested).is_ok(), "{body}");
        let refused = bridge.admit("other", &suggested).unwrap_err();
        assert_eq!(refused.code(), ErrorCode::CommandInvalid, "{body}");
    }
    let save = command(json!({"mcp": {"save_server": {"server": {"name": "lex-uk",
        "kind": "remote", "url": "https://lex.lab.i.ai.gov.uk/mcp", "enabled": true}}}}));
    let refused = bridge.admit(MAIN, &save).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::CommandInvalid);
}
