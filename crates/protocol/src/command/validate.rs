//! Shape validation for commands, shared by every surface that takes commands (`desktop`,
//! `transport_ws`, `cli`), the [`ValidatedCommand`] it makes, and the limits it checks. State
//! checks are the host's.

use std::io;

use super::{CommandEnvelope, HostCommand, MatterSource};
use crate::title::shows_something;
#[cfg(doc)]
use crate::{AgentChoiceId, DeliveryRequest, check_display_title};
use crate::{
    AllowScope, CommandId, Delivery, ElicitationResponse, Error, FileChoice, FileDecision,
    MatterPath, Measure, PromptBlock, RawPayload, RestoreRequest, Title, UpdateMode, escaped_len,
    is_windows_reserved_name,
};

/// Most prompt text (6 MiB), in JSON-escaped bytes summed over the prompt's `Text` blocks, as
/// [`escaped_len`](crate::escaped_len) counts them. Escaped, not raw: the prompt goes to the
/// agent as one JSON line, and the agent replays it as one line when a conversation is reopened,
/// so the bound must hold for the line, which escaping can make up to six times longer than the
/// text. 6 MiB leaves room for the replayed line's envelope under the 8 MiB the ACP client reads
/// per line, and is above what Claude or `ChatGPT` accept, so the agent refuses first.
pub const MAX_PROMPT_TEXT_BYTES: usize = 6 * 1024 * 1024;

/// Most `File` blocks in one prompt.
pub const MAX_PROMPT_FILES: usize = 50;

/// Most blocks of any kind in one prompt.
pub const MAX_PROMPT_BLOCKS: usize = 100;

/// Most UTF-8 bytes in a new matter folder's name: a folder name's limit on common file systems.
pub const MAX_MATTER_NAME_BYTES: usize = 255;

/// Most elicitation values, as the length of their compact JSON text (64 KiB), counted without
/// building the text.
pub const MAX_ELICITATION_VALUES_BYTES: usize = 64 * 1024;

/// Most files named in an `UndoStep` or a `RestoreVersion` files scope. Far above what one step
/// or one restore touches in a legal matter, so it only stops a client sending an unbounded list.
pub const MAX_FILE_LIST: usize = 10_000;

/// Most bytes of paths in one such file list (1 MiB), summed over its `MatterPath`s, so a list
/// within [`MAX_FILE_LIST`] of long paths cannot make a 40 MB command.
pub const MAX_PATH_LIST_BYTES: usize = 1024 * 1024;

/// Most bytes in a `RevokeAllowedSite`'s host: a DNS name's limit, with room for a bracketed
/// IPv6 address.
pub const MAX_ALLOWED_HOST_BYTES: usize = 255;

/// A command whose shape passed [`CommandEnvelope::validate`], the only way to build one: its
/// fields are private and it has no other constructor, so a command built in Rust goes through
/// the same check as one decoded off the wire, and the host takes only this type.
///
/// ```compile_fail,E0451
/// use clauseo_protocol::{CommandEnvelope, ValidatedCommand};
///
/// fn forge(envelope: CommandEnvelope) -> ValidatedCommand {
///     ValidatedCommand { command_id: envelope.command_id, command: envelope.command }
/// }
/// ```
#[derive(Debug, Clone, PartialEq)]
pub struct ValidatedCommand {
    command_id: CommandId,
    command: HostCommand,
}

impl ValidatedCommand {
    /// The client's id for the command.
    pub fn command_id(&self) -> CommandId {
        self.command_id
    }

    /// The command.
    pub fn command(&self) -> &HostCommand {
        &self.command
    }

    /// The envelope it came from, for a receipt that stores the command as sent.
    pub fn into_envelope(self) -> CommandEnvelope {
        CommandEnvelope {
            command_id: self.command_id,
            command: self.command,
        }
    }
}

