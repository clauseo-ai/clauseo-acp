//! Restoring a version: put back the whole matter, or chosen files, as they were at a
//! checkpoint. Everything moves forward: the result is a new `restore` checkpoint, so a restore
//! can be undone. Files added since stay: a restore never deletes, except when it undoes an
//! earlier restore ([`Restore::undoes`]): then the files that restore added go, each only while
//! it still holds what that restore wrote, and a file goes back only while it holds what that
//! restore left there: one changed since, however and whenever, is kept as it is.
//!
//! The order, and what a crash between two steps leaves (nothing is committed or written before
//! step 4):
//!
//! 1. The request is checked: the ids, the chosen files, the version.
//! 2. One walk of the folder against the stat cache stores what it hashes, as any checkpoint
//!    does; nothing names those objects yet. A crash leaves unnamed loose objects that a later
//!    checkpoint finds and syncs.
//! 3. The plan (the version against that walk) and the checks of every target: links, names
//!    spelled otherwise, skipped files, locks. A lock fails the restore here, and so does any
//!    file the walk could not read because another program holds it (on Windows, open with no
//!    sharing): its content now is unknown, so the outside-edits checkpoint cannot record it.
//! 4. The walk is committed as the `outside-edits` checkpoint if the folder changed. A crash in
//!    its publish leaves the ref old or new, by decision record 0007's sync order.
//! 5. `writeback::apply`: stage, check the targets again, and put each file in place only while
//!    its target holds the bytes the walk found (`write::swap`), then sync each folder once.
//!    A crash while staging leaves the folder as it was (with `.clauseo-<n>.tmp` files at
//!    worst, removed by the next write in that folder or by the host's matter worker as it opens
//!    the matter, `recover_leftovers`); while renaming or before the folder syncs, partly
//!    restored, each file old or new (but one written in place, its rename refused, which may be
//!    torn), recorded by nothing until the next checkpoint, which takes it as outside edits. A
//!    retry with fresh ids writes only what still differs.
//! 6. The `restore` checkpoint. A crash before its publish leaves the folder restored and
//!    recorded by the next checkpoint as outside edits; a retry finds nothing to write. A failure
//!    of the checkpoint (its walk, its commit) is no failure of the restore, whose files are
//!    written: it answers with the last checkpoint `Reused`, and the next checkpoint records them.
//!
//! [`record`] runs steps 1 to 4 alone and writes no file, so the host can log the
//! outside-edits checkpoint, durably, before any file is written: a crash in step 5 then never
//! leaves that copy in the history alone, where Versions would not show it. The restore that
//! follows takes fresh ids; its step 4 reuses that checkpoint unless the folder changed since.

use std::collections::BTreeSet;
use std::path::Path;

use clauseo_protocol::{ChangeKind, CheckpointId, CheckpointKind, Count, FileChange, MatterPath};

use crate::checkpoint::{Core, OnHeld, Spec, VersionEntry, Walked};
use crate::diff::content_id;
use crate::history::{HistoryStore, Oid};
use crate::stat::{CacheEntry, EntryState, find_by_path};
use crate::types::{
    Checkpoint, CheckpointOutcome, CommitId, Restore, RestoreFiles, RestorePlan, Restored,
    Settings, TimelineEntry, Unchanged,
};
use crate::writeback::{self, Names, Op, writable};
use crate::{Error, clash, locks, rules};

/// One file the restore writes: the version's blob, the blob there now (`None`: absent), and
/// the version's size.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Write {
    path: MatterPath,
    blob: Oid,
    now: Option<Oid>,
    size: u64,
}

/// A restore's plan, before the lock check.
#[derive(Debug, Default, PartialEq, Eq)]
struct Plan {
    writes: Vec<Write>,
    /// The files the undone restore added, still as it wrote them: deleted.
    removes: Vec<MatterPath>,
    added_since: Vec<MatterPath>,
    kept: Vec<MatterPath>,
}

impl Plan {
    /// The files written, then the files deleted: what the lock check looks at.
    fn targets(&self) -> Vec<MatterPath> {
        self.writes
            .iter()
            .map(|write| write.path.clone())
            .chain(self.removes.iter().cloned())
            .collect()
    }

    /// The writes, then the deletes.
    fn ops(&self) -> Vec<Op> {
        self.writes
            .iter()
            .map(|write| Op::Write(write.path.clone(), write.blob))
            .chain(self.removes.iter().cloned().map(Op::Delete))
            .collect()
    }

