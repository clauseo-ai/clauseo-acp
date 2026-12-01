//! The fixed web pages a window may ask the app to open by name (`HostCommand::OpenKnownPage`):
//! a closed list, so a window that may not open links (the settings window, decision record
//! 0028) can still open these. The page's URL is not here: desktop holds the one copy
//! (`crates/desktop/src/open/known_page.rs`) and opens it as `open_external` opens a link. A
//! suggested tool's key page is named by the tool's id; its URL comes from the host's built-in
//! list (`clauseo_host::suggested_key_page`).

use serde::{Deserialize, Serialize};

use crate::McpSuggestionId;

/// A fixed page the app opens in the default browser. JSON: a plain string, such as
/// `"claude_pricing"`, or `{"tool_key_page": {"tool": "govinfo_us"}}`; a name or a tool id not
/// on the list is refused when the command decodes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum KnownPage {
    /// `ChatGPT`'s Settings › Data controls, where its model training switch is.
    ChatgptDataControls,
    /// Claude's Settings › Privacy, where its model training switch is.
    ClaudePrivacy,
    /// `ChatGPT`'s plans and prices.
    ChatgptPricing,
    /// Claude's plans and prices.
    ClaudePricing,
    /// Clauseo's own source code, which Settings › About links to: the app is GPL-3.0-or-later.
    SourceCode,
    /// The page where the lawyer gets a suggested tool's key, from the host's built-in list;
    /// desktop refuses a tool that takes no key (`command.invalid`).
    ToolKeyPage {
        /// The suggested tool.
        tool: McpSuggestionId,
    },
}
