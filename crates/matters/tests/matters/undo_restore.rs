//! Undoing a restore: a restore that takes back an earlier one removes the files that restore
//! added, each only while it holds what the restore wrote, and refuses a checkpoint that is not
//! a restore, or a version with other files than the one just before it. A restore held to a
//! file's bytes (`Matter::restore_unchanged`, an undo of a Word write) checks them on its own
//! walk.

use clauseo_matters::{Error, Matter, Restore, RestoreFiles, Unchanged};
use clauseo_protocol::MatterPath;

use crate::fixture::{
    Fixture, assert_no_temp_files, assert_none, at, cid, created, meta, path, tools,
};
use crate::support;

/// Checkpoint 1 holds `a.txt` "one"; a turn (2, 3) makes it "two" and adds `notes.md`; the
/// file is then removed outside, and restoring 3 takes the outside edits as 4 and brings
/// `notes.md` and nothing else back as the restore 5.
fn restored(name: &str) -> (Fixture, Matter) {
    let fx = Fixture::new(name);
    fx.write("a.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "two");
    fx.write("notes.md", "notes");
    created(
        matter
            .after_turn(&meta(3), &tools(&["a.txt", "notes.md"]))
            .unwrap(),
        3,
    );
    support::remove_file(fx.file("notes.md"));
    let done = matter.restore(&request(3, None, 4, 5)).unwrap();
    assert_eq!(done.written, [path("notes.md")]);
    assert_eq!(fx.read("notes.md"), b"notes");
    (fx, matter)
}

fn request(from: u64, undoes: Option<u64>, outside: u64, checkpoint: u64) -> Restore<'static> {
    Restore {
        from: cid(from),
        files: RestoreFiles::All,
        outside_edits: cid(outside),
        checkpoint: cid(checkpoint),
        at: at(checkpoint),
        undoes: undoes.map(cid),
    }
}

fn paths(texts: &[&str]) -> Vec<MatterPath> {
    texts.iter().map(|text| path(text)).collect()
}

#[test]
fn undoing_a_restore_removes_the_file_it_brought_back() {
    let (fx, mut matter) = restored("undo-restore-removes");
    // restoring the version before it, as a plain restore, keeps the file: a restore never deletes
    let plain = matter
        .preview_restore(cid(4), RestoreFiles::All, None)
        .unwrap();
    assert_none(&plain.writes);
    assert_none(&plain.removes);
    assert_eq!(plain.added_since, paths(&["notes.md"]));
    // taking the restore back removes it, and the preview says so first
    let preview = matter
        .preview_restore(cid(4), RestoreFiles::All, Some(cid(5)))
        .unwrap();
    assert_none(&preview.writes);
    assert_eq!(preview.removes, paths(&["notes.md"]));
    assert_none(&preview.added_since);

    let done = matter.restore(&request(4, Some(5), 6, 7)).unwrap();
    assert_eq!(done.removed, paths(&["notes.md"]));
    assert_none(&done.written);
    assert!(!fx.file("notes.md").exists());
    assert_eq!(fx.read("a.txt"), b"two");
    assert_eq!(done.checkpoint.outcome.id(), cid(7));
    assert_eq!(matter.timeline().last().map(|entry| entry.id), Some(cid(7)));
    assert_no_temp_files(&fx.folder);
}

#[test]
fn undoing_a_restore_keeps_a_file_edited_since_and_one_added_since() {
    let (fx, mut matter) = restored("undo-restore-keeps");
    fx.write("notes.md", "the lawyer's notes");
    fx.write("mine.txt", "mine");
    let done = matter.restore(&request(4, Some(5), 6, 7)).unwrap();
    assert_none(&done.removed);
    assert_eq!(done.added_since, paths(&["mine.txt", "notes.md"]));
    assert_eq!(fx.read("notes.md"), b"the lawyer's notes");
    assert_eq!(fx.read("mine.txt"), b"mine");
}

#[test]
fn undoing_a_checkpoint_that_is_not_a_restore_is_refused() {
    let (fx, mut matter) = restored("undo-restore-refused");
    let preview = matter.preview_restore(cid(1), RestoreFiles::All, Some(cid(3)));
    assert!(matches!(preview, Err(Error::UnknownCheckpoint { id }) if id == cid(3)));
    let done = matter.restore(&request(1, Some(3), 6, 7));
    assert!(matches!(done, Err(Error::UnknownCheckpoint { id }) if id == cid(3)));
    assert_eq!(fx.read("notes.md"), b"notes");
}

