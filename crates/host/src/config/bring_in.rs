//! The confirm and the file picker seams of bringing a file or folder into a matter
//! (`actor/bring_in.rs`), kept apart from `config.rs`.

use std::path::PathBuf;
use std::sync::Arc;

use super::HostConfig;

/// What the confirm before a bring-in shows (`HostConfig::with_bring_in_confirm`): the matter's
/// name and each item the preview found ready, by its own name. Never a file inside a folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BringInAsk {
    /// The matter's name, as its row has it.
    pub matter: String,
    /// Each item, in the preview's order.
    pub items: Vec<BringInAskItem>,
}

/// One item of a [`BringInAsk`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BringInAskItem {
    /// The source's full path, as the lawyer dropped or wrote it.
    pub from: String,
    /// The name it takes in the matter (the source's own, or "name (2)").
    pub to: String,
    /// Whether it is a folder.
    pub folder: bool,
    /// How many files are copied.
    pub files: u32,
}

/// The native confirm before a bring-in copies anything: `true` when the lawyer allows it. It
/// blocks: the host calls it off the actor, on a thread of its own, after the preview and before
/// the copy. Desktop draws it in Rust, so a script in the page can't press it.
pub trait BringInConfirm: Send + Sync {
    /// Asks about `ask`; `true` copies.
    fn confirm(&self, ask: &BringInAsk) -> bool;
}

/// The native file picker behind `PickBringIn`: the files the lawyer chose, or `None` when they
/// closed it. It blocks: the host calls it off the actor, on a thread of its own, one at a time.
/// Desktop draws it in Rust over the main window, so the page can't choose what it returns.
pub trait BringInPicker: Send + Sync {
    /// Asks for files to bring into the matter named `matter` (its row's name, for the
    /// picker's title); `None` for the Scratch matter, which lawyers know as "Quick questions",
    /// never by its row's name.
    fn pick(&self, matter: Option<&str>) -> Option<Vec<PathBuf>>;
}

#[expect(
    clippy::multiple_inherent_impl,
    reason = "config.rs is at its 600-line limit; the bring-in's seam lives in its own file"
)]
impl HostConfig {
    /// The confirm every `BringIn` must pass (`BringInConfirm`): declined, it answers
    /// `matter.bring_in_declined` with nothing copied. Unset, every bring-in is declined, so
    /// nothing a page or an agent sends copies a file the lawyer never saw.
    #[must_use]
    pub fn with_bring_in_confirm(mut self, confirm: Arc<dyn BringInConfirm>) -> Self {
        self.wiring.bring_in_confirm = Some(confirm);
        self
    }

    /// The file picker `PickBringIn` opens (`BringInPicker`). Its preview's token copies with no
    /// second confirm: the lawyer chose those files in it. Unset, every pick is
    /// `matter.bring_in_declined`.
    #[must_use]
    pub fn with_bring_in_picker(mut self, picker: Arc<dyn BringInPicker>) -> Self {
        self.wiring.bring_in_picker = Some(picker);
        self
    }
}
