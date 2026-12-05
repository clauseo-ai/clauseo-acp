//! A matter: create, import and open, and the operations on an open one. The work is in
//! `checkpoint.rs` and `undo.rs`; this file checks inputs and keeps the folder and history in
//! step.

mod aside;
pub use aside::set_aside_marker;
#[cfg(any(windows, test, feature = "test-support"))]
pub(crate) mod backups;
mod discard;
mod documents;
pub(crate) mod leftovers;
pub use discard::remove_marker_of;
pub(crate) mod json;
pub use json::{check_marker, marker_names, read_marker};
mod restores;

use discard::Fresh;

use std::collections::BTreeSet;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use clauseo_protocol::{
    CheckpointId, CheckpointKind, FileChange, ImportSummary, MatterId, MatterPath, Timestamp,
};

use crate::checkpoint::{Core, Named, Overlap, Spec};
use crate::history::{GixStore, HistoryStore, recorded_worktree};
use crate::stat::EntryState;
use crate::types::{
    Card, Checkpoint, CommitId, CompareSide, Imported, Marker, NewMatter, Progress, ReplaceFile,
    Replaced, RestoreFiles, RestorePlan, Settings, TimelineEntry, TurnMeta, UndoRequest, Undone,
    VersionFile,
};
use crate::{Error, MissingReason, compare, papers, refuse, replace, restore, scan, undo, write};

/// The git dir's name inside `<matters root>/<matter id>/`.
const GIT_DIR: &str = "history.git";

/// An open matter: its folder and its history. Writes take `&mut self`; the host keeps one
/// `Matter` per matter and runs it off its own thread.
#[derive(Debug)]
pub struct Matter {
    id: MatterId,
    folder: PathBuf,
    settings: Settings,
    core: Core,
    /// What this run's create or import made, for [`Matter::discard`]; `None` once opened.
    fresh: Option<Fresh>,
}

impl Matter {
    /// Creates matter `new`: its folder (which must not exist; its parents are made), its
    /// `matter.json`, its git dir and a root `import` checkpoint of the empty folder. Refuses,
    /// before anything is made, a folder that is, holds or sits inside the matters root or a
    /// refused tree, or on Windows a path too deep to start programs in, as import does
    /// ([`refuse::check_protected`]; `matter.folder_in_matters_root` for the data folder).
    pub fn create(settings: Settings, new: NewMatter) -> Result<Self, Error> {
        Self::create_seeded(settings, new, &[])
    }

    /// [`Matter::create`], with `seed`'s files (each a plain file name and its bytes) written
    /// into the new folder before the root checkpoint, so the matter's first version holds
    /// them: the sample matter's papers. A name that isn't one plain file name is refused
    /// before anything is made; a failed write removes the folder as any failed create does.
    pub fn create_seeded(
        settings: Settings,
        new: NewMatter,
        seed: &[(&str, &[u8])],
    ) -> Result<Self, Error> {
        if let Some((name, _)) = seed.iter().find(|(name, _)| !plain_file_name(name)) {
            return Err(Error::history(
                "create",
                format!("{name:?} is not a plain file name"),
            ));
        }
        refuse_marker(new.marker)?;
        refuse::check_protected(&new.folder, &settings)?;
        let home = matter_home(&settings, new.id);
        if exists(&home)? {
            return Err(Error::HistoryExists { git_dir: home });
        }
        if exists(&new.folder)? {
            return Err(Error::FolderExists { folder: new.folder });
        }
        if let Some(parent) = new.folder.parent() {
            write::create_dir_all(parent).map_err(|err| Error::io("create", parent, err))?;
        }
        write::create_dir(&new.folder).map_err(|err| Error::io("create", &new.folder, err))?;
        let folder = new.folder.clone();
        let fresh = Fresh::CREATED;
        let made = seed_files(&folder, seed)
            .and_then(|()| Self::make(settings, new, fresh, None, &mut |_| {}));
        match made {
            Ok(Made::Done(matter, _)) => Ok(*matter),
            Ok(Made::Cancelled) => Err(Error::history("create", "cancelled without a cancel flag")),
            Err(err) => {
                discard::undo_make(&home, &folder, fresh);
                // the folder is this create's own: a seeded one goes with what was written in it
                let removed = if seed.is_empty() {
                    write::remove_dir(&folder)
                } else {
                    write::remove_dir_all(&folder)
                };
                if let Err(cleanup) = removed {
                    tracing::warn!(error = %cleanup, "the new matter folder was left behind");
                }
                Err(err)
            }
        }
    }

