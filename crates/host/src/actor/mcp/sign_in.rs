//! A remote MCP server's browser sign-in (OAuth) on the actor: `SignIn`, `CancelSignIn`,
//! `SignOut`, what the view shows ([`state`]), and how the host learns a server asks.
//!
//! - `SignIn` sets the server's `sign_in` flag in the settings, then runs on a thread of its own
//!   (`clauseo-mcp-sign-in`, not the keychain queue: the lawyer may take minutes in the
//!   browser): `clauseo_connectors::ToolSignIn::begin`, the page opened with the wired opener
//!   (`ConnectorOpener::open`, the connectors' seam), then `finish`. The view shows `Waiting`
//!   from the command until it ends; the command is answered then: `Done` when signed in or
//!   cancelled, `mcp.sign_in_unsupported` for a service that takes no new app,
//!   `mcp.sign_in_failed` otherwise. A newer `SignIn` of the same server cancels the older.
//! - `CancelSignIn` sets the waiting one's cancel flag and answers `Done` at once; `SignOut`
//!   and `RemoveServer` cancel it too, and the sign-in then saves nothing.
//! - `SignOut` forgets the token (`ToolSignIn::forget`, off the actor); the server then shows
//!   `Needed`. `RemoveServer` deletes the item with the server's others (`keychain::delete`).
//! - The flag also comes from a probe: a `SaveServer` of a remote server with no headers sends
//!   one unauthenticated `initialize` off the actor (`ToolSignIn::asks`); a 401 naming
//!   `resource_metadata` sets it.
//! - Whether a flagged server has a usable sign-in is read once off the actor at start
//!   ([`start`]), then follows each sign-in, sign-out and launch ([`launched`]): until known it
//!   shows `Needed`.
//! - A signed-in or signed-out server bumps its keychain revision and the Tools revision, so a
//!   live agent restarts with (or without) the token once idle.
//! - Logs name the server and the kind of failure, never a URL or a token.

use std::collections::BTreeMap;
use std::sync::Arc;

use clauseo_connectors::{CancelFlag, SecretStore, StoreError, ToolSignIn, ToolSignInError};
use clauseo_protocol::{ErrorCode, McpSignIn};
use clauseo_settings::{McpRefusal, McpServerLaunch, McpTransport, SystemFiles};

use super::super::Actor;
use super::super::commands::CommandCtx;
use super::super::input::Input;
use super::McpInput;
use crate::agent::loads::lawyer::McpSecrets;
use crate::connectors::ConnectorOpener;
use crate::error::Error;

/// The sign-in threads' name.
const THREAD_NAME: &str = "clauseo-mcp-sign-in";

/// The sign-ins the actor holds.
#[derive(Default)]
pub(crate) struct SignIns {
    /// The sign-in waiting for each server: its number and its cancel flag.
    waiting: BTreeMap<String, (u64, CancelFlag)>,
    /// Whether each flagged server has a usable sign-in saved, as last learned.
    known: BTreeMap<String, bool>,
    next: u64,
}

/// What a sign-in thread posts back.
pub(crate) enum Posted {
    /// A sign-in ended; `ctx` is its `SignIn` command.
    Ended {
        ctx: CommandCtx,
        name: String,
        number: u64,
        result: Result<(), Ended>,
    },
    /// `SignOut`'s forget ended.
    Forgotten {
        ctx: CommandCtx,
        name: String,
        result: Result<(), StoreError>,
    },
    /// A saved server's probe: whether it asks for a sign-in at `url`.
    Probed {
        name: String,
        url: String,
        asks: bool,
    },
    /// The start's read: whether each flagged server has a usable sign-in (`None`: unreadable).
    Read(Vec<(String, Option<bool>)>),
}

/// How a sign-in that did not finish ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Ended {
    Cancelled,
    Unsupported,
    Failed,
}

/// What the view shows for the remote server `name`, whose `sign_in` flag is `asks`.
pub(crate) fn state(actor: &Actor, name: &str, asks: bool) -> McpSignIn {
    let sign_ins = &actor.mcp.sign_ins;
    if sign_ins.waiting.contains_key(name) {
        McpSignIn::Waiting
    } else if !asks {
        McpSignIn::NotUsed
    } else if sign_ins.known.get(name) == Some(&true) {
        McpSignIn::SignedIn
    } else {
        McpSignIn::Needed
    }
}

