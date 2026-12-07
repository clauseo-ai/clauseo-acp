//! The steps of a checked replacement, each with a competing save put exactly between two of
//! them through a [`Calls`] that acts in the middle of a call; the Windows calls simulated by
//! plain renames, so their steps run on every OS.

use std::cell::Cell;
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

use super::{Calls, Contents, Failed, Os, Planned, replace_checked};
use crate::test_dir::TestDir;
use crate::write::temps::FileId;
use crate::write::{Lost, create_new, rename};

fn file(dir: &TestDir, name: &str, bytes: &[u8]) -> PathBuf {
    let path = dir.path().join(name);
    create_new(&path).unwrap().write_all(bytes).unwrap();
    path
}

/// Another program's save of `path`: a new file renamed over it, as Word and sync clients save.
fn save(path: &Path, bytes: &[u8]) {
    let fresh = path.with_file_name("save.partial");
    create_new(&fresh).unwrap().write_all(bytes).unwrap();
    rename(&fresh, path).unwrap();
}

fn read(path: &Path) -> Vec<u8> {
    std::fs::read(path).unwrap()
}

fn names(dir: &TestDir) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

/// The checks by bytes, planned against "old" with "new" the new content; `racer` runs once,
/// just after the first check of the displaced file, as another program saving in that instant.
struct Bytes {
    racer: Option<Box<dyn FnOnce()>>,
}

impl Contents for Bytes {
    fn planned(&mut self, path: &Path) -> bool {
        let planned = std::fs::read(path).is_ok_and(|bytes| bytes == b"old");
        if let Some(racer) = self.racer.take() {
            racer();
        }
        planned
    }

    fn written(&mut self, path: &Path) -> bool {
        std::fs::read(path).is_ok_and(|bytes| bytes == b"new")
    }
}

const CHECKS: Bytes = Bytes { racer: None };

/// How [`Sim`] behaves.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    /// The OS's calls (an exchange on macOS and Linux).
    Os,
    /// Windows: no exchange; `ReplaceFileW` simulated as it works.
    Windows,
    /// Windows: `ReplaceFileW` moves the old file to the backup and fails (1177).
    MovedThenFailed,
    /// Windows: `ReplaceFileW` moves nothing and fails (1175).
    NothingMoved,
    /// No exchange and no `ReplaceFileW`: a drive with neither.
    Neither,
}

/// [`Calls`] that run `racer` once, just after the call numbered `at` (counting every exchange,
/// rename and replace), as another program saving in that instant.
struct Sim {
    mode: Mode,
    calls: Cell<u32>,
    at: u32,
    racer: Cell<Option<Box<dyn FnOnce()>>>,
}

impl Sim {
    fn new(mode: Mode) -> Self {
        Self {
            mode,
            calls: Cell::new(0),
            at: 0,
            racer: Cell::new(None),
        }
    }

    fn racing(mode: Mode, at: u32, racer: impl FnOnce() + 'static) -> Self {
        Self {
            mode,
            calls: Cell::new(0),
            at,
            racer: Cell::new(Some(Box::new(racer))),
        }
    }

    fn after<T>(&self, result: io::Result<T>) -> io::Result<T> {
        self.calls.set(self.calls.get() + 1);
        if self.calls.get() == self.at
            && let Some(racer) = self.racer.take()
        {
            racer();
        }
        result
    }
}

impl Calls for Sim {
    fn exchange(&self, a: &Path, b: &Path) -> io::Result<()> {
        let result = match self.mode {
            Mode::Os => Os.exchange(a, b),
            Mode::Windows | Mode::MovedThenFailed | Mode::NothingMoved | Mode::Neither => {
                Err(io::ErrorKind::Unsupported.into())
            }
        };
        self.after(result)
    }

    fn rename_new(&self, from: &Path, to: &Path) -> io::Result<()> {
        self.after(Os.rename_new(from, to))
    }

