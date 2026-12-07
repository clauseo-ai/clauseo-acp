//! Undoing a step: put back, file by file, what the step between two checkpoints changed.
//! Everything moves forward: the result is a new `undo` checkpoint, so an undo can be undone.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

use clauseo_protocol::{
    ChangeKind, CheckpointId, CheckpointKind, ContentId, FileChoice, MatterPath, SkippedFile,
    SkippedFileReason,
};

use crate::checkpoint::{Core, SizedFile, Spec};
use crate::diff::content_id;
use crate::history::{HistoryStore, Oid};
use crate::no_download::NoDownload;
use crate::skip_record::SkipRecord;
use crate::stat::{CacheEntry, EntryState, Stat, find_by_path};
use crate::types::{
    Card, Checkpoint, CheckpointOutcome, Settings, TimelineEntry, UndoRequest, Undone,
};
use crate::writeback::{self, Names, Op, skipped, writable};
use crate::{Error, locks, rules};

/// One changed file of the step, by the path decisions name, and the operations undoing it.
struct Step {
    path: MatterPath,
    ops: Vec<Op>,
    /// `Some` for a file that was in the folder before the step but never versioned (skipped
    /// for this reason, then read changed: `first_read.rs`): there is no earlier copy, so undo
    /// keeps it as it is. Its `ops` are empty.
    unversioned: Option<SkippedFileReason>,
}

/// The step from `before` to `after` as undo operations, sorted by path. A deletion whose
/// file is there now but over the cap or cloud-only is left out: the checkpoint that saw it
/// leave the tree reported it as skipped, not deleted, and undo never writes such a file.
///
/// Undo deletes a file only when it is known to have been absent when the step began, and never
/// writes over one the step read for the first time: see [`kept_because`]. A step it may not
/// undo gets no operation and is kept ([`Step::unversioned`]). Modified and deleted files have
/// earlier blobs and are put back as ever. With `only`, the step is limited to the card:
/// [`changes_of`].
fn step(
    core: &Core,
    folder: &Path,
    settings: &Settings,
    (before, after): (CheckpointId, CheckpointId),
    only: Option<Card<'_>>,
) -> Result<Vec<Step>, Error> {
    let mut changes = changes_of(core, before, after, only)?;
    let mut kept = Vec::with_capacity(changes.len());
    let mut names = Names::default();
    for change in changes.drain(..) {
        if matches!(change.change(), ChangeKind::Deleted)
            && now_skipped(&mut names, folder, settings, change.path())?
        {
            continue;
        }
        kept.push(change);
    }
    let changes = kept;
    let there = core.step_reads(before, after).there;
    let start = core.skip_record(before);
    let before_files = core.files_of(before)?;
    let moved_out = moved_out_of_excluded(core, before, after)?;
    let blob = |path: &MatterPath| {
        find(&before_files, path.as_str())
            .map(|file| file.blob)
            .ok_or_else(|| Error::history("undo", "a changed file is missing from its tree"))
    };
    let mut steps = Vec::with_capacity(changes.len());
    for change in changes {
        let path = change.path().clone();
        let ops = match change.change() {
            ChangeKind::Added => vec![Op::Delete(path.clone())],
            ChangeKind::Deleted | ChangeKind::Modified => {
                vec![Op::Write(path.clone(), blob(&path)?)]
            }
            ChangeKind::Renamed { from } => {
                vec![
                    Op::Delete(path.clone()),
                    Op::Write(from.clone(), blob(from)?),
                ]
            }
            ChangeKind::Unknown { .. } => {
                return Err(Error::history("undo", "a change of an unknown kind"));
            }
        };
        let moved =
            matches!(change.change(), ChangeKind::Added) && moved_out.contains(path.as_str());
        let reason = if moved {
            Some(SkippedFileReason::Unknown)
        } else {
            kept_because(&ops, &there, start.as_ref(), &before_files)
        };
        if let Some(reason) = reason {
            steps.push(Step {
                path,
                ops: Vec::new(),
                unversioned: Some(reason),
            });
        } else {
            steps.push(Step {
                path,
                ops,
                unversioned: None,
            });
        }
    }
    Ok(steps)
}