/// The start's read of each flagged server's sign-in, off the actor; nothing runs when none is
/// flagged.
pub(super) fn start(actor: &mut Actor) {
    let flagged: Vec<String> = actor
        .effective
        .mcp_servers()
        .iter()
        .filter(|(_, server)| asks(server))
        .map(|(name, _)| name.clone())
        .collect();
    let (Some(sign_in), Some(store)) = (wired(actor), actor.wiring.mcp_secrets.clone()) else {
        return;
    };
    if flagged.is_empty() {
        return;
    }
    spawn(actor, None, move || {
        let read = flagged
            .into_iter()
            .map(|name| {
                let saved = sign_in.saved(store.as_ref(), &name).ok();
                (name, saved)
            })
            .collect();
        Posted::Read(read)
    });
}

/// `SignIn`: the flag set, then the sign-in on its own thread; answered when it ends.
pub(super) fn sign_in(actor: &mut Actor, ctx: CommandCtx, name: &str) -> Result<(), Error> {
    let (server, url) = remote(actor, name)?;
    let (Some(client), Some(store), Some(opener)) = (
        wired(actor),
        actor.wiring.mcp_secrets.clone(),
        actor.wiring.tool_opener.clone(),
    ) else {
        return Err(Error::refused(
            ErrorCode::McpSignInFailed,
            "the browser sign-in is not set up on this computer",
        ));
    };
    if !asks(&server) {
        flag(actor, name, server)?;
    }
    let sign_ins = &mut actor.mcp.sign_ins;
    sign_ins.next += 1;
    let number = sign_ins.next;
    let cancel = CancelFlag::new();
    if let Some((_, earlier)) = sign_ins
        .waiting
        .insert(name.to_owned(), (number, cancel.clone()))
    {
        earlier.cancel();
    }
    super::view::publish(actor);
    let owned = name.to_owned();
    spawn(actor, Some((ctx, name.to_owned(), number)), move || {
        let result = run(&client, store, opener.as_ref(), (&owned, &url), cancel);
        Posted::Ended {
            ctx,
            name: owned,
            number,
            result,
        }
    });
    Ok(())
}

/// The sign-in itself, on its thread.
fn run(
    client: &ToolSignIn,
    store: Arc<dyn SecretStore>,
    opener: &dyn ConnectorOpener,
    (name, url): (&str, &str),
    cancel: CancelFlag,
) -> Result<(), Ended> {
    let failed = |error: &ToolSignInError| {
        tracing::warn!(
            server = name,
            error = kind(error),
            "a tool's sign-in did not finish"
        );
        match error {
            ToolSignInError::Cancelled => Ended::Cancelled,
            ToolSignInError::Unsupported(_) => Ended::Unsupported,
            ToolSignInError::Refused(_)
            | ToolSignInError::Discovery(_)
            | ToolSignInError::IssuerMismatch
            | ToolSignInError::Registration(_)
            | ToolSignInError::Network(_)
            | ToolSignInError::TimedOut
            | ToolSignInError::Exchange(_)
            | ToolSignInError::Store(_) => Ended::Failed,
        }
    };
    let pending = client
        .begin(store, (name, url), cancel)
        .map_err(|error| failed(&error))?;
    if pending.cancel_flag().is_cancelled() {
        return Err(Ended::Cancelled);
    }
    if let Err(error) = opener.open(pending.authorize_url().as_str()) {
        tracing::warn!(server = name, %error, "a tool's sign-in page did not open");
        return Err(Ended::Failed);
    }
    pending.finish().map_err(|error| failed(&error))
}

/// The kind of `error`, for a log line.
fn kind(error: &ToolSignInError) -> &'static str {
    match error {
        ToolSignInError::Unsupported(_) => "unsupported",
        ToolSignInError::Refused(_) => "refused address",
        ToolSignInError::Discovery(_) => "discovery",
        ToolSignInError::IssuerMismatch => "issuer mismatch",
        ToolSignInError::Registration(_) => "registration",
        ToolSignInError::Network(_) => "network",
        ToolSignInError::Cancelled => "cancelled",
        ToolSignInError::TimedOut => "timed out",
        ToolSignInError::Exchange(_) => "exchange",
        ToolSignInError::Store(_) => "keychain",
    }
}

/// `CancelSignIn`: the waiting sign-in's flag set; `Done` with none waiting.
pub(super) fn cancel(actor: &mut Actor, ctx: CommandCtx, name: &str) -> Result<(), Error> {
    stop_waiting(actor, name);
    super::view::publish(actor);
    super::super::settings::receipt(actor, &ctx)
}

