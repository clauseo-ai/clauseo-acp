//! The public input and output types: what the host passes in and what it gets back.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_protocol::{
    CheckpointId, CheckpointKind, ContentId, FileChange, ImportSummary, MatterId, MatterPath,
    RestoreRequest, SkippedFile, ThreadId, Timestamp, TurnId,
};

use crate::{Matter, PlaceholderProbe, Removals, Trash};

/// The per-file size cap: 512 MB. A larger file is skipped (`OverSizeCap`), never read.
pub const FILE_CAP_BYTES: u64 = 512_000_000;

/// The folder size above which an import warns: 20 GB. A warning only, never a refusal.
pub const IMPORT_WARN_BYTES: u64 = 20_000_000_000;

/// How many of the largest files a [`ScanReport`] names.
pub const LARGEST_FILES: usize = 10;

/// What a new or imported matter puts in its folder besides `.clauseo/matter.json`. Chosen per
/// create or import; the shadow repository is outside the folder either way. A folder marker,
/// not the glossary's Marker (the thread line that records an undo).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Marker {
    /// Nothing.
    None,
    /// An empty, non-bare git repository in the folder when it has no `.git`: no commits, no
    /// remote, unrelated to the shadow repository. Never a `gitdir:` file. Not built yet:
    /// [`Matter::create`] and [`Matter::import`] refuse it with `command.invalid`.
    EmptyRepository,
}

/// The marker the host uses unless it has a reason not to. `None` until the Codex-without-git
/// verdict says otherwise; that verdict changes this one constant.
pub const DEFAULT_MARKER: Marker = Marker::None;

/// How many versions a matter keeps. Passed at open, so a later policy is a new variant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum Retention {
    /// Every version, for ever: no pruning, squashing, gc or repack.
    KeepAll,
}

/// Size limits. The host passes [`Limits::DEFAULT`] unless a test needs smaller ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// A file larger than this is skipped and never read. Values of 4 GiB and above act as
    /// `u32::MAX` bytes: the stat cache stores sizes in 32 bits, as git's index does.
    pub file_cap_bytes: u64,
    /// An import of more bytes than this warns ([`ImportWarning::OverThreshold`]).
    pub import_warn_bytes: u64,
}

impl Limits {
    /// [`FILE_CAP_BYTES`] and [`IMPORT_WARN_BYTES`].
    pub const DEFAULT: Self = Self {
        file_cap_bytes: FILE_CAP_BYTES,
        import_warn_bytes: IMPORT_WARN_BYTES,
    };

    /// The cap every walk, read and undo applies: [`Limits::file_cap_bytes`], at most
    /// `u32::MAX` bytes. The one place the clamp is written.
    pub fn effective_cap(&self) -> u64 {
        self.file_cap_bytes.min(u64::from(u32::MAX))
    }
}

/// What every matter operation needs from the host.
#[derive(Clone)]
pub struct Settings {
    /// The folder holding one folder per matter (`<root>/<matter id>/history.git`). On Windows
    /// it is under `%LOCALAPPDATA%`, never `Roaming`.
    pub matters_root: PathBuf,
    /// Folders refused together with everything inside them, as the matters root is: the host
    /// passes its data folder (the agents' homes, the store). A folder that is, holds or sits
    /// inside one cannot be a matter. The host's refused list (home, system folders) is not
    /// this: a folder inside one of those can still be a matter.
    pub refused_trees: Vec<PathBuf>,
    /// The size limits.
    pub limits: Limits,
    /// How many versions to keep.
    pub retention: Retention,
    /// Tells cloud-only placeholders apart; [`crate::OsProbe`] outside tests.
    pub probe: Arc<dyn PlaceholderProbe + Send + Sync>,
    /// Where undo's and restore's deletes go first: [`crate::OsTrash`] in the app, a
    /// [`crate::FolderTrash`] in tests, so no test run fills the machine's Trash.
    pub trash: Arc<dyn Trash>,
}

impl std::fmt::Debug for Settings {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Settings")
            .field("matters_root", &self.matters_root)
            .field("refused_trees", &self.refused_trees)
            .field("limits", &self.limits)
            .field("retention", &self.retention)
            .finish_non_exhaustive()
    }
}

/// A matter to create or import. The host mints the ids and passes the time.
#[derive(Debug, Clone)]
pub struct NewMatter {
    /// The matter's id.
    pub id: MatterId,
    /// Its folder, absolute.
    pub folder: PathBuf,
    /// When it was made; written to `matter.json` and used as the root checkpoint's time.
    pub created_at: Timestamp,
    /// What to put in the folder besides `matter.json`.
    pub marker: Marker,
    /// The id of the root `import` checkpoint.
    pub checkpoint: CheckpointId,
}