/// The changes from `before` to `after`, limited to the answer's card when `only` gives it.
/// A change to a path on the card (a rename's new path) must be one the card holds, same kind
/// and for a rename the same old path, else `NotOnCard`: the diff pairs a rename by content
/// alone and may split the card's, which undone half would delete a file and write nothing. A
/// change off the card is left out when another answer changed its path ([`Card::others`]),
/// and is kept otherwise, as without a card: the card not counting it (a file grown over the
/// cap is skipped there, deleted here) is no reason to undo less and report success.
fn changes_of(
    core: &Core,
    before: CheckpointId,
    after: CheckpointId,
    only: Option<Card<'_>>,
) -> Result<Vec<clauseo_protocol::FileChange>, Error> {
    let changes = core.changes_between(before, after)?;
    let Some(card) = only else {
        return Ok(changes);
    };
    let mut kept = Vec::with_capacity(changes.len());
    for change in changes {
        let path = change.path();
        let mut on_card = card
            .changes
            .iter()
            .filter(|listed| listed.path() == path)
            .peekable();
        if on_card.peek().is_some() {
            if !on_card.any(|listed| listed.change() == change.change()) {
                return Err(Error::NotOnCard { path: path.clone() });
            }
        } else if card.others.contains(path)
            || matches!(change.change(), ChangeKind::Renamed { from } if card.others.contains(from))
        {
            continue;
        }
        kept.push(change);
    }
    Ok(kept)
}

/// The paths the step added that hold the content of a file it took out of a folder the
/// exclusion rule passes over (`.claude/x` moved to `x`, in a history written before the rule
/// covered `.claude`): that file was in the folder at the start, so undo keeps it, as it keeps
/// a file moved from a skipped one. Its diff no longer shows the move: the old path is left out.
fn moved_out_of_excluded(
    core: &Core,
    before: CheckpointId,
    after: CheckpointId,
) -> Result<BTreeSet<String>, Error> {
    let (old, new) = core
        .history
        .changed_files(core.timeline.tree(before)?, core.timeline.tree(after)?)?;
    let still: BTreeSet<&str> = new.iter().map(|file| file.path.as_str()).collect();
    let gone: BTreeSet<Oid> = old
        .iter()
        .filter(|file| rules::is_excluded_path(&file.path) && !still.contains(file.path.as_str()))
        .map(|file| file.blob)
        .collect();
    if gone.is_empty() {
        return Ok(BTreeSet::new());
    }
    Ok(new
        .into_iter()
        .filter(|file| !rules::is_excluded_path(&file.path) && gone.contains(&file.blob))
        .map(|file| file.path)
        .collect())
}

/// Why undo must leave a step's file as it is, if it must: the reason it had not been versioned.
/// A path the step read for the first time (`there`: skipped before, or moved from a skipped
/// file) is never deleted or written, nor written when the step's first checkpoint's skip record
/// (`start`) has it as cloud-only and not read, its content then unknown. Any other path is
/// deleted only when that record proves it absent then: recorded (else `Unknown`), and
/// [`SkipRecord::not_absent`] finds no reason (a folder that did not list at the start makes every
/// added file unknown: it may have come out of that folder, whatever the folder did later).
fn kept_because(
    ops: &[Op],
    there: &BTreeMap<MatterPath, SkippedFileReason>,
    start: Option<&SkipRecord>,
    before_files: &[SizedFile],
) -> Option<SkippedFileReason> {
    for op in ops {
        let target = op.path();
        if let Some(reason) = there.get(target) {
            return Some(*reason);
        }
        if let (Op::Write(..), Some(start)) = (op, start)
            && let Some(stale) = start.stale_at(target.as_str())
        {
            return Some(stale.reason);
        }
        if let Op::Delete(_) = op {
            let Some(start) = start else {
                return Some(SkippedFileReason::Unknown);
            };
            let in_tree = find(before_files, target.as_str()).is_some();
            if let Some(reason) = start.not_absent(target.as_str(), in_tree) {
                return Some(reason);
            }
        }
    }
    None
}

fn find<'a>(files: &'a [SizedFile], path: &str) -> Option<&'a SizedFile> {
    find_by_path(files, path, |file| file.path.as_str())
}

