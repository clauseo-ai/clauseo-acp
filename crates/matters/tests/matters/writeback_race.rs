//! A save that lands while Clauseo writes a lawyer's file (Word saving, a sync client putting
//! its copy down) is never lost: Clauseo replaces the file only while it holds the bytes the
//! write was planned against, backs out otherwise with the other party's file at the name, and
//! refuses that file (`RefusedBecause::ChangedWhileWriting`) while it writes the rest; once its
//! bytes landed it never reports a refusal. The save is put exactly between two steps of the
//! write by `test_support::at_swap_of`.

use std::path::{Path, PathBuf};

use clauseo_matters::test_support::{SwapStep, at_swap_of, fail_checkpoint_after_write};
use clauseo_matters::{
    CheckpointOutcome, Error, Matter, RefusedBecause, ReplaceFile, RestoreFiles, Restored,
    Unchanged,
};
use clauseo_protocol::{CheckpointKind, MatterPath};

use crate::fixture::{
    Fixture, assert_no_temp_files, assert_none, at, cid, created, meta, path, restore_request,
    tools, undo,
};
use crate::support;

/// `a.txt` "one" imported as checkpoint 1, then written "two" by turn 3.
fn versioned(name: &str) -> (Fixture, Matter) {
    let fx = Fixture::new(name);
    fx.write("a.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "two");
    created(matter.after_turn(&meta(3), &tools(&["a.txt"])).unwrap(), 3);
    (fx, matter)
}

/// Another program's save of `file`: a new file renamed over it, as Word and sync clients save.
fn save(file: &Path, bytes: &'static str) {
    let fresh = file.with_file_name("saving.partial");
    support::write(&fresh, bytes);
    support::rename(&fresh, file);
}

/// A save of `file` armed at `at` of its next replacement.
fn save_at(file: PathBuf, at: SwapStep, bytes: &'static str) {
    at_swap_of(file.clone(), at, move || save(&file, bytes));
}

/// The names in `folder` but the matter's marker, sorted.
fn names(folder: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name != ".clauseo")
        .collect();
    names.sort();
    names
}

/// The restore of `a.txt` to checkpoint 1, with fresh ids from 4.
fn restore_a(matter: &mut Matter) -> Result<Restored, Error> {
    let a = [path("a.txt")];
    matter.restore(&restore_request(1, RestoreFiles::Only(&a), 4, 5))
}

/// `a.txt`'s refusal: changed while Clauseo was writing it.
fn changed_a() -> [(clauseo_protocol::MatterPath, RefusedBecause); 1] {
    [(path("a.txt"), RefusedBecause::ChangedWhileWriting)]
}

/// A restore that refused every file: nothing written, no restore checkpoint.
fn assert_all_refused(done: &Restored) {
    assert_eq!(done.refused, changed_a());
    assert_none(&done.written);
    assert_eq!(done.checkpoint.outcome, CheckpointOutcome::Reused(cid(3)));
}

#[test]
fn a_restore_with_no_save_meanwhile_writes_the_file() {
    let (fx, mut matter) = versioned("race-plain");
    let done = restore_a(&mut matter).unwrap();
    assert_eq!(done.written, [path("a.txt")]);
    assert!(matches!(
        done.checkpoint.outcome,
        CheckpointOutcome::Created(_)
    ));
    assert_eq!(fx.read("a.txt"), b"one");
    assert_no_temp_files(&fx.folder);
}

/// A save after the write-back's last check by path, before the file is displaced: it is what
/// comes out, it is not the bytes planned against, so it goes back and the file is refused.
#[test]
fn a_save_after_the_last_check_survives_and_the_file_is_refused() {
    let (fx, mut matter) = versioned("race-before");
    save_at(fx.file("a.txt"), SwapStep::Before, "saved in Word");
    assert_all_refused(&restore_a(&mut matter).unwrap());
    assert_eq!(fx.read("a.txt"), b"saved in Word");
    assert_eq!(names(&fx.folder), ["a.txt"]);
}

/// A save that lands on the new file just after it went in: it stays at the name, and the
/// file is refused, never reported as written.
#[test]
fn a_save_on_the_new_file_survives_and_the_file_is_refused() {
    let (fx, mut matter) = versioned("race-after");
    save_at(fx.file("a.txt"), SwapStep::After, "saved by OneDrive");
    assert_all_refused(&restore_a(&mut matter).unwrap());
    assert_eq!(fx.read("a.txt"), b"saved by OneDrive");
    assert_eq!(names(&fx.folder), ["a.txt"]);
}

