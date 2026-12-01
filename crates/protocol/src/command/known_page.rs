//! The fixed web pages a window may ask the app to open by name (`HostCommand::OpenKnownPage`):
//! a closed list, so a window that may not open links (the settings window, decision record
//! 0028) can still open these. The page's URL is not here: desktop holds the one copy
//! (`crates/desktop/src/open/known_page.rs`) and opens it as `open_external` opens a link.

use serde::{Deserialize, Serialize};

/// A fixed page the app opens in the default browser. JSON: a plain string, such as
/// `"claude_pricing"`; a name not on the list is refused when the command decodes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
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
}
