//! One OS thread, `clauseo-matter`, per open matter. It owns the matter's R8 [`Matter`] and runs
//! its synchronous jobs (create, import, open, checkpoints, undo, restore, compare, preview, the
//! open-in-Word check, listing papers) off the actor, which sends each job with a tag and gets
//! each reply back through `post`, tagged the same way.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use std::sync::mpsc;
use std::thread::{self, JoinHandle};

use clauseo_matters::{
    Checkpoint, CommitId, CompareSide, Limits, Matter, MissingReason, NewMatter, OsProbe,
    PaperList, Place, RestorePlan, Retention, Settings, TimelineEntry, TurnMeta, UndoRequest,
    Undone, matter_path_of_resolved,
};
use clauseo_protocol::{
    CheckpointId, FileChange, FolderSupportKind, MatterId, MatterPath, RestoreRequest, ThreadId,
};

use crate::agent::data_fence::{FenceCheck, PathsChecked, check_paths};
use crate::agent::folder_support::CheckSource;
use crate::clock::Clock;
use crate::error::Error;
use crate::log_file::Cause;
use crate::network_paths::resolve::Disk;
use crate::network_paths::{self, NetEnv};
use crate::sent::{Places, SharedPaths, TurnPaths};
use crate::shell_writes;

pub(crate) use jobs::{RecordDone, RestoreDone, RestoreJob, TurnCard, UndoJob};

/// The matter paths a turn's tool calls wrote ([`TurnPaths::written`]), in `folder`: those
/// `acp` placed inside the session folder by text, and each `outside` path that the network-safe
/// walk resolves into `folder` on the disk (a spelling through a symlink, or in another case
/// where the file system ignores case). The rest lie outside the matter, and so does a path the
/// network-safe walk does not vouch for, or one in a matter kept on a share, which is never
/// resolved ([`network_paths::touchable`]; its walked path compared by
/// [`matter_path_of_resolved`]).
pub(crate) fn tool_paths(folder: &Path, paths: &TurnPaths) -> BTreeSet<MatterPath> {
    places_in(folder, paths.written())
}

/// The matter paths of `places`: `inside` as it is, each `outside` place resolved on the disk
/// as [`tool_paths`] says.
fn places_in(folder: &Path, places: Places) -> BTreeSet<MatterPath> {
    let Places {
        mut inside,
        outside,
    } = places;
    let net = NetEnv::current();
    let disk = Disk::resolved(&net);
    for path in outside {
        // The walked path, compared as it is: the agent's text is never resolved again.
        let Some(walked) = network_paths::touchable(Path::new(&path), folder, &disk) else {
            continue;
        };
        if let Some(found) = matter_path_of_resolved(folder, &walked) {
            inside.insert(found);
        }
    }
    inside
}

/// The files the turn's shell commands write that lie in `folder`, as paths relative to it: by
/// text first ([`shell_writes::in_matter`]), else, for an absolute target, where the
/// network-safe walk leads, compared with the folder as [`tool_paths`] compares an `outside`
/// place. So a spelling through a symlink (macOS's `/var` for `/private/var`, a matter under a
/// linked cloud folder) is the matter's file, a file not made yet resolves through
/// its folder, and a target in a matter kept on a share is never resolved.
fn writes_in(folder: &Path, writes: &BTreeSet<String>) -> BTreeSet<String> {
    let net = NetEnv::current();
    let disk = Disk::resolved(&net);
    writes
        .iter()
        .filter_map(|target| {
            shell_writes::in_matter(folder, target).or_else(|| {
                let walked = network_paths::touchable(Path::new(target), folder, &disk)?;
                matter_path_of_resolved(folder, &walked).map(|path| path.as_str().to_owned())
            })
        })
        .collect()
}

/// The name every matter thread carries.
const THREAD_NAME: &str = "clauseo-matter";

