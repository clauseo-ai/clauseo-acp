//! The host's one error type: every failure of a host call, with the code a client sees.

use clauseo_protocol::{ErrorCode, HostError};

/// Why a host call failed. [`Error::code`] gives the client's code; `From<Error> for HostError`
/// gives the wire form.
#[derive(Debug, thiserror::Error)]
#[non_exhaustive]
pub enum Error {
    /// A command or query broke a shape rule (`command.invalid`).
    #[error("invalid input: {0}")]
    Invalid(#[from] clauseo_protocol::Error),
    /// A state check refused the call, such as `thread.turn_running`; the code is kept as it is.
    #[error("refused: {0}")]
    Refused(#[from] HostError),
    /// The reducer refused an event: a host bug (`internal`).
    #[error("reducer: {0}")]
    Reducer(#[from] clauseo_reducer::Error),
    /// The store failed; the code is the store's.
    #[error("store: {0}")]
    Store(#[from] clauseo_store::Error),
    /// A matter operation failed; the code is the matter crate's.
    #[error("matter: {0}")]
    Matters(#[from] clauseo_matters::Error),
    /// The agent did not start (`agent.launch_failed`).
    #[error("process: {0}")]
    Process(#[from] clauseo_process::Error),
    /// An ACP call failed; the code is the ACP crate's.
    #[error("acp: {0}")]
    Acp(#[from] clauseo_acp::Error),
    /// Settings failed: `settings.locked` for a change to a key policy sets, `settings.refused`
    /// for a value that breaks a settings rule (its text names the key, never the value), else
    /// `internal`.
    #[error("settings: {0}")]
    Settings(#[from] clauseo_settings::Error),
    /// The host stopped or panicked, so the call has no answer (`internal`).
    #[error("the host is closed")]
    Closed,
    /// A host bug, with a detail for logs (`internal`).
    #[error("internal: {0}")]
    Internal(String),
}

impl Error {
    /// The code a client sees for this failure.
    pub fn code(&self) -> ErrorCode {
        match self {
            Self::Invalid(invalid) => HostError::invalid_command_code(invalid),
            Self::Refused(error) => error.code(),
            Self::Store(error) => error.code(),
            Self::Matters(error) => error.code(),
            Self::Process(error) => error.code(),
            Self::Acp(error) => error.code(),
            Self::Settings(clauseo_settings::Error::Locked { .. }) => ErrorCode::SettingsLocked,
            Self::Settings(clauseo_settings::Error::Refused { .. }) => ErrorCode::SettingsRefused,
            Self::Settings(clauseo_settings::Error::Mcp { refusal, .. }) => mcp_code(*refusal),
            Self::Reducer(_) | Self::Settings(_) | Self::Closed | Self::Internal(_) => {
                ErrorCode::Internal
            }
        }
    }

    /// The wire form ([`HostError`]'s `From`), without taking the error: a refusal as it was
    /// made; a matter's `FileLocked` with its files in `HostError::files` and their count, not
    /// their paths, in the message; a matter's `FileFolderClash` with the entry in the way, then
    /// the file restored, in `HostError::files`; `FilesRefused` like `FileLocked`, with their
    /// causes and counts in `HostError::refusal`; `PartlyWritten` likewise, with whether the file
    /// was put back in `HostError::write_failure`; a bring-in's `BringInFailed` with the copies
    /// already placed in `HostError::files`; anything else with its `Display` text as the
    /// message.
    pub(crate) fn to_wire(&self) -> HostError {
        match self {
            Self::Refused(refusal) => refusal.clone(),
            Self::Matters(clauseo_matters::Error::FileLocked { paths }) => HostError::new(
                ErrorCode::MatterFileLocked,
                match paths.len() {
                    1 => "matter: 1 file open in another program".to_owned(),
                    count => format!("matter: {count} files open in another program"),
                },
            )
            .with_files(paths.clone()),
            Self::Matters(clauseo_matters::Error::FileFolderClash { path, in_way }) => {
                HostError::new(self.code(), self.to_string())
                    .with_files(vec![in_way.clone(), path.clone()])
            }
            Self::Matters(clauseo_matters::Error::BringInFailed { placed, .. }) => {
                HostError::new(self.code(), self.to_string()).with_files(placed.clone())
            }
            Self::Matters(clauseo_matters::Error::FilesRefused { files, of }) => {
                files_refused(files, *of)
            }
            Self::Matters(clauseo_matters::Error::PartlyWritten {
                path, put_back, of, ..
            }) => HostError::new(
                ErrorCode::MatterFileWriteFailed,
                if *put_back {
                    "matter: a write in place failed; the file was put back"
                } else {
                    "matter: a write in place failed; the file may be torn"
                },
            )
            .with_files(vec![path.clone()])
            .with_write_failure(clauseo_protocol::WriteFailure {
                put_back: *put_back,
                of: u32::try_from(*of).unwrap_or(u32::MAX),
            }),
            Self::Invalid(_)
            | Self::Reducer(_)
            | Self::Store(_)
            | Self::Matters(_)
            | Self::Process(_)
            | Self::Acp(_)
            | Self::Settings(_)
            | Self::Closed
            | Self::Internal(_) => HostError::new(self.code(), self.to_string()),
        }
    }

    /// The text a failure's `detail` shows (`turn_failed`): the `Display` text, except a matter's
    /// `FolderMissing`, which gives its reason and not its folder, and `FileLocked`,
    /// `FilesRefused` and `PartlyWritten`, which give their wire message (counts of files, or
    /// what happened to the file), so no path of the matter's reaches the lawyer's screen. The
    /// wire message of a command's refusal (an import's) still names the folder.
    pub(crate) fn detail(&self) -> String {
        match self {
            Self::Matters(clauseo_matters::Error::FolderMissing { reason, .. }) => {
                format!("matter: the matter's folder: {reason}")
            }
            Self::Matters(
                clauseo_matters::Error::FileLocked { .. }
                | clauseo_matters::Error::FilesRefused { .. }
                | clauseo_matters::Error::PartlyWritten { .. },
            ) => self.to_wire().message().to_owned(),
            Self::Invalid(_)
            | Self::Refused(_)
            | Self::Reducer(_)
            | Self::Store(_)
            | Self::Matters(_)
            | Self::Process(_)
            | Self::Acp(_)
            | Self::Settings(_)
            | Self::Closed
            | Self::Internal(_) => self.to_string(),
        }
    }

    /// An agent's RPC error's `data`, for classifying only (`clauseo_acp::Error::rpc_data`).
    pub(crate) fn rpc_data(&self) -> Option<&str> {
        let Self::Acp(error) = self else {
            return None;
        };
        error.rpc_data()
    }

    /// A state check's refusal with `code` and a detail for logs.
    pub(crate) fn refused(code: ErrorCode, message: impl Into<String>) -> Self {
        Self::Refused(HostError::new(code, message))
    }
}

/// A reply channel whose sender was dropped: the host thread is gone.
impl From<futures::channel::oneshot::Canceled> for Error {
    fn from(_: futures::channel::oneshot::Canceled) -> Self {
        Self::Closed
    }
}

/// The wire form: the code, the `Display` text as the message, `retryable` from the code. A
/// refusal is passed on as it was made. A matter's `FileLocked` names its files in
/// `HostError.files` and not in the message.
impl From<Error> for HostError {
    fn from(error: Error) -> Self {
        match error {
            Error::Refused(refusal) => refusal,
            Error::Invalid(invalid) => HostError::invalid_command(invalid),
            Error::Reducer(_)
            | Error::Store(_)
            | Error::Matters(_)
            | Error::Process(_)
            | Error::Acp(_)
            | Error::Settings(_)
            | Error::Closed
            | Error::Internal(_) => error.to_wire(),
        }
    }
}

/// A matter's `FilesRefused` on the wire: `matter.file_refused`, counts only in the message
/// ("matter: 1 of 3 files refused", or "matter: 1 file refused" for an action on it alone), the
/// refused paths in `files` (sorted, so the one the UI names is first; the first
/// `MAX_ERROR_FILES`), and in `refusal` the cause they share (none when they differ, so no
/// file's cause is given for another's), how many were refused, and `of`.
pub(crate) fn files_refused(
    files: &[(
        clauseo_protocol::MatterPath,
        clauseo_matters::RefusedBecause,
    )],
    of: usize,
) -> HostError {
    use clauseo_matters::RefusedBecause as Matters;
    use clauseo_protocol::RefusedBecause as Wire;
    let error = HostError::new(
        ErrorCode::MatterFileRefused,
        match (files.len(), of) {
            (1, 1) => "matter: 1 file refused".to_owned(),
            (refused, of) => format!("matter: {refused} of {of} files refused"),
        },
    )
    .with_files(files.iter().map(|(path, _)| path.clone()).collect());
    let Some((_, first)) = files.first() else {
        return error;
    };
    let shared = files.iter().all(|(_, because)| because == first);
    error.with_refusal(clauseo_protocol::FileRefusal {
        because: shared.then_some(match first {
            Matters::Permissions => Wire::Permissions,
            Matters::SecondName => Wire::SecondName,
            Matters::SavedCopyUnconfirmed => Wire::SavedCopyUnconfirmed,
            Matters::ChangedWhileWriting => Wire::ChangedWhileWriting,
        }),
        refused: u32::try_from(files.len()).unwrap_or(u32::MAX),
        of: u32::try_from(of).unwrap_or(u32::MAX),
    })
}

/// The code of a refusal of the lawyer's MCP servers (`HostCommand::Mcp`).
fn mcp_code(refusal: clauseo_settings::McpRefusal) -> ErrorCode {
    use clauseo_settings::McpRefusal;
    match refusal {
        McpRefusal::NameEmpty => ErrorCode::McpNameEmpty,
        McpRefusal::NameTaken => ErrorCode::McpNameTaken,
        McpRefusal::NameReserved => ErrorCode::McpNameReserved,
        McpRefusal::NameInvalid => ErrorCode::McpNameInvalid,
        McpRefusal::CommandInvalid => ErrorCode::McpCommandInvalid,
        McpRefusal::CommandNotFound => ErrorCode::McpCommandNotFound,
        McpRefusal::UrlInvalid => ErrorCode::McpUrlInvalid,
        McpRefusal::HeaderNameInvalid => ErrorCode::McpHeaderNameInvalid,
        McpRefusal::EnvNameInvalid => ErrorCode::McpEnvNameInvalid,
        McpRefusal::Unknown => ErrorCode::McpServerUnknown,
        // `McpRefusal` is non-exhaustive: a rule this host does not know is a bug here.
        _ => ErrorCode::Internal,
    }
}

#[cfg(test)]
mod tests;
