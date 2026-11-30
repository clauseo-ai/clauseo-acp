//! The sign-in threads (`clauseo-mcp-sign-in`): each runs one job and posts its answer to the
//! actor; one lost (never started, or panicked) answers its command as lost
//! ([`Command::lost`]).

use clauseo_connectors::StoreError;

use super::super::super::Actor;
use super::super::super::commands::CommandCtx;
use super::super::super::input::Input;
use super::super::McpInput;
use super::{Ended, Posted, on_posted};

/// The sign-in threads' name.
const THREAD_NAME: &str = "clauseo-mcp-sign-in";

/// The command a sign-in thread answers, which a lost thread answers as failed in its own way.
#[derive(Clone)]
pub(super) enum Command {
    /// A `SignIn` of the server, with its number.
    SignIn(CommandCtx, String, u64),
    /// A `SignOut` of the server.
    SignOut(CommandCtx, String),
}

impl Command {
    /// What a lost thread posts for it: a failed sign-in, or a forget the keychain did not do
    /// (`mcp.secret_store_failed`: the item is still there).
    pub(super) fn lost(self) -> Posted {
        match self {
            Command::SignIn(ctx, name, number) => Posted::Ended {
                ctx,
                name,
                number,
                result: Err(Ended::Failed),
            },
            Command::SignOut(ctx, name) => Posted::Forgotten {
                ctx,
                name,
                result: Err(StoreError::Platform("the sign-out did not run".to_owned())),
            },
        }
    }
}

/// Runs `job` on a sign-in thread, which posts its answer. One that does not start, or ends
/// without answering (a panic), answers `command` as lost ([`Command::lost`]).
pub(super) fn spawn(
    actor: &mut Actor,
    command: Option<Command>,
    job: impl FnOnce() -> Posted + Send + 'static,
) {
    let post = actor.post.clone();
    let lost = command.clone();
    let spawned = std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            let mut unanswered = Unanswered {
                post: Some(post.clone()),
                command,
            };
            let posted = job();
            unanswered.post = None;
            let _gone = post.try_send(Input::Mcp(Box::new(McpInput::SignIn(Box::new(posted)))));
        });
    if let Err(error) = spawned {
        tracing::warn!(%error, "a tool's sign-in thread did not start");
        if let Some(command) = lost {
            on_posted(actor, command.lost());
        }
    }
}

/// Posts its command as lost when dropped still armed: its thread panicked.
struct Unanswered {
    post: Option<async_channel::Sender<Input>>,
    command: Option<Command>,
}

impl Drop for Unanswered {
    fn drop(&mut self) {
        if let (Some(post), Some(command)) = (self.post.take(), self.command.take()) {
            let lost = command.lost();
            let _gone = post.try_send(Input::Mcp(Box::new(McpInput::SignIn(Box::new(lost)))));
        }
    }
}
