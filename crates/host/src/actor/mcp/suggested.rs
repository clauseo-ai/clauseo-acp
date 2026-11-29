//! The tools Clauseo suggests ([`McpSuggestion`], decision record 0063): one built-in list, the
//! one home of each tool's name, address, access and cost. Settings › Tools shows it under
//! Suggested, first start the entries marked for it, and a pick saves through the ordinary
//! `McpCommand::SaveServer` (then `McpCommand::SignIn` for a sign-in tool), so an added tool is
//! a server like any other. Each entry is a web tool its maker runs, at an `https` address,
//! never a program, and none is added unless the lawyer adds it.
//!
//! The list changes only with a release. An address that moves stops its tool from starting,
//! which the session's "tool did not start" notice already says (`NoticeKind::ToolNotStarted`).

use clauseo_protocol::{
    McpSuggestion, McpSuggestionAccess, McpSuggestionCost, McpSuggestionId, McpSuggestionRegion,
};
use clauseo_settings::{McpServerLaunch, McpTransport};

/// One entry of the list.
struct Entry {
    id: McpSuggestionId,
    name: &'static str,
    region: Option<McpSuggestionRegion>,
    url: &'static str,
    access: Access,
    key_page: Option<&'static str>,
    cost: McpSuggestionCost,
    first_start: bool,
}

/// [`McpSuggestionAccess`] with a static header name.
#[derive(Clone, Copy)]
enum Access {
    Open,
    SignIn,
    Key { header: &'static str, bearer: bool },
}

/// The list: first start's (the US, the UK, Canada), then Settings' own. Sources, read
/// 2026-11-29: Free Law Project's MCP page and its sign-in metadata; Lex's
/// `lex.lab.i.ai.gov.uk`; Vaquill's README and `vaquill.ai/mcp`; A2AJ's `a2aj.ca`; IndiaCos's
/// server README on gitea.com; GovInfo's `api.govinfo.gov` docs; The Chancery Lane Project's
/// MCP page.
const LIST: [Entry; 7] = [
    Entry {
        id: McpSuggestionId::CourtlistenerUs,
        name: "courtlistener",
        region: Some(McpSuggestionRegion::UnitedStates),
        url: "https://mcp.courtlistener.com/",
        access: Access::SignIn,
        key_page: None,
        cost: McpSuggestionCost::Free,
        first_start: true,
    },
    Entry {
        id: McpSuggestionId::VaquillUs,
        name: "vaquill-us",
        region: Some(McpSuggestionRegion::UnitedStates),
        url: "https://mcp.vaquill.ai/mcp",
        access: Access::SignIn,
        key_page: None,
        cost: McpSuggestionCost::FreeToStart,
        first_start: true,
    },
    Entry {
        id: McpSuggestionId::LexUk,
        name: "lex-uk",
        region: Some(McpSuggestionRegion::UnitedKingdom),
        url: "https://lex.lab.i.ai.gov.uk/mcp",
        access: Access::Open,
        key_page: None,
        cost: McpSuggestionCost::Free,
        first_start: true,
    },
    Entry {
        id: McpSuggestionId::A2ajCanada,
        name: "a2aj-canada",
        region: Some(McpSuggestionRegion::Canada),
        url: "https://mcp.a2aj.ca/mcp",
        access: Access::Open,
        key_page: None,
        cost: McpSuggestionCost::Free,
        first_start: true,
    },
    Entry {
        id: McpSuggestionId::IndiaCos,
        name: "indiacos",
        region: Some(McpSuggestionRegion::India),
        url: "https://indiacos.com/mcp",
        access: Access::SignIn,
        key_page: None,
        cost: McpSuggestionCost::FreeToStart,
        first_start: false,
    },
    Entry {
        id: McpSuggestionId::GovinfoUs,
        name: "govinfo",
        region: Some(McpSuggestionRegion::UnitedStates),
        url: "https://api.govinfo.gov/mcp",
        access: Access::Key {
            header: "x-api-key",
            bearer: false,
        },
        key_page: Some("https://api.data.gov/signup/"),
        cost: McpSuggestionCost::Free,
        first_start: false,
    },
    Entry {
        id: McpSuggestionId::ChanceryLane,
        name: "chancery-lane",
        region: None,
        url: "https://mcp.chancerylaneproject.org/mcp",
        access: Access::Open,
        key_page: None,
        cost: McpSuggestionCost::Free,
        first_start: false,
    },
];

/// The list as the view shows it, each entry with the lawyer's server that uses its address.
/// `servers` is the lawyer's list, by name.
pub(crate) fn suggested<'a>(
    servers: impl Iterator<Item = (&'a String, &'a McpServerLaunch)> + Clone,
) -> Vec<McpSuggestion> {
    LIST.iter()
        .map(|entry| McpSuggestion {
            id: entry.id,
            name: entry.name.to_owned(),
            region: entry.region,
            url: entry.url.to_owned(),
            access: match entry.access {
                Access::Open => McpSuggestionAccess::Open,
                Access::SignIn => McpSuggestionAccess::SignIn,
                Access::Key { header, bearer } => McpSuggestionAccess::Key {
                    header: header.to_owned(),
                    bearer,
                },
            },
            key_page: entry.key_page.map(str::to_owned),
            cost: entry.cost,
            first_start: entry.first_start,
            added: servers.clone().find_map(|(name, server)| {
                let McpTransport::Remote { url, .. } = &server.transport else {
                    return None;
                };
                entry.uses(url).then(|| name.clone())
            }),
        })
        .collect()
}

impl Entry {
    /// Whether a server at `url` is this tool: the same host and path (a trailing `/` and any
    /// query aside).
    fn uses(&self, url: &str) -> bool {
        Place::of(url).is_some_and(|theirs| Place::of(self.url).is_some_and(|ours| ours == theirs))
    }
}

/// An `https` address's host, lower-cased, and its path without a trailing `/`.
#[derive(PartialEq, Eq)]
struct Place {
    host: String,
    path: String,
}

impl Place {
    fn of(url: &str) -> Option<Place> {
        let url = url::Url::parse(url).ok()?;
        if url.scheme() != "https" {
            return None;
        }
        Some(Place {
            host: url.host_str()?.to_ascii_lowercase(),
            path: url.path().trim_end_matches('/').to_owned(),
        })
    }
}

#[cfg(test)]
#[path = "suggested_tests.rs"]
mod tests;
