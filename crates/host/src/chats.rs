//! Old chats brought over from other apps (decision record 0066), apart from the actor: where a
//! preview's chats are read from ([`ChatSource`]), and the import's job on the matter's own
//! thread ([`ChatsJob`]), which reads the source again, one chat at a time, and writes each
//! picked one as a document through `clauseo_matters`, in batches, so memory holds one batch.

use std::collections::HashSet;
use std::path::PathBuf;

use clauseo_chat_import::export::read_export;
use clauseo_chat_import::local::read_sessions;
use clauseo_chat_import::markdown::{document, file_name, marker};
use clauseo_chat_import::{App, Chat, Flow, ReadError, Report};
use clauseo_matters::{Matter, NewDocument};
use clauseo_protocol::{ChatsImported, ChatsRefusal, ErrorCode};

use crate::error::Error;
use crate::matter_worker::MatterReply;

/// The most documents written in one batch.
const BATCH_DOCS: usize = 100;

/// The most bytes of one batch's documents.
const BATCH_BYTES: usize = 16 * 1024 * 1024;

/// Where a preview's chats come from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum ChatSource {
    /// A data export the lawyer picked.
    Export(PathBuf),
    /// An app's session files on this computer, as the preview listed them.
    App {
        app: App,
        folder: PathBuf,
        files: Vec<PathBuf>,
    },
}

impl ChatSource {
    /// Every chat of the source, to `each`.
    pub(crate) fn read(&self, each: &mut dyn FnMut(Chat) -> Flow) -> Result<Report, ReadError> {
        match self {
            Self::Export(path) => read_export(path, each),
            Self::App { app, folder, files } => read_sessions(*app, folder, files, each),
        }
    }
}

/// A read's failure as the preview words it.
pub(crate) const fn refusal(error: ReadError) -> ChatsRefusal {
    match error {
        ReadError::NotFound | ReadError::Io => ChatsRefusal::NothingFound,
        ReadError::Damaged => ChatsRefusal::Damaged,
        ReadError::Unsafe => ChatsRefusal::Unsafe,
        ReadError::TooBig => ChatsRefusal::TooBig,
        ReadError::UnknownShape => ChatsRefusal::UnknownShape,
    }
}

/// An import's work on the matter's thread.
#[derive(Debug)]
pub(crate) struct ChatsJob {
    pub(crate) source: ChatSource,
    /// The keys picked.
    pub(crate) picked: HashSet<String>,
    /// The day the documents say they were brought over (Unix milliseconds).
    pub(crate) today_ms: i64,
}

/// Runs `job` on the open matter, or answers why the matter did not open.
pub(crate) fn reply(matter: Result<&mut Matter, Error>, job: &ChatsJob) -> MatterReply {
    MatterReply::ChatsImported(matter.and_then(|matter| run(matter, job)))
}

fn run(matter: &mut Matter, job: &ChatsJob) -> Result<ChatsImported, Error> {
    let before = matter.added_keys()?;
    let mut batch: Vec<NewDocument> = Vec::new();
    let mut bytes = 0usize;
    let mut written = 0usize;
    let mut already = 0u32;
    let mut failed: Option<Error> = None;
    let mut flush = |batch: &mut Vec<NewDocument>, matter: &mut Matter| -> Result<(), Error> {
        let placed = matter.add_documents(batch)?;
        written += placed.len();
        batch.clear();
        Ok(())
    };
    let read = job.source.read(&mut |chat| {
        let key = chat.key();
        if !job.picked.contains(&key) {
            return Flow::Go;
        }
        if before.contains(&key) {
            already += 1;
            return Flow::Go;
        }
        let text = document(&chat, job.today_ms);
        bytes += text.len();
        batch.push(NewDocument {
            marker: marker(&chat),
            key,
            folder: chat.app.name().to_owned(),
            name: file_name(&chat),
            bytes: text.into_bytes(),
        });
        if batch.len() >= BATCH_DOCS || bytes >= BATCH_BYTES {
            bytes = 0;
            if let Err(error) = flush(&mut batch, matter) {
                failed = Some(error);
                return Flow::Stop;
            }
        }
        Flow::Go
    });
    if let Some(error) = failed {
        return Err(error);
    }
    if let Err(error) = read {
        return Err(Error::refused(
            ErrorCode::ChatsPreviewExpired,
            format!("the chats' source no longer reads ({})", error.code()),
        ));
    }
    if !batch.is_empty() {
        flush(&mut batch, matter)?;
    }
    Ok(ChatsImported {
        written: u32::try_from(written).unwrap_or(u32::MAX),
        already,
    })
}
