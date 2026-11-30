//! `McpCommand::AddSuggestedProgram` and `CancelSuggestedProgram` on the actor (decision record
//! 0063's amendment of 2026-11-30): a suggested tool that runs on this computer, installed off
//! the actor, then saved as `SaveServer` adds a local server.
//!
//! - Refused with `settings.locked` while the firm decides the list; `command.invalid` for an
//!   entry that is no program offered on this platform, a key for an entry not yet added with
//!   no `key_env`, none for one with it, any key for one added (its saved key stays), or an
//!   install of the entry already running. The server it would save is checked first
//!   (`mcp.name_taken` and the settings crate's other checks), so a refusal never waits for an
//!   install.
//! - The install runs on a thread of its own (`clauseo-mcp-install`, not the keychain queue: it
//!   may take minutes) through the wired [`ProgramTools`]; none wired is `mcp.runtime_missing`.
//!   The view's `install` says `installing` from the command until it ends, then `idle`, or
//!   `failed` with the code for a failure, until the next add or removal. A thread that ends
//!   without answering (a panic) answers `mcp.install_failed`, never a stuck `installing`.
//! - One install or removal of a tool at a time: an add while the tool's files are being
//!   removed waits (`installing`) until the removal posts back, then installs; a removal while
//!   it installs cancels the install and removes once it has ended.
//! - **Missing.** Each launch's prep reports the program tools it could not resolve (no install
//!   this build starts: new pins, another Python, a folder gone): the view says `missing` for
//!   an added entry until a launch resolves it, an install ends well, or its server goes. Its
//!   Reinstall is this add again: the saved server and its keychain key stay as they are, and
//!   with nothing saved no confirm is asked again (the server's command, the reference, is the
//!   one the lawyer allowed).
//! - Installed, the server is saved through `SaveServer`'s own path (`super::save`), queued
//!   behind keychain work as any command: its command the tool's reference
//!   (`clauseo-tool:<tool>`, which each launch resolves), its fixed variables plain in the
//!   entry, the key in the keychain, switched on; the lawyer's native confirm comes then. A
//!   tool already added is answered `Done` once installed (a receipt found runs nothing), with
//!   nothing saved again.
//! - `CancelSuggestedProgram` cancels the running install (its child's tree is killed) and
//!   answers `Done`; the add then answers `Done` with nothing saved, and no failure shows.
//! - Removing a program tool's server (`RemoveServer`, `RemoveAddon`) removes the tool's
//!   install folder and data off the actor, unless another server still starts it; so does a
//!   cancelled add, or a save the lawyer declined or that failed ([`settled`]), when no server
//!   starts the tool.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::Arc;

use clauseo_protocol::{
    ErrorCode, McpInstall, McpSecretEdit, McpSecretValue, McpServerEdit, McpServerKind,
    McpSuggestionId, RedactedString,
};
use clauseo_settings::{McpServerLaunch, McpTransport};

use super::super::Actor;
use super::super::commands::CommandCtx;
use super::super::input::Input;
use super::suggested_programs::{self, Here, Program};
use super::{McpInput, Queued};
use crate::config::program_tools::{
    ProgramCancel, ProgramFailure, ProgramTools, reference, referenced,
};
use crate::error::Error;

mod files;

pub(crate) use files::launched;
use files::tidy;
pub(super) use files::{removed, settled};

/// The name of an install's thread.
const THREAD_NAME: &str = "clauseo-mcp-install";

/// The program tools' installs the actor knows of.
#[derive(Default)]
pub(crate) struct Programs {
    /// The installs running, or waiting for their tool's removal, by entry.
    running: BTreeMap<McpSuggestionId, Running>,
    /// Each entry's last install's failure, until its next add or its server's removal.
    failed: BTreeMap<McpSuggestionId, ErrorCode>,
    /// The entries whose tool the last launch that wanted it found no install of.
    missing: BTreeSet<McpSuggestionId>,
    /// The tools whose files a removal thread is removing.
    removing: BTreeSet<&'static str>,
}

