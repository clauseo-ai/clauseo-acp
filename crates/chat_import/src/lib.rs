//! `clauseo-chat-import`: a lawyer's chats in other apps, read for "Bring over from other
//! apps" (decision record 0066), and each rendered as a Markdown document for a matter.
//!
//! # Owns
//!
//! - Reading a data export the lawyer picked: a `ChatGPT` or Claude `.zip`, the folder it unzips
//!   to (Safari unzips downloads), or one `conversations*.json` ([`export`]).
//! - Reading the session files of Codex (`$CODEX_HOME/sessions`) and Claude Code
//!   (`$CLAUDE_CONFIG_DIR/projects`) on this computer ([`local`]).
//! - The document each chat becomes, and its file name ([`markdown`]).
//!
//! # Contract
//!
//! - Reads only. Nothing here writes a file, starts a process or touches the network; the host
//!   writes the documents through `clauseo-matters`.
//! - Bounded memory: a conversations file is split into its array's elements by a byte scanner
//!   ([`array`]), and one chat at a time is parsed and handed to the caller, so a file of
//!   hundreds of MB never sits in memory. One chat past [`CHAT_MAX`] bytes of JSON is skipped
//!   and counted, never parsed. A session file is read line by line, a line past [`LINE_MAX`]
//!   skipped.
//! - A zip is read in place: its end records first, which must have the one layout exports
//!   have (one end record ending the file, no bytes prepended, a ZIP64 record with no extensible
//!   data; else [`ReadError::Damaged`]) and an entry count and directory size within
//!   [`ZIP_ENTRIES_MAX`] and [`ZIP_DIRECTORY_MAX`] ([`ReadError::TooBig`]) before anything is
//!   indexed; then its central directory, then only the `conversations*.json`
//!   entries, streamed. A zip whose names include one that would land outside a folder (`..`,
//!   a root, a drive, a `\`) or one listed twice is refused whole ([`ReadError::Unsafe`]), as
//!   is an encrypted entry. Past [`EXPORT_MAX`] bytes read out of the whole export, every file
//!   together, is [`ReadError::TooBig`] (`export::Limits`).
//! - Never through a link: an app's folders and files below its own folder, the export's
//!   folder and the files in it are opened without following one (`nofollow.rs`).
//! - Kept of each chat: the lawyer's and the assistant's words, each message's time, and the
//!   names of files attached. Dropped: tool calls and results, reasoning, system and hidden
//!   messages, and the context an app adds to a prompt.
//! - Every chat has a stable key ([`Chat::key`]): the app and the app's own id. The same chat
//!   read again has the same key, so the host can skip it on a second import.
//! - Off the host thread: every function here may block on the disk.

pub mod array;
pub mod export;
pub mod local;
pub mod markdown;
pub mod time;

mod chatgpt;
mod claude;
mod claude_code;
mod codex;
mod jsonl;
mod nofollow;
mod text;
mod zip_end;

/// The most bytes of one chat's JSON in an export: one past it is skipped, never parsed.
pub const CHAT_MAX: usize = 64 * 1024 * 1024;

/// The most bytes of one line of a session file: one past it is skipped.
pub const LINE_MAX: usize = 16 * 1024 * 1024;

/// The most bytes one export gives as it is read: its conversations files together, as they
/// come out of the zip (decompressed) or off the disk.
pub const EXPORT_MAX: u64 = 8 * 1024 * 1024 * 1024;

/// The most entries a zip may list (an export holds every image the lawyer uploaded), checked
/// in its end record before it is indexed.
pub const ZIP_ENTRIES_MAX: u64 = 200_000;

/// The most bytes of a zip's central directory, checked in its end record before it is read.
pub const ZIP_DIRECTORY_MAX: u64 = 64 * 1024 * 1024;

/// The most session files read from one app's folder.
pub const FILES_MAX: usize = 20_000;

/// The most bytes of one session file: a bigger one is skipped.
pub const FILE_MAX: u64 = 1024 * 1024 * 1024;

