//! The keychain seam of the lawyer's MCP servers (Settings › Tools), kept apart from
//! `config.rs`.

use std::path::PathBuf;
use std::sync::Arc;

use clauseo_connectors::SecretStore;

use super::HostConfig;

/// What the confirm before a lawyer's MCP server is added, or its launch changed, shows
/// (`HostConfig::with_mcp_confirm`): the program and its arguments as the lawyer typed them, or
/// a remote server's URL. Never a value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct McpLaunchAsk {
    /// The server's name.
    pub server: String,
    /// What starts, verbatim: a local server's command as typed, then each argument; empty for a
    /// remote server.
    pub program: Vec<String>,
    /// A remote server's URL; `None` for a local one.
    pub url: Option<String>,
    /// The variables (a local server's) or headers (a remote one's) that are new, or whose value
    /// changes how the program loads (`NODE_OPTIONS`, `PATH`, `DYLD_*`, …), verbatim, in name
    /// order; empty when none. Never a value.
    pub names: Vec<String>,
}

/// The native confirm before a lawyer's MCP server is added or its launch changes (its command,
/// arguments, variable or header names, URL, or a loader variable's value): `true` when the
/// lawyer allows it. It blocks: the host calls it off the actor, on its keychain thread, one at
/// a time, after the program is found and before anything is written. Desktop draws it in Rust,
/// as the pay link's.
pub trait McpLaunchConfirm: Send + Sync {
    /// Asks about `ask`; `true` allows the save.
    fn confirm(&self, ask: &McpLaunchAsk) -> bool;

    /// Asks once about an import (Settings › Tools' `Import`) of `asks`, one per server in name
    /// order: `true` imports them turned on; `false` imports nothing (`mcp.save_declined`).
    /// `left_out` names, in order, the servers that would import but did not fit in this one
    /// confirm ([`shown::MAX_ASK_CHARS`]): the confirm says how many, and names them when they
    /// fit ([`shown::left_out`]), so the lawyer can import them in another go. By default it
    /// declines, so no program is imported unseen.
    fn confirm_import(&self, _asks: &[McpLaunchAsk], _left_out: &[String]) -> bool {
        false
    }

    /// Asks before the browser sign-in of the remote server `server` opens its page
    /// (`McpCommand::SignIn`, on its sign-in thread): `service` names the sign-in page's host
    /// and the tool's, and whether the service is on another site than the tool, which the
    /// confirm warns of (a server the lawyer typed can name any service, and gets the token it
    /// gives). Asked for every sign-in. `true` opens the page; `false` ends the sign-in as
    /// cancelled, nothing opened or saved. By default it declines, so no page opens unseen.
    fn confirm_sign_in(
        &self,
        _server: &str,
        _service: &clauseo_connectors::ToolSignInService,
    ) -> bool {
        false
    }
}

mod bare;
mod found;
pub mod shown;
pub use found::{McpFileStamp, McpFound, McpHereFinder, McpImportFinder, find_mcp_imports_in};

/// Finds a lawyer's MCP server's program: the command as typed (a bare name or an absolute path)
/// to the program's path, or `None` when there is none (`HostConfig::with_mcp_resolver`).
pub type McpResolver = Arc<dyn Fn(&str) -> Option<PathBuf> + Send + Sync>;

/// Finds the MCP servers Claude Desktop, Claude Code and Codex set up
/// (`HostConfig::with_mcp_import`).
pub type McpFinder = Arc<dyn McpImportFinder>;

#[expect(
    clippy::multiple_inherent_impl,
    reason = "config.rs is at its 600-line limit; the MCP servers' seams live in their own file"
)]
impl HostConfig {
    /// The keychain the lawyer's MCP server values are written to and read from: desktop's
    /// `KeyringStore` under `clauseo_settings::MCP_KEYCHAIN_SERVICE`, each value under
    /// `clauseo_settings::keychain_account`. Unset (the default, and on Linux), a save that
    /// sets a value is refused with `mcp.secret_store_failed`, and a server whose settings name
    /// a keychain value is left out of every session.
    #[must_use]
    pub fn with_mcp_secrets(mut self, secrets: Arc<dyn SecretStore>) -> Self {
        self.wiring.mcp_secrets = Some(secrets);
        self
    }

