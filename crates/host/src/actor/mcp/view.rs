//! What Settings › Tools shows ([`McpToolsView`]): who decides the list, each server with
//! its variables' and headers' names, never a value, what other apps set up that would import,
//! the last import's result, the tools Clauseo suggests (`suggested.rs`), and each remote
//! server's browser sign-in (`sign_in.rs`). It reaches every app subscriber as
//! `McpToolsChanged` whenever it changes (a command, a sign-in's end, or a launch that found a
//! keychain value missing or a sign-in needed) and in every app catch-up.

use clauseo_protocol::{
    HostEvent, McpControl, McpSecretName, McpServerKind, McpServerView, McpSignIn, McpToolsView,
};
use clauseo_settings::{McpServerLaunch, McpTransport, McpValue};

use super::super::Actor;

/// The view now. Under the firm's `managed-mcp.json` the list is not shown; while policy sets
/// `mcp.servers` it is the firm's, read-only.
pub(crate) fn view(actor: &Actor) -> McpToolsView {
    if managed(actor) {
        return McpToolsView {
            control: McpControl::FirmManaged,
            servers: Vec::new(),
            importable: Vec::new(),
            last_import: actor.mcp.last_import.clone(),
            suggested: Vec::new(),
        };
    }
    let control = if actor.effective.mcp_locked() {
        McpControl::FirmList
    } else {
        McpControl::Lawyer
    };
    let servers = actor
        .effective
        .mcp_servers()
        .iter()
        .map(|(name, server)| server_view(actor, name, server))
        .collect();
    let (importable, suggested) = match control {
        McpControl::Lawyer => (
            super::scan::importable(actor),
            super::suggested::suggested(
                actor.effective.mcp_servers(),
                actor.wiring.suggested_origin.as_deref(),
                super::suggested_programs::Here::this(),
                &actor.mcp.programs.states(),
            ),
        ),
        McpControl::FirmList | McpControl::FirmManaged => (Vec::new(), Vec::new()),
    };
    McpToolsView {
        control,
        servers,
        importable,
        last_import: actor.mcp.last_import.clone(),
        suggested,
    }
}

/// Whether the firm's `managed-mcp.json` is on this computer: one `stat`, as each launch makes
/// (`agent::loads::mcp_control`), without its log line.
pub(crate) fn managed(actor: &Actor) -> bool {
    std::fs::metadata(&actor.managed_mcp).is_ok()
}

/// One server as Settings › Tools shows it. `url` is the address whole, query included: the Edit
/// form saves it back (the list shows only its host; `ListAddons` drops the query).
pub(crate) fn server_view(actor: &Actor, name: &str, server: &McpServerLaunch) -> McpServerView {
    let names = |values: &std::collections::BTreeMap<String, McpValue>, env: bool| {
        values
            .iter()
            .map(|(var, value)| McpSecretName {
                name: var.clone(),
                saved: match value {
                    McpValue::Plain(_) => true,
                    // Only a local server's variables are read at a launch so far.
                    McpValue::Keychain(_) => {
                        !(env && actor.mcp.missing.contains(&(name.to_owned(), var.clone())))
                    }
                },
            })
            .collect()
    };
    match &server.transport {
        McpTransport::Local { command, args, env } => McpServerView {
            name: name.to_owned(),
            kind: McpServerKind::Local,
            command: Some(command.clone()),
            args: args.clone(),
            url: None,
            env: names(env, true),
            headers: Vec::new(),
            enabled: server.enabled,
            sign_in: McpSignIn::NotUsed,
            sign_in_since: None,
        },
        McpTransport::Remote {
            url,
            headers,
            sign_in,
        } => McpServerView {
            name: name.to_owned(),
            kind: McpServerKind::Remote,
            command: None,
            args: Vec::new(),
            url: Some(url.clone()),
            env: Vec::new(),
            headers: names(headers, false),
            enabled: server.enabled,
            sign_in: super::sign_in::state(actor, name, *sign_in),
            sign_in_since: super::sign_in::since(actor, name),
        },
    }
}

/// Sends `McpToolsChanged` to every app subscriber when the view differs from the last one sent.
pub(crate) fn publish(actor: &mut Actor) {
    let view = view(actor);
    if actor.mcp.sent.as_ref() == Some(&view) {
        return;
    }
    // The skills and tools list shows who decides and the servers, not what would import.
    let listed = |view: &McpToolsView| (view.control, view.servers.clone());
    let list_changed = actor.mcp.sent.as_ref().map(listed) != Some(listed(&view));
    actor.mcp.sent = Some(view.clone());
    super::super::app::publish(actor, &HostEvent::McpToolsChanged(view));
    if list_changed {
        super::super::query::addons::changed(actor);
    }
}

/// The app catch-up's part: the whole view, always (a lagged window may hold a list since
/// emptied). It leaves the one sent as it was, so a change the other subscribers have not heard
/// still goes to them.
pub(crate) fn current(actor: &Actor) -> HostEvent {
    HostEvent::McpToolsChanged(view(actor))
}