/// The ids and time of a turn's checkpoint.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TurnMeta {
    /// The id the checkpoint gets if one is created.
    pub checkpoint: CheckpointId,
    /// The thread the turn is in.
    pub thread: ThreadId,
    /// The turn.
    pub turn: TurnId,
    /// The commit time.
    pub at: Timestamp,
}

/// Whether a checkpoint made a commit or reused the last one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckpointOutcome {
    /// A new commit with this id.
    Created(CheckpointId),
    /// The folder equals the last checkpoint; this is its id.
    Reused(CheckpointId),
}

impl CheckpointOutcome {
    /// The checkpoint id, created or reused.
    pub const fn id(self) -> CheckpointId {
        match self {
            Self::Created(id) | Self::Reused(id) => id,
        }
    }
}

/// A checkpoint's commit in the shadow repository: git's commit id as 40 lowercase hex
/// characters, what the host stores beside the checkpoint id.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct CommitId(String);

impl CommitId {
    /// The id of commit `oid`.
    pub(crate) fn of(oid: crate::history::Oid) -> Self {
        Self(oid.to_hex())
    }

    /// The 40 hex characters.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for CommitId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// A checkpoint's result.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checkpoint {
    /// The checkpoint, created or reused.
    pub outcome: CheckpointOutcome,
    /// Its commit: the new one, or for a reused checkpoint the commit it reused.
    pub commit: CommitId,
    /// The files changed against the previous checkpoint, sorted by path; empty when reused.
    pub changes: Vec<FileChange>,
    /// Files not versioned that are new or whose size or modification time changed since the
    /// last checkpoint, sorted by path.
    pub skipped: Vec<SkippedFile>,
    /// The papers an after-turn checkpoint with an `Overlap` left out of `changes` as other
    /// answers' (both paths of a rename), sorted; empty for any other checkpoint.
    pub beside: Vec<MatterPath>,
    /// The changes left out that `beside` names, each with `also_changed_by` naming the answers
    /// it was left out for: the host logs those an answer that ends with no card made as
    /// outside edits.
    pub left_out: Vec<FileChange>,
}

/// The answer's card an undo is limited to ([`UndoRequest::only`]).
#[derive(Debug, Clone, Copy)]
pub struct Card<'a> {
    /// The card's changes: the after-turn checkpoint's, as the turn's `FilesChanged` holds them.
    pub changes: &'a [FileChange],
    /// The papers other answers changed between the same two checkpoints. A change off the card
    /// is left out only when its path (or a rename's old path) is here; any other is part of
    /// the step as without a card, so a change the card cannot explain still needs a decision.
    pub others: &'a BTreeSet<MatterPath>,
}

/// An undo of one step: the changes between two checkpoints, file by file.
///
/// The two checkpoint ids are single-use: retry a failed undo with fresh ones. An undo that
/// failed after its `outside-edits` checkpoint has put that id on the timeline, so a retry
/// with the same id fails with `command.invalid` (`DuplicateCheckpoint`) once the folder
/// differs. An undo that failed partway through its deletions and renames leaves the folder
/// partly undone, recorded by nothing until the next checkpoint, which takes it as it is (for
/// `before_turn`, as outside edits); a retry's `edited_since` lists the files the failed
/// attempt already put back. The decisions stay valid for a retry: the step is the same.
#[derive(Debug, Clone, Copy)]
pub struct UndoRequest<'a> {
    /// The checkpoint before the step.
    pub before: CheckpointId,
    /// The checkpoint after the step. An `undo` checkpoint here undoes that undo.
    pub after: CheckpointId,
    /// The answer's card, when given: the step is then the changes between `before` and
    /// `after` but those [`Card::others`] explains. A change to a path on the card must be the
    /// card's own (same kind, a rename from the same path), else the undo fails with
    /// `command.invalid` (`NotOnCard`) before writing anything. `None`: every change between
    /// the two.
    pub only: Option<Card<'a>>,
    /// One decision for every path the step changed (a renamed file by its new path), and no
    /// other path; otherwise the undo fails with `command.invalid` before writing anything.
    pub decisions: &'a [clauseo_protocol::FileDecision],
    /// The thread the step was in, for the undo checkpoint's trailers.
    pub thread: Option<ThreadId>,
    /// The step's turn, for the undo checkpoint's trailers.
    pub turn: Option<TurnId>,
    /// The id of the `outside-edits` checkpoint, used only if the folder changed since the last
    /// checkpoint.
    pub outside_edits: CheckpointId,
    /// The id of the `undo` checkpoint.
    pub checkpoint: CheckpointId,
    /// The commit time of both.
    pub at: Timestamp,
}