/// R8's settings for the host: matters under `<data folder>/matters`, the data folder refused
/// with everything inside it, the default limits, every checkpoint kept, the OS's cloud-only
/// probe, and the OS's trash for undo's and restore's deletes ([`trash`]).
pub(crate) fn matter_settings(data_dir: &Path) -> Settings {
    Settings {
        matters_root: data_dir.join("matters"),
        refused_trees: vec![data_dir.to_path_buf()],
        limits: Limits::DEFAULT,
        retention: Retention::KeepAll,
        probe: Arc::new(OsProbe),
        trash: trash(data_dir),
    }
}

/// The OS's trash (the Trash on macOS, the Recycle Bin on Windows). In this crate's unit tests,
/// the folder `<data folder>/test-trash`, so no test run fills the machine's Trash; the
/// integration tests set theirs (`HostConfig::with_matter_trash`).
fn trash(data_dir: &Path) -> Arc<dyn clauseo_matters::Trash> {
    #[cfg(test)]
    {
        Arc::new(clauseo_matters::FolderTrash::new(
            data_dir.join("test-trash"),
        ))
    }
    #[cfg(not(test))]
    {
        let _ = data_dir;
        Arc::new(clauseo_matters::OsTrash)
    }
}

/// One job for a matter thread.
#[derive(Debug)]
pub(crate) enum MatterJob {
    /// `Matter::create_seeded`; the worker keeps the matter. `seed` is the files its new
    /// folder takes before its first version: the sample matter's papers (`sample.rs`) for a
    /// `MatterSource::Sample`, else none. Its folder check uses `check`, the actor's source.
    Create {
        new: NewMatter,
        check: CheckSource,
        seed: &'static [(&'static str, &'static [u8])],
    },
    /// `Matter::import` with a no-op progress callback; `cancel` is set by shutdown.
    /// Before it, the place check (`check_place`) and then the registry: a folder that is,
    /// holds or sits inside one of `registry`'s folders is refused (`check_registry`:
    /// `matter.folder_is_matter`, `matter.folder_inside_matter`, `matter.folder_holds_matter`),
    /// and a listed matter's own folder or one being made is answered
    /// without an import (`ImportEnd::Listed`, `ImportEnd::Making`). A marker naming a matter
    /// the registry does not hold is adopted or set aside (`import.rs`). Its folder check uses
    /// `check`, the actor's source.
    Import {
        new: NewMatter,
        refused: Vec<PathBuf>,
        registry: Vec<Claimed>,
        cancel: Arc<AtomicBool>,
        check: CheckSource,
    },
    /// `Matter::open`. When it fails, the worker keeps the id and folder and tries the open
    /// again before the next job that needs the matter. With `relink`, the first open, if it
    /// finds `matter.json` deleted or unreadable, calls `Matter::relink` instead (see [`open`]).
    Open {
        id: MatterId,
        folder: PathBuf,
        relink: Option<Box<Relink>>,
    },
    /// "Locate folder": the registry check, then `Matter::locate` from `folder`. Answered as
    /// [`MatterReply::Located`]. On a refusal the matter is opened again from `current`, its
    /// recorded folder, before the next job that needs it.
    Locate {
        id: MatterId,
        folder: PathBuf,
        current: PathBuf,
        registry: Registry,
    },
    /// The before-turn checkpoint. Its outside edits leave out the papers `running`, the places
    /// the tool calls of the matter's other running turns name when it runs, hold (`beside.rs`);
    /// those left out are in `Checkpoint::left_out`.
    BeforeTurn {
        meta: TurnMeta,
        running: Vec<(ThreadId, SharedPaths)>,
    },
    /// The after-turn checkpoint with the places the turn's tool calls named ([`tool_paths`]
    /// resolves those they wrote), and the turn's before-turn checkpoint when the host knows it
    /// (for a reused id's changes). `overlap` is `Some` for a turn that ran beside others of
    /// its matter: its changes are measured from its own start, without theirs (`beside.rs`).
    AfterTurn {
        meta: TurnMeta,
        tool_paths: TurnPaths,
        before: Option<CheckpointId>,
        overlap: Option<Box<beside::TurnOverlap>>,
    },
    /// The start-up repair of a turn the log left open, answered as [`MatterReply::AfterTurn`]:
    /// the turn's own after-turn checkpoint when R8's timeline has one, else a new one, each
    /// measured from its own before-turn checkpoint without the other open turns' papers, the
    /// later cards' or the later outside edits (see [`repair`]).
    Repair(Box<RepairJob>),
    /// Undo one step.
    Undo(UndoJob),
    /// Restore a version.
    Restore(RestoreJob),
    /// A restore's steps before it writes (`Matter::restore_record`): the folder recorded as
    /// the outside-edits checkpoint, or the last checkpoint it equals; writes no file.
    RestoreRecord(RestoreJob),
    /// Compare a version with another version, or with the folder now (`to` is
    /// [`CompareSide::Folder`]; nothing is stored).
    Compare { from: CheckpointId, to: CompareSide },
    /// What restoring a version would do now; writes nothing.
    Preview {
        from: CheckpointId,
        scope: RestoreRequest,
        undoes: Option<CheckpointId>,
    },
    /// The first of `paths` (as the agent named them: absolute, or relative to `folder`) that
    /// lies in `folder` and that Word or another program holds open, by
    /// `clauseo_matters::held_open_at`, after the data-folder check `fence`
    /// (`agent/data_fence.rs`), when there is one. Needs no open matter.
    HeldOpen {
        folder: PathBuf,
        paths: Vec<PathBuf>,
        fence: Option<Box<FenceCheck>>,
    },
    /// `Matter::papers`: the folder as it is now, its first `limit` files.
    ListPapers { limit: usize },
    /// `Matter::bring_in`: copies a preview's ready items into the folder (`actor/bring_in.rs`).
    BringIn {
        items: Vec<clauseo_matters::Planned>,
        refused: Vec<PathBuf>,
        others: Vec<PathBuf>,
        home: Option<PathBuf>,
    },
    /// `Matter::edited_since`: the files of the step from `before` to `after` whose content
    /// now differs from `after`; writes nothing.
    EditedSince {
        before: CheckpointId,
        after: CheckpointId,
        /// The turn's card, when the log holds it.
        only: Option<TurnCard>,
    },
    /// `Matter::still_gone`: which of `paths`, files an undo deleted, are in the folder again.
    /// Stats only; writes nothing.
    StillGone { paths: Vec<MatterPath> },
    /// `Matter::discard`: undoes the create or import this worker ran, for a matter the host
    /// could not record; the worker holds no matter afterwards. With none held, nothing to do.
    Discard,
    /// A Word blackline's two sides of `path`, copied into the new folder `dir` (`sides.rs`).
    WriteSides(Sides),
    /// Tracked changes in a Word file: list them, or decide some (`revisions.rs`).
    Revisions(Box<crate::revisions::RevisionsJob>),
    /// Old chats written as documents (`chats.rs`).
    ImportChats(Box<crate::chats::ChatsJob>),
}