/// `SignOut`: the waiting sign-in cancelled, the token forgotten off the actor.
pub(super) fn sign_out(actor: &mut Actor, ctx: CommandCtx, name: &str) -> Result<(), Error> {
    remote(actor, name)?;
    stop_waiting(actor, name);
    let (Some(client), Some(store)) = (wired(actor), actor.wiring.mcp_secrets.clone()) else {
        // Nothing can have been saved.
        actor.mcp.sign_ins.known.insert(name.to_owned(), false);
        super::changed(actor, ctx);
        return Ok(());
    };
    let owned = name.to_owned();
    spawn(actor, Some((ctx, name.to_owned(), 0)), move || {
        let result = client.forget(store.as_ref(), &owned);
        Posted::Forgotten {
            ctx,
            name: owned,
            result,
        }
    });
    Ok(())
}

/// A server removed, renamed or given a new URL: its waiting sign-in cancelled and what is
/// known of it forgotten.
pub(crate) fn forget_server(actor: &mut Actor, name: &str) {
    stop_waiting(actor, name);
    actor.mcp.sign_ins.known.remove(name);
}

/// A save written: a server renamed or given a new URL starts again; a remote one with no
/// headers that does not ask yet is probed off the actor.
pub(super) fn saved(actor: &mut Actor, previous: Option<&str>, name: &str) {
    let Some(server) = actor.effective.mcp_servers().get(name).cloned() else {
        return;
    };
    if let Some(previous) = previous.filter(|previous| *previous != name) {
        forget_server(actor, previous);
    }
    if !asks(&server) {
        forget_server(actor, name);
    }
    let McpTransport::Remote {
        url,
        headers,
        sign_in: false,
    } = server.transport
    else {
        return;
    };
    let Some(client) = wired(actor).filter(|_| headers.is_empty()) else {
        return;
    };
    let owned = name.to_owned();
    spawn(actor, None, move || {
        let asks = match client.asks(&url) {
            Ok(asks) => asks,
            Err(error) => {
                tracing::info!(
                    server = owned.as_str(),
                    error = kind(&error),
                    "a tool's probe failed"
                );
                false
            }
        };
        Posted::Probed {
            name: owned,
            url,
            asks,
        }
    });
}

/// What a launch's prep learned of each flagged server's sign-in.
pub(crate) fn launched(actor: &mut Actor, secrets: &McpSecrets) {
    let mut changed = false;
    for (name, usable) in secrets.sign_ins() {
        let known = &mut actor.mcp.sign_ins.known;
        changed |= known.insert(name.clone(), usable) != Some(usable);
    }
    if changed {
        super::view::publish(actor);
    }
}

/// A sign-in thread's answer.
pub(super) fn on_posted(actor: &mut Actor, posted: Posted) {
    match posted {
        Posted::Ended {
            ctx,
            name,
            number,
            result,
        } => ended(actor, ctx, &name, number, result),
        Posted::Forgotten { ctx, name, result } => match result {
            Ok(()) => {
                actor.mcp.sign_ins.known.insert(name.clone(), false);
                *actor.mcp.secret_revs.entry(name).or_default() += 1;
                super::changed(actor, ctx);
            }
            Err(error) => {
                tracing::warn!(server = name.as_str(), %error, "a tool's sign-in was not forgotten");
                actor.finish_command(ctx.id, Err(super::store_failed()));
            }
        },
        Posted::Probed { name, url, asks } => {
            let server = actor.effective.mcp_servers().get(&name).cloned();
            let same = server.as_ref().is_some_and(|server| {
                matches!(&server.transport, McpTransport::Remote { url: now, sign_in: false, .. } if *now == url)
            });
            if let (true, true, Some(server)) = (asks, same, server) {
                match flag(actor, &name, server) {
                    Ok(()) => super::view::publish(actor),
                    Err(error) => tracing::warn!(
                        server = name.as_str(),
                        error = %crate::log_file::Cause(&error),
                        "a tool that asks for a sign-in was not marked so"
                    ),
                }
            }
        }
        Posted::Read(read) => {
            for (name, usable) in read {
                if let Some(usable) = usable {
                    actor.mcp.sign_ins.known.entry(name).or_insert(usable);
                }
            }
            super::view::publish(actor);
        }
    }
}

