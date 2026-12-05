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

use crate::{DocVersion, Error, MatterId, MatterPath};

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
    /// The version `ListRevisions` answered for the file; a file whose bytes differ now is
    /// `word.revisions_stale`, and nothing is written.
    pub version: DocVersion,
    /// The comment, by Word's id (`w:id`): any comment of the thread. One the file does not
    /// hold at `version` is `command.invalid`.
    pub comment: u32,
    /// What to write.
    pub act: CommentAct,
}

impl WriteComment {
    /// The shape: a reply's text not blank, within [`MAX_REPLY_CHARS`], with no control
    /// character but a newline. Whether the file holds the comment is the host's check.
    pub(crate) fn check(&self) -> Result<(), Error> {
        const KIND: &str = "WriteComment";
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
