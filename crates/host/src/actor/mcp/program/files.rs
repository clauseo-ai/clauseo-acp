//! A program tool's files after its server goes, an add ends with nothing saved, or a launch
//! reports what it found (`program.rs`): at most one install or removal of a tool at a time.

use clauseo_settings::{McpServerLaunch, McpTransport};

use super::super::super::Actor;
use super::{Posted, THREAD_NAME, Unanswered, drop_waiting, program_of, send, tool_of};
use crate::agent::loads::lawyer::McpSecrets;
use crate::config::program_tools::referenced;

/// A server was removed: its program tool's last failure is forgotten, and when no other
/// server starts the tool, its install is cancelled (the removal then follows its end) and its
/// folder goes, off the actor.
pub(crate) fn removed(actor: &mut Actor, server: &McpServerLaunch) {
    let McpTransport::Local { command, .. } = &server.transport else {
        return;
    };
    let Some(program) = referenced(command).and_then(program_of) else {
        return;
    };
    actor.mcp.programs.failed.remove(&program.id);
    if starts(actor, program.tool) {
        return;
    }
    actor.mcp.programs.missing.remove(&program.id);
    match actor.mcp.programs.running.get(&program.id) {
        Some(running) if running.started => running.cancel.cancel(),
        Some(_) => drop_waiting(actor, program.id),
        None => tidy(actor, program.tool),
    }
}

/// A save through `SaveServer`'s path ended, saved or not: a program tool it named that no
/// server starts now (the lawyer declined it, or it failed) leaves no files.
pub(crate) fn settled(actor: &mut Actor, command: Option<&str>) {
    if let Some(program) = command.and_then(referenced).and_then(program_of) {
        tidy(actor, program.tool);
    }
}

/// What a launch's prep found of each program tool its servers start: one with no install is
/// missing until a launch finds it, or it installs again.
pub(crate) fn launched(actor: &mut Actor, secrets: &McpSecrets) {
    let mut changed = false;
    for (tool, found) in secrets.program_tools() {
        let Some(program) = program_of(tool) else {
            continue;
        };
        let missing = &mut actor.mcp.programs.missing;
        changed |= if found {
            missing.remove(&program.id)
        } else {
            missing.insert(program.id)
        };
    }
    if changed {
        super::super::view::publish(actor);
    }
}

/// Removes `tool`'s files off the actor when no server starts it and no install or removal of
/// it runs.
pub(super) fn tidy(actor: &mut Actor, tool: &'static str) {
    let programs = &actor.mcp.programs;
    let busy = programs.removing.contains(tool)
        || programs.running.keys().any(|id| tool_of(*id) == Some(tool));
    let Some(tools) = actor.wiring.program_tools.clone() else {
        return;
    };
    if busy || starts(actor, tool) {
        return;
    }
    let post = actor.post.clone();
    let spawned = std::thread::Builder::new()
        .name(THREAD_NAME.to_owned())
        .spawn(move || {
            let mut unanswered = Unanswered(Some((post.clone(), Posted::Removed { tool })));
            if let Err(error) = tools.remove(tool) {
                tracing::warn!(tool, error = %error.kind(), "a program tool's folder was not removed");
            }
            unanswered.0 = None;
            send(&post, Posted::Removed { tool });
        });
    match spawned {
        Ok(_) => {
            actor.mcp.programs.removing.insert(tool);
        }
        Err(error) => tracing::warn!(%error, "a program tool's folder removal did not start"),
    }
}

/// Whether a saved server starts `tool`.
fn starts(actor: &Actor, tool: &str) -> bool {
    actor.effective.mcp_servers().values().any(|server| {
        matches!(&server.transport, McpTransport::Local { command, .. }
            if referenced(command) == Some(tool))
    })
}