/// What is at a path in the folder now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Current {
    Missing,
    Blob(Oid),
    /// Not a regular file, cloud-only or over the cap: never read.
    Unread,
}

/// See [`crate::Matter::edited_since`]. The paths an undo of the step would touch are those of
/// [`step`], each with its content in `after` as the step's diff reports it, so only the
/// subtrees the step changed are read: never a listing of the whole matter.
pub(crate) fn edited_since(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    (before, after): (CheckpointId, CheckpointId),
    only: Option<Card<'_>>,
) -> Result<Vec<MatterPath>, Error> {
    let changes = changes_of(core, before, after, only)?;
    // The files `step` keeps are never undone, so never edited since for this.
    let kept: BTreeSet<MatterPath> = step(core, folder, settings, (before, after), only)?
        .into_iter()
        .filter(|step| step.unversioned.is_some())
        .map(|step| step.path)
        .collect();
    let mut edited = Vec::new();
    let mut names = Names::default();
    let guard = NoDownload::begin(settings.probe.as_ref());
    for change in &changes {
        let path = change.path();
        if kept.contains(path) {
            continue;
        }
        // Each path undoing the change writes or deletes, with what `after` holds there.
        let targets: Vec<(&MatterPath, Option<&ContentId>)> = match change.change() {
            ChangeKind::Added | ChangeKind::Modified => vec![(path, change.after())],
            // As in `step`: a deletion whose file is back but over the cap or cloud-only is
            // never undone.
            ChangeKind::Deleted if now_skipped(&mut names, folder, settings, path)? => continue,
            ChangeKind::Deleted => vec![(path, None)],
            ChangeKind::Renamed { from } => vec![(path, change.after()), (from, None)],
            ChangeKind::Unknown { .. } => {
                return Err(Error::history("undo", "a change of an unknown kind"));
            }
        };
        for (target, then) in targets {
            let now = current(core, &mut names, folder, settings, target, &guard)?;
            let same = match (now, then) {
                (Current::Missing, None) | (Current::Unread, _) => true,
                (Current::Blob(now), Some(then)) => content_id(now)? == *then,
                (Current::Missing, Some(_)) | (Current::Blob(_), None) => false,
            };
            if !same {
                edited.push(path.clone());
                break;
            }
        }
    }
    Ok(edited)
}

/// The content at `path` now, hashing (without storing) only what the cache cannot vouch for.
/// A file found not downloaded when hashed, or behind a folder that does not list because it
/// is not downloaded, is [`Current::Unread`], as one the stat found cloud-only.
fn current(
    core: &mut Core,
    names: &mut Names,
    folder: &Path,
    settings: &Settings,
    path: &MatterPath,
    guard: &NoDownload<'_>,
) -> Result<Current, Error> {
    let abs = folder.join(path.as_str());
    let metadata = match names.metadata(folder, path) {
        Ok(Some(metadata)) => metadata,
        Ok(None) => return Ok(Current::Missing),
        Err(err) if err.is_not_downloaded() => return Ok(Current::Unread),
        Err(err) => return Err(err),
    };
    if skipped(settings, &abs, &metadata) {
        return Ok(Current::Unread);
    }
    let stat = Stat::from_metadata(&metadata);
    if let Some(blob) = core.cache.clean_blob(path.as_str(), &stat) {
        return Ok(Current::Blob(blob));
    }
    match core.history.hash_file(&abs, metadata.len(), guard) {
        Ok((blob, _)) => Ok(Current::Blob(blob)),
        Err(err) if err.is_not_downloaded() => Ok(Current::Unread),
        Err(err) => Err(err),
    }
}

/// Whether a regular file is at `path` now, by its exact name, that is over the cap or
/// cloud-only: one the walk read may have gone cloud-only since, and one it found cloud-only
/// with its stat unchanged is carried forward as read (`checkpoint/walk_folder.rs`).
pub(crate) fn now_skipped(
    names: &mut Names,
    folder: &Path,
    settings: &Settings,
    path: &MatterPath,
) -> Result<bool, Error> {
    let abs = folder.join(path.as_str());
    Ok(names
        .metadata(folder, path)?
        .is_some_and(|metadata| metadata.is_file() && skipped(settings, &abs, &metadata)))
}

