//! The lawyer's own MCP servers as Settings › Tools shows them: [`McpToolsView`] rides
//! `HostEvent::McpToolsChanged` (in every app catch-up), and `HostCommand::Mcp`
//! (`command/mcp.rs`) changes the list.
//!
//! No secret value is ever in a view: an env variable or a header names only whether a value is
//! held ([`McpSecretName::saved`]). The values live in the OS keychain, or, for a value a firm
//! policy or a hand-edited `settings.json` holds in plain text, in that file; the host reads
//! them at a session's launch and nowhere else.
//!
//! The view also names what Claude Desktop, Claude Code and Codex set up that the lawyer can
//! import ([`McpImportable`], each server previewed as an [`McpImportServer`]), and how the
//! last import went ([`McpImportResult`]).

use serde::{Deserialize, Serialize};

use crate::CommandId;
use crate::open_enum::open_unit_enum;

/// Who decides the list of MCP servers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpControl {
    /// The lawyer: the list is theirs to change.
    Lawyer,
    /// The firm's policy sets `mcp.servers` (a security key, or a policy source that cannot be
    /// read): the list is the firm's, shown read-only, and every `HostCommand::Mcp` is refused
    /// with `settings.locked`.
    FirmList,
    /// The firm runs MCP itself through Claude Code's enterprise `managed-mcp.json` on this
    /// computer: no server from the list reaches a session, `servers` is empty, and every
    /// `HostCommand::Mcp` is refused with `settings.locked`.
    FirmManaged,
}

impl McpToolsView {
    /// The lawyer's list with no server.
    pub const EMPTY: Self = Self {
        control: McpControl::Lawyer,
        servers: Vec::new(),
        importable: Vec::new(),
        last_import: None,
        suggested: Vec::new(),
    };
}

impl McpControl {
    /// Every value, in declaration order.
    pub const ALL: [Self; 3] = [Self::Lawyer, Self::FirmList, Self::FirmManaged];
}

/// How a server is reached.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpServerKind {
    /// A program on this computer, started with its arguments, speaking MCP on stdio.
    Local,
    /// A server at an `https` URL (or `http` on this computer only), with headers. Sent to a
    /// session whose agent advertises `mcpCapabilities.http`; left out, logged, for any other.
    Remote,
}

impl McpServerKind {
    /// Every value, in declaration order.
    pub const ALL: [Self; 2] = [Self::Local, Self::Remote];
}

/// The MCP servers Settings › Tools shows.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpToolsView {
    /// Whose list it is.
    pub control: McpControl,
    /// The servers, in name order; empty under [`McpControl::FirmManaged`].
    pub servers: Vec<McpServerView>,
    /// Each app whose servers can be imported now, in [`McpImportSource::ALL`]'s order, with
    /// how many would import: a server that would be skipped (any [`McpSkipReason`]) does not
    /// count, and an app with none is left out. Empty while the firm decides the list. The host
    /// reads the apps' config at its start and at each app catch-up (a window opening), off its
    /// own thread, so the counts can be a little behind the files.
    pub importable: Vec<McpImportable>,
    /// How the last `McpCommand::Import` since the host started went; left out before any.
    /// Its `command` is the import's command id: a window matches it to its own command.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_import: Option<McpImportResult>,
    /// The tools Clauseo suggests, in the host's list order (India, then the UK, then the US);
    /// empty while the firm decides the list.
    #[serde(default)]
    pub suggested: Vec<McpSuggestion>,
}

/// An app whose MCP servers the lawyer can import.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpImportSource {
    /// Claude Desktop's config file.
    ClaudeDesktop,
    /// Claude Code: its user-wide servers and each project's, as one source.
    ClaudeCode,
    /// Codex's `config.toml` (the screen names it `Codex`: the app that holds the settings).
    Codex,
}

impl McpImportSource {
    /// Every value, in declaration order.
    pub const ALL: [Self; 3] = [Self::ClaudeDesktop, Self::ClaudeCode, Self::Codex];
}

/// One app with servers to import, and how many would import.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpImportable {
    /// The app.
    pub source: McpImportSource,
    /// How many of its servers an import would add; never 0.
    pub count: u32,
    /// The import's preview, in name order: each server `count` counts, and each the app sets
    /// up that only its name keeps out (`already_added`). A server skipped for any other
    /// [`McpSkipReason`] is left out. Empty when a host before this field sent the view.
    #[serde(default)]
    pub servers: Vec<McpImportServer>,
}

/// One server in an import's preview. Never a value: a remote server shows its address's
/// origin only, never its path or query, which can hold a token.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpImportServer {
    /// Its name in Clauseo.
    pub name: String,
    /// How it is reached.
    pub kind: McpServerKind,
    /// A local server's program as the import would save it (a bare name or an absolute path);
    /// a remote server's origin: scheme, host, and the port when it is not the scheme's default.
    pub text: String,
    /// Clauseo already has a server of this name, so an import leaves this one out.
    pub already_added: bool,
}