    /// Imports the existing folder `new.folder` as a matter: refuses a drive root, a listed
    /// folder (or an ancestor of one), the matters root, a refused tree and a folder whose
    /// `matter.json` names another matter (`Refusal::AlreadyMatter`), writes `matter.json` and
    /// the git dir, and takes the root `import` checkpoint. `progress` gets files and bytes
    /// read; when `cancel` is set the git dir and `matter.json` are removed and the result is
    /// [`Imported::Cancelled`]. A failed import removes them too.
    ///
    /// A `matter.json` already there is not always refused:
    ///
    /// - one naming `new.id` is adopted: kept byte for byte, never rewritten, and left as it was
    ///   when the import fails, is cancelled or is discarded. The host imports a folder whose
    ///   marker names a matter it has no record of under that matter's id, so a synced folder
    ///   keeps its identity across installs;
    /// - one that does not read is set aside ([`set_aside_marker`], stamped `new.created_at`)
    ///   once nothing else refuses the folder, and a new one written. It is not put back when the
    ///   import fails. One that cannot be read at all (permissions) is an [`Error::Io`].
    pub fn import(
        settings: Settings,
        new: NewMatter,
        refused: &[PathBuf],
        progress: &mut dyn FnMut(Progress),
        cancel: &AtomicBool,
    ) -> Result<Imported, Error> {
        refuse_marker(new.marker)?;
        refuse::check_folder(&new.folder, refused)?;
        let existing = refuse::check_new_matter(&new.folder, new.id, &settings)?;
        let home = matter_home(&settings, new.id);
        if exists(&home)? {
            return Err(Error::HistoryExists { git_dir: home });
        }
        if existing == refuse::Existing::Unreadable {
            set_aside_marker(&new.folder, new.created_at)?;
        }
        let folder = new.folder.clone();
        let fresh = Fresh::imported(&folder, existing == refuse::Existing::Same)?;
        match Self::make(settings, new, fresh, Some(cancel), progress) {
            Ok(Made::Done(matter, summary)) => {
                let warnings =
                    scan::warnings(&matter.folder, summary.bytes.get(), &matter.settings.limits);
                Ok(Imported::Done {
                    matter,
                    summary,
                    warnings,
                })
            }
            Ok(Made::Cancelled) => {
                discard::undo_make(&home, &folder, fresh);
                Ok(Imported::Cancelled)
            }
            Err(err) => {
                discard::undo_make(&home, &folder, fresh);
                Err(err)
            }
        }
    }

    /// Writes `matter.json` (unless `fresh` says the one there is adopted) and the git dir, then
    /// the root checkpoint.
    fn make(
        settings: Settings,
        new: NewMatter,
        fresh: Fresh,
        cancel: Option<&AtomicBool>,
        progress: &mut dyn FnMut(Progress),
    ) -> Result<Made, Error> {
        let git_dir = matter_home(&settings, new.id).join(GIT_DIR);
        let history = GixStore::create(&git_dir, &new.folder)?;
        if fresh.marker {
            json::write(&new.folder, new.id, new.created_at)?;
        } else {
            json::hide(&new.folder);
        }
        let mut core = Core::load(history)?;
        let Some(walked) = core.scan_folder(&new.folder, &settings, cancel, progress)? else {
            return Ok(Made::Cancelled);
        };
        let spec = Spec {
            entry: TimelineEntry {
                id: new.checkpoint,
                kind: CheckpointKind::Import,
                thread: None,
                turn: None,
            },
            at: new.created_at,
            tool_paths: None,
        };
        let root = core.commit(walked, &spec)?;
        let summary = summary(&core, &root);
        let matter = Self {
            id: new.id,
            folder: new.folder,
            settings,
            core,
            fresh: Some(fresh),
        };
        Ok(Made::Done(Box::new(matter), summary))
    }

