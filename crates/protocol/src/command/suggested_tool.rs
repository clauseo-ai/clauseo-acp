//! The suggested tools' own commands, in one `HostCommand::SuggestedTool` variant:
//! `{"suggested_tool": {"add": {"id": "lex_uk"}}}` (decision record 0063).
//!
//! Each names an entry of the host's built-in list (`McpSuggestion`) by its id and nothing else:
//! no name, no address, no header, no program. So a window that may not change the lawyer's MCP
//! servers (the main window, which shows agent output) can still add one the list holds, on first
//! start. The host takes the entry's name and address from its own list.
//!
//! - `Add`: an `open` or `sign_in` entry is saved as `McpCommand::SaveServer` adds a remote
//!   server, switched on; a `sign_in` entry then signs in as `McpCommand::SignIn` does, and the
//!   command is answered when that ends. A `key` entry is `command.invalid`: its key is typed in
//!   Settings › Tools. An entry already added at its address is `Done`, with nothing changed.
//! - `SignIn` and `CancelSignIn`: the browser sign-in of the lawyer's server at a `sign_in`
//!   entry's address, as `McpCommand::SignIn` and `CancelSignIn` do; another entry is
//!   `command.invalid`, and one not added `mcp.server_unknown`.
//!
//! Refusals besides those: `mcp.name_taken` (another server holds the entry's name),
//! `mcp.save_declined`, `mcp.sign_in_failed`, `mcp.sign_in_unsupported`, and `settings.locked`
//! while the firm decides the list.

use serde::{Deserialize, Serialize};

use crate::McpSuggestionId;

/// What a client asks of a suggested tool. Unknown fields and kinds are refused, as in every
/// command.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum SuggestedToolCommand {
    /// Add the entry as the lawyer's server, switched on; for a `sign_in` entry, then its
    /// browser sign-in, the command answered when that ends.
    Add {
        /// The entry.
        id: McpSuggestionId,
    },
    /// Sign in to the lawyer's server at the entry's address.
    SignIn {
        /// The entry.
        id: McpSuggestionId,
    },
    /// Stop that sign-in while it waits in the browser; `Done` with none waiting.
    CancelSignIn {
        /// The entry.
        id: McpSuggestionId,
    },
}

impl SuggestedToolCommand {
    /// The entry the command names.
    #[must_use]
    pub const fn id(self) -> McpSuggestionId {
        match self {
            Self::Add { id } | Self::SignIn { id } | Self::CancelSignIn { id } => id,
        }
    }
}
