//! The suggested tools' list: each entry is a web tool at an `https` address with a name a
//! server may take, and `added` names the lawyer's server at its address, and only that one.

use std::collections::BTreeMap;

use clauseo_protocol::{McpSuggestionAccess, McpSuggestionId};
use clauseo_settings::{McpServerLaunch, McpTransport, check_name};

use super::suggested;

fn remote(url: &str) -> McpServerLaunch {
    McpServerLaunch {
        transport: McpTransport::Remote {
            url: url.to_owned(),
            headers: BTreeMap::new(),
            sign_in: false,
        },
        enabled: true,
        scope: None,
    }
}

fn list(servers: &[(&str, McpServerLaunch)]) -> BTreeMap<String, McpServerLaunch> {
    servers
        .iter()
        .map(|(name, server)| ((*name).to_owned(), server.clone()))
        .collect()
}

#[test]
fn every_entry_is_a_web_tool_with_a_name_a_server_may_take() {
    let shown = suggested(&BTreeMap::new(), None);
    assert_ne!(shown.len(), 0);
    for tool in &shown {
        check_name(&tool.name).unwrap_or_else(|refusal| panic!("{}: {refusal}", tool.name));
        assert!(tool.url.starts_with("https://"), "{}", tool.url);
        if let Some(page) = &tool.key_page {
            assert!(page.starts_with("https://"), "{page}");
        }
        let keyed = matches!(tool.access, McpSuggestionAccess::Key { .. });
        assert_eq!(
            keyed,
            tool.key_page.is_some(),
            "{}: a key and where to get it",
            tool.name
        );
        assert_eq!(tool.added, None);
    }
    let ids: std::collections::BTreeSet<_> =
        shown.iter().map(|tool| format!("{:?}", tool.id)).collect();
    assert_eq!(ids.len(), shown.len(), "an id twice");
    assert!(shown.iter().any(|tool| tool.first_start));
}

#[test]
fn added_names_the_server_at_the_same_host_and_path() {
    let servers = list(&[
        ("my-vaquill", remote("https://MCP.vaquill.ai/mcp/")),
        ("other", remote("https://example.com/mcp")),
    ]);
    let shown = suggested(&servers, None);
    let us = shown
        .iter()
        .find(|tool| tool.id == McpSuggestionId::VaquillUs)
        .expect("Vaquill US is listed");
    assert_eq!(us.added.as_deref(), Some("my-vaquill"));
    let others = shown
        .iter()
        .filter(|tool| tool.id != McpSuggestionId::VaquillUs);
    assert!(others.clone().count() > 0);
    for tool in others {
        assert_eq!(tool.added, None, "{}", tool.name);
    }
}

#[test]
fn another_path_another_scheme_or_a_program_is_not_the_tool() {
    let servers = list(&[
        ("path", remote("https://mcp.vaquill.ai/other")),
        ("plain", remote("http://mcp.vaquill.ai/mcp")),
        (
            "program",
            McpServerLaunch::local("npx".to_owned(), Vec::new(), BTreeMap::new(), true),
        ),
    ]);
    for tool in suggested(&servers, None) {
        assert_eq!(tool.added, None, "{}", tool.name);
    }
}