/// What an undo did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Undone {
    /// The checkpoint of unrecorded edits taken before writing, if the folder had changed.
    pub outside_edits: Option<Checkpoint>,
    /// The `undo` checkpoint (reused if the folder came out as the last checkpoint, or if the
    /// files were written and the checkpoint after them failed: the next checkpoint records
    /// them as outside edits).
    pub checkpoint: Checkpoint,
    /// The files put back as they were before the step (written or deleted), sorted.
    pub restored: Vec<MatterPath>,
    /// The files left as they are, sorted: those decided `Keep`, those that are now
    /// cloud-only, over the cap or behind a symlink, and those whose name the folder holds only
    /// spelled otherwise (another case or Unicode normalisation, on APFS or NTFS), where writing
    /// would replace that other file.
    pub kept: Vec<MatterPath>,
    /// The files of `kept` the lawyer chose to undo that were in the folder before the step
    /// but never versioned (cloud-only or over the cap, then changed by the step), with the
    /// reason each had been skipped, sorted: there is no earlier copy to put back, so undo
    /// never deletes or overwrites them.
    pub unversioned: Vec<SkippedFile>,
    /// The undone files that had been edited since the step ("Undo anyway"), sorted. Their
    /// edits are in the `outside_edits` checkpoint or an earlier one.
    pub edited_since: Vec<MatterPath>,
    /// The files the undo deleted that the `undo` checkpoint's walk found there again, sorted
    /// by path bytes: a sync client put them back (`OneDrive` on macOS can, as a cloud-only
    /// placeholder, seconds after a delete). Each is a path of a step in `restored`. The
    /// checkpoint's tree holds one only if it came back downloaded, read as the folder holds it;
    /// never with the blob it had before the undo.
    pub resurrected: Vec<MatterPath>,
    /// The files the undo deleted (the step's added files and the new names of the renames it
    /// reversed), sorted by path bytes: what a sync client might put back later
    /// ([`crate::Matter::still_gone`]).
    pub deleted: Vec<MatterPath>,
    /// How many of `deleted` went to the trash, and how many were deleted for good (the trash
    /// could not take them, and the history holds them).
    pub removals: Removals,
    /// The files of the undo neither written nor deleted because the folder refused the change,
    /// and why, sorted: each as it was, and not in `restored`. The rest of the undo was done and
    /// is in `checkpoint`; the host names these ([`crate::Error::FilesRefused`], of
    /// `restored` and these together).
    pub refused: Vec<(MatterPath, crate::RefusedBecause)>,
}

/// Which files a restore puts back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestoreFiles<'a> {
    /// Every file of the version. Files added since stay.
    All,
    /// These files only: at least one, none named twice; otherwise the restore fails with
    /// `command.invalid` before writing anything.
    Only(&'a [MatterPath]),
}

impl<'a> From<&'a RestoreRequest> for RestoreFiles<'a> {
    /// The files a `RestoreVersion` command's scope names.
    fn from(request: &'a RestoreRequest) -> Self {
        match request {
            RestoreRequest::Matter => Self::All,
            RestoreRequest::Files { paths } => Self::Only(paths),
        }
    }
}

/// A restore of an earlier version: the whole matter or chosen files, from any checkpoint.
///
/// The two checkpoint ids are single-use and must differ, and neither may be on the timeline
/// already (`command.invalid`, `DuplicateCheckpoint`, before anything is written). Retry a
/// failed restore with fresh ids. A restore that failed after its `outside-edits` checkpoint
/// has put that id on the timeline. One that failed partway through its renames leaves the
/// folder partly restored, recorded by nothing until the next checkpoint, which takes it as it
/// is; a retry writes only what still differs from the version, so it finishes the restore. A
/// file written in place that failed part way ([`crate::Error::PartlyWritten`]) stops it the
/// same way; the `outside-edits` checkpoint, or the last one, holds the folder as it was before.
#[derive(Debug, Clone, Copy)]
pub struct Restore<'a> {
    /// The checkpoint to bring back.
    pub from: CheckpointId,
    /// Which files.
    pub files: RestoreFiles<'a>,
    /// The id of the `outside-edits` checkpoint, used only if the folder changed since the last
    /// checkpoint.
    pub outside_edits: CheckpointId,
    /// The id of the `restore` checkpoint.
    pub checkpoint: CheckpointId,
    /// The commit time of both.
    pub at: Timestamp,
    /// The `restore` checkpoint this restore takes back, if it does: the files that restore
    /// added go too, each only while it holds what that restore wrote. `from` is then the
    /// checkpoint just before it, or one with the same files. `UnknownCheckpoint` for one that
    /// is not a restore, or for a `from` with other files.
    pub undoes: Option<CheckpointId>,
}