    /// Opens matter `id` in `folder`: `matter.folder_missing` if the folder is gone, and
    /// `matter.folder_not_a_matter` if its `matter.json` is missing, does not read or names another
    /// matter. Points the history's
    /// work tree (`core.worktree`) at `folder` if it named another, rebuilds the timeline from
    /// the trailers, loads the stat cache (rebuilt if it does not match) and, on Windows, hides
    /// `.clauseo` again if it lost the attribute.
    pub fn open(settings: Settings, id: MatterId, folder: &Path) -> Result<Self, Error> {
        json::check(folder, id)?;
        let matter = Self::open_history(settings, id, folder)?;
        json::hide(folder);
        Ok(matter)
    }

    /// "Locate folder": opens matter `id` from `folder`, the folder the lawyer picked after the
    /// matter's folder moved. Writes nothing and changes nothing when it refuses:
    ///
    /// - a folder import would refuse for its place: `matter.folder_refused` for a drive root,
    ///   an entry of `refused` or an ancestor of one, the matters root or a folder nested with
    ///   it, and a refused tree (`Settings::refused_trees`) or a folder nested with it;
    ///   `matter.folder_missing` (`NoFolder`) for a folder that does not exist;
    /// - a folder whose `.clauseo/matter.json` is missing, does not read or names another
    ///   matter: `matter.folder_not_a_matter` (`Error::FolderMissing` with that reason).
    ///
    /// Then it opens the matter as [`Matter::open`] does, which points the history's work tree at
    /// `folder`. The host stores `folder` as the matter's path only after `Ok`, and drops any
    /// older `Matter` of this id first.
    ///
    /// The host refuses, before calling this, a folder that is, contains or sits inside another
    /// registered matter's folder: that needs the registry, which this crate does not have. It
    /// checks all three cases with [`crate::same_or_nested`] against each other matter's folder,
    /// and words the refusal itself. `refused` is for protected folders (home, system folders):
    /// another matter's folder passed there would come back as `Refusal::Listed`, and "sits
    /// inside" would still not be covered.
    pub fn locate(
        settings: Settings,
        id: MatterId,
        folder: &Path,
        refused: &[PathBuf],
    ) -> Result<Self, Error> {
        refuse::check_folder(folder, refused)?;
        refuse::check_outside_root(folder, &settings)?;
        Self::open(settings, id, folder)
    }

    /// Repairs a deleted or damaged `matter.json`: writes `.clauseo/matter.json` for matter `id`
    /// into `folder` again, with `created_at` (the matter's creation time as the host recorded
    /// it), when `matter.json` is missing or does not read and `folder` is the folder the history
    /// records (`core.worktree`, the folder the matter was last opened from, compared as paths
    /// are compared for refused folders). With a `matter.json` naming `id` already there it is
    /// [`Matter::open`].
    ///
    /// Two histories can record the same folder: a folder imported again as a new matter after
    /// its `matter.json` was deleted. With `matter.json` deleted once more, relink succeeds for
    /// either matter, and the folder goes to whichever runs first; nothing is lost, every version
    /// stays in its history. So the host must not relink a folder that another registered matter
    /// claims: the same registry check, with [`crate::same_or_nested`], as for
    /// [`Matter::locate`]. Writes nothing when it refuses:
    ///
    /// - the places [`Matter::locate`] refuses (`refused`, a drive root, the matters root, a
    ///   refused tree);
    /// - a `matter.json` naming another matter: `matter.folder_not_a_matter` (`OtherMatter`),
    ///   never overwritten;
    /// - a folder the history does not record: `matter.folder_not_a_matter` with the reason
    ///   `open` gave (`NoMatterJson` or `Unreadable`); it moved, so locate it instead;
    /// - a history that does not open or has no checkpoint (`matter.checkpoint_failed`): the
    ///   history is opened before `matter.json` is written.
    pub fn relink(
        settings: Settings,
        id: MatterId,
        folder: &Path,
        created_at: Timestamp,
        refused: &[PathBuf],
    ) -> Result<Self, Error> {
        refuse::check_folder(folder, refused)?;
        refuse::check_outside_root(folder, &settings)?;
        let reason = match json::read(folder)? {
            json::Found::NoMarker => MissingReason::NoMatterJson,
            json::Found::Unreadable => MissingReason::Unreadable,
            json::Found::Matter(_) | json::Found::NoFolder => {
                return Self::open(settings, id, folder);
            }
        };
        let git_dir = matter_home(&settings, id).join(GIT_DIR);
        let recorded = recorded_worktree(&git_dir)?;
        if !recorded.is_some_and(|recorded| refuse::same_folder(folder, &recorded)) {
            return Err(Error::FolderMissing {
                folder: folder.to_owned(),
                reason,
            });
        }
        let matter = Self::open_history(settings, id, folder)?;
        json::write(folder, id, created_at)?;
        Ok(matter)
    }