/// See [`crate::Matter::undo`].
pub(crate) fn undo(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &UndoRequest<'_>,
) -> Result<Undone, Error> {
    let steps = step(
        core,
        folder,
        settings,
        (request.before, request.after),
        request.only,
    )?;
    let choices = choices(&steps, request)?;
    let mut acting: Vec<&Step> = Vec::new();
    let mut kept: Vec<MatterPath> = Vec::new();
    let mut unversioned: Vec<SkippedFile> = Vec::new();
    for (step, choice) in steps.iter().zip(&choices) {
        if let Some(reason) = step.unversioned {
            if *choice == FileChoice::Undo {
                unversioned.push(SkippedFile {
                    path: step.path.clone(),
                    reason,
                });
            }
            kept.push(step.path.clone());
            continue;
        }
        let mut ok = *choice == FileChoice::Undo;
        if ok {
            for op in &step.ops {
                ok = ok && writable(folder, settings, op.path())?;
            }
        }
        if ok {
            acting.push(step);
        } else {
            kept.push(step.path.clone());
        }
    }
    keep_respelled(folder, &mut acting, &mut kept)?;
    let targets: Vec<MatterPath> = acting
        .iter()
        .flat_map(|step| step.ops.iter().map(|op| op.path().clone()))
        .collect();
    let locked = locks::locked(folder, &targets);
    if !locked.is_empty() {
        return Err(Error::FileLocked { paths: locked });
    }
    let outside = core.take(
        folder,
        settings,
        &spec(
            request.outside_edits,
            CheckpointKind::OutsideEdits,
            None,
            request,
        ),
    )?;
    let outside_edits = match outside.outcome {
        CheckpointOutcome::Created(_) => Some(outside),
        CheckpointOutcome::Reused(_) => None,
    };
    // A target that went cloud-only or over the cap after `writable` looked at it is never
    // written or deleted: its step is kept. Nothing is written yet. The outside-edits walk left
    // such a file unread (or found it not downloaded when read), or carried it forward as read
    // (`checkpoint/walk_folder.rs`): a carried file's entry is `Read`, so the file is looked
    // at again here.
    let mut names = Names::default();
    let mut still = Vec::with_capacity(acting.len());
    for step in acting {
        let mut ok = true;
        for op in &step.ops {
            ok = ok
                && core
                    .cache
                    .get(op.path().as_str())
                    .is_none_or(|entry| matches!(entry.state, EntryState::Read(_)))
                && !now_skipped(&mut names, folder, settings, op.path())?;
        }
        if ok {
            still.push(step);
        } else {
            kept.push(step.path.clone());
        }
    }
    acting = still;
    // A step kept here can leave a file that another step's write would now replace (a delete
    // of `memo.txt` kept, a write of `Memo.txt` acting): check the names again.
    keep_respelled(folder, &mut acting, &mut kept)?;
    let edited_since = edited_after(core, request.after, &acting)?;
    let ops: Vec<&Op> = acting.iter().flat_map(|step| &step.ops).collect();
    let writeback::Deleted {
        paths: deleted,
        removals,
        unfinished,
        ..
    } = writeback::apply(core, folder, settings.trash.as_ref(), &ops)?;
    // A refused file: the rest is written and checkpointed (so it can be undone), and the
    // lawyer hears which file was not (`Undone::refused`).
    let refused = unfinished.refused;
    let restored: Vec<MatterPath> = acting
        .iter()
        .map(|step| step.path.clone())
        .filter(|path| !refused.iter().any(|(gone, _)| gone == path))
        .collect();
    let (checkpoint, resurrected) = checkpoint_after_write(
        core, folder, settings, request, &restored, &acting, &deleted,
    )?;
    kept.sort();
    Ok(Undone {
        outside_edits,
        checkpoint,
        restored,
        kept,
        unversioned,
        edited_since,
        resurrected,
        deleted: sorted(deleted),
        removals,
        refused,
    })
}

