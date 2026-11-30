//! The suggested tools that run as programs on the lawyer's computer (decision record 0063's
//! amendment of 2026-11-30): community MCP servers Clauseo installs at a pinned version, with
//! its own Node or Python, when the lawyer presses Add in Settings › Tools (never on first
//! start). This list is the one home of each one's name, country, runtime, key variable and
//! fixed variables; what installs is `clauseo_agents`' (`crates/agents/tools/<tool>/`), named
//! here by its `tool` id, through the host's [`ProgramTools`](crate::ProgramTools) seam.
//!
//! - **The platform rule.** A Python tool is offered only on macOS arm64 and Windows x64: its
//!   pinned `cryptography` 50 has no wheel for macOS x64 or Windows arm64, and Clauseo never
//!   builds from source; Linux has no Clauseo Python. An npm tool is offered everywhere
//!   Clauseo's Node is. An entry not offered here is left out of the view.
//! - **The saved server** is an ordinary local server whose command is the reference
//!   `clauseo-tool:<tool>` ([`crate::config::program_tools::reference`]), which the host
//!   resolves at each launch to the install the receipt names, so an app update that moves
//!   Node or Python never leaves a dangling path in the settings.
//! - **Missing.** A saved server whose install a launch did not find (an app update pinned a
//!   new version or another Python) shows `install: missing`, with Reinstall; never on an
//!   entry with no server.
//! - **Its variables**: the fixed ones below, as plain values in the entry (the values are no
//!   secrets, and one is empty, which no keychain edit can carry), and the lawyer's key in
//!   `key_env`, in the keychain as Settings › Tools keeps every typed value.
//!
//! Sources (2026-11-29, the packages read as data, none run): each tool's README and code, as
//! the pins' review recorded them. The `MateMatic` tools fetch a runtime manifest from GitHub on
//! their first call, which can repoint their upstream with no new release: an empty
//! `*_ELI_RUNTIME_URL` turns it off. Their cache and audit folders default to `~/.matematic`;
//! here they are the tool's own data folder. EUR-Lex's endpoints default to plain `http`.
//! Companies House's engine falls back to a key in `~/.config/companies-house/` without the
//! variable, so the key is always passed. Node's own `fetch` takes the proxy variables only
//! with `NODE_USE_ENV_PROXY=1` (Node 24), so the npm tools reach the network the way a session
//! routes it.

use std::collections::BTreeMap;
use std::path::Path;

use clauseo_protocol::{
    McpInstall, McpSuggestion, McpSuggestionAccess, McpSuggestionCost, McpSuggestionId,
    McpSuggestionRegion,
};
use clauseo_settings::{McpServerLaunch, McpTransport};

use crate::config::program_tools::reference;

/// What a program runs with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Runtime {
    Node,
    Python,
}

/// The OS and CPU, as `std::env::consts` names them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Here {
    pub(crate) os: &'static str,
    pub(crate) arch: &'static str,
}

impl Here {
    /// This computer's.
    pub(crate) fn this() -> Here {
        Here {
            os: std::env::consts::OS,
            arch: std::env::consts::ARCH,
        }
    }
}

impl Runtime {
    /// Whether a tool of this runtime is offered `here` (the module's platform rule).
    pub(crate) fn offered(self, here: Here) -> bool {
        match self {
            Runtime::Node => true,
            Runtime::Python => matches!(
                (here.os, here.arch),
                ("macos", "aarch64") | ("windows", "x86_64")
            ),
        }
    }
}

/// A fixed variable's value.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Fixed {
    /// This text.
    Text(&'static str),
    /// This folder under the tool's data folder.
    Data(&'static str),
}

/// One program entry.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Program {
    pub(crate) id: McpSuggestionId,
    /// The server's name.
    pub(crate) name: &'static str,
    pub(crate) region: McpSuggestionRegion,
    /// `clauseo_agents`' id of what installs.
    pub(crate) tool: &'static str,
    pub(crate) runtime: Runtime,
    /// The variable the lawyer's key goes in, for a tool that takes one.
    pub(crate) key_env: Option<&'static str>,
    pub(crate) key_page: Option<&'static str>,
    pub(crate) env: &'static [(&'static str, Fixed)],
}

const CACHE: Fixed = Fixed::Data("cache");
const AUDIT: Fixed = Fixed::Data("audit");
/// The `MateMatic` tools' runtime manifest, off.
const NO_MANIFEST: Fixed = Fixed::Text("");
const ENV_PROXY: (&str, Fixed) = ("NODE_USE_ENV_PROXY", Fixed::Text("1"));