/// The app a chat comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum App {
    /// `ChatGPT` (chatgpt.com and its apps), from its data export.
    ChatGpt,
    /// Claude (claude.ai and its apps), from its data export.
    Claude,
    /// Claude Code, from its session files.
    ClaudeCode,
    /// Codex (its command line, app and editor extension), from its session files.
    Codex,
}

impl App {
    /// Every app, in the order the screen lists them.
    pub const ALL: [Self; 4] = [Self::ChatGpt, Self::Claude, Self::ClaudeCode, Self::Codex];

    /// The short name keys use: `chatgpt`, `claude`, `claude_code`, `codex`.
    pub const fn wire(self) -> &'static str {
        match self {
            Self::ChatGpt => "chatgpt",
            Self::Claude => "claude",
            Self::ClaudeCode => "claude_code",
            Self::Codex => "codex",
        }
    }

    /// The app's name as people know it: the document's words and its folder's name.
    pub const fn name(self) -> &'static str {
        match self {
            Self::ChatGpt => "ChatGPT",
            Self::Claude => "Claude",
            Self::ClaudeCode => "Claude Code",
            Self::Codex => "Codex",
        }
    }

    /// Who answers in it, as the document names them.
    pub const fn assistant(self) -> &'static str {
        match self {
            Self::ChatGpt => "ChatGPT",
            Self::Claude | Self::ClaudeCode => "Claude",
            Self::Codex => "Codex",
        }
    }
}

/// Who wrote a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    /// The lawyer.
    You,
    /// The app's assistant.
    Assistant,
}

/// One message of a chat.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Message {
    /// Who wrote it.
    pub role: Role,
    /// Its words, as the app kept them (Markdown, mostly).
    pub text: String,
    /// When, in Unix milliseconds, when the app kept it.
    pub at_ms: Option<i64>,
    /// The names of files attached to it.
    pub attachments: Vec<String>,
}

/// One chat, as read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chat {
    /// Where it comes from.
    pub app: App,
    /// The app's own id for it.
    pub id: String,
    /// Its title, on one line; the first words of its first message when the app gave none.
    pub title: String,
    /// When it started, in Unix milliseconds.
    pub created_ms: Option<i64>,
    /// When it last changed, in Unix milliseconds.
    pub updated_ms: Option<i64>,
    /// Its messages, oldest first.
    pub messages: Vec<Message>,
}

impl Chat {
    /// Its stable key: `<app>:<the app's id>`.
    pub fn key(&self) -> String {
        format!("{}:{}", self.app.wire(), self.id)
    }
}

/// Whether a reader goes on after a chat.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Flow {
    /// Read the next chat.
    Go,
    /// Stop reading: the caller has what it needs.
    Stop,
}

/// What a read found, besides the chats it handed over.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Report {
    /// Chats handed over.
    pub chats: u64,
    /// Chats with no message left once tool noise is dropped: not handed over.
    pub empty: u64,
    /// Chats or files past a size cap: skipped, never parsed.
    pub too_big: u64,
    /// Elements or files that are no chat Clauseo knows (another shape): skipped.
    pub unknown: u64,
}

/// Why nothing could be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadError {
    /// Nothing there: no such file, or no conversations file in it.
    NotFound,
    /// A zip that does not open: cut short, damaged, or not a zip.
    Damaged,
    /// A zip with a name that would land outside a folder or listed twice, an encrypted entry,
    /// or a link.
    Unsafe,
    /// Past a cap: too many entries, or an entry too big.
    TooBig,
    /// Conversations in a shape Clauseo does not know: no chat in them.
    UnknownShape,
    /// The disk failed mid-read.
    Io,
}

impl ReadError {
    /// A short code for a log line (never a path or a chat's words).
    pub const fn code(self) -> &'static str {
        match self {
            Self::NotFound => "not_found",
            Self::Damaged => "damaged",
            Self::Unsafe => "unsafe",
            Self::TooBig => "too_big",
            Self::UnknownShape => "unknown_shape",
            Self::Io => "io",
        }
    }
}