    /// The public plan, with `locked`.
    fn public(self, locked: Vec<MatterPath>) -> Result<RestorePlan, Error> {
        let writes = self
            .writes
            .iter()
            .map(|write| {
                let after = Some(content_id(write.blob)?);
                let size = Count::clamped(write.size);
                let change = match write.now {
                    Some(now) => FileChange::new(
                        write.path.clone(),
                        ChangeKind::Modified,
                        Some(content_id(now)?),
                        after,
                        size,
                    ),
                    None => {
                        FileChange::new(write.path.clone(), ChangeKind::Added, None, after, size)
                    }
                };
                change.map_err(|err| Error::history("restore", err))
            })
            .collect::<Result<Vec<_>, Error>>()?;
        Ok(RestorePlan {
            writes,
            removes: self.removes,
            added_since: self.added_since,
            kept: self.kept,
            locked,
        })
    }
}

/// A file the version and the folder disagree on, before the file system checks: the version's
/// blob and what is there now.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Candidate {
    path: MatterPath,
    blob: Oid,
    now: Option<Oid>,
}

/// What the version (`then`) and the folder (`now`, a walk's entries) disagree on, from the
/// lists alone, restricted to `chosen` when given (checked by [`chosen`]). `UnknownFile` for a
/// chosen path neither list has.
#[derive(Debug, Default, PartialEq, Eq)]
struct Draft {
    candidates: Vec<Candidate>,
    added_since: Vec<MatterPath>,
    kept: Vec<MatterPath>,
}

fn draft(
    then: &[VersionEntry],
    now: &[CacheEntry],
    chosen: Option<&BTreeSet<&str>>,
) -> Result<Draft, Error> {
    let in_scope = |path: &MatterPath| chosen.is_none_or(|chosen| chosen.contains(path.as_str()));
    let mut out = Draft::default();
    let mut seen = 0_usize;
    let (mut t_iter, mut n_iter) = (then.iter().peekable(), now.iter().peekable());
    loop {
        let (t, n) = match (t_iter.peek(), n_iter.peek()) {
            (None, None) => break,
            (Some(t), Some(n)) if t.path.as_str() == n.path.as_str() => {
                let pair = (Some(*t), Some(*n));
                t_iter.next();
                n_iter.next();
                pair
            }
            (Some(t), Some(n)) if t.path.as_str().as_bytes() < n.path.as_str().as_bytes() => {
                let pair = (Some(*t), None);
                t_iter.next();
                pair
            }
            (Some(_) | None, Some(n)) => {
                let pair = (None, Some(*n));
                n_iter.next();
                pair
            }
            (Some(t), None) => {
                let pair = (Some(*t), None);
                t_iter.next();
                pair
            }
        };
        let Some(path) = t.map(|t| &t.path).or(n.map(|n| &n.path)) else {
            break;
        };
        if !in_scope(path) {
            continue;
        }
        seen += 1;
        match (t, n.map(|n| n.state)) {
            (Some(t), Some(EntryState::Read(blob))) if blob == t.blob => {}
            (Some(t), Some(EntryState::Read(blob))) => out.candidates.push(Candidate {
                path: t.path.clone(),
                blob: t.blob,
                now: Some(blob),
            }),
            // Cloud-only now: the same content stays; other content is never written over a
            // placeholder.
            (Some(t), Some(EntryState::Unread(blob))) if blob == t.blob => {}
            (Some(_), Some(EntryState::Unread(_) | EntryState::Skipped)) => {
                out.kept.push(path.clone());
            }
            (Some(t), None) => out.candidates.push(Candidate {
                path: t.path.clone(),
                blob: t.blob,
                now: None,
            }),
            (None, Some(EntryState::Read(_) | EntryState::Unread(_))) => {
                out.added_since.push(path.clone());
            }
            // Over the cap or cloud-only and never versioned: listed only when chosen.
            (None, Some(EntryState::Skipped)) => {
                if chosen.is_some() {
                    out.kept.push(path.clone());
                }
            }
            (None, None) => {}
        }
    }
    if let Some(chosen) = chosen
        && seen < chosen.len()
    {
        let known: BTreeSet<&str> = then
            .iter()
            .map(|file| file.path.as_str())
            .chain(now.iter().map(|entry| entry.path.as_str()))
            .filter(|path| chosen.contains(path))
            .collect();
        if let Some(missing) = chosen.iter().find(|path| !known.contains(**path)) {
            let path = MatterPath::new(missing).map_err(|err| Error::history("restore", err))?;
            return Err(Error::UnknownFile { path });
        }
    }
    Ok(out)
}