/// One install running, or waiting for its tool's removal to end (`started` false).
struct Running {
    ctx: CommandCtx,
    cancel: ProgramCancel,
    key: Option<RedactedString>,
    started: bool,
}

/// An install's or a removal's thread's answer.
#[derive(Clone, Copy)]
pub(crate) enum Posted {
    Installed {
        id: McpSuggestionId,
        result: Result<(), ProgramFailure>,
    },
    Removed {
        tool: &'static str,
    },
}

/// An installed tool waiting for its save, behind keychain work.
pub(crate) struct Ready {
    id: McpSuggestionId,
    key: Option<RedactedString>,
}

impl Programs {
    /// Each entry's install as the view shows it: running, else failed last, else missing.
    pub(crate) fn states(&self) -> BTreeMap<McpSuggestionId, McpInstall> {
        let missing = self.missing.iter().map(|id| (*id, McpInstall::Missing));
        let failed = self
            .failed
            .iter()
            .map(|(id, code)| (*id, McpInstall::Failed { code: *code }));
        let running = self.running.keys().map(|id| (*id, McpInstall::Installing));
        // A later one wins.
        missing.chain(failed).chain(running).collect()
    }
}

/// `AddSuggestedProgram`: the checks, then the install off the actor.
pub(super) fn add(
    actor: &mut Actor,
    ctx: CommandCtx,
    id: McpSuggestionId,
    key: Option<RedactedString>,
) -> Result<(), Error> {
    if actor.effective.mcp_locked() {
        return Err(locked());
    }
    let program = suggested_programs::program(id)
        .filter(|program| program.runtime.offered(Here::this()))
        .ok_or_else(|| invalid("no tool to install by that id on this computer"))?;
    let added = program.added(actor.effective.mcp_servers()).is_some();
    // A reinstall keeps the saved key: only a first add takes one.
    if (program.key_env.is_some() && !added) != key.is_some() {
        return Err(invalid(
            "a key goes with the first add of a tool that takes one, and only with it",
        ));
    }
    if actor.mcp.programs.running.contains_key(&id) {
        return Err(invalid("this tool's install is running"));
    }
    let tools = actor.wiring.program_tools.clone();
    if !added {
        // The save's own checks first, so a name taken never waits for an install.
        let edit = edit(program, key.clone());
        let (mut server, _plan) = super::keychain::plan(None, &edit)?;
        with_fixed(&mut server, fixed(tools.as_deref(), program));
        actor
            .effective
            .check_mcp_server(None, &edit.name, &server)?;
    }
    let Some(tools) = tools else {
        return Err(runtime_missing());
    };
    let cancel = ProgramCancel::new();
    // The tool's removal runs: the install starts once it has posted back ([`on_removed`]).
    let started = !actor.mcp.programs.removing.contains(program.tool);
    if started {
        start(actor, id, tools, cancel.clone())?;
    }
    actor.mcp.programs.failed.remove(&id);
    actor.mcp.programs.running.insert(
        id,
        Running {
            ctx,
            cancel,
            key,
            started,
        },
    );
    super::view::publish(actor);
    Ok(())
}

/// Starts `id`'s install on a thread of its own, which posts its answer, or a failure when it
/// ends without one (a panic).
fn start(
    actor: &Actor,
    id: McpSuggestionId,
    tools: Arc<dyn ProgramTools>,
    cancel: ProgramCancel,
) -> Result<(), Error> {
    let tool = suggested_programs::program(id)
        .ok_or_else(|| invalid("no tool to install by that id"))?
        .tool;
    let post = actor.post.clone();
    std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            let lost = Posted::Installed {
                id,
                result: Err(ProgramFailure::Failed),
            };
            let mut unanswered = Unanswered(Some((post.clone(), lost)));
            let result = tools.install(tool, &cancel);
            unanswered.0 = None;
            send(&post, Posted::Installed { id, result });
        })
        .map(drop)
        .map_err(|error| Error::Internal(format!("starting {THREAD_NAME}: {error}")))
}

fn send(post: &async_channel::Sender<Input>, posted: Posted) {
    let posted = McpInput::Program(Box::new(posted));
    let _gone = post.try_send(Input::Mcp(Box::new(posted)));
}

