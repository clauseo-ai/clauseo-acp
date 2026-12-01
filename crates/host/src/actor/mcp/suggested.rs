//! The tools Clauseo suggests ([`McpSuggestion`], decision record 0063): one built-in list, the
//! one home of each tool's name, address, access and cost. Settings › Tools shows it under
//! Suggested, first start the entries marked for it, and a pick saves through the ordinary
//! `McpCommand::SaveServer` (then `McpCommand::SignIn` for a sign-in tool), or through
//! `HostCommand::SuggestedTool`, which names an entry by id and takes its name and address from
//! here ([`pick`]); either way an added tool is a server like any other. Each entry here is a
//! web tool its maker runs, at an `https` address, and none is added unless the lawyer adds it.
//! The tools that run as programs on this computer follow them in the view, from
//! `suggested_programs.rs` (Settings only, `McpCommand::AddSuggestedProgram`).
//!
//! Tests may move every address to a local fake's origin, its path kept
//! (`HostConfig::with_suggested_origin`, feature `test-support`): `origin` below. A release has
//! no way to set it.
//!
//! The list changes only with a release. An address that moves stops its tool from starting,
//! which the session's "tool did not start" notice already says (`NoticeKind::ToolNotStarted`).

use clauseo_protocol::{
    McpInstall, McpSuggestion, McpSuggestionAccess, McpSuggestionCost, McpSuggestionId,
    McpSuggestionRegion,
};
use std::collections::BTreeMap;

use clauseo_settings::{McpServerLaunch, McpTransport};
use url::Url;

use super::suggested_programs::Here;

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
/// `lex.lab.i.ai.gov.uk`; Vaquill's README and `vaquill.ai/mcp`; A2AJ's `a2aj.ca`; the
/// `indiacos.com` server README on gitea.com; the `api.govinfo.gov` docs; The Chancery Lane
/// Project's MCP page.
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

/// The list as the view shows it, each entry with the lawyer's server that uses its address,
/// then the program entries offered `here` with their installs' states. `servers` is the
/// lawyer's list, by name.
pub(crate) fn suggested(
    servers: &BTreeMap<String, McpServerLaunch>,
    origin: Option<&str>,
    here: Here,
    installs: &BTreeMap<McpSuggestionId, McpInstall>,
) -> Vec<McpSuggestion> {
    LIST.iter()
        .map(|entry| McpSuggestion {
            id: entry.id,
            name: entry.name.to_owned(),
            region: entry.region,
            url: Some(entry.address(origin)),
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
            added: entry.added(servers, origin),
            install: McpInstall::Idle,
        })
        .chain(super::suggested_programs::shown(servers, here, installs))
        .collect()
}

/// What adding an entry takes, from the list.
pub(crate) struct Pick {
    /// The name it is added under.
    pub(crate) name: &'static str,
    /// Its address.
    pub(crate) url: String,
    /// What the lawyer gives to add it.
    pub(crate) access: PickAccess,
}

/// What the lawyer gives to add an entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PickAccess {
    Open,
    SignIn,
    Key,
}

/// The entry `id`, as adding it takes it.
pub(crate) fn pick(id: McpSuggestionId, origin: Option<&str>) -> Option<Pick> {
    let entry = LIST.iter().find(|entry| entry.id == id)?;
    Some(Pick {
        name: entry.name,
        url: entry.address(origin),
        access: match entry.access {
            Access::Open => PickAccess::Open,
            Access::SignIn => PickAccess::SignIn,
            Access::Key { .. } => PickAccess::Key,
        },
    })
}

/// The page where the lawyer gets the key of the entry `id`, web tool or program, as the view's
/// `key_page` shows it; `None` for an entry that takes no key.
pub(crate) fn key_page(id: McpSuggestionId) -> Option<&'static str> {
    match LIST.iter().find(|entry| entry.id == id) {
        Some(entry) => entry.key_page,
        None => super::suggested_programs::program(id)?.key_page,
    }
}

/// The lawyer's server at the entry `id`'s address (same host and path), or that starts the
/// program entry `id`, by name, as the view's `added` names it; the first in name order when
/// more than one is.
pub(crate) fn added(
    servers: &BTreeMap<String, McpServerLaunch>,
    id: McpSuggestionId,
    origin: Option<&str>,
) -> Option<String> {
    if let Some(program) = super::suggested_programs::program(id) {
        return program.added(servers);
    }
    LIST.iter()
        .find(|entry| entry.id == id)?
        .added(servers, origin)
}

impl Entry {
    /// Its address: the list's, or, under a test's `origin`, the same path there.
    fn address(&self, origin: Option<&str>) -> String {
        match (origin, Url::parse(self.url)) {
            (Some(origin), Ok(ours)) => format!("{origin}{}", ours.path()),
            _ => self.url.to_owned(),
        }
    }

    /// The lawyer's server at this entry's address, by name: the first in name order.
    fn added(
        &self,
        servers: &BTreeMap<String, McpServerLaunch>,
        origin: Option<&str>,
    ) -> Option<String> {
        let ours = Place::of(&self.address(origin))?;
        servers
            .iter()
            .find_map(|(name, server)| match &server.transport {
                McpTransport::Remote { url, .. } => {
                    (Place::of(url).as_ref() == Some(&ours)).then(|| name.clone())
                }
                McpTransport::Local { .. } => None,
            })
    }
}

/// A web address's scheme, its host lower-cased, its port, and its path without a trailing `/`
/// (any query aside). Every entry of the list is `https`, so a plain `http` server is never one;
/// only a test's fake origin is `http`.
#[derive(PartialEq, Eq)]
struct Place {
    scheme: String,
    host: String,
    port: Option<u16>,
    path: String,
}

impl Place {
    fn of(url: &str) -> Option<Place> {
        let url = Url::parse(url).ok()?;
        if !matches!(url.scheme(), "https" | "http") {
            return None;
        }
        Some(Place {
            scheme: url.scheme().to_owned(),
            host: url.host_str()?.to_ascii_lowercase(),
            port: url.port(),
            path: url.path().trim_end_matches('/').to_owned(),
        })
    }
}

#[cfg(test)]
#[path = "suggested_tests.rs"]
mod tests;
