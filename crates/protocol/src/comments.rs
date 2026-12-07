//! A comment thread in a matter's Word file, written from the Word preview: a reply, a resolve
//! or a reopen, which `HostCommand::WriteComment` asks for. Never logged and in no stream. The
//! host writes it with the `stetdoc` program on a private copy, as a decision of tracked changes
//! is written (`HostCommand::DecideRevisions`), and takes a `comments` checkpoint after.
//!
//! - A comment is named by Word's own id (`w:id` in `word/comments.xml`), the id the preview
//!   reads; stetdoc names the same comment `c` and that id.
//! - [`DocVersion`] names the exact bytes the preview's list of changes was read from, so a write
//!   made from an old view of the file is refused (`word.revisions_stale`).

use serde::{Deserialize, Serialize};

use crate::open_enum::open_unit_enum;
use crate::{DocVersion, Error, MatterId, MatterPath};

open_unit_enum! {
    /// What a write from the Word preview did to its file, as the matter's version records it
    /// ([`WordEdit`]).
    pub enum WordDid {
        /// Tracked changes accepted.
        Accepted,
        /// Tracked changes rejected.
        Rejected,
        /// A comment replied to.
        Replied,
        /// A comment thread resolved.
        Resolved,
        /// A resolved comment thread opened again.
        Reopened,
    }
    test mod word_did;
}

/// The Word file a `revisions` or `comments` checkpoint followed, and what was done to it, so the
/// Versions list can say so.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct WordEdit {
    /// The Word file.
    pub path: MatterPath,
    /// What was done.
    pub did: WordDid,
}

impl CommentAct {
    /// What this act does, as a version records it.
    pub const fn did(&self) -> WordDid {
        match self {
            Self::Reply { .. } => WordDid::Replied,
            Self::Resolve => WordDid::Resolved,
            Self::Reopen => WordDid::Reopened,
        }
    }
}

/// Most characters of a reply's text.
pub const MAX_REPLY_CHARS: usize = 4_000;

/// What to write to a comment's thread.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum CommentAct {
    /// A reply at the thread's end, under the lawyer's name. JSON: `{"reply": {"text": ".."}}`.
    Reply {
        /// The reply: 1 to [`MAX_REPLY_CHARS`] characters, not blank; a newline is a paragraph
        /// break; no other control character.
        text: String,
    },
    /// Mark the thread resolved. JSON: `"resolve"`.
    Resolve,
    /// Open a resolved thread again. JSON: `"reopen"`.
    Reopen,
}

/// `HostCommand::WriteComment`: one act on one comment thread of a matter's Word file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct WriteComment {
    /// The matter.
    pub matter: MatterId,
    /// The Word file, which must end in `.docx` (any case): otherwise `word.not_docx`.
    pub path: MatterPath,
    /// The SHA-256 of the exact bytes the comment's id was read from (the preview's drawn
    /// bytes); a file whose bytes differ now is `word.revisions_stale`, and nothing is written.
    pub version: DocVersion,
    /// The comment, by Word's id (`w:id`): any comment of the thread. One the file does not
    /// hold at `version` is `command.invalid`.
    pub comment: u32,
    /// What to write.
    pub act: CommentAct,
    /// The thread as the page showed it: the host writes only where stetdoc lists the same
    /// thread for `comment` in the bytes it writes (`word.not_as_shown` otherwise).
    pub shown: ShownThread,
}

/// A comment thread as the page showed it when the lawyer pressed: its first comment's author,
/// day and words, and the words it is anchored to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ShownThread {
    /// The first comment's author, as shown.
    pub author: String,
    /// The first comment's date as the file writes it (`w:date`); missing where it has none.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub at: Option<String>,
    /// The first comment's words, its paragraphs joined by ` / `, at most
    /// [`crate::MAX_SHOWN_TEXT_CHARS`] characters. Spacing is not compared.
    pub words: String,
    /// The words the thread is anchored to on the page, at most
    /// [`crate::MAX_SHOWN_TEXT_CHARS`] characters.
    pub anchor: String,
}

impl WriteComment {
    /// The shape: a reply's text not blank, within [`MAX_REPLY_CHARS`], with no control
    /// character but a newline. Whether the file holds the comment is the host's check.
    pub(crate) fn check(&self) -> Result<(), Error> {
        const KIND: &str = "WriteComment";
        let shown = &self.shown;
        if let Some(chars) = [&shown.author, &shown.words, &shown.anchor]
            .iter()
            .map(|text| text.chars().count())
            .chain(shown.at.iter().map(|at| at.chars().count()))
            .find(|chars| *chars > crate::MAX_SHOWN_TEXT_CHARS)
        {
            return Err(Error::TooLarge {
                kind: KIND,
                what: crate::Measure::ShownChars,
                size: chars,
                max: crate::MAX_SHOWN_TEXT_CHARS,
            });
        }
        let CommentAct::Reply { text } = &self.act else {
            return Ok(());
        };
        if text.trim().is_empty() {
            return Err(Error::Format {
                kind: KIND,
                rule: "replies with words",
            });
        }
        let chars = text.chars().count();
        if chars > MAX_REPLY_CHARS {
            return Err(Error::TooLarge {
                kind: KIND,
                what: crate::Measure::ReplyChars,
                size: chars,
                max: MAX_REPLY_CHARS,
            });
        }
        if text.chars().any(|c| c.is_control() && c != '\n') {
            return Err(Error::Format {
                kind: KIND,
                rule: "holds no control character but a newline",
            });
        }
        Ok(())
    }
}

/// `HostCommand::UndoWordEdit`: takes back the last decision of tracked changes or comment write
/// on a matter's Word file, as `RestoreVersion` of its `before` for that one file would, but only
/// while the file is still the bytes that write left. A file Word or the agent changed since is
/// refused (`word.revisions_stale`), and nothing is written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct UndoWordEdit {
    /// The matter.
    pub matter: MatterId,
    /// The Word file, which must end in `.docx` (any case): otherwise `word.not_docx`.
    pub path: MatterPath,
    /// The checkpoint the write answered as `before`.
    pub before: crate::CheckpointId,
    /// The version (SHA-256) of the bytes the write left, as the host hashed them before
    /// writing: an Undo is refused unless the file is still those bytes.
    pub left: DocVersion,
}