/// A file a restore may go ahead over only while it holds given bytes: checked on the restore's
/// own walk, the one its plan and its `outside-edits` checkpoint are made from, so a save that
/// lands between a caller's own check and the restore is never taken as the file to replace.
/// The restore's later check that no target changed since that checkpoint covers the rest.
pub struct Unchanged<'a> {
    /// The file.
    pub path: &'a MatterPath,
    /// Whether the bytes the walk found are the ones the restore may replace.
    pub is: &'a dyn Fn(&[u8]) -> bool,
}

/// What a restore of a version would do, file by file: what [`Matter::preview_restore`]
/// returns and [`Matter::restore`] carries out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RestorePlan {
    /// Each file the restore writes, as the change from the folder now to the version
    /// (`Modified`, or `Added` for a file brought back), sorted by path. Empty when the folder
    /// already stands as the version.
    pub writes: Vec<FileChange>,
    /// The files the undone restore added that still hold what it wrote, sorted: deleted.
    /// Empty unless the restore undoes another ([`Restore::undoes`]).
    pub removes: Vec<MatterPath>,
    /// Files in the folder now that the version does not have, sorted: they stay. For
    /// [`RestoreFiles::Only`], only the chosen ones.
    pub added_since: Vec<MatterPath>,
    /// Files that differ from the version but are left as they are, sorted: cloud-only or over
    /// the cap now, larger than the cap in the version, reached through a symlink or a file
    /// where a folder should be, a folder or device name where the file should be, a name the
    /// folder holds only spelled otherwise, or a name the exclusion list now matches.
    pub kept: Vec<MatterPath>,
    /// Files of `writes` that look open in another program now, and any file the walk could
    /// not read because another program holds it (on Windows, open with no sharing or locked;
    /// in `writes` or not), sorted; a restore would fail with `matter.file_locked` and write
    /// nothing. A held file keeps what the last checkpoint knew of it in the other lists.
    pub locked: Vec<MatterPath>,
}

/// What a restore did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Restored {
    /// The checkpoint of unrecorded edits taken before writing, if the folder had changed.
    pub outside_edits: Option<Checkpoint>,
    /// The `restore` checkpoint. `Created` when files were written. `Reused` when nothing
    /// needed writing, or when the files were written and the checkpoint after them failed
    /// (`written` then names them, and the next checkpoint records them as outside edits): no
    /// `restore` checkpoint is reported, and the id is the last checkpoint's
    /// (the `outside-edits` one when `outside_edits` is `Some`). The host then records only
    /// the outside edits, if any (`OutsideEdits` and its `CheckpointRecorded`), and neither a
    /// `CheckpointRecorded` of kind `Restore` nor `VersionRestored`, whose `checkpoint` is
    /// one the restore wrote.
    pub checkpoint: Checkpoint,
    /// The files written, sorted.
    pub written: Vec<MatterPath>,
    /// The files deleted, as [`RestorePlan::removes`] less those in `refused`.
    pub removed: Vec<MatterPath>,
    /// The files of `removed` deleted for good, since the trash could not take them (the
    /// history holds each); the rest went to the trash.
    pub deleted: Vec<MatterPath>,
    /// As [`RestorePlan::added_since`]: left in place.
    pub added_since: Vec<MatterPath>,
    /// As [`RestorePlan::kept`].
    pub kept: Vec<MatterPath>,
    /// The files the restore meant to write or delete that the folder refused, and why, sorted:
    /// each as it was, and not in `written` or `removed`. The rest of the restore was done and is
    /// in `checkpoint`; the host names these ([`crate::Error::FilesRefused`], of `written`,
    /// `removed` and these together, as an undo counts).
    pub refused: Vec<(MatterPath, crate::RefusedBecause)>,
}