/// The chosen paths of `files` as a set; `None` for every file. `NoFilesChosen` for an empty
/// list, `DuplicateFile` for a path named twice.
fn chosen(files: RestoreFiles<'_>) -> Result<Option<BTreeSet<&str>>, Error> {
    let RestoreFiles::Only(paths) = files else {
        return Ok(None);
    };
    if paths.is_empty() {
        return Err(Error::NoFilesChosen);
    }
    let mut set = BTreeSet::new();
    for path in paths {
        if !set.insert(path.as_str()) {
            return Err(Error::DuplicateFile { path: path.clone() });
        }
    }
    Ok(Some(set))
}

/// The plan: [`draft`], then each candidate checked against the file system. A candidate is
/// kept, never written, when its name is excluded now, its version is larger than today's cap,
/// [`writable`] refuses it, or the folder holds it only spelled otherwise (writing would
/// replace that other file). A chosen candidate that meets a folder where the file goes, or a
/// file where one of its folders goes, refuses the restore (`FileFolderClash`).
fn plan(
    core: &Core,
    folder: &Path,
    settings: &Settings,
    then: &[VersionEntry],
    now: &[CacheEntry],
    chosen: Option<&BTreeSet<&str>>,
    undone: &Undone,
) -> Result<Plan, Error> {
    let draft = draft(then, now, chosen)?;
    let cap = settings.limits.effective_cap();
    let mut names = Names::default();
    let mut plan = Plan {
        writes: Vec::with_capacity(draft.candidates.len()),
        removes: Vec::new(),
        added_since: Vec::with_capacity(draft.added_since.len()),
        kept: draft.kept,
    };
    // A file added since goes only when the undone restore added it and it still holds what
    // that restore wrote, and when it may be deleted by its exact name.
    for path in draft.added_since {
        let wrote = find_by_path(&undone.added, path.as_str(), |file| file.path.as_str());
        let there = find_by_path(now, path.as_str(), |entry| entry.path.as_str());
        let same = matches!(
            (wrote, there.map(|entry| entry.state)),
            (Some(wrote), Some(EntryState::Read(blob))) if blob == wrote.blob
        );
        let ok = same
            && !rules::is_excluded_path(path.as_str())
            && writable(folder, settings, &path)?
            && writeback::respelled(&mut names, folder, &[&Op::Delete(path.clone())])?.is_empty();
        if ok {
            plan.removes.push(path);
        } else {
            plan.added_since.push(path);
        }
    }
    for candidate in draft.candidates {
        // A chosen file meeting a folder of its name, or a file where its folder goes, is
        // refused: the lawyer named it, so keeping it silently would restore nothing.
        if chosen.is_some()
            && let Some(in_way) = clash::clash(folder, &candidate.path)?
        {
            return Err(Error::FileFolderClash {
                path: candidate.path,
                in_way,
            });
        }
        // An undo writes over only what the undone restore left: content it didn't write (an
        // edit since, recorded as a version or not) is never replaced.
        if let Some(left) = &undone.left {
            let wrote = find_by_path(left, candidate.path.as_str(), |file| file.path.as_str());
            if wrote.map(|file| file.blob) != candidate.now {
                plan.kept.push(candidate.path);
                continue;
            }
        }
        let size = core.size_of(candidate.path.as_str(), candidate.blob)?;
        // A name the folder holds only spelled otherwise, by the rule undo and `apply` use
        // (a restore deletes nothing, so no write is let through as one it deletes).
        let ok = !rules::is_excluded_path(candidate.path.as_str())
            && size <= cap
            && writable(folder, settings, &candidate.path)?
            && writeback::respelled(
                &mut names,
                folder,
                &[&Op::Write(candidate.path.clone(), candidate.blob)],
            )?
            .is_empty();
        if ok {
            plan.writes.push(Write {
                path: candidate.path,
                blob: candidate.blob,
                now: candidate.now,
                size,
            });
        } else {
            plan.kept.push(candidate.path);
        }
    }
    plan.kept
        .sort_by(|a, b| a.as_str().as_bytes().cmp(b.as_str().as_bytes()));
    Ok(plan)
}

