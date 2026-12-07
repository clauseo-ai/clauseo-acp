//! A comment thread of a matter's Word file written (`WriteComment`): a reply under the
//! lawyer's name, a resolve or a reopen, as one stetdoc edit of a private copy, then written into
//! the folder between two checkpoints as a decision of tracked changes is (`decide`). The copy's
//! version is checked first (`word.revisions_stale`), then that the copy holds the comment
//! (`command.invalid` when it does not), then that its thread is the one the page showed
//! (`word.not_as_shown`, `shown.rs`), then that Word does not hold the file
//! (`matter.file_locked`).

use clauseo_matters::{CheckpointOutcome, Matter, ReplaceFile};
use clauseo_protocol::{CheckpointKind, CommentAct, ErrorCode};

use super::{Act, Copy, Decided, RevisionsJob, io_error, stetdoc};
use crate::error::Error;
use crate::write;

/// stetdoc's name for the comment Word ids `id`.
pub(super) fn comment_ref(id: u32) -> String {
    format!("c{id}")
}

/// The one-operation batch for `act` on comment `id`, as stetdoc's JSON batch.
pub(super) fn batch(id: u32, act: &CommentAct) -> String {
    let comment = comment_ref(id);
    let op = match act {
        CommentAct::Reply { text } => {
            serde_json::json!({ "op": "reply", "comment": comment, "text": text })
        }
        CommentAct::Resolve => serde_json::json!({ "op": "resolve", "comment": comment }),
        CommentAct::Reopen => {
            serde_json::json!({ "op": "resolve", "comment": comment, "reopen": true })
        }
    };
    serde_json::Value::Array(vec![op]).to_string()
}

/// Whether stetdoc's view of the comment threads (`view --comments --json`) lists comment
/// `id`: a line of its text opens with `{c<id> `, a comment's head. A comment's own words never
/// open a line (stetdoc writes them after their head, a `{` in them escaped and a paragraph break
/// as ` / `), so words that quote `{c12 ` name no comment 12.
pub(super) fn holds(view: &serde_json::Value, id: u32) -> bool {
    let head = format!("{{{} ", comment_ref(id));
    view.get("text")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|text| {
            text.lines()
                .any(|line| line.trim_start().starts_with(&head))
        })
}

/// Writes the comment act of `job` (an [`Act::Comment`]) into the matter's file.
pub(super) fn write_comment(matter: &mut Matter, job: &RevisionsJob) -> Result<Decided, Error> {
    let Act::Comment {
        version,
        comment,
        ref act,
        ref shown,
        ref author,
        outside_edits,
        checkpoint,
        at,
    } = job.act
    else {
        return Err(Error::Internal(
            "another job reached write_comment".to_owned(),
        ));
    };
    let copy = Copy::take(matter, job, ErrorCode::WordRevisionsStale)?;
    if copy.version != version {
        return Err(Error::refused(
            ErrorCode::WordRevisionsStale,
            "the file changed since it was read",
        ));
    }
    let run = stetdoc::Runner::new(&job.stetdoc, &job.clock, &job.work);
    let view = run.json(
        &[
            "view".into(),
            copy.read.clone().into(),
            "--comments".into(),
            "--all".into(),
            "--json".into(),
        ],
        false,
    )?;
    if !holds(&view, comment) {
        return Err(Error::refused(
            ErrorCode::CommandInvalid,
            "the file holds no such comment",
        ));
    }
    // the thread must be the one the page showed (`shown.rs`)
    super::shown::thread_as_shown(&view, comment, shown)?;
    if clauseo_matters::held_open(matter.folder(), &job.path).is_some() {
        return Err(Error::Matters(clauseo_matters::Error::FileLocked {
            paths: vec![job.path.clone()],
        }));
    }
    let ops = job.work.join("ops.json");
    let out = job.work.join("out.docx");
    write::replace_private_file(&ops, batch(comment, act).as_bytes())
        .map_err(|err| io_error("write the batch", &err))?;
    run.json(
        &[
            "edit".into(),
            copy.read.clone().into(),
            "--ops".into(),
            ops.into(),
            "-o".into(),
            out.clone().into(),
            "--author".into(),
            author.into(),
            "--json".into(),
        ],
        true,
    )?;
    // the bytes about to be written, by their version: what an Undo of this write must still find
    let left = super::left_of(&out, clauseo_matters::FILE_CAP_BYTES)?;
    let request = ReplaceFile {
        path: &job.path,
        expected: &copy.read,
        new: &out,
        outside_edits,
        checkpoint,
        kind: CheckpointKind::Comments,
        at,
    };
    let replaced = matter.replace_file(&request)?;
    let left = super::written_left(left, &out)?;
    let entry = |id| matter.timeline().iter().rev().find(|e| e.id == id).copied();
    let before = entry(replaced.before);
    let reused = match replaced.checkpoint.as_ref().map(|taken| taken.outcome) {
        Some(CheckpointOutcome::Reused(id)) => entry(id),
        Some(CheckpointOutcome::Created(_)) | None => None,
    };
    Ok(Decided {
        replaced,
        left,
        before,
        reused,
    })
}
