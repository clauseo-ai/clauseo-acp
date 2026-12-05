//! Payloads of the matter-level events, logged in a matter's stream, never a thread's.

use serde::{Deserialize, Serialize};

use crate::{
    CheckpointId, CheckpointKind, Error, FileChange, ImportSummary, MatterKind, MatterPath,
    RestoreScope, ThreadId, TurnId, WordEdit,
};

/// A matter was created: the first event of a matter's stream.
///
/// Built through [`MatterCreated::new`], which refuses an import summary on the scratch matter;
/// decoding accepts any combination, so an older or foreign entry still reads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct MatterCreated {
    /// The matter's name.
    name: String,
    /// How it was made.
    kind: MatterKind,
    /// What the import found, for a folder matter.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    import: Option<ImportSummary>,
}

impl MatterCreated {
    /// A matter named `name` made as `kind`, with what its import found. Fails with
    /// [`Error::Format`] when a `Scratch` matter carries an `import`: only a folder matter is
    /// imported.
    pub fn new(
        name: impl Into<String>,
        kind: MatterKind,
        import: Option<ImportSummary>,
    ) -> Result<Self, Error> {
        if kind == MatterKind::Scratch && import.is_some() {
            return Err(Error::Format {
                kind: "MatterCreated",
                rule: "the scratch matter has no import summary",
            });
        }
        Ok(Self {
            name: name.into(),
            kind,
            import,
        })
    }

    /// The matter's name.
    pub fn name(&self) -> &str {
        &self.name
    }

    /// How it was made.
    pub const fn kind(&self) -> MatterKind {
        self.kind
    }

    /// What the import found, for a folder matter.
    pub const fn import(&self) -> Option<ImportSummary> {
        self.import
    }
}

/// A checkpoint was recorded: one entry of the Versions timeline.
///
/// Built through [`CheckpointRecorded::new`], which checks `thread` and `turn` against `kind`;
/// decoding accepts any combination, so an older or foreign entry still reads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct CheckpointRecorded {
    /// The checkpoint.
    checkpoint: CheckpointId,
    /// Why it was taken.
    kind: CheckpointKind,
    /// The thread whose turn or undo took it; `None` for an import, a restore or a revisions
    /// decision, which no thread takes.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    thread: Option<ThreadId>,
    /// The turn it was taken around, or the step an undo reverted.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    turn: Option<TurnId>,
    /// For a `revisions` or `comments` checkpoint, the Word file and what was done to it; `None`
    /// on any other, and on one an older Clauseo recorded.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    word: Option<WordEdit>,
}

impl CheckpointRecorded {
    /// A checkpoint taken for `kind`. Fails with [`Error::Format`] on a combination that means
    /// nothing: an `Import`, `Restore`, `Revisions` or `Comments` checkpoint that names a thread or
    /// a turn; a `BeforeTurn`, `AfterTurn` or `Undo` checkpoint missing either; any checkpoint that
    /// names a turn without its thread. An `OutsideEdits` checkpoint names the thread and step of
    /// the undo it came before, or nothing before a restore or a revisions decision.
    pub fn new(
        checkpoint: CheckpointId,
        kind: CheckpointKind,
        thread: Option<ThreadId>,
        turn: Option<TurnId>,
    ) -> Result<Self, Error> {
        let refused = match kind {
            CheckpointKind::Import
            | CheckpointKind::Restore
            | CheckpointKind::Revisions
            | CheckpointKind::Comments => (thread.is_some() || turn.is_some()).then_some(
                "an import, restore, revisions or comments checkpoint names no thread or turn",
            ),
            CheckpointKind::BeforeTurn | CheckpointKind::AfterTurn | CheckpointKind::Undo => {
                (thread.is_none() || turn.is_none())
                    .then_some("a turn's or an undo's checkpoint names its thread and turn")
            }
            CheckpointKind::OutsideEdits | CheckpointKind::Unknown => (thread.is_none()
                && turn.is_some())
            .then_some("a checkpoint that names a turn names its thread"),
        };
        if let Some(rule) = refused {
            return Err(Error::Format {
                kind: "CheckpointRecorded",
                rule,
            });
        }
        Ok(Self {
            checkpoint,
            kind,
            thread,
            turn,
            word: None,
        })
    }

    /// The same checkpoint naming the Word file it followed and what was done to it. Fails with
    /// [`Error::Format`] on a checkpoint that is neither a `revisions` nor a `comments` one.
    pub fn with_word(mut self, word: WordEdit) -> Result<Self, Error> {
        if !matches!(
            self.kind,
            CheckpointKind::Revisions | CheckpointKind::Comments
        ) {
            return Err(Error::Format {
                kind: "CheckpointRecorded",
                rule: "only a revisions or comments checkpoint names a Word file",
            });
        }
        self.word = Some(word);
        Ok(self)
    }

    /// The checkpoint.
    pub const fn checkpoint(&self) -> CheckpointId {
        self.checkpoint
    }

    /// Why it was taken.
    pub const fn kind(&self) -> CheckpointKind {
        self.kind
    }

    /// The thread whose turn or undo took it.
    pub const fn thread(&self) -> Option<ThreadId> {
        self.thread
    }

    /// The turn it was taken around, or the step an undo reverted.
    pub const fn turn(&self) -> Option<TurnId> {
        self.turn
    }

    /// The Word file a `revisions` or `comments` checkpoint followed, and what was done to it.
    pub const fn word(&self) -> Option<&WordEdit> {
        self.word.as_ref()
    }
}

/// Files changed outside Clauseo between turns (the lawyer, Word, a sync client), captured in
/// `checkpoint`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct OutsideEdits {
    /// The checkpoint that captured them.
    pub checkpoint: CheckpointId,
    /// The files.
    pub files: Vec<FileChange>,
}

/// The lawyer located the matter's folder after it moved ("Locate folder"): the history now
/// follows `folder`, whose `.clauseo/matter.json` names this matter. Logged in the same commit
/// that stores `folder` as the matter's path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct MatterRelocated {
    /// The folder's path as the host stores it (display only; commands never name it).
    pub folder: String,
}

/// An earlier version was restored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct VersionRestored {
    /// The checkpoint restored from.
    pub from: CheckpointId,
    /// The checkpoint the restore wrote.
    pub checkpoint: CheckpointId,
    /// What was put back.
    pub scope: RestoreScope,
    /// The `restore` checkpoint this one took back, if it did. Missing from older logs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undoes: Option<CheckpointId>,
    /// The files it wrote, back as the version had them, for the agent's note; the host keeps
    /// the first few hundred. Missing from older logs, and empty is left out.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub written: Vec<MatterPath>,
    /// The files it removed, which the version did not have, kept as `written` is.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed: Vec<MatterPath>,
    /// The files of `removed` deleted for good, since the trash could not take them (Versions
    /// holds each); the rest went to the trash. Missing from older logs, and empty is left out.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub deleted: Vec<MatterPath>,
    /// How many files it wrote or removed past those two lists; missing when none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub more: Option<u32>,
}
