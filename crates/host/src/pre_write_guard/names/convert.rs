//! A shell command that reads a Word document by converting it (run 3: Haiku read a `.docx`
//! with `textutil -convert txt` and never ran stetdoc), which the guard refuses when stetdoc is
//! on the hook's `PATH`, so the agent reads it with stetdoc instead (`Refusal::WordConverted`).
//!
//! - `textutil` with a `.docx` word and `-stdout`, or `-convert`/`-cat` to a format that is not
//!   another word processor's (`txt`, `html`, `rtf`, `rtfd`, `webarchive`): a read. To `doc`,
//!   `docx`, `odt` or `wordml` it makes a document for the lawyer, and `-info` only reads the
//!   file's facts: both go on.
//! - `pandoc` with a `.docx` input (a word that is not an option, nor the value of `-o`,
//!   `--output` or `--reference-doc`) and its output on standard output or in a text file
//!   (`.txt`, `.md`, `.markdown`, `.html`, `.htm`, `.json`): a read. To a `.pdf`, `.odt` or
//!   another document it goes on, and so does a new document made from Markdown (the
//!   instructions' own `pandoc "<file>.md" -o "<Name>.docx"`).

use super::program_name;
use crate::pre_write_guard::shell::command_words;

/// The formats `textutil` converts a document to for the lawyer, not to read it.
const TEXTUTIL_DOCUMENTS: [&str; 4] = ["doc", "docx", "odt", "wordml"];

/// The extensions of a `pandoc` output that is read as text.
const PANDOC_TEXT: [&str; 6] = [".txt", ".md", ".markdown", ".html", ".htm", ".json"];

/// The `pandoc` options whose value is a file that is not its input.
const PANDOC_FILE_OPTIONS: [&str; 3] = ["-o", "--output", "--reference-doc"];

/// Whether `word` names a `.docx` file.
fn docx(word: &str) -> bool {
    word.to_ascii_lowercase().ends_with(".docx")
}

/// Whether the segment `words` reads a Word document by converting it (module doc).
pub(in crate::pre_write_guard) fn reads_word(words: &[String]) -> bool {
    let Some((program, args)) = command_words(words).split_first() else {
        return false;
    };
    match program_name(program).as_str() {
        "textutil" => textutil_reads(args),
        "pandoc" => pandoc_reads(args),
        _ => false,
    }
}

fn textutil_reads(args: &[String]) -> bool {
    if !args.iter().any(|arg| docx(arg)) {
        return false;
    }
    let mut words = args.iter();
    let mut reads = false;
    while let Some(arg) = words.next() {
        match arg.as_str() {
            "-stdout" => reads = true,
            "-convert" | "-cat" => {
                let format = words.next().map(|format| format.to_ascii_lowercase());
                if !format.is_some_and(|format| TEXTUTIL_DOCUMENTS.contains(&format.as_str())) {
                    reads = true;
                }
            }
            _ => {}
        }
    }
    reads
}

fn pandoc_reads(args: &[String]) -> bool {
    let mut input = false;
    let mut output: Option<&str> = None;
    let mut words = args.iter();
    while let Some(arg) = words.next() {
        let arg = arg.as_str();
        if PANDOC_FILE_OPTIONS.contains(&arg) {
            let value = words.next().map(String::as_str);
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
    let as_text = output.is_none_or(|file| {
        let file = file.to_ascii_lowercase();
        file == "-"
            || PANDOC_TEXT
                .iter()
                .any(|extension| file.ends_with(extension))
    });
    input && as_text
}