#[cfg(test)]
impl MatterJob {
    /// The before-turn checkpoint of a turn that runs alone in its matter.
    pub(crate) fn before_turn(meta: TurnMeta) -> Self {
        Self::BeforeTurn {
            meta,
            running: Vec::new(),
        }
    }
}

/// One job's result, one variant per [`MatterJob`] kind.
#[derive(Debug)]
pub(crate) enum MatterReply {
    /// The root checkpoint's commit, and the folder check's answer (`agent/folder_support.rs`),
    /// made on this thread.
    Created(Result<(CommitId, Option<FolderSupportKind>), Error>),
    Imported(Result<ImportEnd, Error>),
    /// The open matter's last checkpoint.
    Opened(Result<Option<CheckpointId>, Error>),
    /// The located matter's last checkpoint.
    Located(Result<Option<CheckpointId>, Error>),
    BeforeTurn(Result<TurnCheckpoint, Error>),
    AfterTurn(Result<TurnCheckpoint, Error>),
    Undone(Result<Box<Undone>, Error>),
    Restored(Result<Box<RestoreDone>, Error>),
    RestoreRecorded(Result<Box<RecordDone>, Error>),
    Compared(Result<Vec<FileChange>, Error>),
    Previewed(Result<Box<RestorePlan>, Error>),
    /// The first path held open, with what shows it.
    HeldOpen(PathsChecked),
    /// The folder's listing, with where the folder lives (`clauseo_matters::place`), asked
    /// here beside the listing: it stats the folder, so never on the actor.
    Papers(Result<(PaperList, Place), Error>),
    EditedSince(Result<Vec<MatterPath>, Error>),
    /// The paths in the folder again.
    StillGone(Result<Vec<MatterPath>, Error>),
    Discarded(Result<(), Error>),
    /// The blackline's folder with both sides in it.
    SidesWritten(Result<BlacklineDir, Error>),
    Revisions(Box<crate::revisions::RevisionsDone>),
    /// A bring-in's copy.
    BroughtIn(Result<(), Error>),
    /// An import of old chats.
    ChatsImported(Result<clauseo_protocol::ChatsImported, Error>),
}

