//! The crate's one error type and its mapping to protocol error codes.

use std::fmt;
use std::io;
use std::path::PathBuf;

use clauseo_protocol::{CheckpointId, ErrorCode, MatterId, MatterPath};

/// Every failure of a matter operation. [`Error::code`] gives the code a client sees.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// The folder is gone (`matter.folder_missing`), or it is there but its
    /// `.clauseo/matter.json` is missing, unreadable or names another matter
    /// (`matter.folder_not_a_matter`): the "Locate folder" answer either way. [`Error::code`]
    /// tells them apart by `reason`.
    #[error("the matter folder {} is missing: {reason}", folder.display())]
    FolderMissing {
        /// The folder the host passed.
        folder: PathBuf,
        /// Which of the cases it is.
        reason: MissingReason,
    },
    /// The folder may not be a matter (`matter.folder_refused`).
    #[error("{} cannot be a matter: {reason}", folder.display())]
    FolderRefused {
        /// The folder the host passed.
        folder: PathBuf,
        /// Why.
        reason: Refusal,
    },
    /// Files the operation would write are open in another program (`matter.file_locked`),
    /// or, for a restore, a file its walk could not read because another program holds it.
    /// Nothing was written when the check before writing found them. On Windows, a file a
    /// program opened after that check fails the delete or rename of it with this error, naming
    /// it alone; the files deleted or renamed before it stay written (a partial undo or restore,
    /// which a retry finishes).
    #[error("files are open in another program: {}", join(paths))]
    FileLocked {
        /// The locked files, sorted.
        paths: Vec<MatterPath>,
    },
    /// Files a write-back could not change, each with why (`matter.file_refused`); every other
    /// file of the operation was written or deleted (a restore or an undo also took its
    /// checkpoint of them). Each refused file is as it was.
    #[error("{} of {of} files could not be changed", files.len())]
    FilesRefused {
        /// The refused files and why, sorted by path.
        files: Vec<(MatterPath, RefusedBecause)>,
        /// How many files the operation wrote, deleted or meant to: one is an operation on that
        /// file alone.
        of: usize,
    },
    /// A write in place (the rename over a lawyer's file refused, macOS) failed after its first
    /// byte (`matter.file_write_failed`), and the write-back stopped there: the files it changed
    /// before stay changed, and no checkpoint of the operation is taken. The version of the file
    /// confirmed just before was then written back through the same open file: when that
    /// worked (`put_back`) the file is as it was; otherwise it may be torn. Either way the
    /// version before the operation (its outside-edits checkpoint, or the last one) holds it.
    #[error("{path} was partly written, {}: {source}", put_back_text(*put_back))]
    PartlyWritten {
        /// The file.
        path: MatterPath,
        /// The confirmed version was written back whole and synced: the file is as it was.
        put_back: bool,
        /// How many files the operation wrote, deleted or meant to: one is an operation on that
        /// file alone, so nothing else changed.
        of: usize,
        /// The failure of the write.
        #[source]
        source: io::Error,
    },
    /// [`Matter::replace_file`](crate::Matter::replace_file): the file's content in the folder
    /// is not the bytes the new content was made from (missing, behind a link), or it changed
    /// after the walk (`word.revisions_stale`). Nothing was written.
    #[error("{path} changed since it was read")]
    ChangedSince {
        /// The file.
        path: MatterPath,
    },
    /// [`Matter::replace_file`](crate::Matter::replace_file) and
    /// [`Matter::read_local`](crate::Matter::read_local): the file is one a checkpoint does not
    /// read (over the size cap, or cloud-only), so no write of it could be checkpointed and a
    /// retry would meet the same (`word.edit_failed`). Nothing was written.
    #[error("{path} is over the size cap or not on this computer")]
    NotVersioned {
        /// The file.
        path: MatterPath,
    },
    /// The matter has no checkpoint with this id (`command.invalid`).
    #[error("the matter has no checkpoint {id}")]
    UnknownCheckpoint {
        /// The id asked for.
        id: CheckpointId,
    },
    /// A checkpoint would reuse an id already on the timeline (`command.invalid`).
    #[error("checkpoint {id} is already on the timeline")]
    DuplicateCheckpoint {
        /// The id passed.
        id: CheckpointId,
    },
    /// An undo names no decision for a path the step changed (`command.invalid`).
    #[error("the undo has no decision for {path}")]
    MissingDecision {
        /// The path the step changed.
        path: MatterPath,
    },
    /// An undo names a path the step did not change, or names one twice (`command.invalid`).
    #[error("the undo's decision for {path} names no change of the step, or repeats one")]
    UnexpectedDecision {
        /// The path named.
        path: MatterPath,
    },
    /// An undo limited to the answer's card finds the step changed a path on the card otherwise
    /// than the card says: another kind, or a rename from another path (`command.invalid`).
    #[error("the step's change to {path} is not the one on the answer's card")]
    NotOnCard {
        /// The path on the card.
        path: MatterPath,
    },
    /// [`Matter::read_file`](crate::Matter::read_file) names a file the version does not have,
    /// or a restore names one that neither the version nor the folder has (`command.invalid`).
    #[error("{path} is not a file of the version")]
    UnknownFile {
        /// The path named.
        path: MatterPath,
    },
    /// A restore of chosen files names this file more than once (`command.invalid`).
    #[error("the restore names {path} more than once")]
    DuplicateFile {
        /// The path named twice.
        path: MatterPath,
    },
    /// A restore of chosen files names none (`command.invalid`).
    #[error("the restore names no file")]
    NoFilesChosen,
    /// A restore of chosen files names a file whose name the folder now holds as a folder, or
    /// one of whose folders the folder now holds as a file (`matter.file_folder_clash`). Nothing
    /// was written. A whole-matter restore keeps such a file instead (its plan's `kept`).
    #[error("{in_way}, now of the other kind, is in the way of {path}")]
    FileFolderClash {
        /// The chosen file.
        path: MatterPath,
        /// The entry in the way: `path` itself when a folder now has its name, else the folder
        /// of it that is now a file.
        in_way: MatterPath,
    },
    /// [`Matter::create`](crate::Matter::create) was given a folder that already exists
    /// (`command.invalid`); an existing folder is imported instead.
    #[error("{} already exists; import it instead", folder.display())]
    FolderExists {
        /// The folder.
        folder: PathBuf,
    },
    /// The matter's history folder already exists (`command.invalid`): the id is in use.
    #[error("the history folder {} already exists", git_dir.display())]
    HistoryExists {
        /// The matter's folder under the matters root.
        git_dir: PathBuf,
    },
    /// [`Marker::EmptyRepository`](crate::Marker::EmptyRepository) is not built yet
    /// (`command.invalid`).
    #[error("the empty-repository marker is not built yet")]
    MarkerNotBuilt,
    /// A bring-in's preview no longer holds: a source is refused now, or the path its copy
    /// was to take is taken (`matter.bring_in_stale`). Nothing was copied.
    #[error("bring in: {why}")]
    BringInStale {
        /// What changed, for the log.
        why: &'static str,
    },
    /// A bring-in's copy failed part way (`matter.bring_in_failed`): the staged copies are
    /// removed; those moved into place before stay, and `placed` names them.
    #[error("bring in: {op} {}: {source} ({} placed before)", path.display(), placed.len())]
    BringInFailed {
        /// What was being done.
        op: &'static str,
        /// The path it was done to.
        path: PathBuf,
        /// The OS error.
        #[source]
        source: io::Error,
        /// The copies moved into place before the failure, by their paths in the matter, in
        /// the plan's order; empty when none were.
        placed: Vec<MatterPath>,
    },
    /// A file operation failed (`matter.checkpoint_failed`).
    #[error("{op} {}: {source}", path.display())]
    Io {
        /// What was being done: "read", "write", "rename", ...
        op: &'static str,
        /// The path it was done to.
        path: PathBuf,
        /// The OS error.
        #[source]
        source: io::Error,
    },
    /// The shadow repository failed, or holds something this version cannot read
    /// (`matter.checkpoint_failed`).
    #[error("history: {op}: {source}")]
    History {
        /// What was being done.
        op: &'static str,
        /// The underlying failure.
        #[source]
        source: Box<dyn std::error::Error + Send + Sync>,
    },
}

