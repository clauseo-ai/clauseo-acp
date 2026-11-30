//! The interactive view entry: one version of a page the agent showed the lawyer in a thread.

use serde::{Deserialize, Serialize};

use crate::{BlobRef, CompactString, InteractiveViewId, Seq, Timestamp, TurnId, ViewChecked};

/// One version of an interactive view, from its `InteractiveViewShown`. Each version is its own
/// entry, shown where the agent showed it; the versions of one page share `name`. Entry id
/// `interactive_view:<view>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct InteractiveViewEntry {
    /// The `seq` of `InteractiveViewShown`.
    pub order: Seq,
    /// This version's id.
    pub view: InteractiveViewId,
    /// The turn it was shown in: a step undone for this turn makes the version undone.
    pub turn: TurnId,
    /// The page's identity within the thread (its path in the work folder, lower-cased).
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub name: CompactString,
    /// Which version of `name` this is, from 1.
    pub version: u32,
    /// The title the agent gave it.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub title: CompactString,
    /// The page's HTML, read through `HostQuery::ReadBlob`.
    pub html: BlobRef,
    /// Whether Clauseo checked the page before it was shown.
    pub checked: ViewChecked,
    /// When it was shown (display only; the `InteractiveViewShown` envelope's `ts`).
    pub shown_at: Timestamp,
}