impl MatterReply {
    /// The variant's name, for the log: its fields hold paths and file names.
    pub(crate) const fn name(&self) -> &'static str {
        match self {
            Self::Created(_) => "Created",
            Self::Imported(_) => "Imported",
            Self::Opened(_) => "Opened",
            Self::Located(_) => "Located",
            Self::BeforeTurn(_) => "BeforeTurn",
            Self::AfterTurn(_) => "AfterTurn",
            Self::Undone(_) => "Undone",
            Self::Restored(_) => "Restored",
            Self::RestoreRecorded(_) => "RestoreRecorded",
            Self::Compared(_) => "Compared",
            Self::Previewed(_) => "Previewed",
            Self::HeldOpen(_) => "HeldOpen",
            Self::Papers(_) => "Papers",
            Self::EditedSince(_) => "EditedSince",
            Self::StillGone(_) => "StillGone",
            Self::Discarded(_) => "Discarded",
            Self::SidesWritten(_) => "SidesWritten",
            Self::Revisions(_) => "Revisions",
            Self::BroughtIn(_) => "BroughtIn",
            Self::ChatsImported(_) => "ChatsImported",
        }
    }
}

/// A turn's checkpoint, and for an id R8 reused what the host needs to record it when its log
/// lost that checkpoint (a crash, or a commit that failed, between R8 and the log).
#[derive(Debug)]
pub(crate) struct TurnCheckpoint {
    pub(crate) checkpoint: Checkpoint,
    /// `Some` when the outcome is `Reused`.
    pub(crate) reused: Option<Reused>,
}

/// A reused checkpoint as R8's timeline has it.
#[derive(Debug, Clone)]
pub(crate) struct Reused {
    /// Its kind, thread and turn; `None` if the timeline does not hold the id.
    pub(crate) entry: Option<TimelineEntry>,
    /// For an after-turn checkpoint: the changes from the turn's before-turn checkpoint to it,
    /// empty when they are the same checkpoint or the before id is not known.
    pub(crate) changes: Vec<FileChange>,
    /// The id is the turn's own after-turn checkpoint, which the start-up repair found on the
    /// timeline: `changes` are the turn's even when the matter's log already records the id
    /// (another turn's start reused it), since the commit that would have logged them failed.
    pub(crate) own: bool,
}

