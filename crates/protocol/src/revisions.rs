//! Tracked changes in a matter's Word file: the list `HostQuery::ListRevisions` answers and
//! the accept or reject `HostCommand::DecideRevisions` asks for. Never logged and in no stream:
//! a query, its answer and a command carry these types. The host reads and edits the file with
//! the `stetdoc` program; the decision writes the file and takes a `revisions` checkpoint.
//!
//! - [`DocVersion`] names the exact bytes a list was read from, so a decision made from an old
//!   list is refused (`word.revisions_stale`) instead of acting on changes that moved.
//! - A revision's `ids` are Word's own change ids (`w:id`), as stetdoc reports them; one
//!   revision can carry several (a replacement is a deletion and an insertion).

use std::collections::BTreeSet;
use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use crate::ids::hex_value;
use crate::open_enum::open_unit_enum;
use crate::{Error, MatterId, MatterPath, Timestamp};

/// Most revisions one `ListRevisions` returns, and most ids one stetdoc edit is given: one reply
/// stays bounded however heavily a document was edited.
pub const MAX_REVISIONS: usize = 500;

/// Most ids one `DecideRevisions` names (one person's changes, the preview filtered to them):
/// the host gives stetdoc at most [`MAX_REVISIONS`] of them per edit, all in one write.
pub const MAX_DECIDE_IDS: usize = 10_000;

/// Most characters of a revision's `text` and `author` in a `ListRevisions` answer; the host
/// cuts longer ones at a character boundary.
pub const MAX_REVISION_TEXT_CHARS: usize = 2_000;

/// The lowercase hex SHA-256 of the exact `.docx` bytes a revision list was read from. JSON: a
/// string of 64 lowercase hex characters, which is all it decodes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "specta", derive(specta::Type), specta(type = String))]
pub struct DocVersion([u8; 32]);

impl DocVersion {
    /// Wraps a SHA-256 digest. Every 32 bytes are a valid version.
    pub const fn from_bytes(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    /// The digest's bytes.
    pub const fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl fmt::Display for DocVersion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.iter().try_for_each(|byte| write!(f, "{byte:02x}"))
    }
}

impl FromStr for DocVersion {
    type Err = Error;

    /// Parses exactly 64 lowercase hex characters.
    fn from_str(text: &str) -> Result<Self, Error> {
        let rule = Error::Format {
            kind: "DocVersion",
            rule: "expected 64 lowercase hex characters",
        };
        let (pairs, rest) = text.as_bytes().as_chunks::<2>();
        if pairs.len() != 32 || !rest.is_empty() {
            return Err(rule);
        }
        let mut bytes = [0u8; 32];
        for (out, &[high, low]) in bytes.iter_mut().zip(pairs) {
            match (hex_value(high), hex_value(low)) {
                (Some(high), Some(low)) => *out = (high << 4) | low,
                _ => return Err(rule),
            }
        }
        Ok(Self(bytes))
    }
}

impl Serialize for DocVersion {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

impl<'de> Deserialize<'de> for DocVersion {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        text.parse().map_err(de::Error::custom)
    }
}

open_unit_enum! {
    /// What a tracked change does.
    pub enum RevisionKind {
        /// Text or a paragraph inserted.
        Insert,
        /// Text or a paragraph deleted.
        Delete,
        /// Text moved from one place to another.
        Move,
        /// Formatting, a style or a property changed; no text changed.
        Format,
    }
    test mod revision_kind;
}

open_unit_enum! {
    /// Where in a Word file a tracked change is, when it is not in the document's main text.
    pub enum RevisionPlace {
        /// A header or a footer: stetdoc reports the two as one place.
        HeaderFooter,
        /// A footnote or an endnote.
        Note,
        /// The text of a comment.
        Comment,
    }
    test mod revision_place;
}

/// Accept or reject.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum RevisionDecision {
    /// Keep the change: an insertion stays as plain text, a deletion is gone.
    Accept,
    /// Undo the change: an insertion is gone, a deletion comes back.
    Reject,
}

/// One tracked change, as `ListRevisions` lists it. A struct, so later fields are additive; it
/// accepts fields it does not know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Revision {
    /// Word's change ids this entry covers, ascending; `DecideRevisions` names them.
    pub ids: Vec<u32>,
    /// What it does.
    pub kind: RevisionKind,
    /// Who made it, as Word recorded it, at most [`MAX_REVISION_TEXT_CHARS`] characters.
    pub author: String,
    /// When, as Word recorded it; missing when the file records no date.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub at: Option<Timestamp>,
    /// The paragraph it is in, as stetdoc names blocks (`p3` is the third paragraph).
    pub block: String,
    /// Where it is when that is not the main text: a header or footer, a note or a comment.
    /// Missing for a change in the main text.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub place: Option<RevisionPlace>,
    /// The text inserted, deleted or moved, at most [`MAX_REVISION_TEXT_CHARS`] characters;
    /// missing for a change with no text (formatting).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub text: Option<String>,
}

