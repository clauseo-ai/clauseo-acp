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
//!   `--output` or `--reference-doc`) and its output anything but a document. With a format
//!   (`-t`, `--to`, `-w`, `--write`), the format decides, whatever the file is called
//!   ([`PANDOC_DOCUMENT_FORMATS`]: `-t plain -o notes.docx` is a read). Without one, the file
//!   does: standard output, `/dev/stdout`, or a file (by `-o` or by a redirection) whose
//!   extension is not a document's ([`PANDOC_DOCUMENTS`]: `notes`, `out.rst`, `out.rtf` are
//!   reads; rtf is text to read, as `textutil`'s is). To a `.pdf`, `.odt` or another document it
//!   goes on, and so does a new document made from Markdown (the instructions' own
//!   `pandoc "<file>.md" -o "<Name>.docx"`, or `pandoc memo.md -t docx > Advice.docx`).
//! - Standard output's target is the last `>` (or `1>`, `&>`) in Bash; under PowerShell a target
//!   right after a target is the same one as Windows PowerShell 5.1 spells it (`words.rs`), of
//!   the same stream.

use super::program_name;
use crate::pre_write_guard::shell::command_words;
use crate::pre_write_guard::words::{Role, Segment};

/// The formats `textutil` converts a document to for the lawyer, not to read it.
const TEXTUTIL_DOCUMENTS: [&str; 4] = ["doc", "docx", "odt", "wordml"];

/// The extensions of a `pandoc` output that is a document for the lawyer, not text to read.
const PANDOC_DOCUMENTS: [&str; 7] = [".docx", ".doc", ".odt", ".pdf", ".epub", ".pptx", ".dotx"];

/// The `pandoc` output formats that make a document for the lawyer (`epub2`, `epub3` too); any
/// other named format is text to read, whatever the file is called.
const PANDOC_DOCUMENT_FORMATS: [&str; 8] = [
    "docx", "odt", "pdf", "doc", "epub", "epub2", "epub3", "pptx",
];

/// The `pandoc` options whose value is the output format.
const PANDOC_FORMAT_OPTIONS: [&str; 4] = ["-t", "--to", "-w", "--write"];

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
    /// The arguments of `words` (with `roles`), read the `powershell` way or Bash's.
    fn of(words: &'a [String], roles: &[Role], powershell: bool) -> Self {
        let (mut args, mut stdout) = (Vec::new(), None);
        // Under PowerShell, whether the last target was standard output's: a target right after
        // a target is the same one as Windows PowerShell 5.1 spells it (`words.rs`). Bash has no
        // such spelling: there each `>` is its own, and the last for a stream wins.
        let mut last: Option<bool> = None;
        for (at, word) in words.iter().enumerate() {
            let role = roles.get(at).copied().unwrap_or_default();
            match role {
                Role::Arg => args.push(word.as_str()),
                Role::Target => {
                    let before = at.checked_sub(1).and_then(|before| roles.get(before));
                    let of_stdout = match (before, last) {
                        (Some(Role::Target), Some(same)) if powershell => same,
                        (Some(Role::Stream), _) => {
                            let stream = at.checked_sub(1).and_then(|before| words.get(before));
                            stream.is_some_and(|stream| stream == "1" || stream == "*")
                        }
                        _ => true,
                    };
                    if of_stdout && !word.starts_with('&') {
                        stdout = Some(word.as_str());
                    }
                    last = Some(of_stdout);
                    continue;
                }
                Role::Stream | Role::Alt => {}
            }
            last = None;
        }
        Self { args, stdout }
    }
}

/// Whether the simple command `segment` reads a Word document by converting it (module doc).
/// `powershell` when the command is read the PowerShell way (`Escape::Backtick`).
pub(in crate::pre_write_guard) fn reads_word(segment: &Segment, powershell: bool) -> bool {
    let words = command_words(&segment.words);
    let skipped = segment.words.len().saturating_sub(words.len());
    let roles = segment.roles.get(skipped..).unwrap_or_default();
    let Args { args, stdout } = Args::of(words, roles, powershell);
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
    let mut format: Option<&str> = None;
    let mut words = args.iter();
    while let Some(arg) = words.next() {
        let arg = *arg;
        if PANDOC_FORMAT_OPTIONS.contains(&arg) {
            format = words.next().copied();
        } else if let Some(value) = (arg.strip_prefix("--to="))
            .or_else(|| arg.strip_prefix("--write="))
            .or_else(|| arg.strip_prefix("-t").filter(|value| !value.is_empty()))
            .or_else(|| arg.strip_prefix("-w").filter(|value| !value.is_empty()))
        {
            format = Some(value);
        } else if PANDOC_FILE_OPTIONS.contains(&arg) {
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
    let document = match format {
        // the format's name before its extensions (`docx+styles`, `markdown-smart`)
        Some(format) => {
            let name = format.split(['+', '-']).next().unwrap_or(format);
            PANDOC_DOCUMENT_FORMATS.contains(&name.to_ascii_lowercase().as_str())
        }
        None => file.is_some_and(|file| {
            let file = file.to_ascii_lowercase();
            PANDOC_DOCUMENTS
                .iter()
                .any(|extension| file.ends_with(extension))
        }),
    };
    input && !document
}