/// The undo of a Word write (a restore held to the bytes that write left): a save that lands
/// after the bytes were checked, before the file is replaced, is never replaced by the old
/// checkpoint.
#[test]
fn an_undo_of_a_word_write_never_replaces_a_save_made_after_its_check() {
    let (fx, mut matter) = versioned("race-undo");
    let a = path("a.txt");
    let left = |bytes: &[u8]| bytes == b"two";
    let held = Unchanged {
        path: &a,
        is: &left,
    };
    save_at(fx.file("a.txt"), SwapStep::Before, "saved in Word");
    let only = [a.clone()];
    let done = matter
        .restore_unchanged(&restore_request(1, RestoreFiles::Only(&only), 4, 5), &held)
        .unwrap();
    assert_all_refused(&done);
    assert_eq!(fx.read("a.txt"), b"saved in Word");
    assert_eq!(names(&fx.folder), ["a.txt"]);
}

/// Two files restored, a save landing on one as it is written: the other is written and
/// checkpointed, the saved one is refused and left as saved; the restore answers both.
#[test]
fn a_save_on_one_file_of_a_restore_leaves_it_and_writes_the_rest() {
    let fx = Fixture::new("race-two");
    fx.write("a.txt", "one");
    fx.write("b.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "two");
    fx.write("b.txt", "two");
    created(
        matter
            .after_turn(&meta(3), &tools(&["a.txt", "b.txt"]))
            .unwrap(),
        3,
    );
    save_at(fx.file("a.txt"), SwapStep::Before, "saved in Word");
    let both = [path("a.txt"), path("b.txt")];
    let done = matter
        .restore(&restore_request(1, RestoreFiles::Only(&both), 4, 5))
        .unwrap();
    assert_eq!(done.refused, changed_a());
    assert_eq!(done.written, [path("b.txt")]);
    assert_eq!(done.checkpoint.outcome, CheckpointOutcome::Created(cid(5)));
    assert_eq!(fx.read("a.txt"), b"saved in Word");
    assert_eq!(fx.read("b.txt"), b"one");
    assert_eq!(names(&fx.folder), ["a.txt", "b.txt"]);
}

/// The undo of a turn, a save landing on its file as it is written: refused, left as saved, and
/// no undo checkpoint records the save as the undo's.
#[test]
fn an_undo_never_replaces_a_save_landing_as_it_writes() {
    let (fx, mut matter) = versioned("race-undo-step");
    save_at(fx.file("a.txt"), SwapStep::After, "saved in Word");
    let done = undo(&mut matter, (1, 3), &["a.txt"], (4, 5)).unwrap();
    assert_eq!(done.refused, changed_a());
    assert_none(&done.restored);
    assert_eq!(done.checkpoint.outcome, CheckpointOutcome::Reused(cid(3)));
    assert_eq!(fx.read("a.txt"), b"saved in Word");
}

/// The `undo` checkpoint after the write fails: the file is back, so the undo answers it.
#[test]
fn an_undo_checkpoint_failure_after_the_write_still_answers_written() {
    let (fx, mut matter) = versioned("race-undo-log");
    fail_checkpoint_after_write(fx.folder.clone());
    let done = undo(&mut matter, (1, 3), &["a.txt"], (4, 5)).unwrap();
    assert_eq!(done.restored, [path("a.txt")]);
    assert_eq!(done.checkpoint.outcome, CheckpointOutcome::Reused(cid(3)));
    assert_eq!(fx.read("a.txt"), b"one");
}

/// The `restore` checkpoint after the write fails: the files are written, so the restore
/// answers written, with the last checkpoint reused; the next checkpoint records them.
#[test]
fn a_checkpoint_failure_after_the_write_still_answers_written() {
    let (fx, mut matter) = versioned("race-log");
    fail_checkpoint_after_write(fx.folder.clone());
    let done = restore_a(&mut matter).unwrap();
    assert_eq!(done.written, [path("a.txt")]);
    assert_eq!(done.checkpoint.outcome, CheckpointOutcome::Reused(cid(3)));
    assert_eq!(fx.read("a.txt"), b"one");
}

/// `Lease.docx` "old" imported, and the private copies beside the folder.
fn word_file(name: &str) -> (Fixture, Matter, PathBuf, PathBuf) {
    let fx = Fixture::new(name);
    fx.write("Lease.docx", "old");
    let matter = fx.import();
    let work = fx.dir.path().join("work");
    support::write(work.join("read.docx"), "old");
    support::write(work.join("out.docx"), "new");
    (fx, matter, work.join("read.docx"), work.join("out.docx"))
}

fn decision<'a>(file: &'a MatterPath, expected: &'a Path, new: &'a Path) -> ReplaceFile<'a> {
    ReplaceFile {
        path: file,
        expected,
        new,
        outside_edits: cid(2),
        checkpoint: cid(3),
        kind: CheckpointKind::Revisions,
        at: at(3),
    }
}