/// A sign-in that ended: the view, then the command's answer.
fn ended(actor: &mut Actor, ctx: CommandCtx, name: &str, number: u64, result: Result<(), Ended>) {
    let sign_ins = &mut actor.mcp.sign_ins;
    if sign_ins
        .waiting
        .get(name)
        .is_some_and(|(waiting, _)| *waiting == number)
    {
        sign_ins.waiting.remove(name);
    }
    let answer = match result {
        Ok(()) => {
            actor.mcp.sign_ins.known.insert(name.to_owned(), true);
            *actor.mcp.secret_revs.entry(name.to_owned()).or_default() += 1;
            super::changed(actor, ctx);
            return;
        }
        Err(Ended::Cancelled) => {
            super::view::publish(actor);
            super::super::settings::receipt(actor, &ctx)
        }
        Err(Ended::Unsupported) => Err(Error::refused(
            ErrorCode::McpSignInUnsupported,
            "the tool's sign-in service lets no new app register",
        )),
        Err(Ended::Failed) => Err(Error::refused(
            ErrorCode::McpSignInFailed,
            "the tool's sign-in did not finish",
        )),
    };
    super::view::publish(actor);
    if let Err(error) = answer {
        actor.finish_command(ctx.id, Err(error));
    }
}

/// Sets the server's `sign_in` flag in the settings; it shows `Needed` until signed in.
fn flag(actor: &mut Actor, name: &str, mut server: McpServerLaunch) -> Result<(), Error> {
    if let McpTransport::Remote { sign_in, .. } = &mut server.transport {
        *sign_in = true;
    }
    actor
        .effective
        .save_mcp_server(&SystemFiles, Some(name), name, &server)?;
    actor
        .mcp
        .sign_ins
        .known
        .entry(name.to_owned())
        .or_insert(false);
    actor.mcp.tools_rev += 1;
    Ok(())
}

/// The remote server `name` and its URL; refused when the firm decides the list, when there is
/// no such server, or when it is local.
fn remote(actor: &Actor, name: &str) -> Result<(McpServerLaunch, String), Error> {
    if actor.effective.mcp_locked() {
        return Err(Error::Settings(clauseo_settings::Error::Locked {
            key: "mcp.servers".to_owned(),
        }));
    }
    let Some(server) = actor.effective.mcp_servers().get(name) else {
        return Err(Error::Settings(clauseo_settings::Error::Mcp {
            key: format!("mcp.servers.{name}"),
            refusal: McpRefusal::Unknown,
        }));
    };
    match &server.transport {
        McpTransport::Remote { url, .. } => Ok((server.clone(), url.clone())),
        McpTransport::Local { .. } => Err(Error::refused(
            ErrorCode::CommandInvalid,
            "a local server takes no browser sign-in",
        )),
    }
}

/// Whether `server` is remote and asks for a sign-in.
fn asks(server: &McpServerLaunch) -> bool {
    matches!(server.transport, McpTransport::Remote { sign_in: true, .. })
}

/// The waiting sign-in of `name` cancelled and dropped from the view.
fn stop_waiting(actor: &mut Actor, name: &str) {
    if let Some((_, cancel)) = actor.mcp.sign_ins.waiting.remove(name) {
        cancel.cancel();
    }
}

fn wired(actor: &Actor) -> Option<ToolSignIn> {
    actor.wiring.tool_sign_in.clone()
}

/// Runs `job` on a sign-in thread, which posts its answer. One that ends without answering (a
/// panic) answers `command` (its ctx, server and number) as a failed sign-in.
fn spawn(
    actor: &mut Actor,
    command: Option<(CommandCtx, String, u64)>,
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
        if let Some((ctx, name, number)) = lost {
            ended(actor, ctx, &name, number, Err(Ended::Failed));
        }
    }
}

/// Posts a failed end for its command when dropped still armed: its thread panicked.
struct Unanswered {
    post: Option<async_channel::Sender<Input>>,
    command: Option<(CommandCtx, String, u64)>,
}

impl Drop for Unanswered {
    fn drop(&mut self) {
        if let (Some(post), Some((ctx, name, number))) = (self.post.take(), self.command.take()) {
            let lost = Posted::Ended {
                ctx,
                name,
                number,
                result: Err(Ended::Failed),
            };
            let _gone = post.try_send(Input::Mcp(Box::new(McpInput::SignIn(Box::new(lost)))));
        }
    }
}