    /// Opens the history of matter `id` against `folder`, whose `matter.json` was checked:
    /// rewrites a wrong `HEAD` and a `core.worktree` naming another folder, loads the timeline
    /// and the stat cache, and refuses a timeline with no checkpoint.
    fn open_history(settings: Settings, id: MatterId, folder: &Path) -> Result<Self, Error> {
        let git_dir = matter_home(&settings, id).join(GIT_DIR);
        let history = GixStore::open(&git_dir, folder)?;
        let core = Core::load(history)?;
        if core.timeline.head().is_none() {
            return Err(Error::history(
                "open",
                "the matter's timeline has no checkpoint",
            ));
        }
        Ok(Self {
            id,
            folder: folder.to_owned(),
            settings,
            core,
            fresh: None,
        })
    }

    /// Undoes this run's create or import, for a host that could not record the matter; see
    /// [`discard::discard`] for what goes and what stays.
    pub fn discard(self) -> Result<(), Error> {
        discard::discard(self)
    }

    /// The matter's id.
    pub const fn id(&self) -> MatterId {
        self.id
    }

    /// The matter's folder.
    pub fn folder(&self) -> &Path {
        &self.folder
    }

    /// Of `paths` (files an undo deleted, [`Undone::deleted`]), the ones the folder holds
    /// again, by their exact names, sorted by path bytes: a sync client put them back. Stats
    /// only, never reads: a cloud-only placeholder counts as back and is never downloaded. A
    /// stat that fails otherwise counts as still gone. Needs no writer.
    pub fn still_gone(&self, paths: &[MatterPath]) -> Vec<MatterPath> {
        undo::back_again(&self.folder, paths)
    }

    /// Every checkpoint, oldest first.
    pub fn timeline(&self) -> &[TimelineEntry] {
        &self.core.timeline.entries
    }

    /// The last checkpoint's id.
    pub fn last_checkpoint(&self) -> Option<CheckpointId> {
        self.core.timeline.head().map(|(id, _, _)| id)
    }

    /// The commit of checkpoint `id`, `None` if the timeline does not hold it. The host reads
    /// the root `import` checkpoint's here after [`Matter::create`] or [`Matter::import`].
    pub fn commit_of(&self, id: CheckpointId) -> Option<CommitId> {
        self.core.timeline.commit(id).map(CommitId::of)
    }

    /// The checkpoint before a turn: created only if the folder differs from the last
    /// checkpoint (then its changes are outside edits, which the host logs), otherwise the last
    /// checkpoint's id is reused.
    pub fn before_turn(&mut self, meta: &TurnMeta) -> Result<Checkpoint, Error> {
        self.turn_checkpoint(meta, CheckpointKind::BeforeTurn, None)
    }

    /// The checkpoint after a turn. `tool_paths` are the paths the turn's agent tool calls
    /// wrote: the places they named for which [`crate::names_a_write`] holds (diff paths, and
    /// the locations of edit, delete and move calls that ended `Completed`, never those of a
    /// read); a changed file
    /// outside them is flagged `may_include_lawyer_edits`. With no change, the `before-turn`
    /// checkpoint is reused.
    pub fn after_turn(
        &mut self,
        meta: &TurnMeta,
        tool_paths: &BTreeSet<MatterPath>,
    ) -> Result<Checkpoint, Error> {
        self.after_turn_named(meta, tool_paths, &BTreeSet::new(), None)
    }

