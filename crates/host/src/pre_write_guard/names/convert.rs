//! A shell command that reads a Word document by converting it (run 3: Haiku read a `.docx`
//! with `textutil -convert txt` and never ran stetdoc), which the guard refuses when stetdoc is
//! on the hook's `PATH`, so the agent reads it with stetdoc instead (`Refusal::WordConverted`).
//!
//! An output redirection's target (`> Advice.docx`) is never an input: it is where standard
//! output goes. An input redirection (`< In.docx`) is an input, as the splitter gives it.
//!
//! - `textutil` with a `.docx` input, converted (`-convert` or `-cat`) to a format that is not
//!   another word processor's (`txt`, `html`, `rtf`, `rtfd`, `webarchive`): a read, to a file
//!   or to standard output. To `doc`, `docx`, `odt` or `wordml` it makes a document for the
//!   lawyer, and `-info` only reads the file's facts: both go on.
//! - `pandoc` with a `.docx` input (a word that is not an option, nor the value of `-o`,
//!   `--output` or `--reference-doc`) and its output read as text: written to standard output
//!   that is not redirected to a file, or to a text file (`.txt`, `.md`, `.markdown`, `.html`,
//!   `.htm`, `.json`) by `-o` or by a redirection. To a `.pdf`, `.odt` or another document it
//!   goes on, and so does a new document made from Markdown (the instructions' own
//!   `pandoc "<file>.md" -o "<Name>.docx"`, or `pandoc memo.md -t docx > Advice.docx`).

use super::program_name;
use crate::pre_write_guard::shell::command_words;
use crate::pre_write_guard::words::{Role, Segment};

/// The formats `textutil` converts a document to for the lawyer, not to read it.
const TEXTUTIL_DOCUMENTS: [&str; 4] = ["doc", "docx", "odt", "wordml"];

/// The extensions of a `pandoc` output that is read as text.
const PANDOC_TEXT: [&str; 6] = [".txt", ".md", ".markdown", ".html", ".htm", ".json"];

/// The `pandoc` options whose value is a file that is not its input.
const PANDOC_FILE_OPTIONS: [&str; 3] = ["-o", "--output", "--reference-doc"];

/// The programs [`reads_word`] knows: a command naming neither needs no closer look.
pub(in crate::pre_write_guard) const CONVERTERS: [&str; 2] = ["textutil", "pandoc"];

/// Whether `word` names a `.docx` file.
fn docx(word: &str) -> bool {
    word.to_ascii_lowercase().ends_with(".docx")
}

/// A simple command's arguments without its redirections, and where its standard output goes
/// when redirected to a file (the last such target; a duplication such as `>&2` is none).
struct Args<'a> {
    args: Vec<&'a str>,
    stdout: Option<&'a str>,
}

impl<'a> Args<'a> {
    fn of(words: &'a [String], roles: &[Role]) -> Self {
        let (mut args, mut stdout) = (Vec::new(), None);
        for (at, word) in words.iter().enumerate() {
            match roles.get(at).copied().unwrap_or_default() {
                Role::Arg => args.push(word.as_str()),
                Role::Target => {
                    let stream = at
                        .checked_sub(1)
                        .filter(|before| roles.get(*before) == Some(&Role::Stream))
                        .and_then(|before| words.get(before));
                    let of_stdout = stream.is_none_or(|stream| stream == "1" || stream == "*");
                    if of_stdout && !word.starts_with('&') {
                        stdout = Some(word.as_str());
                    }
                }
                Role::Stream | Role::Alt => {}
            }
        }
        Self { args, stdout }
    }
}

/// Whether the simple command `segment` reads a Word document by converting it (module doc).
pub(in crate::pre_write_guard) fn reads_word(segment: &Segment) -> bool {
    let words = command_words(&segment.words);
    let skipped = segment.words.len().saturating_sub(words.len());
    let roles = segment.roles.get(skipped..).unwrap_or_default();
    let Args { args, stdout } = Args::of(words, roles);
    let Some((program, args)) = args.split_first() else {
        return false;
    };
    match program_name(program).as_str() {
        "textutil" => textutil_reads(args),
        "pandoc" => pandoc_reads(args, stdout),
        _ => false,
    }
}

fn textutil_reads(args: &[&str]) -> bool {
    if !args.iter().any(|arg| docx(arg)) {
        return false;
    }
    let mut words = args.iter();
    let mut reads = false;
    while let Some(arg) = words.next() {
        if matches!(*arg, "-convert" | "-cat") {
            let format = words.next().map(|format| format.to_ascii_lowercase());
            if !format.is_some_and(|format| TEXTUTIL_DOCUMENTS.contains(&format.as_str())) {
                reads = true;
            }
        }
    }
    reads
}

fn pandoc_reads(args: &[&str], stdout: Option<&str>) -> bool {
    let mut input = false;
    let mut output: Option<&str> = None;
    let mut words = args.iter();
    while let Some(arg) = words.next() {
        let arg = *arg;
        if PANDOC_FILE_OPTIONS.contains(&arg) {
            let value = words.next().copied();
            if arg != "--reference-doc" {
                output = value;
            }
        } else if let Some(value) = arg.strip_prefix("--output=") {
            output = Some(value);
        } else if let Some(value) = arg.strip_prefix("-o").filter(|value| !value.is_empty()) {
            output = Some(value);
        } else if !arg.starts_with('-') && docx(arg) {
            input = true;
        }
    }
    // `-o -` writes standard output, as no `-o` does.
    let file = output.filter(|file| *file != "-").or(stdout);
    let as_text = file.is_none_or(|file| {
        let file = file.to_ascii_lowercase();
        PANDOC_TEXT
            .iter()
            .any(|extension| file.ends_with(extension))
    });
    input && as_text
}