impl CommandEnvelope {
    /// Checks the command's shape rules decoding cannot (counts, sums, rules across fields),
    /// never state, and returns the [`ValidatedCommand`] the host takes. Each rule is written
    /// once, on what it bounds: `SendPrompt`'s `content` (its text limit also for
    /// `EditQueuedPrompt`'s `text`), [`MatterSource::NewFolder`] for a new folder's name,
    /// `AnswerElicitation`'s `response`, `UndoStep`'s `files` and `RestoreVersion`'s `scope`, and
    /// [`MAX_FILE_LIST`] and [`MAX_PATH_LIST_BYTES`] for both file lists, in which no path is
    /// named twice. Titles ([`check_display_title`]), agent-chosen ids ([`AgentChoiceId`]), paths
    /// ([`MatterPath`]), the delivery ([`DeliveryRequest`]) and ids were checked when they were
    /// decoded or built.
    ///
    /// # Errors
    ///
    /// [`Error::TooLarge`] for a size over its limit, [`Error::Format`] for every other rule.
    /// A caller reports either with
    /// [`HostError::invalid_command`](crate::HostError::invalid_command).
    pub fn validate(self) -> Result<ValidatedCommand, Error> {
        self.command.validate()?;
        if let HostCommand::AddSkills { token, pick, .. } = &self.command {
            crate::skill_add::check_add(token, pick)?;
        }
        if let HostCommand::BringIn { token, .. } = &self.command {
            crate::bring_in::check_bring_in(token)?;
        }
        if let HostCommand::SaveSkill { skill, .. } = &self.command {
            crate::skill_add::check_written(skill)?;
        }
        Ok(ValidatedCommand {
            command_id: self.command_id,
            command: self.command,
        })
    }
}

impl HostCommand {
    /// How the prompt is delivered, as the host logs it (a missing `delivery` is
    /// [`Delivery::Queue`]). `None` for every command but `SendPrompt`.
    pub fn delivery(&self) -> Option<Delivery> {
        if let Self::SendPrompt { delivery, .. } = self {
            Some(Delivery::from(*delivery))
        } else {
            None
        }
    }

    fn validate(&self) -> Result<(), Error> {
        match self {
            Self::CreateMatter {
                name,
                source,
                client: _,
                next_date: _,
            } => match source {
                MatterSource::NewFolder { folder: _ }
                | MatterSource::DefaultLocation
                | MatterSource::Sample => check_folder_name(name),
                MatterSource::ExistingFolder { folder: _ } => Ok(()),
            },
            // Its delivery, picks and agent are checked by their types as they decode.
            Self::SendPrompt { content, .. } => check_prompt("SendPrompt", content),
            Self::EditQueuedPrompt {
                thread: _,
                turn: _,
                text,
            } => check_edited_text(text),
            Self::AnswerElicitation {
                thread: _,
                elicitation: _,
                response,
            } => check_response(response),
            Self::UndoStep {
                thread: _,
                turn: _,
                files,
            } => check_undo(files),
            Self::RestoreVersion {
                matter: _,
                checkpoint: _,
                scope,
                undoes: _,
                thread: _,
            } => scope.check("RestoreVersion"),
            // The picks are checked by their types as they decode.
            Self::CreateThread {
                matter: _,
                agent: _,
                config: _,
            }
            | Self::RelocateMatter {
                matter: _,
                folder: _,
            }
            | Self::SetDefaultLocation { folder: _ }
            | Self::ScanFolder { folder: _ }
            | Self::CancelScan { folder: _ }
            | Self::RemoveQueuedPrompt { thread: _, turn: _ }
            | Self::SendQueuedNow { thread: _, turn: _ }
            | Self::ResumeQueue { thread: _ }
            | Self::Cancel { thread: _ }
            | Self::RestartAgent { thread: _ }
            | Self::ArchiveThread { thread: _ }
            | Self::AnswerPermission {
                thread: _,
                request: _,
                option_id: _,
            }
            | Self::SetConfigOption {
                thread: _,
                option_id: _,
                value: _,
            }
            | Self::SetMode {
                thread: _,
                mode_id: _,
            }
            | Self::RenameThread {
                thread: _,
                title: _,
                placeholder: _,
            }
            // The font size's range is the settings crate's rule; the host checks it.
            | Self::SetUiSettings { patch: _ }
            | Self::SetToolSettings { patch: _ }
            // The id is checked by its type as it decodes.
            | Self::SetSkillPack { id: _, on: _ }
            | Self::RemoveSkill { id: _ }
            // The path is the host's to read: `skill.no_skill_md` for one with no skill, and
            // desktop admits only a path its own `pick_skill` returned.
            | Self::AddSkill { path: _ }
            | Self::SetPrivacySettings { patch: _ }
            | Self::FirstAct { counts: _ }
            // The client's name and the date are checked by their types as they decode.
            | Self::UpdateMatter {
                matter: _,
                client: _,
                next_date: _,
                skill_packs: _,
                pinned: _,
                agent_prefs: _,
            }
            | Self::OpenMatter { matter: _ }
            | Self::ForgetMatter { matter: _ }
            | Self::RefreshLimits { agent: _, why: _ }
            | Self::MarkSeen { thread: _ }
            // The times are checked against the host's clock, by the host.
            | Self::SnoozeThread {
                thread: _,
                until: _,
            }
            | Self::MarkThreadDone {
                thread: _,
                done: _,
            }
            | Self::SweepDone { day_start: _ }
            // No fields; a second download while one runs is the host's refusal (state).
            | Self::InstallBrowser {} | Self::CancelBrowserInstall {}
            // No fields; a read in flight is joined by the host.
            | Self::RecheckBrowserPolicy {}
            // Whether the updater's state takes them is the host's check.
            | Self::CheckForUpdate {}
            | Self::InstallUpdate { when: _ }
            | Self::CancelScheduledUpdate {}
            // No fields; whether this computer has a set-up to retry or remove is state.
            | Self::RetryProtection {} | Self::RemoveSandboxSetup {}
            // Checked in `CommandEnvelope::validate` (`skill_add::check_add`, `check_written`).
            | Self::AddSkills { .. }
            | Self::SaveSkill { .. }
            // Checked in `CommandEnvelope::validate` (`bring_in::check_bring_in`).
            | Self::BringIn { .. }
            // A flag the host keeps the last of; and desktop's own, with no fields.
            | Self::SetNetwork { online: _ } | Self::KeychainReadAgain {}
            // A page of a closed list, checked by its type.
            | Self::OpenKnownPage { page: _ }
            // An id by its type; whether the entry may be added or signed in to is the host's.
            | Self::SuggestedTool(_) => Ok(()),
            Self::AllowBlockedSite { .. } | Self::RevokeAllowedSite { .. } => sites(self),
            Self::SetUpdateMode { mode } => check_update_mode(*mode),
            // Ids by shape; whether the connector or pack is known, live or added is state.
            Self::Connector(command) => command.check(),
            // Bounds and kinds; names, paths, URLs and what the list holds are the host's.
            Self::Mcp(command) => command.check(),
            // The ids' count and repeats, a reply's words; the `.docx` name, the ids' and the
            // comment's existence are state.
            // an undo's file type and bytes are the host's check
            Self::DecideRevisions(_) | Self::WriteComment(_) | Self::UndoWordEdit(_) => word(self),
            Self::SetAddonScope(_) | Self::SetAddonOn(_) | Self::RemoveAddon(_) => ids(self),
            // The token's and keys' sizes; whether the preview holds them is the host's.
            Self::ImportChats(import) => import.check(),
        }
    }
}