    /// [`Matter::after_turn`], with the files the turn's shell commands wrote (`commands`: their
    /// paths in the matter, `out/Reply.docx` for pandoc's `-o out/Reply.docx`). A file the turn
    /// added that no tool call wrote is the agent's own, and not flagged, only when its path is
    /// among them, the step's first skip record proves it absent then, and it was last modified
    /// by the turn's end: a file the lawyer saved meanwhile is written by no command, and stays
    /// flagged.
    ///
    /// `overlap` is `Some` when other answers in the matter may have run during the turn: the
    /// changes are then those from the turn's own before-turn checkpoint (`since`), each flagged
    /// as it would be against the folder there, and a change to a paper another answer named
    /// (`others`) is left out when no tool call or shell command of this turn wrote it, and
    /// kept with `also_changed_by` naming those threads when one did; one only an unfinished
    /// call of an answer still running names (`busy`) is left out the same way but never named;
    /// a paper only answers that have ended named (`left`) is left out only while it holds what
    /// their card left it with, and one this turn's tool calls named whatever their status
    /// (`own`) or an answer with no card named (`failed`) never is. A paper logged as an
    /// outside edit since `since` (`logged`), still as logged, is always left out.
    /// The papers left out are in `Checkpoint::beside`, their changes in
    /// `Checkpoint::left_out` (see [`crate::left_out`]). The checkpoint itself, created or
    /// reused, is the same either way. `None` measures from the last checkpoint.
    pub fn after_turn_named(
        &mut self,
        meta: &TurnMeta,
        tool_paths: &BTreeSet<MatterPath>,
        commands: &BTreeSet<String>,
        overlap: Option<&Overlap<'_>>,
    ) -> Result<Checkpoint, Error> {
        let named = Named {
            paths: tool_paths,
            commands,
            overlap,
        };
        self.turn_checkpoint(meta, CheckpointKind::AfterTurn, Some(named))
    }

    fn turn_checkpoint(
        &mut self,
        meta: &TurnMeta,
        kind: CheckpointKind,
        tool_paths: Option<Named<'_>>,
    ) -> Result<Checkpoint, Error> {
        json::check(&self.folder, self.id)?;
        let spec = Spec {
            entry: TimelineEntry {
                id: meta.checkpoint,
                kind,
                thread: Some(meta.thread),
                turn: Some(meta.turn),
            },
            at: meta.at,
            tool_paths,
        };
        self.core.take(&self.folder, &self.settings, &spec)
    }

    /// The file changes from checkpoint `from` to checkpoint `to`, read from history alone (the
    /// folder is not scanned), sorted by path. No change is flagged `may_include_lawyer_edits`:
    /// the history does not know which paths a turn's tool calls named. The host uses it to log
    /// the `FilesChanged` of an after-turn checkpoint whose log entry was lost.
    pub fn changes_between(
        &self,
        from: CheckpointId,
        to: CheckpointId,
    ) -> Result<Vec<FileChange>, Error> {
        self.core.changes_between(from, to)
    }

    /// The files the step from `before` to `after` changed whose content now differs from
    /// `after` (edited since), sorted: the list for "Undo anyway" or "Keep current". With
    /// `only`, the step is limited to the answer's card as for [`UndoRequest::only`], and a
    /// change on the card the step does not hold as the card says fails with `NotOnCard`.
    pub fn edited_since(
        &mut self,
        before: CheckpointId,
        after: CheckpointId,
        only: Option<Card<'_>>,
    ) -> Result<Vec<MatterPath>, Error> {
        json::check(&self.folder, self.id)?;
        undo::edited_since(
            &mut self.core,
            &self.folder,
            &self.settings,
            (before, after),
            only,
        )
    }

    /// Undoes the step `request` names, file by file. Checks every decision and every lock
    /// before writing anything; takes an `outside-edits` checkpoint first if the folder changed
    /// since the last checkpoint; then writes every before-step content to a temp file, checks
    /// that no target changed since that checkpoint (`matter.file_locked` if one did), deletes
    /// the files the step created, renames the temp files into place, and takes an `undo`
    /// checkpoint. A step whose target the `outside-edits` walk finds cloud-only or over the cap
    /// (it changed after the first check, or was not downloaded when read) is kept, not written.
    /// A deleted file that a sync client puts back before or during the `undo` checkpoint's walk
    /// is never recorded with its old content: cloud-only it is skipped, downloaded it is read;
    /// either way [`Undone::resurrected`] names it.
    /// Its ids are single-use: see [`UndoRequest`] for retrying a failed undo.
    pub fn undo(&mut self, request: &UndoRequest<'_>) -> Result<Undone, Error> {
        json::check(&self.folder, self.id)?;
        undo::undo(&mut self.core, &self.folder, &self.settings, request)
    }