/// What one `McpCommand::Import` did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpImportResult {
    /// The import's command id.
    pub command: CommandId,
    /// The app imported from.
    pub source: McpImportSource,
    /// The servers added, by their name in Clauseo, in name order.
    pub imported: Vec<String>,
    /// The app's servers left out, in name order, each with why; at most
    /// [`MCP_SKIPPED_MAX`].
    pub skipped: Vec<McpSkipped>,
    /// The servers left out past [`MCP_SKIPPED_MAX`], and those the apps' config held past
    /// the per-source or total read cap (counted, never read); 0 when `skipped` names them all.
    #[serde(default)]
    pub others: u32,
}

/// The most servers `McpImportResult::skipped` names; the rest are counted in `others`.
pub const MCP_SKIPPED_MAX: usize = 100;

/// A server an import left out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpSkipped {
    /// Its name in Clauseo.
    pub name: String,
    /// Why it was left out.
    pub reason: McpSkipReason,
    /// The program as the app's config names it, for `command_not_found`; left out otherwise.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub program: Option<String>,
}

open_unit_enum! {
    /// Why an import left a server out. A server with more than one of these gets the first in
    /// declaration order. An older Clauseo reads a reason it does not know as `Unknown`.
    pub enum McpSkipReason {
        /// Clauseo already has a server of this name.
        AlreadyAdded,
        /// A server in a project's `.mcp.json` that Claude Code has not approved.
        NotApproved,
        /// The app reaches it in a way Clauseo does not (such as `sse`), or at a URL Clauseo does
        /// not allow (`http` to another computer).
        UnsupportedTransport,
        /// Its program is not on this computer (`program` names it).
        CommandNotFound,
        /// Its config names a variable that is not set.
        UnresolvedVariable,
        /// Part of its entry could not be read, or Clauseo's rules refuse it (such as one too long
        /// to show whole in the import's confirm).
        Unreadable,
        /// It would import, but did not fit in this import's one confirm after the servers before
        /// it; the next import of the same app adds it.
        TooMany,
    }
    test mod mcp_skip_reason;
}

/// One server, without any secret value.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpServerView {
    /// Its name: 1 to 64 letters, digits, `_` or `-`.
    pub name: String,
    /// How it is reached.
    pub kind: McpServerKind,
    /// A local server's program as the lawyer typed it: a bare name (`npx`) or an absolute path;
    /// left out for a remote one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    /// A local server's arguments; empty for a remote one.
    pub args: Vec<String>,
    /// A remote server's URL; left out for a local one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// A local server's variables, by name in name order; never a value. Empty for a remote one.
    pub env: Vec<McpSecretName>,
    /// A remote server's headers, by name in name order; never a value. Empty for a local one.
    pub headers: Vec<McpSecretName>,
    /// Whether sessions get it (both plans alike).
    pub enabled: bool,
    /// Its browser sign-in, for a remote server.
    #[serde(default)]
    pub sign_in: McpSignIn,
    /// When the sign-in now waiting in the browser started, on the host's clock; left out unless
    /// `sign_in` is `Waiting`. Every window counts its wait from it, so a window opened or
    /// remounted later waits only what is left before it offers to open the sign-in again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sign_in_since: Option<crate::Timestamp>,
}

/// Where a server's browser sign-in (OAuth) stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpSignIn {
    /// It takes no browser sign-in: a local server, or a remote one that answered without one
    /// (or with the lawyer's own headers).
    #[default]
    NotUsed,
    /// It asks for one, and no token is saved, or the saved one can no longer be renewed:
    /// sessions leave it out until the lawyer signs in.
    Needed,
    /// The sign-in page is open in the browser.
    Waiting,
    /// A token is saved.
    SignedIn,
}

/// A variable's or a header's name, and whether a value is held for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpSecretName {
    /// The name, such as `GITHUB_TOKEN` or `Authorization`.
    pub name: String,
    /// Whether a value is held: in the keychain, or in plain text in a firm policy or a
    /// hand-edited `settings.json`. `false` when the settings name a keychain item the host
    /// found missing or unreadable at a launch since it started; the server is then left out of
    /// sessions until the value is set again.
    pub saved: bool,
}