/// `SetUpdateMode`'s mode: `auto` or `notify`. `none` comes only from the firm's policy (or a
/// hand-edited file), never a window.
fn check_update_mode(mode: UpdateMode) -> Result<(), Error> {
    match mode {
        UpdateMode::Auto | UpdateMode::Notify => Ok(()),
        UpdateMode::None => Err(Error::Format {
            kind: "SetUpdateMode",
            rule: "a window sets auto or notify; none comes only from policy",
        }),
    }
}

/// `UndoStep`'s files: an undo undoes at least one file (a list of only `Keep` choices, or none,
/// is refused alike, since the files it leaves out are kept anyway), and the paths' checks.
fn check_undo(files: &[FileDecision]) -> Result<(), Error> {
    if !files
        .iter()
        .any(|FileDecision { path: _, choice }| *choice == FileChoice::Undo)
    {
        return Err(Error::Format {
            kind: "UndoStep",
            rule: "an undo undoes at least one file",
        });
    }
    check_paths(
        "UndoStep",
        files.iter().map(|FileDecision { path, choice: _ }| path),
    )
}

/// The unsafe-site override's two commands (0053): `AllowBlockedSite` has nothing to check here
/// (its id by its type; whether the host keeps the notice is state); `RevokeAllowedSite` goes to
/// [`check_revoke`].
fn sites(command: &HostCommand) -> Result<(), Error> {
    if let HostCommand::RevokeAllowedSite {
        host,
        scope,
        matter,
    } = command
    {
        return check_revoke(host, *scope, matter.is_some());
    }
    Ok(())
}

/// `RevokeAllowedSite`'s shape: a host of 1 to [`MAX_ALLOWED_HOST_BYTES`] bytes with no white
/// space or control character, and a matter exactly when the scope is `Matter`.
fn check_revoke(host: &str, scope: AllowScope, has_matter: bool) -> Result<(), Error> {
    const KIND: &str = "RevokeAllowedSite";
    if host.len() > MAX_ALLOWED_HOST_BYTES {
        return Err(too_large(
            KIND,
            Measure::HostBytes,
            host.len(),
            MAX_ALLOWED_HOST_BYTES,
        ));
    }
    if host.is_empty() || host.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(Error::Format {
            kind: KIND,
            rule: "a host is not empty and holds no space or control character",
        });
    }
    match (scope, has_matter) {
        (AllowScope::Matter, true) | (AllowScope::Always, false) => Ok(()),
        (AllowScope::Matter, false) => Err(Error::Format {
            kind: KIND,
            rule: "a matter allow names its matter",
        }),
        (AllowScope::Always, true) => Err(Error::Format {
            kind: KIND,
            rule: "an always allow names no matter",
        }),
    }
}

