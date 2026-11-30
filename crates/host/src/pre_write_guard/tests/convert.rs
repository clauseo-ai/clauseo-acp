//! Run 3: a shell command that reads a Word document by converting it (`textutil -convert txt`,
//! `pandoc` to text) is refused while stetdoc is on `PATH`, under both agents' hooks, with the
//! reason that sends the agent to stetdoc (`names/convert.rs`). Converting to another document,
//! making a new one from Markdown (to a file or through a redirection), `textutil -info` and
//! any of it with no stetdoc go on. And the lookup of stetdoc on `PATH` itself.

use std::ffi::OsString;
use std::path::PathBuf;

use serde_json::json;

use super::{DENY, Fixture, IGNORED};
use crate::pre_write_guard::{run_with, stetdoc_in};
use crate::write;

const CONVERTED: &str = "Clauseo doesn't let the agent read a Word document by converting it: \
                         read it with stetdoc (stetdoc skills get core first, then stetdoc view, \
                         with --find to search it).\n";

/// The guard's stderr for the `Bash` command `command`, under Codex's hook (no arguments) and
/// Claude Code's (`--matter`), which must agree, with stetdoc on `PATH` or not.
fn check(fx: &Fixture, command: &str, stetdoc: bool) -> String {
    check_tool(fx, "Bash", command, stetdoc)
}

/// [`check`] for the shell tool `tool`.
fn check_tool(fx: &Fixture, tool: &str, command: &str, stetdoc: bool) -> String {
    let hook = fx.hook(tool, &json!({"command": command})).to_string();
    let matter = fx.path("m");
    let answers: Vec<String> = [vec![], vec!["--matter", matter.as_str()]]
        .into_iter()
        .map(|args| {
            let args: Vec<OsString> = args.iter().map(OsString::from).collect();
            let mut errors = Vec::new();
            let out = (Vec::new(), &mut errors);
            let code = run_with(&args, hook.as_bytes(), out, (false, &|| stetdoc));
            let errors = String::from_utf8(errors).unwrap();
            let refused = !errors.is_empty() && !errors.starts_with(IGNORED);
            assert_eq!(code, if refused { DENY } else { 0 }, "{errors}");
            errors
        })
        .collect();
    assert_eq!(answers[0], answers[1], "{command}");
    answers[0].clone()
}

#[test]
fn reading_a_word_document_by_converting_it_is_refused_while_stetdoc_is_on_path() {
    let fx = Fixture::new("convert-read");
    let read = [
        "textutil -convert txt -stdout \"Supply Agreement.docx\"",
        "textutil -convert txt Free.docx",
        "textutil -convert html -output /tmp/x.html Free.docx",
        // unix-paths-ok: a command line the guard reads as words, never a path it opens
        "/usr/bin/textutil -cat txt a.docx b.docx",
        "textutil -stdout -convert TXT Free.DOCX | head -50",
        "cd sub && textutil -convert txt ../Free.docx && cat ../Free.txt",
        "pandoc Free.docx",
        "pandoc -t plain Free.docx",
        "pandoc Free.docx -o /tmp/free.md",
        "pandoc --output=free.txt Free.docx",
        "pandoc -ofree.html Free.docx",
        "pandoc Free.docx -o -",
        "pandoc Free.docx > free.md",
        "pandoc -f docx < Free.docx",
        "pandoc Free.docx 2> err.docx",
        "textutil -convert txt -stdout Free.docx > free.txt",
        // any output but a document's is a read: a terminal, a file with no extension or a text
        // format's
        // unix-paths-ok: a command line the guard reads as words, never a path it opens
        "pandoc Free.docx -t plain > /dev/stdout",
        "pandoc Free.docx -t plain > notes && cat notes",
        "pandoc Free.docx -o notes",
        "pandoc Free.docx > out.rst",
        "pandoc Free.docx > out.org",
        "pandoc Free.docx -o out.tex",
        // a named format decides over the file's name, and rtf is text
        "pandoc Free.docx -t plain -o notes.docx && cat notes.docx",
        "pandoc Free.docx --to=markdown -o x.docx",
        "pandoc Free.docx -o out.rtf",
        // in Bash the last `>` for standard output wins, after a `2>` too
        // unix-paths-ok: a command line the guard reads as words, never a path it opens
        "pandoc Free.docx -t plain > x.docx 2>/dev/null > notes.txt",
        // a name spelled with quotes or escapes is the program all the same
        "pan''doc Free.docx",
        "p\\andoc Free.docx",
        "\"text\"util -convert txt Free.docx",
    ];
    // Every command that goes the wrong way, so one failing case never hides another.
    let let_through: Vec<&str> = read
        .into_iter()
        .filter(|command| check(&fx, command, true) != CONVERTED)
        .collect();
    assert_eq!(let_through, Vec::<&str>::new());
    let without: Vec<&str> = read
        .into_iter()
        .filter(|command| !check(&fx, command, false).is_empty())
        .collect();
    assert_eq!(without, Vec::<&str>::new(), "refused with no stetdoc");
    let go_on = [
        "textutil -info Free.docx",
        "textutil -convert docx notes.txt",
        "textutil -convert odt Free.docx",
        "pandoc \"/work/memo.md\" -o \"Advice to client.docx\"",
        "pandoc memo.md --reference-doc Free.docx -o Advice.docx",
        "pandoc Free.docx -o Free.pdf",
        "pandoc notes.txt -o notes.md",
        "pandoc memo.md -t docx > \"Advice.docx\"",
        "pandoc memo.md -t docx -o - > Advice.docx",
        "pandoc Free.docx -t docx > Copy.docx",
        "pandoc Free.docx --to=docx+styles -o Copy.docx",
        "pandoc Free.docx -t odt -o Copy",
        "textutil -convert docx -stdout notes.txt > Out.docx",
        "textutil -convert docx -stdout Free.docx > Copy.docx",
        "stetdoc view --find \"clause 5\" Free.docx",
        "cat Free.docx",
    ];
    let refused: Vec<&str> = go_on
        .into_iter()
        .filter(|command| !check(&fx, command, true).is_empty())
        .collect();
    assert_eq!(refused, Vec::<&str>::new());
}