/// A tool Clauseo suggests the lawyer add, from the host's built-in list (Settings › Tools'
/// Suggested, and first start): a web tool at an `https` address, or (Settings only) a program
/// Clauseo installs on this computer at a pinned version ([`McpSuggestionAccess::Program`]).
/// The app words it by `id` (its maker, what it covers); the host gives what saving it needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct McpSuggestion {
    /// Which tool.
    pub id: McpSuggestionId,
    /// The name it is added under: 1 to 64 letters, digits, `_` or `-`.
    pub name: String,
    /// Whose law it covers; `None` for a tool that covers no one country's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<McpSuggestionRegion>,
    /// Its address; left out for a program, which runs on this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// What the lawyer gives to add it.
    pub access: McpSuggestionAccess,
    /// The maker's `https` page where the lawyer gets a key; left out when there is none to get.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key_page: Option<String>,
    /// What it costs.
    pub cost: McpSuggestionCost,
    /// Whether first start offers it too; every suggestion is in Settings › Tools.
    pub first_start: bool,
    /// The lawyer's server that already uses its address (same host and path), or for a
    /// program the server that starts it, by name; left out while none does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub added: Option<String>,
    /// A program's install (`McpCommand::AddSuggestedProgram`); `idle` for a web tool.
    #[serde(default)]
    pub install: McpInstall,
}

/// Where a suggested program's install stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpInstall {
    /// None runs, and the last one did not fail (or none ran since the host started).
    #[default]
    Idle,
    /// It runs: the app shows "Installing…" with Cancel.
    Installing,
    /// The last one did not finish: `code` is `mcp.install_failed` or `mcp.runtime_missing`.
    Failed {
        /// Why.
        code: crate::ErrorCode,
    },
    /// The lawyer's server for it is saved, but a session's launch found no install this build
    /// starts (an app update pinned a new version or another Python, or the folder is gone), so
    /// the tool was left out: the app shows Reinstall, which sends `AddSuggestedProgram` again.
    Missing,
}

/// The tools Clauseo suggests.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpSuggestionId {
    /// `CourtListener`: US case law, dockets (RECAP) and citation checks, from Free Law Project.
    CourtlistenerUs,
    /// Lex: UK legislation, from the UK government's AI incubator (i.AI).
    LexUk,
    /// Vaquill: US federal and state statutes, regulations and case law.
    VaquillUs,
    /// A2AJ: Canadian case law and statutes (York University and Toronto Metropolitan
    /// University).
    A2ajCanada,
    /// `IndiaCos`: Indian company and LLP records (MCA) and GST registrations.
    IndiaCos,
    /// `GovInfo`: US federal publications, from the US Government Publishing Office.
    GovinfoUs,
    /// The Chancery Lane Project: climate-aligned contract clauses.
    ChanceryLane,
    /// `sg-eli-mcp`: Singapore Statutes Online, from `MateMatic` Solutions (a program).
    SgEli,
    /// `my-eli-mcp`: the Laws of Malaysia, from `MateMatic` Solutions (a program).
    MyEli,
    /// `de-eli-mcp`: German federal law (`NeuRIS`), from `MateMatic` Solutions (a program).
    DeEli,
    /// `uk-legal-mcp`: UK case law, legislation and Parliament, from Paul Boucherat (a program).
    UkLegal,
    /// `eur-lex-mcp-server`: EU law from EUR-Lex, from cyanheads (a program).
    EurLex,
    /// `companies-house-mcp`: UK company records from Companies House, from aicayzer (a
    /// program that takes a key).
    CompaniesHouse,
}

impl McpSuggestionId {
    /// Every value, in declaration order.
    pub const ALL: [Self; 13] = [
        Self::CourtlistenerUs,
        Self::LexUk,
        Self::VaquillUs,
        Self::A2ajCanada,
        Self::IndiaCos,
        Self::GovinfoUs,
        Self::ChanceryLane,
        Self::SgEli,
        Self::MyEli,
        Self::DeEli,
        Self::UkLegal,
        Self::EurLex,
        Self::CompaniesHouse,
    ];
}

/// Whose law a suggested tool covers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpSuggestionRegion {
    /// India.
    India,
    /// The United Kingdom.
    UnitedKingdom,
    /// The United States.
    UnitedStates,
    /// Canada.
    Canada,
    /// Singapore.
    Singapore,
    /// Malaysia.
    Malaysia,
    /// Germany.
    Germany,
    /// The European Union's own law.
    EuropeanUnion,
}

/// What the lawyer gives to add a suggested tool.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpSuggestionAccess {
    /// Nothing: Add adds it.
    Open,
    /// A browser sign-in with the lawyer's account at the maker: Add adds it and starts the
    /// sign-in (`McpCommand::SignIn`).
    SignIn,
    /// A key from the maker, saved in the keychain and sent in the header `header`: as
    /// `Bearer <key>` when `bearer`, else as the key alone.
    Key {
        /// The header's name, such as `Authorization` or `x-api-key`.
        header: String,
        /// Whether the value is `Bearer <key>`.
        bearer: bool,
    },
    /// A program Clauseo installs on this computer at a pinned version, then saves as a local
    /// server (`McpCommand::AddSuggestedProgram`); Settings only, never first start.
    Program {
        /// The variable its key goes in, kept in the keychain; left out for a tool that takes
        /// none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        key_env: Option<String>,
    },
}

/// What a suggested tool costs, as its maker says.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum McpSuggestionCost {
    /// Free.
    Free,
    /// Free credits at sign-up, then paid.
    FreeToStart,
}
