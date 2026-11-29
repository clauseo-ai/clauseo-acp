//! `McpCommand::AddSuggestedProgram` and `CancelSuggestedProgram` on the actor (decision record
//! 0063's amendment of 2026-11-30): a suggested tool that runs on this computer, installed off
//! the actor, then saved as `SaveServer` adds a local server.
//!
//! - Refused with `settings.locked` while the firm decides the list; `command.invalid` for an
//!   entry that is no program offered on this platform, a key for an entry with no `key_env` or
//!   none for one with it, or an install of the entry already running. The server it would
//!   save is checked first (`mcp.name_taken` and the settings crate's other checks), so a
//!   refusal never waits for an install.
//! - The install runs on a thread of its own (`clauseo-mcp-install`, not the keychain queue: it
//!   may take minutes) through the wired [`ProgramTools`]; none wired is `mcp.runtime_missing`.
//!   The view's `install` says `installing` from the command until it ends, then `idle`, or
//!   `failed` with the code for a failure, until the next add or removal.
//! - Installed, the server is saved through `SaveServer`'s own path (`super::save`), queued
//!   behind keychain work as any command: its command the tool's reference
//!   (`clauseo-tool:<tool>`, which each launch resolves), its fixed variables plain in the
//!   entry, the key in the keychain, switched on; the lawyer's native confirm comes then. A
//!   tool already added is answered `Done` once installed (a receipt found runs nothing), with
//!   nothing saved again.
//! - `CancelSuggestedProgram` cancels the running install (its child's tree is killed) and
//!   answers `Done`; the add then answers `Done` with nothing saved, and no failure shows.
//! - Removing a program tool's server (`RemoveServer`, `RemoveAddon`) removes the tool's
//!   install folder and data off the actor, unless another server still starts it.

use std::collections::BTreeMap;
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

/// The name of an install's thread.
const THREAD_NAME: &str = "clauseo-mcp-install";

/// The program tools' installs the actor knows of.
#[derive(Default)]
pub(crate) struct Programs {
    /// The installs running, by entry.
    running: BTreeMap<McpSuggestionId, Running>,
    /// Each entry's last install's failure, until its next add or its server's removal.
    failed: BTreeMap<McpSuggestionId, ErrorCode>,
}

/// One install running.
struct Running {
    ctx: CommandCtx,
    cancel: ProgramCancel,
    key: Option<RedactedString>,
}

/// An install's thread's answer.
#[derive(Clone, Copy)]
pub(crate) struct Posted {
    id: McpSuggestionId,
    result: Result<(), ProgramFailure>,
}

/// An installed tool waiting for its save, behind keychain work.
pub(crate) struct Ready {
    id: McpSuggestionId,
    key: Option<RedactedString>,
}

impl Programs {
    /// Each entry's install as the view shows it: running, or failed last.
    pub(crate) fn states(&self) -> BTreeMap<McpSuggestionId, McpInstall> {
        let failed = self
            .failed
            .iter()
            .map(|(id, code)| (*id, McpInstall::Failed { code: *code }));
        let running = self.running.keys().map(|id| (*id, McpInstall::Installing));
        failed.chain(running).collect()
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
    if program.key_env.is_some() != key.is_some() {
        return Err(invalid(
            "a key goes with the tool that takes one, and only with it",
        ));
    }
    if actor.mcp.programs.running.contains_key(&id) {
        return Err(invalid("this tool's install is running"));
    }
    let tools = actor.wiring.program_tools.clone();
    let added = program.added(actor.effective.mcp_servers()).is_some();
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
    let post = actor.post.clone();
    let thread_cancel = cancel.clone();
    let tool = program.tool;
    std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            let result = tools.install(tool, &thread_cancel);
            let posted = McpInput::Program(Box::new(Posted { id, result }));
            let _gone = post.try_send(Input::Mcp(Box::new(posted)));
        })
        .map_err(|error| Error::Internal(format!("starting {THREAD_NAME}: {error}")))?;
    actor.mcp.programs.failed.remove(&id);
    actor
        .mcp
        .programs
        .running
        .insert(id, Running { ctx, cancel, key });
    super::view::publish(actor);
    Ok(())
}

/// `CancelSuggestedProgram`: the running install's cancel; `Done` either way.
pub(super) fn cancel(actor: &mut Actor, ctx: CommandCtx, id: McpSuggestionId) -> Result<(), Error> {
    if let Some(running) = actor.mcp.programs.running.get(&id) {
        running.cancel.cancel();
    }
    super::super::settings::receipt(actor, &ctx)
}

/// An install ended: its save, queued behind keychain work, or its answer.
pub(super) fn on_posted(actor: &mut Actor, posted: Posted) {
    let Posted { id, result } = posted;
    let Some(Running { ctx, cancel, key }) = actor.mcp.programs.running.remove(&id) else {
        return;
    };
    let failed = match result {
        Ok(()) if !cancel.is_cancelled() => {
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
    }
}

/// A server was removed: when it started a program tool no other server starts, the tool's
/// folder goes, off the actor, and its last failure is forgotten.
pub(super) fn removed(actor: &mut Actor, server: &McpServerLaunch) {
    let McpTransport::Local { command, .. } = &server.transport else {
        return;
    };
    let Some(tool) = referenced(command) else {
        return;
    };
    let still = actor.effective.mcp_servers().values().any(
        |other| matches!(&other.transport, McpTransport::Local { command: c, .. } if c == command),
    );
    let program = suggested_programs::PROGRAMS
        .iter()
        .find(|program| program.tool == tool);
    if let Some(program) = program {
        actor.mcp.programs.failed.remove(&program.id);
    }
    let (Some(tools), false, Some(program)) = (actor.wiring.program_tools.clone(), still, program)
    else {
        return;
    };
    let tool = program.tool;
    let spawned = std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            if let Err(error) = tools.remove(tool) {
                tracing::warn!(tool, error = %error.kind(), "a removed program tool's folder was not removed");
            }
        });
    if let Err(error) = spawned {
        tracing::warn!(%error, "a removed program tool's folder removal did not start");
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