/// The program entries, after the web tools in the view.
pub(crate) const PROGRAMS: [Program; 6] = [
    Program {
        id: McpSuggestionId::SgEli,
        name: "sg-eli",
        region: McpSuggestionRegion::Singapore,
        tool: "sg-eli-mcp",
        runtime: Runtime::Python,
        key_env: None,
        key_page: None,
        env: &[
            ("SG_ELI_RUNTIME_URL", NO_MANIFEST),
            ("SG_ELI_CACHE_DIR", CACHE),
            ("SG_ELI_AUDIT_DIR", AUDIT),
        ],
    },
    Program {
        id: McpSuggestionId::MyEli,
        name: "my-eli",
        region: McpSuggestionRegion::Malaysia,
        tool: "my-eli-mcp",
        runtime: Runtime::Python,
        key_env: None,
        key_page: None,
        env: &[
            ("MY_ELI_RUNTIME_URL", NO_MANIFEST),
            ("MY_ELI_CACHE_DIR", CACHE),
            ("MY_ELI_AUDIT_DIR", AUDIT),
        ],
    },
    Program {
        id: McpSuggestionId::DeEli,
        name: "de-eli",
        region: McpSuggestionRegion::Germany,
        tool: "de-eli-mcp",
        runtime: Runtime::Python,
        key_env: None,
        key_page: None,
        env: &[
            ("DE_ELI_RUNTIME_URL", NO_MANIFEST),
            ("DE_ELI_CACHE_DIR", CACHE),
            ("DE_ELI_AUDIT_DIR", AUDIT),
        ],
    },
    Program {
        id: McpSuggestionId::UkLegal,
        name: "uk-legal",
        region: McpSuggestionRegion::UnitedKingdom,
        tool: "uk-legal-mcp",
        runtime: Runtime::Python,
        key_env: None,
        key_page: None,
        env: &[],
    },
    Program {
        id: McpSuggestionId::EurLex,
        name: "eur-lex",
        region: McpSuggestionRegion::EuropeanUnion,
        tool: "eur-lex-mcp-server",
        runtime: Runtime::Node,
        key_env: None,
        key_page: None,
        env: &[
            (
                "CELLAR_SPARQL_ENDPOINT",
                Fixed::Text("https://publications.europa.eu/webapi/rdf/sparql"),
            ),
            (
                "EURLEX_CONTENT_BASE_URL",
                Fixed::Text("https://publications.europa.eu"),
            ),
            ("LOGS_DIR", Fixed::Data("logs")),
            ("MCP_TRANSPORT_TYPE", Fixed::Text("stdio")),
            ENV_PROXY,
        ],
    },
    Program {
        id: McpSuggestionId::CompaniesHouse,
        name: "companies-house",
        region: McpSuggestionRegion::UnitedKingdom,
        tool: "companies-house-mcp",
        runtime: Runtime::Node,
        key_env: Some("COMPANIES_HOUSE_API_KEY"),
        key_page: Some("https://developer.company-information.service.gov.uk/"),
        env: &[ENV_PROXY],
    },
];

/// The program entry `id`, wherever it is offered.
pub(crate) fn program(id: McpSuggestionId) -> Option<&'static Program> {
    PROGRAMS.iter().find(|program| program.id == id)
}

/// The program entries offered `here`, as the view shows them, each with the lawyer's server
/// that starts it and its install's state.
pub(crate) fn shown(
    servers: &BTreeMap<String, McpServerLaunch>,
    here: Here,
    installs: &BTreeMap<McpSuggestionId, McpInstall>,
) -> impl Iterator<Item = McpSuggestion> {
    PROGRAMS
        .iter()
        .filter(move |program| program.runtime.offered(here))
        .map(move |program| {
            let added = program.added(servers);
            let install = installs.get(&program.id).copied().unwrap_or_default();
            // Missing says Reinstall, which keeps the saved server: only with one.
            let install = if install == McpInstall::Missing && added.is_none() {
                McpInstall::Idle
            } else {
                install
            };
            suggestion(program, added, install)
        })
}

fn suggestion(program: &Program, added: Option<String>, install: McpInstall) -> McpSuggestion {
    McpSuggestion {
        id: program.id,
        name: program.name.to_owned(),
        region: Some(program.region),
        url: None,
        access: McpSuggestionAccess::Program {
            key_env: program.key_env.map(str::to_owned),
        },
        key_page: program.key_page.map(str::to_owned),
        cost: McpSuggestionCost::Free,
        first_start: false,
        added,
        install,
    }
}

impl Program {
    /// The lawyer's local server whose command is this tool's reference, by name: the first in
    /// name order.
    pub(crate) fn added(&self, servers: &BTreeMap<String, McpServerLaunch>) -> Option<String> {
        let ours = reference(self.tool);
        servers
            .iter()
            .find_map(|(name, server)| match &server.transport {
                McpTransport::Local { command, .. } => (*command == ours).then(|| name.clone()),
                McpTransport::Remote { .. } => None,
            })
    }

    /// Its fixed variables, the data folders under `data` (the tool's data folder).
    pub(crate) fn fixed_env(&self, data: &Path) -> BTreeMap<String, String> {
        self.env
            .iter()
            .map(|(name, value)| {
                let value = match value {
                    Fixed::Text(text) => (*text).to_owned(),
                    Fixed::Data(folder) => data.join(folder).to_string_lossy().into_owned(),
                };
                ((*name).to_owned(), value)
            })
            .collect()
    }
}