/// A replace of one file with content made outside the folder ([`crate::Matter::replace_file`]):
/// a Word file whose tracked changes were accepted or rejected on a private copy.
///
/// The two checkpoint ids are single-use and must differ, and neither may be on the timeline
/// already (`command.invalid`, `DuplicateCheckpoint`, before anything is written). A replace
/// that failed after its `outside-edits` checkpoint has put that id on the timeline; retry
/// with fresh ids.
#[derive(Debug, Clone, Copy)]
pub struct ReplaceFile<'a> {
    /// The file, which must be in the folder now.
    pub path: &'a MatterPath,
    /// A copy, outside the folder, of the bytes `new` was made from: the file's content in the
    /// folder must be exactly these, or nothing is written.
    pub expected: &'a Path,
    /// The new content, outside the folder.
    pub new: &'a Path,
    /// The id of the `outside-edits` checkpoint, used only if the folder changed since the last
    /// checkpoint.
    pub outside_edits: CheckpointId,
    /// The id of the checkpoint taken after the write.
    pub checkpoint: CheckpointId,
    /// That checkpoint's kind: `Revisions` for a decision of tracked changes, `Comments` for a
    /// comment written.
    pub kind: CheckpointKind,
    /// The commit time of both.
    pub at: Timestamp,
}

/// What a replace did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Replaced {
    /// The checkpoint of unrecorded edits taken before writing, if the folder had changed.
    pub outside_edits: Option<Checkpoint>,
    /// A checkpoint holding the file as it was before the write: the `outside-edits` one, or
    /// the last one when the folder had not changed. A restore of it, for the file alone,
    /// undoes the replace.
    pub before: CheckpointId,
    /// The commit of `before`.
    pub before_commit: CommitId,
    /// The `revisions` checkpoint; `Reused` only when the new content equals the old. `None`
    /// when the file was written but what came after failed (a folder sync, or the walk meeting
    /// a file another program holds): the next checkpoint records the change.
    pub checkpoint: Option<Checkpoint>,
}

/// One side of a comparison.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CompareSide {
    /// A checkpoint's tree.
    Checkpoint(CheckpointId),
    /// The folder as it is now, by a checkpoint walk's rules, with nothing stored and no
    /// checkpoint taken.
    Folder,
}

/// One file of a version.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionFile {
    /// The file, relative to the matter folder.
    pub path: MatterPath,
    /// Its content: the git blob id, as `FileChange` carries it.
    pub content: ContentId,
    /// Its size in bytes.
    pub size: u64,
}

/// One checkpoint on the timeline, from its commit's trailers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimelineEntry {
    /// The checkpoint's id.
    pub id: CheckpointId,
    /// Why it was taken; `Unknown` for a kind from a newer Clauseo.
    pub kind: CheckpointKind,
    /// The thread, for a checkpoint taken for a turn or an undo.
    pub thread: Option<ThreadId>,
    /// The turn, likewise.
    pub turn: Option<TurnId>,
}

/// How far a scan or an import has got.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Progress {
    /// Files seen so far.
    pub files: u64,
    /// Bytes seen (scan) or read (import) so far.
    pub bytes: u64,
}

/// One of the largest files of a scanned folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LargeFile {
    /// The file, relative to the folder.
    pub path: MatterPath,
    /// Its size in bytes.
    pub bytes: u64,
}

/// Something worth telling the lawyer before an import; never a refusal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportWarning {
    /// The folder is on a network share (a UNC path), so checkpoints read over the network.
    UncShare,
    /// The files to version add up to more than [`Limits::import_warn_bytes`].
    OverThreshold {
        /// Their total size.
        bytes: u64,
    },
}

/// What importing a folder would take.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScanReport {
    /// Files that would be versioned.
    pub files: u64,
    /// Their total size in bytes.
    pub bytes: u64,
    /// Cloud-only placeholders, which would be skipped and never read.
    pub cloud_only: u64,
    /// Files over the size cap, which would be skipped.
    pub over_cap: u64,
    /// The largest files that are not cloud-only (over-cap ones included), largest first, at
    /// most [`LARGEST_FILES`]; ties sorted by path.
    pub largest: Vec<LargeFile>,
    /// Warnings, in the order of [`ImportWarning`]'s variants.
    pub warnings: Vec<ImportWarning>,
}

/// A scan's result.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Scanned {
    /// It finished.
    Done(ScanReport),
    /// The cancel flag was set.
    Cancelled,
}

/// An import's result.
#[derive(Debug)]
pub enum Imported {
    /// The matter exists, with its root `import` checkpoint.
    Done {
        /// The matter.
        matter: Box<Matter>,
        /// What the root checkpoint versioned.
        summary: ImportSummary,
        /// The same warnings a scan gives.
        warnings: Vec<ImportWarning>,
    },
    /// The cancel flag was set; the git dir and `matter.json` were removed.
    Cancelled,
}