/// The paths of the `acting` steps whose files the cache holds otherwise than checkpoint `after`
/// did (written or deleted since): [`Undone::edited_since`].
fn edited_after(
    core: &Core,
    after: CheckpointId,
    acting: &[&Step],
) -> Result<Vec<MatterPath>, Error> {
    let after_files = core.files_of(after)?;
    let mut edited_since = Vec::new();
    for step in acting {
        let edited = step.ops.iter().any(|op| {
            let then = find(&after_files, op.path().as_str()).map(|file| file.blob);
            let now = core
                .cache
                .get(op.path().as_str())
                .and_then(|entry| match entry.state {
                    EntryState::Read(blob) => Some(blob),
                    EntryState::Unread(_) | EntryState::Skipped => None,
                });
            now != then
        });
        if edited {
            edited_since.push(step.path.clone());
        }
    }
    Ok(edited_since)
}

/// `paths` sorted by path bytes, each once.
fn sorted(mut paths: Vec<MatterPath>) -> Vec<MatterPath> {
    paths.sort_by(|a, b| a.as_str().as_bytes().cmp(b.as_str().as_bytes()));
    paths.dedup();
    paths
}

/// See [`crate::Matter::still_gone`]: the paths of `paths` the folder holds now, by their
/// exact names, sorted by path bytes. Stats only: nothing is opened, so nothing is downloaded,
/// and a cloud-only placeholder is there like any file. A path whose stat or folder listing
/// fails otherwise counts as not there.
pub(crate) fn back_again(folder: &Path, paths: &[MatterPath]) -> Vec<MatterPath> {
    let mut names = Names::default();
    let mut back = Vec::new();
    let mut failed = 0_usize;
    for path in paths {
        match names.metadata(folder, path) {
            Ok(Some(_)) => back.push(path.clone()),
            Ok(None) => {}
            Err(_) => failed += 1,
        }
    }
    if failed > 0 {
        tracing::debug!(files = failed, "files whose stat failed counted as gone");
    }
    sorted(back)
}

/// The `undo` checkpoint after `writeback::apply` wrote the files of `restored` (of `acting`'s)
/// and deleted `deleted`, with the paths found there again ([`take_after_deletes`]). Every file
/// refused: no undo checkpoint, so a file another program saved meanwhile is never recorded as
/// the undo's. The files are written whatever fails here: the undo succeeds with the last
/// checkpoint `Reused`, and the next checkpoint records them as outside edits.
fn checkpoint_after_write(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    request: &UndoRequest<'_>,
    restored: &[MatterPath],
    acting: &[&Step],
    deleted: &[MatterPath],
) -> Result<(Checkpoint, Vec<MatterPath>), Error> {
    if restored.is_empty() && !acting.is_empty() {
        return Ok((crate::restore::reused_head(core)?, Vec::new()));
    }
    let spec = spec(
        request.checkpoint,
        CheckpointKind::Undo,
        request.turn,
        request,
    );
    match take_undo(core, folder, settings, &spec, deleted) {
        Ok(taken) => Ok(taken),
        Err(error) => {
            tracing::warn!(code = %error.code(), "an undo was written but not checkpointed");
            Ok((crate::restore::reused_head(core)?, Vec::new()))
        }
    }
}

/// [`take_after_deletes`]; with the `test-support` feature, first the failure
/// `test_support::fail_checkpoint_after_write` armed for the folder.
fn take_undo(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    spec: &Spec<'_>,
    deleted: &[MatterPath],
) -> Result<(Checkpoint, Vec<MatterPath>), Error> {
    #[cfg(feature = "test-support")]
    crate::test_support::checkpoint_after_write(folder)?;
    take_after_deletes(core, folder, settings, spec, deleted)
}