/// The restore an undo takes back; empty (`left` none) for a plain restore.
#[derive(Debug, Default)]
struct Undone {
    /// The files it added, with the blobs it wrote, sorted by path bytes.
    added: Vec<VersionEntry>,
    /// Every file as it left them (its tree), sorted by path bytes.
    left: Option<Vec<VersionEntry>>,
}

/// The restore `undoes` ([`Undone`]): the files it added (in its tree, not in the checkpoint
/// just before it), and its tree; empty for `None`. `UnknownCheckpoint` unless
/// `undoes` is a `restore` checkpoint with one before it, and unless `from` holds the same
/// tree as that one (it is that checkpoint, or one with the same files, such as a
/// `before-turn` checkpoint that caught no edit): `UnknownCheckpoint` names `from` then.
fn added_by(
    core: &Core,
    from: CheckpointId,
    undoes: Option<CheckpointId>,
) -> Result<Undone, Error> {
    let Some(id) = undoes else {
        return Ok(Undone::default());
    };
    let before = core
        .timeline
        .before(id, CheckpointKind::Restore)
        .ok_or(Error::UnknownCheckpoint { id })?;
    let before_tree = core.timeline.tree(before)?;
    if core.timeline.tree(from)? != before_tree {
        return Err(Error::UnknownCheckpoint { id: from });
    }
    let (old, new) = core
        .history
        .changed_files(before_tree, core.timeline.tree(id)?)?;
    let old: BTreeSet<&str> = old.iter().map(|file| file.path.as_str()).collect();
    let added = new
        .into_iter()
        .filter(|file| !old.contains(file.path.as_str()) && !rules::is_excluded_path(&file.path))
        .map(|file| {
            let path = MatterPath::new(&file.path).map_err(|err| Error::history("tree", err))?;
            Ok(VersionEntry {
                path,
                blob: file.blob,
            })
        })
        .collect::<Result<Vec<_>, Error>>()?;
    Ok(Undone {
        added,
        left: Some(core.tree_files(id)?),
    })
}

/// See [`crate::Matter::preview_restore`].
pub(crate) fn preview(
    core: &Core,
    folder: &Path,
    settings: &Settings,
    from: CheckpointId,
    files: RestoreFiles<'_>,
    undoes: Option<CheckpointId>,
) -> Result<RestorePlan, Error> {
    let chosen = chosen(files)?;
    let then = core.tree_files(from)?;
    let undone = added_by(core, from, undoes)?;
    let now = core.snapshot(folder, settings, OnHeld::Report)?;
    let plan = plan(
        core,
        folder,
        settings,
        &then,
        now.entries(),
        chosen.as_ref(),
        &undone,
    )?;
    let locked = with_held(locks::locked(folder, &plan.targets()), now.held());
    plan.public(locked)
}

/// `locked` (sorted by path bytes) with the files a walk found held (`held`, sorted by path
/// bytes), sorted and deduplicated: the files a restore refuses for. A held file counts whether
/// the restore would write it or not, since the restore's walk cannot read it either.
fn with_held(mut locked: Vec<MatterPath>, held: &[MatterPath]) -> Vec<MatterPath> {
    if held.is_empty() {
        return locked;
    }
    locked.extend_from_slice(held);
    locked.sort_unstable_by(|a, b| a.as_str().as_bytes().cmp(b.as_str().as_bytes()));
    locked.dedup();
    locked
}

