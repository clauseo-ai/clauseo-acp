//! `HostCommand::SuggestedTool` (decision record 0063): an entry of the built-in list, by id,
//! added as the lawyer's remote server through `SaveServer`'s path, and a sign-in entry then
//! signed in as `McpCommand::SignIn` does, against the connectors crate's fake tool server (the
//! list's addresses moved there, `HostConfig::with_suggested_origin`) and an opener stand-in
//! that plays the browser. A key entry, a name another server holds and the firm's list are
//! refused; an entry already added is `Done` with nothing changed.

use std::time::Duration;

use clauseo_protocol::{
    CommandEnvelope, CommandOutcome, ErrorCode, HostCommand, McpSignIn, McpSuggestionId,
    McpToolsView, SuggestedToolCommand,
};
use serde_json::{Value, json};

use crate::browser_install::subscribe;
use crate::mcp_sign_in::{Browser, fake, signing};
use crate::mcp_tools::view_until;
use crate::support::{Dir, command_id, wait};

/// Lex's name and address in the list: an open tool.
const LEX: &str = "lex-uk";
const LEX_URL: &str = "https://lex.lab.i.ai.gov.uk/mcp";
/// Vaquill's name in the list: a sign-in tool at `/mcp`, the fake tool server's path.
const VAQUILL: &str = "vaquill-us";

fn add(id: McpSuggestionId) -> HostCommand {
    HostCommand::SuggestedTool(SuggestedToolCommand::Add { id })
}

fn settings(dir: &Dir) -> Value {
    serde_json::from_str(&dir.settings_json()).unwrap()
}

/// `name`'s sign-in as `view` shows it.
fn state(view: &McpToolsView, name: &str) -> Option<McpSignIn> {
    view.servers
        .iter()
        .find(|server| server.name == name)
        .map(|server| server.sign_in)
}

/// The suggestion `id` in `view`.
fn added(view: &McpToolsView, id: McpSuggestionId) -> Option<String> {
    view.suggested
        .iter()
        .find(|tool| tool.id == id)
        .and_then(|tool| tool.added.clone())
}

/// An open entry is saved at the list's address under the list's name, switched on, with no
/// header; the view lists it and Suggested names it added. Adding it again answers `Done` and
/// changes nothing.
#[test]
fn suggested_tool_add_saves_an_open_tool_and_a_second_add_changes_nothing() {
    let dir = Dir::new("suggested_tool_open", &[]);
    let host = dir.start(0);
    let mut sub = subscribe(&host);
    assert_eq!(host.ok(add(McpSuggestionId::LexUk)), CommandOutcome::Done);
    let view = view_until(&mut sub, |view| state(view, LEX).is_some());
    assert_eq!(added(&view, McpSuggestionId::LexUk).as_deref(), Some(LEX));
    let saved = settings(&dir);
    assert_eq!(
        saved["mcp"]["servers"][LEX],
        json!({"url": LEX_URL, "enabled": true})
    );
    let before = dir.settings_json();
    assert_eq!(host.ok(add(McpSuggestionId::LexUk)), CommandOutcome::Done);
    assert_eq!(dir.settings_json(), before);
    host.shutdown();
}

/// A sign-in entry is saved as one that asks, then signed in: the fake's sign-in page opens,
/// the `Add` answers `Done` once the browser went through, and the view shows `SignedIn`.
#[test]
fn suggested_tool_add_of_a_sign_in_tool_signs_in() {
    let dir = Dir::new("suggested_tool_sign_in", &[]);
    let (fake, store) = fake();
    let mut opened = None;
    let host = dir.start_with(0, |config| {
        let (config, rx) = signing(config, &dir, (&fake, &store), Browser::SignsIn);
        opened = Some(rx);
        config.with_suggested_origin(fake.base())
    });
    let opened = opened.unwrap();
    let mut sub = subscribe(&host);
    assert_eq!(
        host.ok(add(McpSuggestionId::VaquillUs)),
        CommandOutcome::Done
    );
    let view = view_until(&mut sub, |view| {
        state(view, VAQUILL) == Some(McpSignIn::SignedIn)
    });
    assert_eq!(
        added(&view, McpSuggestionId::VaquillUs).as_deref(),
        Some(VAQUILL)
    );
    let page = opened.try_recv().unwrap();
    assert!(
        page.starts_with(&format!("{}/authorize?", fake.base())),
        "{page}"
    );
    let saved = settings(&dir);
    assert_eq!(
        saved["mcp"]["servers"][VAQUILL]["url"],
        json!(fake.mcp_url())
    );
    assert_eq!(saved["mcp"]["servers"][VAQUILL]["sign_in"], json!(true));
    assert_eq!(saved["mcp"]["servers"][VAQUILL]["enabled"], json!(true));
    host.shutdown();
}