/// Why [`Error::FolderMissing`]: `NoFolder` is `matter.folder_missing`, the others
/// `matter.folder_not_a_matter`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MissingReason {
    /// The folder does not exist (moved, deleted, or its drive is not mounted).
    NoFolder,
    /// The folder has no `.clauseo/matter.json`.
    NoMatterJson,
    /// `matter.json` does not read as this version's format.
    Unreadable,
    /// `matter.json` names another matter.
    OtherMatter(MatterId),
}

impl fmt::Display for MissingReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoFolder => f.write_str("it does not exist"),
            Self::NoMatterJson => f.write_str("it has no .clauseo/matter.json"),
            Self::Unreadable => f.write_str("its .clauseo/matter.json does not read"),
            Self::OtherMatter(id) => write!(f, "its .clauseo/matter.json names matter {id}"),
        }
    }
}

/// Why a file is in [`Error::FilesRefused`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RefusedBecause {
    /// The file's permissions refuse the change: macOS refused both the rename over it and the
    /// write in place; elsewhere the rename (Windows: the file denies `DELETE` and its folder
    /// denies deleting its files, or it is read-only). Or a delete of it was refused for its
    /// permissions. On Windows each is tried again first, as a brief hold may refuse it too.
    Permissions,
    /// The rename was refused and the file has a second name (a hard link), which a write in
    /// place would change too.
    SecondName,
    /// The rename was refused, and the file could not be confirmed as the version the history
    /// holds before a byte of it was overwritten (the history's copy read back whole, the same
    /// bytes as the file; a regular file, the one its name has now, opened with the new content
    /// at hand), so it was not written in place.
    SavedCopyUnconfirmed,
    /// Another file than the one the write was planned against was at the name as the new one
    /// went in (another program saved it in that instant, `write::swap`): the write backed out,
    /// and the name holds that program's file.
    ChangedWhileWriting,
}