/// What the worker holds.
enum Slot {
    /// No matter yet.
    Empty,
    /// The last open failed; tried again before the next job that needs the matter.
    Unopened {
        id: MatterId,
        folder: PathBuf,
        /// Taken by the first open, whatever it finds.
        relink: Option<Box<Relink>>,
    },
    /// The matter.
    Open(Box<Matter>),
}

/// The matter thread, as the actor holds it.
pub(crate) struct MatterWorker<T: Send + 'static> {
    jobs: Option<mpsc::Sender<(MatterJob, T)>>,
    thread: Option<JoinHandle<()>>,
}

impl<T: Send + 'static> MatterWorker<T> {
    /// Starts matter `matter`'s thread, which reads `clock` only to pace a worker that keeps
    /// panicking. Each reply goes to `post` with its job's tag, in job
    /// order; a job that panics is answered too (`crash.rs`).
    pub(crate) fn start(
        (matter, clock): (MatterId, Arc<dyn Clock>),
        settings: Settings,
        post: Box<dyn Fn(T, MatterReply) + Send>,
    ) -> Result<Self, Error> {
        let (jobs, receiver) = mpsc::channel::<(MatterJob, T)>();
        let thread = thread::Builder::new()
            .name(THREAD_NAME.to_owned())
            .spawn(move || crash::run((matter, &*clock), &settings, &receiver, &*post))
            .map_err(|err| Error::Internal(format!("could not start {THREAD_NAME}: {err}")))?;
        Ok(Self {
            jobs: Some(jobs),
            thread: Some(thread),
        })
    }

    /// Queues a job. `Err(Closed)` when the thread is gone.
    pub(crate) fn send(&self, job: MatterJob, tag: T) -> Result<(), Error> {
        let jobs = self.jobs.as_ref().ok_or(Error::Closed)?;
        jobs.send((job, tag)).map_err(|_closed| Error::Closed)
    }

    /// A worker whose thread has ended, as after a panic outside `crash.rs`'s guard (tests).
    #[cfg(test)]
    pub(crate) const fn ended() -> Self {
        Self {
            jobs: None,
            thread: None,
        }
    }

    /// Whether the thread still runs. It ends only when a panic escapes `crash.rs`'s guard;
    /// then the actor starts a new worker (`actor/matters.rs`).
    pub(crate) fn is_alive(&self) -> bool {
        self.thread
            .as_ref()
            .is_some_and(|thread| !thread.is_finished())
    }

    /// Lets the thread finish the jobs already queued, then joins it. Set an import's cancel flag
    /// first so a long import ends early.
    pub(crate) fn stop(mut self) -> Result<(), Error> {
        self.join()
    }

    fn join(&mut self) -> Result<(), Error> {
        drop(self.jobs.take());
        match self.thread.take() {
            Some(thread) => thread.join().map_err(|_panic| Error::Closed),
            None => Ok(()),
        }
    }
}

impl<T: Send + 'static> Drop for MatterWorker<T> {
    fn drop(&mut self) {
        if let Err(err) = self.join() {
            tracing::warn!(error = %Cause(&err), "the matter thread panicked");
        }
    }
}