impl RestoreRequest {
    /// The shape checks of a restore's scope, for `RestoreVersion` and `PreviewRestore` (`kind`
    /// names which in the error): a files scope names at least one file, at most
    /// [`MAX_FILE_LIST`] of them in at most [`MAX_PATH_LIST_BYTES`], none twice.
    pub fn check(&self, kind: &'static str) -> Result<(), Error> {
        match self {
            Self::Matter => Ok(()),
            Self::Files { paths } if paths.is_empty() => Err(Error::Format {
                kind,
                rule: "a files scope names at least one file",
            }),
            Self::Files { paths } => check_paths(kind, paths.iter()),
        }
    }
}

fn too_large(kind: &'static str, what: Measure, size: usize, max: usize) -> Error {
    Error::TooLarge {
        kind,
        what,
        size,
        max,
    }
}

fn check_prompt(kind: &'static str, content: &[PromptBlock]) -> Result<(), Error> {
    if content.is_empty() {
        return Err(Error::Format {
            kind,
            rule: "a prompt has at least one block",
        });
    }
    if content.len() > MAX_PROMPT_BLOCKS {
        return Err(too_large(
            kind,
            Measure::PromptBlocks,
            content.len(),
            MAX_PROMPT_BLOCKS,
        ));
    }
    let mut text_bytes = 0usize;
    let mut files = 0usize;
    let mut visible_text = false;
    for block in content {
        match block {
            PromptBlock::Text { text } if text.is_empty() => {
                return Err(Error::Format {
                    kind,
                    rule: "a text block is not empty",
                });
            }
            PromptBlock::Text { text } => {
                // The first block that crosses the limit decides: the rest is not measured.
                // Escaping only adds bytes, so a block whose raw bytes cross it is over without
                // a scan; the size is then its raw count, a lower bound.
                let raw = text_bytes.saturating_add(text.len());
                text_bytes = if raw > MAX_PROMPT_TEXT_BYTES {
                    raw
                } else {
                    text_bytes.saturating_add(escaped_len(text))
                };
                if text_bytes > MAX_PROMPT_TEXT_BYTES {
                    return Err(too_large(
                        kind,
                        Measure::PromptText,
                        text_bytes,
                        MAX_PROMPT_TEXT_BYTES,
                    ));
                }
                visible_text = visible_text || shows_something(text);
            }
            PromptBlock::File { file: _ } => files += 1,
        }
    }
    if files > MAX_PROMPT_FILES {
        return Err(too_large(
            kind,
            Measure::FileReferences,
            files,
            MAX_PROMPT_FILES,
        ));
    }
    if !visible_text && files == 0 {
        return Err(Error::Format {
            kind,
            rule: "a prompt holds a visible character of text or a file",
        });
    }
    Ok(())
}

/// `EditQueuedPrompt`'s text: within `SendPrompt`'s text limit. Whether the edited prompt
/// still holds something to send depends on its files, which only the host knows.
fn check_edited_text(text: &str) -> Result<(), Error> {
    // Raw bytes over the limit are over without a scan, as in `check_prompt`.
    let bytes = if text.len() > MAX_PROMPT_TEXT_BYTES {
        text.len()
    } else {
        escaped_len(text)
    };
    if bytes > MAX_PROMPT_TEXT_BYTES {
        return Err(too_large(
            "EditQueuedPrompt",
            Measure::PromptText,
            bytes,
            MAX_PROMPT_TEXT_BYTES,
        ));
    }
    Ok(())
}

fn check_folder_name(name: &Title) -> Result<(), Error> {
    let name = name.as_str();
    let refuse = |rule| {
        Err(Error::Format {
            kind: "CreateMatter",
            rule,
        })
    };
    if name.len() > MAX_MATTER_NAME_BYTES {
        return Err(too_large(
            "CreateMatter",
            Measure::NewFolderName,
            name.len(),
            MAX_MATTER_NAME_BYTES,
        ));
    }
    if name == "." || name == ".." {
        return refuse("a new folder name is not `.` or `..`");
    }
    if name.starts_with('.') {
        return refuse("a new folder name does not start with a dot, which hides it in Finder");
    }
    if name.contains(['<', '>', ':', '"', '/', '\\', '|', '?', '*']) {
        return refuse("a new folder name holds none of < > : \" / \\ | ? *");
    }
    if name.ends_with(['.', ' ']) || name.starts_with(' ') {
        return refuse(
            "a new folder name does not end with a dot or a space, or start with a space",
        );
    }
    if is_windows_reserved_name(name) {
        return refuse("a new folder name is not a Windows device name such as CON or COM1");
    }
    Ok(())
}