/// A Word decision's write meets a save made after its last check: refused as stale, the save
/// kept.
#[test]
fn a_word_decision_never_replaces_a_save_made_after_its_check() {
    for step in [SwapStep::Before, SwapStep::After] {
        let (fx, mut matter, expected, new) = word_file("race-word");
        let file = path("Lease.docx");
        save_at(fx.file("Lease.docx"), step, "saved in Word");
        let refused = matter.replace_file(&decision(&file, &expected, &new));
        assert!(
            matches!(&refused, Err(Error::ChangedSince { path }) if *path == file),
            "{step:?}: {refused:?}"
        );
        assert_eq!(fx.read("Lease.docx"), b"saved in Word");
        assert_eq!(names(&fx.folder), ["Lease.docx"]);
    }
}

/// A rewrite of the same length in place, with its write time put back (which Windows lets a
/// program do, and which the stat cache cannot tell from no change there): the decision's write
/// compares the bytes it replaces, so it is refused and the rewrite kept.
#[test]
fn a_same_size_rewrite_with_its_old_time_put_back_is_noticed() {
    // A write time well before the stat cache's, so the cache counts the file clean, not racy.
    let long_ago = std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_700_000_000);
    let fx = Fixture::new("race-same-size");
    fx.write("Lease.docx", "old");
    support::set_mtime(fx.file("Lease.docx"), long_ago);
    let mut matter = fx.import();
    let work = fx.dir.path().join("work");
    support::write(work.join("read.docx"), "old");
    support::write(work.join("out.docx"), "new");
    let (expected, new) = (work.join("read.docx"), work.join("out.docx"));
    let file = path("Lease.docx");
    fx.write("Lease.docx", "OLD");
    support::set_mtime(fx.file("Lease.docx"), long_ago);
    let refused = matter.replace_file(&decision(&file, &expected, &new));
    assert!(
        matches!(&refused, Err(Error::ChangedSince { path }) if *path == file),
        "{refused:?}"
    );
    assert_eq!(fx.read("Lease.docx"), b"OLD");
}

/// The same rewrite, made after every check by path (where a stat check sees nothing on any OS):
/// the bytes that come out are compared, so it is refused and kept.
#[test]
fn a_same_size_rewrite_after_the_last_check_is_noticed() {
    let (fx, mut matter, expected, new) = word_file("race-same-size-late");
    let file = path("Lease.docx");
    let lease = fx.file("Lease.docx");
    let modified = std::fs::metadata(&lease).unwrap().modified().unwrap();
    let at_lease = lease.clone();
    at_swap_of(lease, SwapStep::Before, move || {
        support::write(&at_lease, "OLD");
        support::set_mtime(&at_lease, modified);
    });
    let refused = matter.replace_file(&decision(&file, &expected, &new));
    assert!(
        matches!(&refused, Err(Error::ChangedSince { path }) if *path == file),
        "{refused:?}"
    );
    assert_eq!(fx.read("Lease.docx"), b"OLD");
}

/// A crash right after the exchange, before the bytes that came out are checked: a save that
/// landed just before it is under the backup name, which the next open's sweep never removes,
/// as the history does not hold its bytes.
#[test]
fn a_crash_after_the_exchange_never_loses_the_save_it_displaced() {
    let (fx, mut matter) = versioned("race-crash");
    save_at(fx.file("a.txt"), SwapStep::Before, "saved in Word");
    at_swap_of(fx.file("a.txt"), SwapStep::After, || {
        panic!("the crash");
    });
    let crashed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| restore_a(&mut matter)));
    assert!(crashed.is_err());
    clauseo_matters::recover_leftovers(&mut matter);
    let saved: Vec<String> = names(&fx.folder)
        .into_iter()
        .filter(|name| fx.read(name) == b"saved in Word")
        .collect();
    assert_eq!(saved.len(), 1, "{:?}", names(&fx.folder));
    assert!(saved[0].ends_with(".orig.tmp"), "{saved:?}");
}