    fn replace_keeping(
        &self,
        replaced: &Path,
        replacement: &Path,
        backup: &Path,
    ) -> io::Result<()> {
        let result = match self.mode {
            Mode::Os | Mode::Neither => Err(io::ErrorKind::Unsupported.into()),
            Mode::Windows => rename(replaced, backup).and_then(|()| rename(replacement, replaced)),
            Mode::MovedThenFailed => {
                rename(replaced, backup).and_then(|()| Err(io::Error::other("1177")))
            }
            Mode::NothingMoved => Err(io::Error::other("1175")),
        };
        self.after(result)
    }

    fn id(&self, path: &Path) -> Option<FileId> {
        Os.id(path)
    }
}

/// The checked replacement of `target` by `temp`, planned against "old", as a lawyer's file.
fn replace(sim: &Sim, temp: &Path, target: &Path) -> Result<Lost, Failed> {
    replace_checked(sim, temp, target, true, Planned::Present, &mut { CHECKS })
}

const MODES: [Mode; 5] = [
    Mode::Os,
    Mode::Windows,
    Mode::MovedThenFailed,
    Mode::NothingMoved,
    Mode::Neither,
];

/// The plain case, every way: the new content in, nothing else left.
#[test]
fn the_planned_file_is_replaced_and_nothing_is_left() {
    for mode in MODES {
        let dir = TestDir::new("swap-ok");
        let target = file(&dir, "Lease.docx", b"old");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        replace(&Sim::new(mode), &temp, &target).unwrap();
        assert_eq!(read(&target), b"new");
        assert_eq!(names(&dir), ["Lease.docx"]);
    }
}

/// A save that landed after every check by path, before the file was displaced: it comes out,
/// is found not to be the planned bytes, and goes back; the new content goes.
#[test]
fn a_save_before_the_displacement_is_put_back() {
    for mode in MODES {
        let dir = TestDir::new("swap-before");
        let target = file(&dir, "Lease.docx", b"old");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        save(&target, b"theirs");
        let failed = replace(&Sim::new(mode), &temp, &target).unwrap_err();
        assert!(matches!(failed, Failed::Other { kept: None }), "{failed:?}");
        assert_eq!(read(&target), b"theirs");
        // The staged file is the caller's to remove; nothing else is left.
        let mut left = names(&dir);
        left.retain(|name| name != ".clauseo-0.tmp");
        assert_eq!(left, ["Lease.docx"]);
    }
}

/// A save that landed on the new file just after the displacement: left at the name; the
/// planned bytes that came out go (the history holds them).
#[test]
fn a_save_after_the_displacement_stays() {
    for mode in [Mode::Os, Mode::Windows] {
        let dir = TestDir::new("swap-after");
        let target = file(&dir, "Lease.docx", b"old");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        let at = target.clone();
        // The call that displaces: the exchange (after the `ReplaceFileW` that is not there),
        // or `ReplaceFileW`.
        let displaced = if mode == Mode::Os { 2 } else { 1 };
        let sim = Sim::racing(mode, displaced, move || save(&at, b"later"));
        let failed = replace(&sim, &temp, &target).unwrap_err();
        assert!(
            matches!(failed, Failed::Other { kept: None }),
            "{mode:?}: {failed:?}"
        );
        assert_eq!(read(&target), b"later", "{mode:?}");
        // The staged file, if a failed `ReplaceFileW` left it unmoved, is the caller's to remove.
        let mut left = names(&dir);
        left.retain(|name| name != ".clauseo-0.tmp");
        assert_eq!(left, ["Lease.docx"], "{mode:?}");
    }
}