/// Posts its answer when dropped still armed: its thread ended without answering (a panic).
struct Unanswered(Option<(async_channel::Sender<Input>, Posted)>);

impl Drop for Unanswered {
    fn drop(&mut self) {
        if let Some((post, posted)) = self.0.take() {
            send(&post, posted);
        }
    }
}

/// `CancelSuggestedProgram`: the running install's cancel; `Done` either way.
pub(super) fn cancel(actor: &mut Actor, ctx: CommandCtx, id: McpSuggestionId) -> Result<(), Error> {
    match actor.mcp.programs.running.get(&id) {
        Some(running) if running.started => running.cancel.cancel(),
        // Not started (its tool's removal runs): it ends here, with nothing saved.
        Some(_) => drop_waiting(actor, id),
        None => {}
    }
    super::super::settings::receipt(actor, &ctx)
}

/// Ends the add `id` that waits for its tool's removal: `Done`, nothing saved.
fn drop_waiting(actor: &mut Actor, id: McpSuggestionId) {
    let Some(running) = actor.mcp.programs.running.remove(&id) else {
        return;
    };
    super::view::publish(actor);
    if let Err(error) = super::super::settings::receipt(actor, &running.ctx) {
        actor.finish_command(running.ctx.id, Err(error));
    }
}

/// An install or a removal ended.
pub(super) fn on_posted(actor: &mut Actor, posted: Posted) {
    match posted {
        Posted::Installed { id, result } => on_installed(actor, id, result),
        Posted::Removed { tool } => on_removed(actor, tool),
    }
}

/// A removal ended: the adds that waited for it start.
fn on_removed(actor: &mut Actor, tool: &'static str) {
    actor.mcp.programs.removing.remove(tool);
    let waiting: Vec<(McpSuggestionId, ProgramCancel)> = actor
        .mcp
        .programs
        .running
        .iter()
        .filter(|(id, running)| !running.started && tool_of(**id) == Some(tool))
        .map(|(id, running)| (*id, running.cancel.clone()))
        .collect();
    let tools = actor.wiring.program_tools.clone();
    for (id, cancel) in waiting {
        let started = match tools.clone() {
            Some(tools) => start(actor, id, tools, cancel),
            None => Err(runtime_missing()),
        };
        match started {
            Ok(()) => {
                if let Some(running) = actor.mcp.programs.running.get_mut(&id) {
                    running.started = true;
                }
            }
            Err(error) => {
                if let Some(running) = actor.mcp.programs.running.remove(&id) {
                    actor.finish_command(running.ctx.id, Err(error));
                }
                super::view::publish(actor);
            }
        }
    }
}

/// An install ended: its save, queued behind keychain work, or its answer.
fn on_installed(actor: &mut Actor, id: McpSuggestionId, result: Result<(), ProgramFailure>) {
    let Some(Running {
        ctx, cancel, key, ..
    }) = actor.mcp.programs.running.remove(&id)
    else {
        return;
    };
    let failed = match result {
        Ok(()) if !cancel.is_cancelled() => {
            actor.mcp.programs.missing.remove(&id);
            let ready = Ready { id, key };
            super::view::publish(actor);
            if actor.mcp.running {
                actor.mcp.queue.push_back(Queued::Program(ctx, ready));
            } else {
                save_ready(actor, ctx, ready);
            }
            return;
        }
        Ok(()) | Err(ProgramFailure::Cancelled) => None,
        Err(ProgramFailure::RuntimeMissing) => {
            Some((ErrorCode::McpRuntimeMissing, runtime_missing()))
        }
        Err(ProgramFailure::Failed) => Some((
            ErrorCode::McpInstallFailed,
            Error::refused(
                ErrorCode::McpInstallFailed,
                "the tool's install did not finish",
            ),
        )),
    };
    match failed {
        None => {
            super::view::publish(actor);
            if let Err(error) = super::super::settings::receipt(actor, &ctx) {
                actor.finish_command(ctx.id, Err(error));
            }
            // A cancelled install nothing starts leaves no files.
            if let Some(tool) = tool_of(id) {
                tidy(actor, tool);
            }
        }
        Some((code, error)) => {
            tracing::warn!(tool = ?id, code = code.as_str(), "a suggested program's install did not finish");
            actor.mcp.programs.failed.insert(id, code);
            super::view::publish(actor);
            actor.finish_command(ctx.id, Err(error));
        }
    }
}