/// PowerShell's spellings: a backtick inside the name, and a `2>` target with a 7-only escape,
/// whose Windows PowerShell 5.1 spelling is still the error stream's, not standard output's (so
/// standard output, unredirected, is read).
#[test]
fn powershell_spellings_of_a_conversion_are_refused() {
    let fx = Fixture::new("convert-powershell");
    let let_through: Vec<&str> = ["pan`doc Free.docx", "pandoc Free.docx 2> log`e.docx"]
        .into_iter()
        .filter(|command| check_tool(&fx, "PowerShell", command, true) != CONVERTED)
        .collect();
    assert_eq!(let_through, Vec::<&str>::new());
    assert_eq!(
        check_tool(
            &fx,
            "PowerShell",
            "pandoc memo.md -t docx -o Advice.docx",
            true
        ),
        ""
    );
}

/// A folder of the fixture holding the files `names`, each a program (executable on Unix).
fn folder_with(fx: &Fixture, folder: &str, names: &[&str]) -> PathBuf {
    let path = PathBuf::from(fx.path(folder));
    write::create_dir_all(&path).unwrap();
    for name in names {
        let file = path.join(name);
        write::write_file(&file, b"#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        write::set_mode(&file, 0o755).unwrap();
    }
    path
}

/// stetdoc is found by its name with the OS's suffix, in an absolute folder, as a program: on
/// Windows `stetdoc.exe` alone (a `stetdoc.cmd` does not count), elsewhere `stetdoc`, never a
/// folder of that name, a relative folder, or (on Unix) a file without an execute bit.
#[test]
fn stetdoc_is_found_on_path_by_its_programs_name() {
    let fx = Fixture::new("convert-path");
    let exe = folder_with(&fx, "bin-exe", &["stetdoc.exe"]);
    let cmd = folder_with(&fx, "bin-cmd", &["stetdoc.cmd"]);
    let bare = folder_with(&fx, "bin-bare", &["stetdoc"]);
    let none = folder_with(&fx, "bin-none", &["pandoc"]);
    // As on Windows: `stetdoc.exe`, after a folder without it, found; `stetdoc.cmd` not.
    assert!(stetdoc_in([none.clone(), exe.clone()], ".exe"));
    assert!(!stetdoc_in([cmd.clone(), bare.clone()], ".exe"));
    // As on macOS and Linux: `stetdoc` itself.
    assert!(stetdoc_in([bare.clone()], ""));
    assert!(!stetdoc_in([exe, cmd, none.clone()], ""));
    // A folder named `stetdoc`, and a relative folder holding it, are not the program.
    let named = folder_with(&fx, "bin-dir", &[]);
    write::create_dir_all(&named.join("stetdoc")).unwrap();
    assert!(!stetdoc_in([named], ""));
    assert!(!stetdoc_in([PathBuf::from("bin-bare")], ""));
    assert!(!stetdoc_in(Vec::<PathBuf>::new(), ""));
    #[cfg(unix)]
    {
        let plain = folder_with(&fx, "bin-plain", &["stetdoc"]);
        write::set_mode(&plain.join("stetdoc"), 0o644).unwrap();
        assert!(!stetdoc_in([plain], ""));
    }
    assert!(stetdoc_in([none, bare], ""));
}

/// A Windows `PATH` as Windows splits it: `;` between folders, a quoted folder with a `;` in it,
/// backslashes, and the `\\?\` prefix `canonicalize` gives.
#[cfg(windows)]
#[test]
#[expect(
    clippy::disallowed_methods,
    reason = "the test splits a Windows PATH as the guard's lookup does"
)]
fn stetdoc_is_found_on_a_windows_path() {
    let fx = Fixture::new("convert-path-windows");
    let exe = folder_with(&fx, "bin;exe", &["stetdoc.exe"]);
    let path = format!("C:\\Nowhere;\"{}\";C:\\Other", exe.display());
    assert!(stetdoc_in(std::env::split_paths(&path), ".exe"));
    let verbatim = format!("\\\\?\\{}", exe.display());
    assert!(stetdoc_in([PathBuf::from(verbatim)], ".exe"));
    assert!(!stetdoc_in(
        std::env::split_paths("C:\\Nowhere;C:\\Other"),
        ".exe"
    ));
}
