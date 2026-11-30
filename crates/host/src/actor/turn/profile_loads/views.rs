//! The interactive views of a session's launch profile: the `views` entry, filled from the
//! session's view relay or dropped (`agent::loads::views`), and what `{views}` becomes, the part
//! naming `show_view` and the session's guide exactly when the entry goes.

use clauseo_acp::McpServer;
use clauseo_protocol::AgentId;

use super::super::super::Actor;
use super::super::launch_checks::RunFolders;
use crate::agent::loads::views::{ViewsInputs, hook_servers};
use crate::agent::loads::{self, McpControl};

/// The hook's servers without `views`, the `views` entry `run`'s session gets (none when its
/// relay is not open or the firm's `managed-mcp.json` takes MCP over), and what `{views}`
/// becomes with it ([`part`]). A relay whose entry does not go is ended at once.
pub(super) fn servers(
    actor: &Actor,
    run: &RunFolders,
    hook: Vec<McpServer>,
    control: McpControl,
) -> (Vec<McpServer>, Option<McpServer>, String) {
    let windows_env = super::entry_windows_env(actor);
    let inputs = ViewsInputs {
        relay: run
            .views
            .as_ref()
            .map(|relay| (relay.port(), run.views_token.as_path())),
        control,
        windows_env: &windows_env,
    };
    let (rest, entry) = hook_servers(hook, &inputs);
    if entry.is_none()
        && let Some(relay) = &run.views
    {
        relay.end();
    }
    let text = part(entry.is_some(), run);
    (rest, entry, text)
}

/// What `{views}` becomes: when the session gets the `views` entry, the part with its
/// `{work_folder}` and `{views_guide}` (the guide the launch prep wrote in `run`'s folder) filled
/// in one pass; else nothing.
pub(super) fn part(with_views: bool, run: &RunFolders) -> String {
    use clauseo_profile::placeholders::{self, VIEWS_GUIDE, WORK_FOLDER};
    let text = clauseo_profile::instructions::views_part(with_views);
    // Both are UTF-8: `Folders::of` refuses a work folder that is not, and the launch prep
    // opens no relay when the guide's path is not (`launch_checks/views.rs`).
    let work = run.work.to_str().unwrap_or_default();
    let guide = dunce::simplified(&run.views_guide)
        .to_str()
        .unwrap_or_default()
        .to_owned();
    let values = [(WORK_FOLDER, work), (VIEWS_GUIDE, guide.as_str())];
    placeholders::fill(text, &[WORK_FOLDER, VIEWS_GUIDE], &values).unwrap_or_default()
}

/// What `{views}` becomes in a Codex launch's instructions, fixed at the launch: the part when
/// its relay is open, the hook offers `agent` the entry and Clauseo controls MCP now, as
/// [`servers`] will decide at the session call from the same inputs.
pub(super) fn launch_part(actor: &Actor, run: &RunFolders, agent: &AgentId) -> String {
    let offered = actor
        .profile
        .mcp_servers(agent)
        .iter()
        .any(|server| server.name() == clauseo_profile::servers::VIEWS);
    let control = loads::mcp_control(&actor.managed_mcp);
    part(
        run.views.is_some() && offered && control == McpControl::Clauseo,
        run,
    )
}