    /// The browser sign-in (OAuth) of the lawyer's remote MCP servers: `SignIn` runs it, its
    /// page opened by `opener` (`ConnectorOpener::open`, the connectors' seam: desktop passes the
    /// same opener), a saved remote server with no headers is probed with it, and each launch
    /// gets a server's token through it from the `with_mcp_secrets` keychain. Unset, `SignIn` is
    /// refused with `mcp.sign_in_failed` and a server that asks for a sign-in is left out of
    /// sessions.
    #[must_use]
    pub fn with_tool_sign_in(
        mut self,
        sign_in: clauseo_connectors::ToolSignIn,
        opener: Arc<dyn crate::connectors::ConnectorOpener>,
    ) -> Self {
        self.wiring.tool_sign_in = Some(sign_in);
        self.wiring.tool_opener = Some(opener);
        self
    }

    /// The confirm a `SaveServer` that adds a server, or changes its command, arguments,
    /// variable or header names, URL, or a loader variable's value (`NODE_OPTIONS`, `PATH`,
    /// `DYLD_*`, …), must pass (`McpLaunchConfirm`): declined, the save answers
    /// `mcp.save_declined` with nothing written. A rename, a turn on or off, or other new values
    /// alone ask nothing; an ask too long to show whole is refused before it. Unset, every such
    /// save is declined: no settings-window script adds a program unseen. It is also asked
    /// before each tool's browser sign-in opens its page (`confirm_sign_in`); unset, every
    /// sign-in ends as cancelled with no page opened.
    #[must_use]
    pub fn with_mcp_confirm(mut self, confirm: Arc<dyn McpLaunchConfirm>) -> Self {
        self.wiring.mcp_confirm = Some(confirm);
        self
    }

    /// How a lawyer's MCP server's program is found, at a save (`mcp.command_not_found` when it
    /// is not) and at each launch (the server left out when it is not): `resolve` takes the
    /// command as typed, a bare name or an absolute path, and answers the program's path. It runs
    /// off the actor. Unset, `clauseo_settings::mcp_import::resolve_command` over this process's
    /// environment (tests set their own).
    #[must_use]
    pub fn with_mcp_resolver(mut self, resolve: McpResolver) -> Self {
        self.wiring.mcp_resolve = resolve;
        self
    }

    /// How Settings › Tools finds the servers other apps set up (`McpCommand::Import` and
    /// `McpToolsView::importable`): desktop's is [`McpHereFinder`], the settings crate's
    /// `find_candidates` over this computer. It runs off the actor, at the start, at each app
    /// catch-up, after a removal and at each import. Unset (the default), nothing is
    /// importable and an import adds nothing.
    #[must_use]
    pub fn with_mcp_import(mut self, find: McpFinder) -> Self {
        self.wiring.mcp_find = Some(find);
        self
    }

    /// Sends every skill download, icon fetch and catalogue search to the fake server at
    /// `origin` (`http://127.0.0.1:<port>`): GitHub's archives and pictures at their paths there,
    /// the search at `/api/search`, plain http and no proxy (`skill_source`). For tests, as the
    /// MCP seams above are; unset, GitHub and skills.sh over https.
    #[cfg(feature = "test-support")]
    #[must_use]
    pub fn with_skill_server(mut self, origin: &str) -> Self {
        self.wiring.skill_server = Some(origin.to_owned());
        self
    }

    /// Moves every suggested tool's address to `origin` (a fake's `http://127.0.0.1:<port>`),
    /// its path kept, so `HostCommand::SuggestedTool` adds and signs in to the fake. For tests;
    /// unset, the built-in list's own `https` addresses.
    #[cfg(feature = "test-support")]
    #[must_use]
    pub fn with_suggested_origin(mut self, origin: &str) -> Self {
        self.wiring.suggested_origin = Some(origin.trim_end_matches('/').to_owned());
        self
    }
}