#[test]
fn undoing_a_restore_from_a_version_other_than_the_one_before_it_is_refused() {
    let (fx, mut matter) = restored("undo-restore-wrong-from");
    // 3 still has notes.md; the version just before the restore (4) does not
    let preview = matter.preview_restore(cid(3), RestoreFiles::All, Some(cid(5)));
    assert!(matches!(preview, Err(Error::UnknownCheckpoint { id }) if id == cid(3)));
    let done = matter.restore(&request(1, Some(5), 6, 7));
    assert!(matches!(done, Err(Error::UnknownCheckpoint { id }) if id == cid(1)));
    assert_eq!(fx.read("notes.md"), b"notes");
    assert_eq!(fx.read("a.txt"), b"two");
    assert_eq!(matter.timeline().last().map(|entry| entry.id), Some(cid(5)));
    assert_no_temp_files(&fx.folder);
}

/// The undo of a Word write checked the file, then a save landed before the restore's walk: the
/// restore's own walk finds other bytes than the ones the write left, refuses, and writes and
/// records nothing; with the write's bytes it goes ahead.
#[test]
fn a_restore_held_to_a_files_bytes_refuses_other_bytes_found_by_its_own_walk() {
    let fx = Fixture::new("restore-unchanged");
    fx.write("a.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "written");
    created(matter.after_turn(&meta(3), &tools(&["a.txt"])).unwrap(), 3);
    let a = path("a.txt");
    let left = |bytes: &[u8]| bytes == b"written";
    let held = Unchanged {
        path: &a,
        is: &left,
    };
    // the save from Word, after the caller's own check
    fx.write("a.txt", "saved in Word");
    let timeline = matter.timeline().len();
    let refused = matter.restore_unchanged(&request(1, None, 4, 5), &held);
    assert!(
        matches!(refused, Err(Error::ChangedSince { ref path }) if *path == a),
        "{refused:?}"
    );
    let recorded = matter.restore_record_unchanged(&request(1, None, 4, 5), &held);
    assert!(
        matches!(recorded, Err(Error::ChangedSince { .. })),
        "{recorded:?}"
    );
    assert_eq!(fx.read("a.txt"), b"saved in Word");
    assert_eq!(matter.timeline().len(), timeline);
    // the bytes the write left: the restore goes ahead
    fx.write("a.txt", "written");
    let done = matter
        .restore_unchanged(&request(1, None, 4, 5), &held)
        .unwrap();
    assert_eq!(done.written, [a]);
    assert_eq!(fx.read("a.txt"), b"one");
    assert_no_temp_files(&fx.folder);
}

/// Windows: a same-length rewrite in place with the write time put back passes the stat cache's
/// check (size, creation and write times), so the walk may reuse the old blob for the file; a
/// restore held to the file's bytes reads them from the file, never from that blob, and refuses.
#[cfg(windows)]
#[test]
fn a_restore_held_to_a_files_bytes_reads_them_past_the_stat_cache() {
    let fx = Fixture::new("restore-unchanged-cache");
    fx.write("a.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "written");
    created(matter.after_turn(&meta(3), &tools(&["a.txt"])).unwrap(), 3);
    let modified = std::fs::metadata(fx.file("a.txt"))
        .unwrap()
        .modified()
        .unwrap();
    fx.write("a.txt", "wrxtten");
    support::set_mtime(fx.file("a.txt"), modified);
    let a = path("a.txt");
    let left = |bytes: &[u8]| bytes == b"written";
    let held = Unchanged {
        path: &a,
        is: &left,
    };
    let refused = matter.restore_unchanged(&request(1, None, 4, 5), &held);
    assert!(
        matches!(refused, Err(Error::ChangedSince { .. })),
        "{refused:?}"
    );
    assert_eq!(fx.read("a.txt"), b"wrxtten");
}

/// The guarded file swapped for a link after the walk, the link leading to a file holding the
/// bytes the write left: the restore opens the name without following the link, finds no
/// regular file, and refuses, writing nothing.
#[cfg(unix)]
#[test]
fn a_restore_held_to_a_files_bytes_refuses_a_link_swapped_in_after_its_walk() {
    let fx = Fixture::new("restore-unchanged-link");
    fx.write("a.txt", "one");
    let mut matter = fx.import();
    matter.before_turn(&meta(2)).unwrap();
    fx.write("a.txt", "written");
    created(matter.after_turn(&meta(3), &tools(&["a.txt"])).unwrap(), 3);
    let outside = fx
        .folder
        .with_file_name("restore-unchanged-link-outside.txt");
    support::write(&outside, "written");
    let (file, target) = (fx.file("a.txt"), outside.clone());
    clauseo_matters::test_support::before_held_read(move || {
        support::remove_file(&file);
        support::symlink(&target, &file);
    });
    let a = path("a.txt");
    let left = |bytes: &[u8]| bytes == b"written";
    let held = Unchanged {
        path: &a,
        is: &left,
    };
    let refused = matter.restore_unchanged(&request(1, None, 4, 5), &held);
    assert!(
        matches!(refused, Err(Error::ChangedSince { .. })),
        "{refused:?}"
    );
    assert_eq!(std::fs::read(&outside).unwrap(), b"written");
    support::remove_file(&outside);
}