    /// Replaces the file `request.path` with `request.new`, made outside the folder from the
    /// bytes in `request.expected` (a Word file whose tracked changes were accepted or rejected
    /// on a private copy). Refuses before writing anything when the file is open in another
    /// program (`matter.file_locked`) or its content is not those bytes (`ChangedSince`); takes
    /// an `outside-edits` checkpoint if the folder changed since the last checkpoint; writes the
    /// file through a synced temp file, checking that it did not change since that checkpoint;
    /// and takes a `revisions` checkpoint (no thread, no turn). See [`ReplaceFile`].
    pub fn replace_file(&mut self, request: &ReplaceFile<'_>) -> Result<Replaced, Error> {
        json::check(&self.folder, self.id)?;
        replace::replace(&mut self.core, &self.folder, &self.settings, request)
    }

    /// Copies the ready items of a bring-in's plan ([`crate::plan_bring_in`]) into the folder's
    /// top, each at the path the plan gave it, after checking the marker and every item again
    /// (`bring_in/copy.rs`). Takes no checkpoint: the next one records the copies as the
    /// lawyer's change. [`Error::BringInStale`] when an item no longer holds (nothing is
    /// written), [`Error::BringInFailed`] when the copy fails part way.
    pub fn bring_in(&mut self, request: &crate::BringInRequest<'_>) -> Result<(), Error> {
        json::check(&self.folder, self.id)?;
        let place = crate::BringInPlace {
            settings: &self.settings,
            folder: &self.folder,
            refused: request.refused,
            others: request.others,
            home: request.home,
        };
        crate::bring_in::copy::bring_in(&place, request.items)
    }

    /// The bytes of the file `path` in the folder, read with downloads off: a file a checkpoint
    /// would not read (cloud-only by the settings' probe, or over the size cap) is
    /// [`Error::NotVersioned`] and is never opened. A missing file is an [`Error::Io`] of kind
    /// `NotFound`. Links are followed: the caller checks where `path` leads.
    pub fn read_local(&self, path: &MatterPath) -> Result<Vec<u8>, Error> {
        replace::read_local(&self.folder, &self.settings, path)
    }

    /// What [`Matter::restore`] of `from` (taking back the restore `undoes`) would do now,
    /// from the same plan, with the files a program holds in `locked` instead of failing.
    /// Writes nothing: no object, no stat cache, no checkpoint.
    pub fn preview_restore(
        &self,
        from: CheckpointId,
        files: RestoreFiles<'_>,
        undoes: Option<CheckpointId>,
    ) -> Result<RestorePlan, Error> {
        json::check(&self.folder, self.id)?;
        restore::preview(
            &self.core,
            &self.folder,
            &self.settings,
            from,
            files,
            undoes,
        )
    }

    /// The files that differ from `from` to `to`, sorted by path, unflagged.
    /// [`CompareSide::Folder`] is the folder now, walked as a checkpoint would walk it, hashing
    /// without storing; a file now over the cap is not reported deleted. Two checkpoints need
    /// only the history, so they compare while the folder is missing.
    pub fn compare(&self, from: CompareSide, to: CompareSide) -> Result<Vec<FileChange>, Error> {
        if from == CompareSide::Folder || to == CompareSide::Folder {
            json::check(&self.folder, self.id)?;
        }
        compare::compare(&self.core, &self.folder, &self.settings, from, to)
    }