/// Two saves: one before the displacement, one while the first is checked, before it goes back.
/// One is at the name and the other kept beside it under a backup name; the new content is in
/// neither.
#[test]
fn a_second_save_while_putting_back_is_kept_beside() {
    for mode in [Mode::Os, Mode::Windows] {
        let dir = TestDir::new("swap-twice");
        let target = file(&dir, "Lease.docx", b"old");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        save(&target, b"first");
        let at = target.clone();
        // On the new file, after it was checked and before "first" goes back.
        let mut racing = Bytes {
            racer: Some(Box::new(move || save(&at, b"second"))),
        };
        let sim = Sim::new(mode);
        let failed =
            replace_checked(&sim, &temp, &target, true, Planned::Present, &mut racing).unwrap_err();
        let Failed::Other { kept: Some(kept) } = failed else {
            panic!("{mode:?}: {failed:?}");
        };
        // The exchange puts "first" back and keeps "second"; on Windows a `ReplaceFileW` that
        // fails (a scanner holding the new file) moves "first" aside, "second" takes the free
        // name, and "first" is kept. Either way both saves are there and the new content is not.
        let mut found = [read(&target), read(&kept)];
        found.sort();
        assert_eq!(found, [b"first".to_vec(), b"second".to_vec()], "{mode:?}");
        assert!(kept.to_string_lossy().ends_with(".orig.tmp"));
    }
}

/// Windows: `ReplaceFileW` moved the old file aside and failed, and a save made the name again
/// before anything else: theirs stays, the planned bytes go, the new content goes.
#[test]
fn a_file_made_at_the_name_after_a_failed_replace_stays() {
    let dir = TestDir::new("swap-taken");
    let target = file(&dir, "Lease.docx", b"old");
    let temp = file(&dir, ".clauseo-0.tmp", b"new");
    let at = target.clone();
    let sim = Sim::racing(Mode::MovedThenFailed, 1, move || save(&at, b"theirs"));
    let failed = replace(&sim, &temp, &target).unwrap_err();
    assert!(matches!(failed, Failed::Other { kept: None }), "{failed:?}");
    assert_eq!(read(&target), b"theirs");
}

/// A file made at the name while it is free, between the move aside and the new file's rename:
/// the rename never replaces it.
#[test]
fn a_file_made_while_the_name_is_free_is_never_replaced() {
    for mode in [Mode::MovedThenFailed, Mode::NothingMoved, Mode::Neither] {
        let dir = TestDir::new("swap-free");
        let target = file(&dir, "Lease.docx", b"old");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        let at = target.clone();
        // The call that frees the name: `ReplaceFileW`'s move (1177), else the move aside.
        let free = match mode {
            Mode::MovedThenFailed => 1,
            Mode::NothingMoved => 2,
            Mode::Os | Mode::Windows | Mode::Neither => 3,
        };
        let sim = Sim::racing(mode, free, move || {
            create_new(&at).unwrap().write_all(b"theirs").unwrap();
        });
        let failed = replace(&sim, &temp, &target).unwrap_err();
        assert!(matches!(failed, Failed::Other { kept: None }), "{failed:?}");
        assert_eq!(read(&target), b"theirs");
    }
}

/// A target planned as absent: a file made there since is never replaced.
#[test]
fn a_file_made_where_none_was_planned_stays() {
    let dir = TestDir::new("swap-absent");
    let target = file(&dir, "Lease.docx", b"theirs");
    let temp = file(&dir, ".clauseo-0.tmp", b"new");
    let failed =
        replace_checked(&Os, &temp, &target, true, Planned::Absent, &mut { CHECKS }).unwrap_err();
    assert!(matches!(failed, Failed::Other { kept: None }), "{failed:?}");
    assert_eq!(read(&target), b"theirs");

    let missing = dir.path().join("Memo.docx");
    replace_checked(&Os, &temp, &missing, true, Planned::Absent, &mut { CHECKS }).unwrap();
    assert_eq!(read(&missing), b"new");
}

/// A target gone since the checks: nothing is written.
#[test]
fn a_target_gone_since_the_checks_is_not_written() {
    for mode in MODES {
        let dir = TestDir::new("swap-gone");
        let temp = file(&dir, ".clauseo-0.tmp", b"new");
        let target = dir.path().join("Lease.docx");
        let failed = replace(&Sim::new(mode), &temp, &target).unwrap_err();
        assert!(matches!(failed, Failed::Other { kept: None }), "{failed:?}");
        assert!(!target.exists());
    }
}
