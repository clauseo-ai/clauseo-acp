//! The payload of an interactive view the agent showed the lawyer, logged in the thread's
//! stream: a page the agent wrote in its work folder, kept as a blob, one version per call.

use serde::{Deserialize, Serialize};

use crate::open_enum::open_unit_enum;
use crate::{BlobRef, CompactString, InteractiveViewId, TurnId};

/// The agent showed the lawyer an interactive view (its `show_view` call): one version of the
/// page named `name` in the thread. The host commits it with the page's HTML as a blob.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct InteractiveViewShown {
    /// This version's id, new for each version.
    pub view: InteractiveViewId,
    /// The turn it was shown in.
    pub turn: TurnId,
    /// The view's identity within the thread: the page's path in the work folder, with `/`
    /// separators, lower-cased. A later version of the same page has the same name.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub name: CompactString,
    /// Which version of `name` this is, from 1.
    pub version: u32,
    /// The title the agent gave it, at most 120 characters.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub title: CompactString,
    /// The page's HTML.
    pub html: BlobRef,
    /// Whether Clauseo checked the page before it was shown.
    pub checked: ViewChecked,
}

open_unit_enum! {
    /// Whether Clauseo checked an interactive view's page before it was shown.
    pub enum ViewChecked {
        /// The check ran and passed, with or without problems it told the agent.
        Checked,
        /// No check ran: no checker, or its window was not available.
        NotChecked,
    }
    test mod view_checked;
}