/// Steps 1 to 4 of a restore: the plan, and the outside-edits checkpoint, `Reused` when the
/// folder equals the last checkpoint. Every refusal of [`restore`] before it writes is here.
fn prepare(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &Restore<'_>,
    unchanged: Option<&Unchanged<'_>>,
) -> Result<(Plan, Checkpoint), Error> {
    // 1. The request.
    let chosen = chosen(request.files)?;
    for id in [request.outside_edits, request.checkpoint] {
        if core.timeline.contains(id) {
            return Err(Error::DuplicateCheckpoint { id });
        }
    }
    if request.outside_edits == request.checkpoint {
        return Err(Error::DuplicateCheckpoint {
            id: request.checkpoint,
        });
    }
    let then = core.tree_files(request.from)?;
    let undone = added_by(core, request.from, request.undoes)?;
    // 2. One walk, whose stored objects the outside-edits checkpoint reuses. A file another
    // program holds is listed, not read, and refuses the restore in step 3.
    let walked = core
        .scan(folder, settings, None, &mut |_| {}, OnHeld::Report)?
        .ok_or_else(|| Error::history("walk", "cancelled without a cancel flag"))?;
    if let Some(unchanged) = unchanged {
        still(folder, settings, &walked, unchanged)?;
    }
    // 3. The plan and every check before anything is committed.
    let plan = plan(
        core,
        folder,
        settings,
        &then,
        walked.entries(),
        chosen.as_ref(),
        &undone,
    )?;
    let locked = with_held(locks::locked(folder, &plan.targets()), walked.held());
    if !locked.is_empty() {
        return Err(Error::FileLocked { paths: locked });
    }
    // 4. The outside-edits checkpoint.
    let outside = core.commit(
        walked,
        &spec(request.outside_edits, CheckpointKind::OutsideEdits, request),
    )?;
    Ok((plan, outside))
}

/// `ChangedSince` unless `unchanged.path` is a file the walk read (no link on the way, not held)
/// and holds bytes `unchanged.is` takes, read from the file now, after the walk, never from the
/// blob the walk may have reused from its stat cache (on Windows a same-length rewrite that keeps
/// the write time passes the cache's check), and those bytes are the walk's blob: the one the
/// write-back then replaces only while the file still holds it. The file is opened without
/// following a link at its name (`write::open_to_copy`) and must be a regular file: a link
/// swapped in after the walk is refused, never read through.
fn still(
    folder: &Path,
    settings: &Settings,
    walked: &Walked,
    unchanged: &Unchanged<'_>,
) -> Result<(), Error> {
    use std::io::Read as _;
    let changed = || Error::ChangedSince {
        path: unchanged.path.clone(),
    };
    let walked_blob = walked
        .entries()
        .iter()
        .find(|entry| entry.path == *unchanged.path)
        .and_then(|entry| match entry.state {
            EntryState::Read(blob) => Some(blob),
            EntryState::Unread(_) | EntryState::Skipped => None,
        });
    let Some(walked_blob) = walked_blob else {
        return Err(changed());
    };
    if walked.held().contains(unchanged.path) {
        return Err(changed());
    }
    #[cfg(feature = "test-support")]
    crate::test_support::held_read_next();
    let cap = settings.limits.effective_cap();
    let bytes = crate::write::open_to_copy(&folder.join(unchanged.path.as_str())).and_then(
        |(file, _, regular)| {
            if !regular {
                return Err(std::io::Error::other("not a regular file"));
            }
            let mut bytes = Vec::new();
            file.take(cap.saturating_add(1)).read_to_end(&mut bytes)?;
            Ok(bytes)
        },
    );
    match bytes {
        // The bytes taken are the walk's blob too: the write-back replaces the file only while
        // it holds that blob (`write::swap`), so what it replaces is what `is` took.
        Ok(bytes)
            if u64::try_from(bytes.len()).is_ok_and(|len| len <= cap)
                && (unchanged.is)(&bytes)
                && writeback::blob_of_bytes(&bytes) == Some(walked_blob) =>
        {
            Ok(())
        }
        Ok(_) | Err(_) => Err(changed()),
    }
}

/// See [`crate::Matter::restore_record`]: steps 1 to 4 alone.
pub(crate) fn record(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &Restore<'_>,
    unchanged: Option<&Unchanged<'_>>,
) -> Result<Checkpoint, Error> {
    prepare(core, folder, settings, request, unchanged).map(|(_, outside)| outside)
}

