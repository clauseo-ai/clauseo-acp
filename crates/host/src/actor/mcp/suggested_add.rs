//! `HostCommand::SuggestedTool` on the actor (decision record 0063): an entry of the built-in
//! list (`suggested.rs`), named by id, which takes its name and address from the list alone.
//!
//! - Refused with `settings.locked` while the firm decides the list, as every MCP command is.
//! - `Add` of an `open` or `sign_in` entry builds the remote server the list gives (its name,
//!   its address, no header, switched on) and saves it through `SaveServer`'s own path
//!   (`super::save`): the settings crate's checks (`mcp.name_taken` when another server holds
//!   the name), the lawyer's native confirm, the settings write, the view and the receipt. A
//!   `sign_in` entry is saved as one that asks for a sign-in, then signs in as `SignIn` does
//!   ([`sign_in_after`]); the command is answered when that ends, its receipt stored then. A
//!   `key` entry is `command.invalid`: its key is typed in Settings › Tools; so is a `program`
//!   entry, which installs a program and is added in Settings alone. An entry the lawyer
//!   already has a server at (the view's `added`) answers `Done` with nothing changed.
//! - `SignIn` and `CancelSignIn` act on the lawyer's server at a `sign_in` entry's address, as
//!   `McpCommand::SignIn` and `CancelSignIn` do: none there is `mcp.server_unknown` for a sign-in
//!   and `Done` for a cancel; another kind of entry is `command.invalid`.

use std::collections::BTreeMap;

use clauseo_protocol::{ErrorCode, McpServerEdit, McpServerKind, SuggestedToolCommand};

use super::super::Actor;
use super::super::commands::CommandCtx;
use super::suggested::{self, PickAccess};
use crate::error::Error;

/// One command, answered here unless a save or a sign-in started.
pub(super) fn begin(actor: &mut Actor, ctx: CommandCtx, command: SuggestedToolCommand) {
    if let Err(error) = run(actor, ctx, command) {
        actor.finish_command(ctx.id, Err(error));
    }
}

fn run(actor: &mut Actor, ctx: CommandCtx, command: SuggestedToolCommand) -> Result<(), Error> {
    if super::view::managed(actor) || actor.effective.mcp_locked() {
        return Err(Error::Settings(clauseo_settings::Error::Locked {
            key: "mcp.servers".to_owned(),
        }));
    }
    let id = command.id();
    if super::suggested_programs::program(id).is_some() {
        // A program is installed, so it is added in Settings alone (`AddSuggestedProgram`).
        return Err(invalid(
            "a tool that runs on this computer is added in Settings",
        ));
    }
    let origin = actor.wiring.suggested_origin.as_deref();
    let Some(pick) = suggested::pick(id, origin) else {
        return Err(invalid("no such suggested tool"));
    };
    let added = suggested::added(actor.effective.mcp_servers(), id, origin);
    match command {
        SuggestedToolCommand::Add { .. } => {
            if pick.access == PickAccess::Key {
                return Err(invalid("a tool that takes a key is added in Settings"));
            }
            if added.is_some() {
                // Already the lawyer's: nothing changes.
                return super::super::settings::receipt(actor, &ctx);
            }
            let edit = McpServerEdit {
                name: pick.name.to_owned(),
                kind: McpServerKind::Remote,
                command: None,
                args: Vec::new(),
                url: Some(pick.url),
                env: Vec::new(),
                headers: Vec::new(),
                enabled: true,
                scope: None,
            };
            super::save(
                actor,
                ctx,
                None,
                &edit,
                (pick.access == PickAccess::SignIn, BTreeMap::new()),
            )
        }
        SuggestedToolCommand::SignIn { .. } => {
            signs_in(pick.access)?;
            let Some(name) = added else {
                return Err(Error::Settings(clauseo_settings::Error::Mcp {
                    key: format!("mcp.servers.{}", pick.name),
                    refusal: clauseo_settings::McpRefusal::Unknown,
                }));
            };
            super::sign_in::sign_in(actor, ctx, &name)
        }
        SuggestedToolCommand::CancelSignIn { .. } => {
            signs_in(pick.access)?;
            match added {
                Some(name) => super::sign_in::cancel(actor, ctx, &name),
                None => super::super::settings::receipt(actor, &ctx),
            }
        }
    }
}

/// A suggested sign-in tool's save was written: its sign-in starts, and answers the command.
pub(super) fn sign_in_after(actor: &mut Actor, ctx: CommandCtx, name: &str) {
    if let Err(error) = super::sign_in::sign_in(actor, ctx, name) {
        super::view::publish(actor);
        actor.finish_command(ctx.id, Err(error));
    }
}

/// Only a sign-in entry signs in.
fn signs_in(access: PickAccess) -> Result<(), Error> {
    match access {
        PickAccess::SignIn => Ok(()),
        PickAccess::Open | PickAccess::Key => Err(invalid("this tool takes no browser sign-in")),
    }
}

fn invalid(message: &'static str) -> Error {
    Error::refused(ErrorCode::CommandInvalid, message)
}
