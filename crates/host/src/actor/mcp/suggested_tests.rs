//! The suggested tools' list: each web entry is at an `https` address with a name a server may
//! take, and `added` names the lawyer's server at its address, and only that one; each program
//! entry is offered by the platform rule, never on first start, and `added` names the server
//! that starts it.

use std::collections::BTreeMap;

use clauseo_protocol::{McpInstall, McpSuggestionAccess, McpSuggestionId};
use clauseo_settings::{McpServerLaunch, McpTransport, check_name};

use super::suggested;
use crate::actor::mcp::suggested_programs::{self, Here, Runtime};

const MAC_ARM: Here = Here {
    os: "macos",
    arch: "aarch64",
};

fn shown(
    servers: &BTreeMap<String, McpServerLaunch>,
    here: Here,
) -> Vec<clauseo_protocol::McpSuggestion> {
    suggested(servers, None, here, &BTreeMap::new())
}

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
    let shown = shown(&BTreeMap::new(), MAC_ARM);
    assert_ne!(shown.len(), 0);
    for tool in &shown {
        check_name(&tool.name).unwrap_or_else(|refusal| panic!("{}: {refusal}", tool.name));
        let program = matches!(tool.access, McpSuggestionAccess::Program { .. });
        match &tool.url {
            Some(url) => assert!(url.starts_with("https://") && !program, "{url}"),
            None => assert!(program, "{}: a web tool with no address", tool.name),
        }
        assert_eq!(tool.install, McpInstall::Idle);
        if let Some(page) = &tool.key_page {
            assert!(page.starts_with("https://"), "{page}");
        }
        let keyed = matches!(
            tool.access,
            McpSuggestionAccess::Key { .. } | McpSuggestionAccess::Program { key_env: Some(_) }
        );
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
    let shown = shown(&servers, MAC_ARM);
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
    for tool in shown(&servers, MAC_ARM) {
        assert_eq!(tool.added, None, "{}", tool.name);
    }
}

/// The platform rule: a Python tool only where its pins' every wheel exists (macOS arm64,
/// Windows x64), an npm tool everywhere.
#[test]
fn python_tools_are_offered_only_on_macos_arm64_and_windows_x64() {
    let at = |os, arch| Here { os, arch };
    for (here, python) in [
        (at("macos", "aarch64"), true),
        (at("windows", "x86_64"), true),
        (at("macos", "x86_64"), false),
        (at("windows", "aarch64"), false),
        (at("linux", "x86_64"), false),
        (at("linux", "aarch64"), false),
    ] {
        assert_eq!(Runtime::Python.offered(here), python, "{here:?}");
        assert!(Runtime::Node.offered(here), "{here:?}");
        let ids: Vec<McpSuggestionId> = shown(&BTreeMap::new(), here)
            .into_iter()
            .map(|tool| tool.id)
            .collect();
        for program in &suggested_programs::PROGRAMS {
            let want = program.runtime == Runtime::Node || python;
            assert_eq!(ids.contains(&program.id), want, "{:?} {here:?}", program.id);
        }
        // The web tools are offered everywhere.
        assert!(ids.contains(&McpSuggestionId::LexUk));
    }
}

#[test]
fn a_program_entry_is_settings_only_and_added_by_its_reference() {
    let reference = |tool: &str| crate::config::program_tools::reference(tool);
    let servers = list(&[
        (
            "my-eurlex",
            McpServerLaunch::local(
                reference("eur-lex-mcp-server"),
                Vec::new(),
                BTreeMap::new(),
                true,
            ),
        ),
        (
            "typed",
            McpServerLaunch::local(
                "eur-lex-mcp-server".to_owned(),
                Vec::new(),
                BTreeMap::new(),
                true,
            ),
        ),
    ]);
    let installs = BTreeMap::from([(
        McpSuggestionId::CompaniesHouse,
        McpInstall::Failed {
            code: clauseo_protocol::ErrorCode::McpInstallFailed,
        },
    )]);
    let shown = suggested(&servers, None, MAC_ARM, &installs);
    for tool in shown
        .iter()
        .filter(|tool| matches!(tool.access, McpSuggestionAccess::Program { .. }))
    {
        assert!(!tool.first_start, "{}", tool.name);
        let added = (tool.id == McpSuggestionId::EurLex).then(|| "my-eurlex".to_owned());
        assert_eq!(tool.added, added, "{}", tool.name);
        let install = installs.get(&tool.id).copied().unwrap_or_default();
        assert_eq!(tool.install, install, "{}", tool.name);
    }
    let house = shown
        .iter()
        .find(|tool| tool.id == McpSuggestionId::CompaniesHouse)
        .unwrap();
    assert_eq!(
        house.access,
        McpSuggestionAccess::Program {
            key_env: Some("COMPANIES_HOUSE_API_KEY".to_owned())
        }
    );
}

/// The fixed variables: the `MateMatic` tools' manifest off and their folders in the tool's own
/// data folder, never `~/.matematic`; EUR-Lex over https; Node's fetch through the proxy.
#[test]
fn the_fixed_variables_keep_each_tool_in_its_folder_and_on_https() {
    let data = std::path::Path::new("/data/agents/tools/x/data");
    for program in &suggested_programs::PROGRAMS {
        let env = program.fixed_env(data);
        for (name, value) in &env {
            assert!(!value.contains(".matematic"), "{name}");
            assert!(!value.starts_with("http://"), "{name}");
        }
        if let Some(prefix) = program.tool.strip_suffix("-eli-mcp") {
            let var = |what: &str| format!("{}_ELI_{what}", prefix.to_ascii_uppercase());
            assert_eq!(env.get(&var("RUNTIME_URL")).map(String::as_str), Some(""));
            assert_eq!(
                env.get(&var("CACHE_DIR")),
                Some(&data.join("cache").to_string_lossy().into_owned())
            );
            assert_eq!(
                env.get(&var("AUDIT_DIR")),
                Some(&data.join("audit").to_string_lossy().into_owned())
            );
        }
        if program.runtime == Runtime::Node {
            assert_eq!(env.get("NODE_USE_ENV_PROXY").map(String::as_str), Some("1"));
        }
    }
    let eur = suggested_programs::program(McpSuggestionId::EurLex)
        .unwrap()
        .fixed_env(data);
    assert_eq!(
        eur.get("CELLAR_SPARQL_ENDPOINT").map(String::as_str),
        Some("https://publications.europa.eu/webapi/rdf/sparql")
    );
    assert_eq!(
        eur.get("EURLEX_CONTENT_BASE_URL").map(String::as_str),
        Some("https://publications.europa.eu")
    );
}