/// Why [`Error::FolderRefused`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refusal {
    /// A drive root: `/`, `/Volumes/<name>`, a Linux mount point, or `X:\`.
    DriveRoot,
    /// It is, holds or sits inside a protected folder: an entry of the refused list (the home
    /// folder, a system folder; it is or holds the entry), or an entry of the refused trees (the
    /// data folder; any of the three). The entry, as the host passed it.
    Listed(PathBuf),
    /// It holds a `.clauseo/matter.json` naming this matter: it already belongs to one.
    AlreadyMatter(MatterId),
    /// It holds a `.clauseo/matter.json` that does not read. Not produced since 2026-11-11: an
    /// import sets such a marker aside and goes on.
    UnreadableMatterJson,
    /// It is, contains or sits inside the matters root.
    MattersRoot,
    /// Its path is too long for Windows to start programs in it (over
    /// [`WINDOWS_FOLDER_LIMIT`](crate::WINDOWS_FOLDER_LIMIT) UTF-16 units). Windows only.
    TooDeep,
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DriveRoot => f.write_str("it is a drive root"),
            Self::Listed(entry) => {
                write!(
                    f,
                    "it is, holds or sits inside the protected folder {}",
                    entry.display()
                )
            }
            Self::AlreadyMatter(id) => write!(f, "it is already matter {id}"),
            Self::UnreadableMatterJson => {
                f.write_str("its .clauseo/matter.json does not read, so it may be a matter")
            }
            Self::MattersRoot => {
                f.write_str("it is, holds or sits inside Clauseo's matters folder")
            }
            Self::TooDeep => {
                f.write_str("its path is too long for Windows to start programs in it")
            }
        }
    }
}

/// [`Error::PartlyWritten`]'s words for `put_back`.
const fn put_back_text(put_back: bool) -> &'static str {
    if put_back {
        "then put back as it was"
    } else {
        "and may be torn"
    }
}

fn join(paths: &[MatterPath]) -> String {
    let names: Vec<&str> = paths.iter().map(MatterPath::as_str).collect();
    names.join(", ")
}

impl Error {
    /// The protocol error code a client sees for this failure.
    pub const fn code(&self) -> ErrorCode {
        match self {
            Self::FolderMissing {
                reason: MissingReason::NoFolder,
                ..
            } => ErrorCode::MatterFolderMissing,
            Self::FolderMissing {
                reason:
                    MissingReason::NoMatterJson
                    | MissingReason::Unreadable
                    | MissingReason::OtherMatter(_),
                ..
            } => ErrorCode::MatterFolderNotAMatter,
            Self::FolderRefused { .. } => ErrorCode::MatterFolderRefused,
            Self::FileLocked { .. } => ErrorCode::MatterFileLocked,
            Self::FilesRefused { .. } => ErrorCode::MatterFileRefused,
            Self::PartlyWritten { .. } => ErrorCode::MatterFileWriteFailed,
            Self::ChangedSince { .. } => ErrorCode::WordRevisionsStale,
            Self::NotVersioned { .. } => ErrorCode::WordEditFailed,
            Self::FileFolderClash { .. } => ErrorCode::MatterFileFolderClash,
            Self::BringInStale { .. } => ErrorCode::MatterBringInStale,
            Self::BringInFailed { .. } => ErrorCode::MatterBringInFailed,
            Self::UnknownCheckpoint { .. }
            | Self::DuplicateCheckpoint { .. }
            | Self::MissingDecision { .. }
            | Self::UnexpectedDecision { .. }
            | Self::NotOnCard { .. }
            | Self::UnknownFile { .. }
            | Self::DuplicateFile { .. }
            | Self::NoFilesChosen
            | Self::FolderExists { .. }
            | Self::HistoryExists { .. }
            | Self::MarkerNotBuilt => ErrorCode::CommandInvalid,
            Self::Io { .. } | Self::History { .. } => ErrorCode::MatterCheckpointFailed,
        }
    }

    /// Whether this is an [`Error::Io`] saying a file or folder is not downloaded
    /// ([`crate::no_download::not_downloaded`]).
    pub(crate) fn is_not_downloaded(&self) -> bool {
        matches!(self, Self::Io { source, .. } if crate::no_download::not_downloaded(source))
    }

    /// An [`Error::Io`].
    pub(crate) fn io(op: &'static str, path: impl Into<PathBuf>, source: io::Error) -> Self {
        Self::Io {
            op,
            path: path.into(),
            source,
        }
    }

    /// An [`Error::History`].
    pub(crate) fn history(
        op: &'static str,
        source: impl Into<Box<dyn std::error::Error + Send + Sync>>,
    ) -> Self {
        Self::History {
            op,
            source: source.into(),
        }
    }
}
