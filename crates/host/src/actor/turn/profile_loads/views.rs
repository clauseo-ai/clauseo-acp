//! The interactive views of a session's launch profile: the `views` entry, filled from the
//! session's view relay or dropped (`agent::loads::views`), and what `{views}` becomes, the part
//! naming `show_view` exactly when the entry goes.

use clauseo_acp::McpServer;
use clauseo_protocol::AgentId;

use super::super::super::Actor;
use super::super::launch_checks::RunFolders;
use crate::agent::loads::views::{ViewsInputs, hook_servers};
use crate::agent::loads::{self, McpControl};

/// The hook's servers without `views`, and the `views` entry `run`'s session gets (none when its
/// relay is not open or the firm's `managed-mcp.json` takes MCP over). A relay whose entry does
/// not go is ended at once.
pub(super) fn servers(
    run: &RunFolders,
    hook: Vec<McpServer>,
    control: McpControl,
    windows_env: &[(String, String)],
) -> (Vec<McpServer>, Option<McpServer>) {
    let inputs = ViewsInputs {
        relay: run
            .views
            .as_ref()
            .map(|relay| (relay.port(), run.views_token.as_path())),
        control,
        windows_env,
    };
    let (rest, entry) = hook_servers(hook, &inputs);
    if entry.is_none()
        && let Some(relay) = &run.views
    {
        relay.end();
    }
    (rest, entry)
}

/// What `{views}` becomes: the part when the session gets the `views` entry, else nothing.
pub(super) fn part(with_views: bool) -> &'static str {
    clauseo_profile::instructions::views_part(with_views)
}

/// What `{views}` becomes in a Codex launch's instructions, fixed at the launch: the part when
/// its relay is open, the hook offers `agent` the entry and Clauseo controls MCP now, as
/// [`servers`] will decide at the session call from the same inputs.
pub(super) fn launch_part(actor: &Actor, run: &RunFolders, agent: &AgentId) -> &'static str {
    let offered = actor
        .profile
        .mcp_servers(agent)
        .iter()
        .any(|server| server.name() == clauseo_profile::servers::VIEWS);
    let control = loads::mcp_control(&actor.managed_mcp);
    part(run.views.is_some() && offered && control == McpControl::Clauseo)
}