fn check_response(response: &ElicitationResponse) -> Result<(), Error> {
    let values = match response {
        ElicitationResponse::Accept { values } => values,
        ElicitationResponse::Decline | ElicitationResponse::Cancel => return Ok(()),
    };
    if !matches!(values, RawPayload::Map(_)) {
        return Err(Error::Format {
            kind: "AnswerElicitation",
            rule: "accepted values are a JSON object",
        });
    }
    if !string_keys_only(values) {
        return Err(Error::Format {
            kind: "AnswerElicitation",
            rule: "accepted values have a JSON form (string keys only)",
        });
    }
    let Some(size) = json_len(values) else {
        return Err(Error::Format {
            kind: "AnswerElicitation",
            rule: "accepted values nest at most MAX_RAW_ENCODE_DEPTH lists and maps",
        });
    };
    if size > MAX_ELICITATION_VALUES_BYTES {
        return Err(too_large(
            "AnswerElicitation",
            Measure::ElicitationValues,
            size,
            MAX_ELICITATION_VALUES_BYTES,
        ));
    }
    Ok(())
}

/// Whether every map key in `value`, at any depth, is a string. A JSON copy writes a scalar or
/// binary key as a string, but a command is strict input, so its values must be JSON as sent.
/// The walk keeps its own stack, so a value built by hand however deep cannot overflow it.
fn string_keys_only(value: &RawPayload) -> bool {
    let mut pending = vec![value];
    while let Some(value) = pending.pop() {
        if let RawPayload::Seq(items) = value {
            pending.extend(items.iter());
        } else if let RawPayload::Map(entries) = value {
            for (key, value) in entries {
                if !matches!(key, RawPayload::Str(_)) {
                    return false;
                }
                pending.push(value);
            }
        }
    }
    true
}

/// The length of `value`'s compact JSON text, written into a counter, never into a buffer;
/// `None` when it nests deeper than [`MAX_RAW_ENCODE_DEPTH`](crate::MAX_RAW_ENCODE_DEPTH),
/// which the logged answer could not hold.
fn json_len(value: &RawPayload) -> Option<usize> {
    let mut counter = ByteCounter(0);
    serde_json::to_writer(&mut counter, value).ok()?;
    Some(counter.0)
}

/// An `io::Write` that only counts.
struct ByteCounter(usize);

impl io::Write for ByteCounter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0 = self.0.saturating_add(buf.len());
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn check_paths<'a>(
    kind: &'static str,
    paths: impl ExactSizeIterator<Item = &'a MatterPath>,
) -> Result<(), Error> {
    if paths.len() > MAX_FILE_LIST {
        return Err(too_large(
            kind,
            Measure::FilesNamed,
            paths.len(),
            MAX_FILE_LIST,
        ));
    }
    let mut sorted: Vec<&str> = paths.map(MatterPath::as_str).collect();
    let bytes = sorted
        .iter()
        .fold(0usize, |sum, path| sum.saturating_add(path.len()));
    if bytes > MAX_PATH_LIST_BYTES {
        return Err(too_large(
            kind,
            Measure::PathBytes,
            bytes,
            MAX_PATH_LIST_BYTES,
        ));
    }
    sorted.sort_unstable();
    if sorted
        .windows(2)
        .any(|pair| matches!(pair, [a, b] if a == b))
    {
        return Err(Error::Format {
            kind,
            rule: "no file is named twice",
        });
    }
    Ok(())
}

/// An add-on command's id length; whether it names an item is the host's `addon.unknown`.
fn ids(command: &HostCommand) -> Result<(), Error> {
    if let HostCommand::SetAddonScope(change) = command {
        crate::addons::check_id("SetAddonScope", &change.id)
    } else if let HostCommand::SetAddonOn(change) = command {
        crate::addons::check_id("SetAddonOn", &change.id)
    } else if let HostCommand::RemoveAddon(change) = command {
        crate::addons::check_id("RemoveAddon", &change.id)
    } else {
        Ok(())
    }
}

/// A Word file's tracked changes or comment: the shape its own type checks.
fn word(command: &HostCommand) -> Result<(), Error> {
    if let HostCommand::DecideRevisions(decide) = command {
        return decide.check();
    }
    if let HostCommand::WriteComment(write) = command {
        return write.check();
    }
    Ok(())
}