/// Runs one job against the slot.
#[expect(
    clippy::too_many_lines,
    reason = "one arm per job, each calling out; a split would only scatter the match"
)]
fn handle(settings: &Settings, slot: &mut Slot, job: MatterJob) -> MatterReply {
    match job {
        MatterJob::Create { new, check, seed } => {
            let (root, id, folder) = (new.checkpoint, new.id, new.folder.clone());
            MatterReply::Created(
                Matter::create_seeded(settings.clone(), new, seed)
                    .map_err(Error::from)
                    .and_then(|matter| {
                        let commit = root_commit(&matter, root)?;
                        let folder_check = crate::agent::folder_support::FolderCheck {
                            matter: Some(id),
                            source: check,
                        };
                        let support = folder_check.run(&folder).row_kind();
                        *slot = Slot::Open(Box::new(matter));
                        Ok((commit, support))
                    }),
            )
        }
        MatterJob::Import {
            new,
            refused,
            registry,
            cancel,
            check,
        } => MatterReply::Imported(
            clauseo_matters::check_place(&new.folder, &refused)
                .map_err(Error::Matters)
                .and_then(|()| check_registry(&new.folder, &registry, true))
                .and_then(|held| match held {
                    Held::Free => {
                        import(settings, slot, new, (&refused, &registry), &cancel, check)
                    }
                    Held::Listed(matter) => Ok(ImportEnd::Listed(matter)),
                    Held::Making(command) => Ok(ImportEnd::Making(command)),
                }),
        ),
        MatterJob::Open { id, folder, relink } => {
            *slot = Slot::Unopened { id, folder, relink };
            MatterReply::Opened(open(settings, slot).map(|matter| matter.last_checkpoint()))
        }
        MatterJob::Locate {
            id,
            folder,
            current,
            registry,
        } => MatterReply::Located(locate(settings, slot, id, &folder, current, &registry)),
        MatterJob::BeforeTurn { meta, running } => {
            MatterReply::BeforeTurn(open(settings, slot).and_then(|matter| {
                let mut checkpoint = matter.before_turn(&meta)?;
                checkpoint.left_out =
                    beside::leave_out(matter.folder(), &running, &mut checkpoint.changes);
                turn_checkpoint(matter, checkpoint, None)
            }))
        }
        MatterJob::AfterTurn {
            meta,
            tool_paths,
            before,
            overlap,
        } => MatterReply::AfterTurn(open(settings, slot).and_then(|matter| {
            let commands = writes_in(matter.folder(), &tool_paths.shell_writes());
            let others = overlap
                .as_deref()
                .map(|o| beside::others(matter.folder(), o, &tool_paths));
            let tool_paths = self::tool_paths(matter.folder(), &tool_paths);
            let overlap = others.as_ref().map(beside::Beside::overlap);
            let checkpoint =
                matter.after_turn_named(&meta, &tool_paths, &commands, overlap.as_ref())?;
            // Measured from its own start, a reused id's changes from `before` are not added.
            turn_checkpoint(matter, checkpoint, before.filter(|_| overlap.is_none()))
        })),
        MatterJob::Repair(job) => {
            MatterReply::AfterTurn(open(settings, slot).and_then(|matter| repair(matter, *job)))
        }
        MatterJob::Undo(job) => MatterReply::Undone(open(settings, slot).and_then(|matter| {
            let request = UndoRequest {
                before: job.before,
                after: job.after,
                only: job.only.as_ref().map(TurnCard::card),
                decisions: &job.decisions,
                thread: job.thread,
                turn: job.turn,
                outside_edits: job.outside_edits,
                checkpoint: job.checkpoint,
                at: job.at,
            };
            Ok(Box::new(matter.undo(&request)?))
        })),
        MatterJob::Restore(job) => jobs::restore(open(settings, slot), &job),
        MatterJob::RestoreRecord(job) => jobs::record(open(settings, slot), &job),
        MatterJob::Compare { from, to } => MatterReply::Compared(
            open(settings, slot)
                .and_then(|matter| Ok(matter.compare(CompareSide::Checkpoint(from), to)?)),
        ),
        MatterJob::Preview {
            from,
            scope,
            undoes,
        } => MatterReply::Previewed(open(settings, slot).and_then(|matter| {
            Ok(Box::new(matter.preview_restore(
                from,
                (&scope).into(),
                undoes,
            )?))
        })),
        MatterJob::HeldOpen {
            folder,
            paths,
            fence,
        } => MatterReply::HeldOpen(check_paths(&folder, paths, fence.as_deref())),
        MatterJob::ListPapers { limit } => {
            MatterReply::Papers(open(settings, slot).and_then(|matter| {
                let papers = matter.papers(limit)?;
                Ok((papers, clauseo_matters::place(matter.folder())))
            }))
        }
        MatterJob::EditedSince {
            before,
            after,
            only,
        } => MatterReply::EditedSince(open(settings, slot).and_then(|matter| {
            let only = only.as_ref().map(TurnCard::card);
            Ok(matter.edited_since(before, after, only)?)
        })),
        MatterJob::StillGone { paths } => {
            MatterReply::StillGone(open(settings, slot).map(|matter| matter.still_gone(&paths)))
        }
        MatterJob::Revisions(job) => crate::revisions::reply(open(settings, slot), &job),
        MatterJob::ImportChats(job) => crate::chats::reply(open(settings, slot), &job),
        MatterJob::BringIn {
            items,
            refused,
            others,
            home,
        } => MatterReply::BroughtIn(open(settings, slot).and_then(|matter| {
            let request = clauseo_matters::BringInRequest {
                refused: &refused,
                others: &others,
                home: home.as_deref(),
                items: &items,
            };
            Ok(matter.bring_in(&request)?)
        })),
        MatterJob::Discard => MatterReply::Discarded(match std::mem::replace(slot, Slot::Empty) {
            Slot::Open(matter) => matter.discard().map_err(Error::from),
            Slot::Empty | Slot::Unopened { .. } => Ok(()),
        }),
        MatterJob::WriteSides(sides) => sides.reply(settings, slot),
    }
}

