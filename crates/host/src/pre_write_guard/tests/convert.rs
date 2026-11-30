//! Run 3: a shell command that reads a Word document by converting it (`textutil -convert txt`,
//! `pandoc` to text) is refused while stetdoc is on `PATH`, under both agents' hooks, with the
//! reason that sends the agent to stetdoc (`names/convert.rs`). Converting to another document,
//! making a new one from Markdown, `textutil -info` and any of it with no stetdoc go on.

use std::ffi::OsString;

use serde_json::json;

use super::{DENY, Fixture, IGNORED};
use crate::pre_write_guard::run_with;

const CONVERTED: &str = "Clauseo doesn't let the agent read a Word document by converting it: \
                         read it with stetdoc (stetdoc skills get core first, then stetdoc view, \
                         with --find to search it).\n";

/// The guard's stderr for the `Bash` command `command`, under Codex's hook (no arguments) and
/// Claude Code's (`--matter`), which must agree, with stetdoc on `PATH` or not.
fn check(fx: &Fixture, command: &str, stetdoc: bool) -> String {
    let hook = fx.hook("Bash", &json!({"command": command})).to_string();
    let matter = fx.path("m");
    let answers: Vec<String> = [vec![], vec!["--matter", matter.as_str()]]
        .into_iter()
        .map(|args| {
            let args: Vec<OsString> = args.iter().map(OsString::from).collect();
            let mut errors = Vec::new();
            let out = (Vec::new(), &mut errors);
            let code = run_with(&args, hook.as_bytes(), out, (false, stetdoc));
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
    ];
    for command in read {
        assert_eq!(check(&fx, command, true), CONVERTED, "{command}");
        assert_eq!(check(&fx, command, false), "", "{command}: no stetdoc");
    }
    for command in [
        "textutil -info Free.docx",
        "textutil -convert docx notes.txt",
        "textutil -convert odt Free.docx",
        "pandoc \"/work/memo.md\" -o \"Advice to client.docx\"",
        "pandoc memo.md --reference-doc Free.docx -o Advice.docx",
        "pandoc Free.docx -o Free.pdf",
        "pandoc notes.txt -o notes.md",
        "stetdoc view --find \"clause 5\" Free.docx",
        "cat Free.docx",
    ] {
        assert_eq!(check(&fx, command, true), "", "{command}");
    }
}