/// While the sign-in waits in the browser the view shows `Waiting`; `CancelSignIn` by id stops
/// it, the `Add` answers `Done`, and the server stays, showing `Needed`.
#[test]
fn suggested_tool_cancel_sign_in_stops_the_add_s_sign_in() {
    let dir = Dir::new("suggested_tool_cancel", &[]);
    let (fake, store) = fake();
    let mut opened = None;
    let host = dir.start_with(0, |config| {
        let (config, rx) = signing(config, &dir, (&fake, &store), Browser::Waits);
        opened = Some(rx);
        config.with_suggested_origin(fake.base())
    });
    let opened = opened.unwrap();
    let mut sub = subscribe(&host);
    let handle = host.handle.clone();
    let adding = std::thread::spawn(move || {
        let envelope = CommandEnvelope {
            command_id: command_id(),
            command: add(McpSuggestionId::VaquillUs),
        };
        wait("the add", handle.dispatch(envelope))
    });
    view_until(&mut sub, |view| {
        state(view, VAQUILL) == Some(McpSignIn::Waiting)
    });
    opened.recv_timeout(Duration::from_secs(30)).unwrap();
    host.ok(HostCommand::SuggestedTool(
        SuggestedToolCommand::CancelSignIn {
            id: McpSuggestionId::VaquillUs,
        },
    ));
    assert_eq!(adding.join().unwrap().unwrap(), CommandOutcome::Done);
    view_until(&mut sub, |view| {
        state(view, VAQUILL) == Some(McpSignIn::Needed)
    });
    assert!(
        fake.requests_to("/token").is_empty(),
        "no token was asked for"
    );
    host.shutdown();
}

/// A key entry is never added this way, nor is an open one signed in to; a sign-in entry not
/// added has no server to sign in to. Nothing is written.
#[test]
fn suggested_tool_refuses_a_key_tool_and_a_sign_in_it_cannot_take() {
    let dir = Dir::new("suggested_tool_refusals", &[]);
    let host = dir.start(0);
    let before = std::fs::read_to_string(dir.data().join("settings.json")).ok();
    host.refused(add(McpSuggestionId::GovinfoUs), ErrorCode::CommandInvalid);
    host.refused(
        HostCommand::SuggestedTool(SuggestedToolCommand::SignIn {
            id: McpSuggestionId::LexUk,
        }),
        ErrorCode::CommandInvalid,
    );
    host.refused(
        HostCommand::SuggestedTool(SuggestedToolCommand::SignIn {
            id: McpSuggestionId::CourtlistenerUs,
        }),
        ErrorCode::McpServerUnknown,
    );
    let after = std::fs::read_to_string(dir.data().join("settings.json")).ok();
    assert_eq!(after, before);
    host.shutdown();
}

/// Another server already holding the entry's name is `mcp.name_taken`, and it stays as it was.
#[test]
fn suggested_tool_add_refuses_a_name_another_server_holds() {
    let dir = Dir::new("suggested_tool_name_taken", &[]);
    dir.set_settings(
        &[],
        json!({"mcp": {"servers": {LEX: {"url": "https://example.com/mcp", "enabled": false}}}}),
    );
    let host = dir.start(0);
    host.refused(add(McpSuggestionId::LexUk), ErrorCode::McpNameTaken);
    assert_eq!(
        settings(&dir)["mcp"]["servers"][LEX]["url"],
        json!("https://example.com/mcp")
    );
    host.shutdown();
}

/// The firm's list is `settings.locked`.
#[test]
fn suggested_tool_add_is_locked_under_the_firm_s_list() {
    let dir = Dir::new("suggested_tool_firm", &[]);
    dir.set_policy(&json!({"mcp": {"servers": {"firm": {"command": "firm-tool"}}}}).to_string());
    let host = dir.start(0);
    host.refused(add(McpSuggestionId::LexUk), ErrorCode::SettingsLocked);
    host.shutdown();
}
