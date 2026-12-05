//! Bringing a file or folder from elsewhere on the computer into a matter, in two steps so the
//! lawyer sees what comes in before anything is copied: `HostQuery::PreviewBringIn` (answered
//! [`BringInPreview`]), or `HostQuery::PickBringIn` (the native file picker's, answered
//! [`BringInPicked`]), then `HostCommand::BringIn`. The agent never reaches outside the matter:
//! what the lawyer approves is copied into the matter's folder, the original left where it is,
//! and the next checkpoint records the copy as the lawyer's own change.
//!
//! View types: the app and the host ship together, so every enum here is closed (decision
//! record 0002).

use serde::{Deserialize, Serialize};

use crate::{Count, Error, MatterPath};

/// The most paths one `PreviewBringIn` names.
pub const BRING_IN_SOURCES_MAX: usize = 20;

/// The most bytes of one path a `PreviewBringIn` names, or of a token.
const TEXT_MAX: usize = 4_096;

/// Why one path cannot be brought in. Nothing is copied for it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum BringInRefusal {
    /// Nothing is there: moved, deleted, a drive not mounted, or not a full path.
    NotFound,
    /// It is a symbolic link, which Clauseo never follows.
    Link,
    /// It is hidden, or sits in a hidden folder or the computer's own app data (`~/Library`,
    /// `AppData`): where programs keep settings and sign-ins, never a lawyer's papers.
    Hidden,
    /// It is an instruction file an agent would load (`CLAUDE.md`, `AGENTS.md`).
    Instructions,
    /// It is in this matter's folder already.
    InMatter,
    /// It is, holds or sits in another matter's folder or Clauseo's own data, or holds this
    /// matter's folder.
    Matter,
    /// It is the home folder, a drive's root, a system folder, or holds one of them.
    Protected,
    /// A folder past the limits: more files, or more bytes, than one bring-in copies.
    TooBig,
    /// A folder with nothing in it that Clauseo would copy.
    Empty,
    /// Not a file or a folder (a device, a socket), or it could not be read.
    Unreadable,
}

/// One path of a preview: what it is, and where it would go or why it cannot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BringInItem {
    /// The path, exactly as `PreviewBringIn` named it.
    pub from: String,
    /// Its own name: the last part of the path.
    pub name: String,
    /// Where it would go, or why it cannot.
    pub plan: BringInPlan,
}

/// What bringing one path in would do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum BringInPlan {
    /// It can come in.
    Ready {
        /// Where the copy goes, at the matter folder's top: the path's own name, or the first
        /// free "name (2)", "name (3)" when one is taken.
        to: MatterPath,
        /// Whether it is a folder.
        folder: bool,
        /// How many files are copied.
        files: u32,
        /// How many bytes they hold.
        bytes: Count,
        /// How many entries in a folder are left out as hidden or a program's: hidden ones,
        /// links, devices, instruction files and names a matter never keeps (`~$` lock files,
        /// `.DS_Store`).
        left_out: u32,
        /// How many files in a folder are left out as over the size a matter versions.
        left_out_big: u32,
        /// How many entries in a folder are left out as named as no matter path can be (a
        /// backslash or a control character in it, or a name over 255 bytes).
        left_out_names: u32,
    },
    /// It cannot.
    Refused {
        /// Why.
        why: BringInRefusal,
    },
}

/// `PreviewBringIn`'s answer: the token `BringIn` names it by (it lasts 10 minutes and is used
/// once), when a path can come in, and each path in the order named.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BringInPreview {
    /// The preview's token; `None` (left out of the JSON) when no path can come in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
    /// Each path named, in order.
    pub items: Vec<BringInItem>,
}

/// `PickBringIn`'s answer: what the lawyer did in the native file picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum BringInPicked {
    /// The lawyer closed the picker without choosing a file.
    Cancelled,
    /// More files than one bring-in takes ([`BRING_IN_SOURCES_MAX`]): nothing is previewed.
    TooMany {
        /// How many were picked.
        picked: u32,
    },
    /// The files picked, previewed as `PreviewBringIn` previews named paths. Its token needs no
    /// second confirm: the lawyer chose these files in a dialog the page cannot fill.
    Picked(BringInPreview),
}

/// `PreviewBringIn`'s shape: 1 to [`BRING_IN_SOURCES_MAX`] paths, each 1 to 4,096 bytes. The
/// host checks it as the query arrives (queries have no envelope to validate). Whether each
/// path exists and may come in is the host's to check.
///
/// # Errors
///
/// [`Error::Format`] naming the rule broken.
pub fn check_bring_in_sources(from: &[String]) -> Result<(), Error> {
    let bad = |rule| {
        Err(Error::Format {
            kind: "PreviewBringIn",
            rule,
        })
    };
    if from.is_empty() || from.len() > BRING_IN_SOURCES_MAX {
        return bad("from names 1 to 20 paths");
    }
    if from.iter().any(|p| p.is_empty() || p.len() > TEXT_MAX) {
        return bad("each path is 1 to 4096 bytes");
    }
    Ok(())
}

/// `BringIn`'s shape: a token of 1 to 4,096 bytes.
pub(crate) fn check_bring_in(token: &str) -> Result<(), Error> {
    if token.is_empty() || token.len() > TEXT_MAX {
        return Err(Error::Format {
            kind: "BringIn",
            rule: "the token is 1 to 4096 bytes",
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests;