/// The tracked changes of one Word file, for `ListRevisions`. A struct, so later fields are
/// additive; it accepts fields it does not know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct RevisionList {
    /// The file.
    pub path: MatterPath,
    /// The bytes the list was read from: `DecideRevisions` sends it back.
    pub version: DocVersion,
    /// The changes in document order (by paragraph, then id). Empty when the file has none.
    pub revisions: Vec<Revision>,
    /// Whether the file holds more than [`MAX_REVISIONS`] changes: `revisions` is then its
    /// first [`MAX_REVISIONS`].
    pub truncated: bool,
    /// How many changes the file holds, `revisions` and any past the cut.
    pub total: u32,
}

/// Most characters of a [`ShownChange`]'s `text` or a `ShownThread`'s words: stetdoc's ledger
/// cuts a change's text at 1,000 characters, so the host compares no more than that, and the
/// page's own spacing may take a few more to say the same words.
pub const MAX_SHOWN_TEXT_CHARS: usize = 1_200;

/// One tracked change as the page (or the tracked-changes list) showed it when the lawyer
/// pressed: the host decides it only where stetdoc lists exactly this for those ids in the bytes
/// it writes, and refuses the whole decision otherwise (`word.not_as_shown`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ShownChange {
    /// The w:ids its shown marks carry, at least one. Together, the entries for one of stetdoc's
    /// changes must name every id of it: a change shown only in part is not decided.
    pub ids: Vec<u32>,
    /// What it does.
    pub kind: RevisionKind,
    /// Who made it, as shown.
    pub author: String,
    /// Where it is; missing for the main text.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub place: Option<RevisionPlace>,
    /// Its own words as shown (not those of a change inside it; a move's landing side; none for
    /// formatting), at most [`MAX_SHOWN_TEXT_CHARS`] characters. Spacing is not compared.
    pub text: String,
}

/// Accept all, as the page asked for it: every change in the file, or one person's. The host
/// works out that set in the bytes it writes and refuses unless it is exactly the changes shown.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct WholeSet {
    /// Only this person's changes; missing for everyone's.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub author: Option<String>,
}

/// `HostCommand::DecideRevisions`: accept or reject tracked changes of one Word file, each named
/// with what the lawyer was shown of it: never "every change in the file". JSON:
/// `{"decide_revisions": {"matter": "…", "path": "a.docx", "version": "…", "shown": [{"ids": [1],
/// "kind": "insert", "author": "A", "text": "New"}], "decision": "accept"}}`; unknown fields are
/// refused.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct DecideRevisions {
    /// The matter.
    pub matter: MatterId,
    /// The Word file, which must end in `.docx` (any case): otherwise `word.not_docx`.
    pub path: MatterPath,
    /// The SHA-256 of the exact bytes the changes were shown from (the preview's drawn bytes, or
    /// the list's); a file whose bytes differ now is `word.revisions_stale`, and nothing is
    /// written.
    pub version: DocVersion,
    /// The changes to decide, as shown: 1 to [`MAX_DECIDE_IDS`] ids in all, none twice.
    pub shown: Vec<ShownChange>,
    /// Set for Accept all: the shown changes must then be the whole set.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub whole: Option<WholeSet>,
    /// Accept or reject them all.
    pub decision: RevisionDecision,
}

impl DecideRevisions {
    /// Every id the decision names, in the order shown.
    pub fn ids(&self) -> Vec<u32> {
        self.shown
            .iter()
            .flat_map(|shown| shown.ids.iter().copied())
            .collect()
    }

    /// The shape: 1 to [`MAX_DECIDE_IDS`] ids, none repeated, each entry naming one at least,
    /// its text within [`MAX_SHOWN_TEXT_CHARS`]. Whether the file is a `.docx` and lists what was
    /// shown is the host's check.
    pub(crate) fn check(&self) -> Result<(), Error> {
        const KIND: &str = "DecideRevisions";
        if self.shown.iter().any(|shown| shown.ids.is_empty()) {
            return Err(Error::Format {
                kind: KIND,
                rule: "names at least one change id for each change shown",
            });
        }
        if let Some(chars) = self
            .shown
            .iter()
            .map(|shown| shown.text.chars().count().max(shown.author.chars().count()))
            .find(|chars| *chars > MAX_SHOWN_TEXT_CHARS)
        {
            return Err(Error::TooLarge {
                kind: KIND,
                what: crate::Measure::ShownChars,
                size: chars,
                max: MAX_SHOWN_TEXT_CHARS,
            });
        }
        let ids = self.ids();
        if ids.is_empty() {
            return Err(Error::Format {
                kind: KIND,
                rule: "names at least one change id",
            });
        }
        if ids.len() > MAX_DECIDE_IDS {
            return Err(Error::TooLarge {
                kind: KIND,
                what: crate::Measure::ChangeIds,
                size: ids.len(),
                max: MAX_DECIDE_IDS,
            });
        }
        let mut seen = BTreeSet::new();
        if !ids.iter().all(|id| seen.insert(*id)) {
            return Err(Error::Format {
                kind: KIND,
                rule: "names each change id once",
            });
        }
        Ok(())
    }
}