/// The installed tool's save, as `SaveServer` adds a local server; `Done` with nothing saved
/// when the lawyer has it already.
pub(super) fn save_ready(actor: &mut Actor, ctx: CommandCtx, ready: Ready) {
    let Some(program) = suggested_programs::program(ready.id) else {
        return;
    };
    let result = if actor.effective.mcp_locked() {
        Err(locked())
    } else if program.added(actor.effective.mcp_servers()).is_some() {
        super::super::settings::receipt(actor, &ctx)
    } else {
        let fixed = fixed(actor.wiring.program_tools.as_deref(), program);
        let edit = edit(program, ready.key);
        super::save(actor, ctx, None, &edit, (false, fixed))
    };
    if let Err(error) = result {
        actor.finish_command(ctx.id, Err(error));
        // Refused before any keychain work: nothing saved, so no files unless a server starts it.
        tidy(actor, program.tool);
    }
}

/// How a save and a launch find a server's program: a program tool's reference through the
/// installs ([`ProgramTools::launch`]), anything else through `resolve`.
pub(crate) fn resolver(
    resolve: crate::config::mcp::McpResolver,
    tools: Option<Arc<dyn ProgramTools>>,
) -> crate::config::mcp::McpResolver {
    Arc::new(move |command: &str| match referenced(command) {
        Some(tool) => tools.as_ref()?.launch(tool).map(|launch| launch.program),
        None => resolve(command),
    })
}

/// The edit that saves `program`: its reference, no argument, the key in `key_env`, on.
fn edit(program: &Program, key: Option<RedactedString>) -> McpServerEdit {
    let env = program
        .key_env
        .zip(key)
        .map(|(name, key)| McpSecretEdit {
            name: name.to_owned(),
            value: McpSecretValue::Set(key),
        })
        .into_iter()
        .collect();
    McpServerEdit {
        name: program.name.to_owned(),
        kind: McpServerKind::Local,
        command: Some(reference(program.tool)),
        args: Vec::new(),
        url: None,
        env,
        headers: Vec::new(),
        enabled: true,
        scope: None,
    }
}

/// `program`'s fixed variables, its data folders under the tool's own (`tools`' answer; none
/// wired, under no folder: such an add is refused before it is saved).
fn fixed(tools: Option<&dyn ProgramTools>, program: &Program) -> BTreeMap<String, String> {
    let data = tools.map_or_else(PathBuf::new, |tools| tools.data_dir(program.tool));
    program.fixed_env(&data)
}

/// Adds `fixed` to a local server's variables, as plain values.
pub(super) fn with_fixed(server: &mut McpServerLaunch, fixed: BTreeMap<String, String>) {
    if let McpTransport::Local { env, .. } = &mut server.transport {
        env.extend(
            fixed
                .into_iter()
                .map(|(name, value)| (name, clauseo_settings::McpValue::Plain(value))),
        );
    }
}

fn locked() -> Error {
    Error::Settings(clauseo_settings::Error::Locked {
        key: "mcp.servers".to_owned(),
    })
}

fn runtime_missing() -> Error {
    Error::refused(
        ErrorCode::McpRuntimeMissing,
        "Clauseo's Node or Python is not set up on this computer",
    )
}

fn invalid(message: &'static str) -> Error {
    Error::refused(ErrorCode::CommandInvalid, message)
}

/// The program entry that installs `tool`.
fn program_of(tool: &str) -> Option<&'static Program> {
    suggested_programs::PROGRAMS
        .iter()
        .find(|program| program.tool == tool)
}

/// The tool the entry `id` installs.
fn tool_of(id: McpSuggestionId) -> Option<&'static str> {
    suggested_programs::program(id).map(|program| program.tool)
}