/// Takes the `undo` checkpoint after `writeback::apply` deleted `deleted`, walking without the
/// cache's entries for those paths; the commit compares with the cache as it was. A sync client
/// can put a just-deleted file back as a cloud-only placeholder (`OneDrive` on macOS, about 3 s
/// later): found with its old entry, the walk would keep the old blob as `Unread` and the
/// undo's own checkpoint would hold the file it deleted. Without the entry it is skipped, or,
/// back and downloaded, read as what the folder holds. Also returns the paths of `deleted` the
/// walk found there again, sorted by path bytes.
fn take_after_deletes(
    core: &mut Core,
    folder: &Path,
    settings: &Settings,
    spec: &Spec<'_>,
    deleted: &[MatterPath],
) -> Result<(Checkpoint, Vec<MatterPath>), Error> {
    if deleted.is_empty() {
        return Ok((core.take(folder, settings, spec)?, Vec::new()));
    }
    // Before setting entries aside: a cache rebuilt from the tip would bring them back.
    core.check_cache()?;
    let gone: HashSet<&str> = deleted.iter().map(MatterPath::as_str).collect();
    let (aside, kept): (Vec<CacheEntry>, Vec<CacheEntry>) = std::mem::take(&mut core.cache.entries)
        .into_iter()
        .partition(|entry| gone.contains(entry.path.as_str()));
    core.cache.entries = kept;
    let scanned = core.scan_folder(folder, settings, None, &mut |_| {});
    if !aside.is_empty() {
        core.cache.entries.extend(aside);
        core.cache
            .entries
            .sort_by(|a, b| a.path.as_str().as_bytes().cmp(b.path.as_str().as_bytes()));
    }
    let walked =
        scanned?.ok_or_else(|| Error::history("walk", "cancelled without a cancel flag"))?;
    let mut resurrected: Vec<MatterPath> = deleted
        .iter()
        .filter(|path| find_by_path(walked.entries(), path.as_str(), |e| e.path.as_str()).is_some())
        .cloned()
        .collect();
    resurrected.sort_by(|a, b| a.as_str().as_bytes().cmp(b.as_str().as_bytes()));
    resurrected.dedup();
    Ok((core.commit(walked, spec)?, resurrected))
}

/// The checkpoint spec for an undo's `outside-edits` (no thread or turn) or `undo` checkpoint.
fn spec<'a>(
    id: CheckpointId,
    kind: CheckpointKind,
    turn: Option<clauseo_protocol::TurnId>,
    request: &UndoRequest<'_>,
) -> Spec<'a> {
    let thread = if kind == CheckpointKind::Undo {
        request.thread
    } else {
        None
    };
    Spec {
        entry: TimelineEntry {
            id,
            kind,
            thread,
            turn,
        },
        at: request.at,
        tool_paths: None,
    }
}

/// Each step's choice, in step order: every step needs exactly one decision, and every
/// decision names a step.
fn choices(steps: &[Step], request: &UndoRequest<'_>) -> Result<Vec<FileChoice>, Error> {
    let mut by_path: BTreeMap<&str, FileChoice> = BTreeMap::new();
    for decision in request.decisions {
        let known = steps.iter().any(|step| step.path == decision.path);
        if !known
            || by_path
                .insert(decision.path.as_str(), decision.choice)
                .is_some()
        {
            return Err(Error::UnexpectedDecision {
                path: decision.path.clone(),
            });
        }
    }
    steps
        .iter()
        .map(|step| {
            by_path
                .get(step.path.as_str())
                .copied()
                .ok_or_else(|| Error::MissingDecision {
                    path: step.path.clone(),
                })
        })
        .collect()
}

/// Moves to `kept` each acting step that touches a file the folder holds only spelled
/// otherwise ([`writeback::respelled`]): writing would replace an unrelated file, such as a
/// `memo.txt` made after the step when the undo puts back `Memo.txt`, and deleting would
/// remove one, such as a `Memo.txt` made after the lawyer deleted the `memo.txt` the step
/// added. Undoing a case-only rename deletes the file it finds, so that undo goes ahead.
/// Repeated until nothing moves, since a kept step deletes nothing.
fn keep_respelled(
    folder: &Path,
    acting: &mut Vec<&Step>,
    kept: &mut Vec<MatterPath>,
) -> Result<(), Error> {
    let mut names = Names::default();
    loop {
        let ops: Vec<&Op> = acting.iter().flat_map(|step| &step.ops).collect();
        let clashes = writeback::respelled(&mut names, folder, &ops)?;
        if clashes.is_empty() {
            return Ok(());
        }
        acting.retain(|step| {
            let clash = step.ops.iter().any(|op| clashes.contains(op.path()));
            if clash {
                kept.push(step.path.clone());
            }
            !clash
        });
    }
}

#[cfg(test)]
mod hard_rule_tests;
#[cfg(test)]
mod old_step_tests;
#[cfg(test)]
mod tests;