    /// The first `limit` entries of the folder as it is now, sorted by path bytes: the files
    /// Clauseo versions as [`PaperList::papers`](crate::PaperList::papers) with their size and
    /// modification time, the ones it does not (over the size cap, cloud-only) as
    /// [`PaperList::skipped`](crate::PaperList::skipped) with the reason, the subfolders that
    /// do not read (permission denied, not downloaded) as
    /// [`PaperList::unread`](crate::PaperList::unread), and
    /// [`PaperList::truncated`](crate::PaperList::truncated) when the folder holds more. The
    /// rules are the checkpoint walk's (`walk.rs`): the same exclusions, never a symlink, the
    /// same size cap and cloud-only probe, under the same no-download guard. It only stats: no
    /// file is opened, so an unreadable file is listed as a paper (a checkpoint tries to version
    /// it). What an unread subfolder holds is not listed; a checkpoint keeps those files as they
    /// were, so the folder itself is in `unread`. The walk stops at the first entry past
    /// `limit` and never reads a folder that sorts after it. `matter.folder_missing` when the
    /// folder is gone, `matter.folder_not_a_matter` when its `matter.json` is missing, does not
    /// read or names another matter.
    pub fn papers(&self, limit: usize) -> Result<crate::PaperList, Error> {
        json::check(&self.folder, self.id)?;
        papers::papers(&self.folder, &self.settings, limit)
    }

    /// Every file of checkpoint `checkpoint`'s tree, sorted by path. Needs only the history.
    pub fn files_at(&self, checkpoint: CheckpointId) -> Result<Vec<VersionFile>, Error> {
        compare::files_at(&self.core, checkpoint)
    }

    /// Writes the bytes `path` had at checkpoint `checkpoint` to `out`; returns how many.
    /// `UnknownFile` if the checkpoint has no such file. Needs only the history. The bytes are
    /// checked against the file's id as they stream: on an [`Error::History`] (a corrupt object),
    /// what `out` received is not the file's content and must be dropped.
    pub fn read_file(
        &self,
        checkpoint: CheckpointId,
        path: &MatterPath,
        out: &mut dyn std::io::Write,
    ) -> Result<u64, Error> {
        compare::read_file(&self.core, checkpoint, path, out)
    }
}

/// [`Matter::make`]'s result.
enum Made {
    Done(Box<Matter>, ImportSummary),
    Cancelled,
}

/// Whether `name` is one plain file name: not empty, not `.` or `..`, no separator.
fn plain_file_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\'])
}

/// Writes each of `seed`'s files into the new, empty `folder` (`create_new`: never over one).
fn seed_files(folder: &Path, seed: &[(&str, &[u8])]) -> Result<(), Error> {
    for (name, bytes) in seed {
        let path = folder.join(name);
        let mut file = write::create_new(&path).map_err(|err| Error::io("seed", &path, err))?;
        std::io::Write::write_all(&mut file, bytes).map_err(|err| Error::io("seed", &path, err))?;
        file.sync_all()
            .map_err(|err| Error::io("seed", &path, err))?;
    }
    Ok(())
}

/// What the root checkpoint `root` versioned, from the cache it wrote.
fn summary(core: &Core, root: &Checkpoint) -> ImportSummary {
    let mut summary = ImportSummary::default();
    let mut bytes: u64 = 0;
    for entry in &core.cache.entries {
        match entry.state {
            EntryState::Read(_) => {
                summary.files = summary.files.saturating_add(1);
                bytes = bytes.saturating_add(u64::from(entry.stat.size));
            }
            EntryState::Unread(_) | EntryState::Skipped => {}
        }
    }
    summary.cloud_only = root
        .skipped
        .iter()
        .filter(|file| file.reason == clauseo_protocol::SkippedFileReason::CloudOnly)
        .count()
        .try_into()
        .unwrap_or(u32::MAX);
    summary.bytes = clauseo_protocol::Count::clamped(bytes);
    summary
}

fn refuse_marker(marker: Marker) -> Result<(), Error> {
    match marker {
        Marker::None => Ok(()),
        Marker::EmptyRepository => Err(Error::MarkerNotBuilt),
    }
}

/// Whether matter `id` has a history under the matters root (`<matters root>/<id>`, whatever it
/// holds): an import under that id is refused with [`Error::HistoryExists`]. For the host, which
/// adopts a marker naming a matter it does not list only when this says no.
pub fn history_exists(settings: &Settings, id: MatterId) -> Result<bool, Error> {
    exists(&matter_home(settings, id))
}

/// `<matters root>/<matter id>`.
fn matter_home(settings: &Settings, id: MatterId) -> PathBuf {
    settings.matters_root.join(id.to_string())
}

pub(crate) fn exists(path: &Path) -> Result<bool, Error> {
    match std::fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(Error::io("stat", path, err)),
    }
}