/// The open matter, opening it first when the last open failed.
///
/// The first open after the job that gave a [`Relink`], when it finds `matter.json` deleted or
/// unreadable, calls `Matter::relink` (which writes it again only in the folder the history
/// records), after checking that no other registered matter claims the folder. The first open
/// spends the relink whatever it finds; every later open is answered as it is.
fn open<'s>(settings: &Settings, slot: &'s mut Slot) -> Result<&'s mut Matter, Error> {
    if let Slot::Unopened { id, folder, relink } = slot {
        refuse_too_deep(folder.as_path())?;
        // Spent by this open whatever it finds: a later open may meet a folder another matter
        // has claimed since the registry was taken.
        let relink = relink.take();
        let matter = match Matter::open(settings.clone(), *id, folder) {
            Ok(matter) => matter,
            Err(
                error @ clauseo_matters::Error::FolderMissing {
                    reason: MissingReason::NoMatterJson | MissingReason::Unreadable,
                    ..
                },
            ) => match relink {
                Some(relink) => relink_matter(settings, *id, folder, &relink, error)?,
                None => return Err(error.into()),
            },
            Err(error) => return Err(error.into()),
        };
        *slot = Slot::Open(Box::new(matter));
        // Here alone, on the matter's one writer: a crash's temp files; backups on Windows.
        if let Slot::Open(matter) = slot {
            clauseo_matters::recover_leftovers(matter);
        }
    }
    match slot {
        Slot::Open(matter) => Ok(matter),
        Slot::Empty | Slot::Unopened { .. } => Err(Error::Internal(
            "a matter job came before the matter was created, imported or opened".to_owned(),
        )),
    }
}

mod beside;
mod checkpoints;
mod claims;
mod crash;
mod import;
mod jobs;
mod relocate;
mod sides;
mod too_deep;

pub(crate) use beside::{Ended, Logged, TurnOverlap};
pub(crate) use checkpoints::RepairJob;
use checkpoints::{repair, root_commit, turn_checkpoint};
pub(crate) use claims::{Claim, Claimed, Held, check_registry, is_same_folder};
#[cfg(test)]
pub(crate) use crash::hook;
use import::import;
pub(crate) use import::{ImportEnd, made};
pub(crate) use relocate::{Registry, Relink};
use relocate::{locate, relink_matter};
pub(crate) use sides::{BlacklineDir, NEW, OLD, Sides};
pub(crate) use too_deep::refuse_too_deep;

#[cfg(test)]
mod tests;