/// See [`crate::Matter::restore`]. The steps are the module's.
pub(crate) fn restore(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &Restore<'_>,
    unchanged: Option<&Unchanged<'_>>,
) -> Result<Restored, Error> {
    let (plan, outside) = prepare(core, folder, settings, request, unchanged)?;
    let outside_edits = match outside.outcome {
        CheckpointOutcome::Created(_) => Some(outside),
        CheckpointOutcome::Reused(_) => None,
    };
    let restored: Vec<MatterPath> = plan.writes.iter().map(|write| write.path.clone()).collect();
    if restored.is_empty() && plan.removes.is_empty() {
        // Nothing to write: no second walk, so nothing edited meanwhile is called a restore.
        return Ok(Restored {
            outside_edits,
            checkpoint: reused_head(core)?,
            written: restored,
            removed: Vec::new(),
            deleted: Vec::new(),
            added_since: plan.added_since,
            kept: plan.kept,
            refused: Vec::new(),
        });
    }
    // 5. Stage, check again, rename; a folder made since the plan where a file goes, or a file
    // where its folder goes, is the clash it is, not a file another program moved. With the
    // `test-support` feature, first the failure `test_support::fail_restore_write` armed.
    clashed_since(folder, &plan.writes)?;
    #[cfg(feature = "test-support")]
    crate::test_support::before_restore_write(folder, &plan.targets())?;
    let ops = plan.ops();
    let ops: Vec<&Op> = ops.iter().collect();
    let applied = writeback::apply(core, folder, settings.trash.as_ref(), &ops)?;
    let refused = applied.unfinished.refused;
    let done = |path: &MatterPath| !refused.iter().any(|(gone, _)| gone == path);
    let restored: Vec<MatterPath> = restored.into_iter().filter(|path| done(path)).collect();
    let removed: Vec<MatterPath> = plan.removes.into_iter().filter(|path| done(path)).collect();
    // 6. The restore checkpoint, of what was written even when a file was refused: the lawyer
    // hears which (`Restored::refused`), and the restore so far can be undone. Every file
    // refused: no restore checkpoint, so a file another program saved meanwhile is never
    // recorded as the restore's. The files are written whatever fails here: the restore
    // succeeds with the last checkpoint `Reused`, and the next checkpoint records them as
    // outside edits.
    let checkpoint = if restored.is_empty() && removed.is_empty() {
        reused_head(core)?
    } else {
        match take_restore(core, folder, settings, request) {
            Ok(checkpoint) => checkpoint,
            Err(error) => {
                tracing::warn!(code = %error.code(), "a restore was written but not checkpointed");
                reused_head(core)?
            }
        }
    };
    Ok(Restored {
        outside_edits,
        checkpoint,
        written: restored,
        removed,
        deleted: applied.for_good,
        added_since: plan.added_since,
        kept: plan.kept,
        refused,
    })
}

/// The last checkpoint, `Reused`: what a restore answers when it made no `restore` checkpoint.
pub(crate) fn reused_head(core: &Core) -> Result<Checkpoint, Error> {
    let (last, last_commit, _) = core
        .timeline
        .head()
        .ok_or_else(|| Error::history("restore", "the timeline has no checkpoint"))?;
    Ok(Checkpoint {
        outcome: CheckpointOutcome::Reused(last),
        commit: CommitId::of(last_commit),
        changes: Vec::new(),
        skipped: Vec::new(),
        beside: Vec::new(),
        left_out: Vec::new(),
    })
}

/// Takes the `restore` checkpoint of `request`, after its files are written. With the
/// `test-support` feature, first the failure `test_support::fail_checkpoint_after_write` armed for
/// the folder.
fn take_restore(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &Restore<'_>,
) -> Result<Checkpoint, Error> {
    #[cfg(feature = "test-support")]
    crate::test_support::checkpoint_after_write(folder)?;
    core.take(
        folder,
        settings,
        &spec(request.checkpoint, CheckpointKind::Restore, request),
    )
}

/// `FileFolderClash` for the first of `writes` that now meets an entry of the other kind
/// ([`clash::clash`]): one made after the plan checked it. A whole-matter restore keeps such
/// a file when the plan sees it, and refuses it here, since the write would fail on it.
fn clashed_since(folder: &Path, writes: &[Write]) -> Result<(), Error> {
    for write in writes {
        if let Some(in_way) = clash::clash(folder, &write.path)? {
            return Err(Error::FileFolderClash {
                path: write.path.clone(),
                in_way,
            });
        }
    }
    Ok(())
}

/// The spec of a restore's `outside-edits` or `restore` checkpoint: no thread, no turn.
fn spec<'a>(id: CheckpointId, kind: CheckpointKind, request: &Restore<'_>) -> Spec<'a> {
    Spec {
        entry: TimelineEntry {
            id,
            kind,
            thread: None,
            turn: None,
        },
        at: request.at,
        tool_paths: None,
    }
}

#[cfg(test)]
mod tests;
