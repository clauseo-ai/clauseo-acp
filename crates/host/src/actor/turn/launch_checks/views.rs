//! The launch prep's interactive views part: the session's view relay (`views/relay.rs`),
//! opened on the launch-prep thread beside the case-law relay, and its token file.
//!
//! A session gets one only when `tools.views` is on (read once, at the prep), the profile hook
//! offers a `views` entry for the agent, and no firm `managed-mcp.json` takes MCP over. Then a
//! loopback port binds, the relay opens for the session's work folder, the token goes to
//! `<run>/views-token` through `write::replace_private_file`, and the guide the views part names
//! (`clauseo_profile::instructions::VIEWS_GUIDE`) to `<run>/guides/interactive-views.md`, which no
//! skill index or plugin finds, so a session without views is never told of it; a failed step
//! leaves the session without views, and nothing else changes. The token reaches the agent's stderr
//! redactor and nothing else. [`end`] revokes it with the case-law relay's, before the run folder
//! goes; the relay stops when the last [`RunFolders`] clone drops.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_connectors::Secret;
use clauseo_protocol::AgentId;
use clauseo_sandbox::ports::ListenerFor;

use super::super::super::Actor;
use super::super::super::input::Input;
use super::super::views::ViewInput;
use super::RunFolders;
use crate::agent::loads::McpControl;
use crate::clock::Clock;
use crate::views::{ShowSink, ViewRelay};

/// The token file's name in the session's run folder.
pub(crate) const TOKEN_FILE: &str = "views-token";

/// One session's open view relay and its token.
pub(crate) struct ViewsRelay {
    relay: ViewRelay,
    /// Kept for the agent's stderr redactor.
    token: Secret,
}

impl std::fmt::Debug for ViewsRelay {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ViewsRelay")
            .field("relay", &self.relay)
            .finish_non_exhaustive()
    }
}

impl ViewsRelay {
    /// The relay's port, for `CLAUSEO_RELAY=127.0.0.1:<port>`.
    pub(crate) fn port(&self) -> u16 {
        self.relay.port()
    }

    /// Revokes the token and drops the check under way.
    pub(crate) fn end(&self) {
        self.relay.end();
    }
}

/// What the launch prep needs for a session's view relay, gathered on the actor.
pub(super) struct ViewsPrep {
    /// `tools.views` is on and the hook offers the agent a `views` entry.
    wanted: bool,
    /// Claude Code's `managed-mcp.json`, checked on the prep thread.
    managed_mcp: PathBuf,
    clock: Arc<dyn Clock>,
    /// The actor's input, for the relay's calls.
    post: async_channel::Sender<Input>,
    #[cfg(feature = "test-support")]
    tap: Option<crate::views::ViewRelayTap>,
}

/// The views part of `agent`'s launch prep, from the actor's state.
pub(super) fn views_prep(actor: &Actor, agent: &AgentId) -> ViewsPrep {
    let offered = actor
        .profile
        .mcp_servers(agent)
        .iter()
        .any(|server| server.name() == clauseo_profile::servers::VIEWS);
    ViewsPrep {
        wanted: offered && actor.effective.settings().tools.views,
        managed_mcp: actor.managed_mcp.clone(),
        clock: Arc::clone(&actor.clock),
        post: actor.post.clone(),
        #[cfg(feature = "test-support")]
        tap: actor.wiring.view_tap.clone(),
    }
}

impl ViewsPrep {
    /// The session's view relay with its token file written, or none (see the module header).
    /// File system and socket calls: off the actor.
    pub(super) fn open(self, run: &RunFolders) -> Option<Arc<ViewsRelay>> {
        if !self.wanted
            || crate::agent::loads::mcp_control(&self.managed_mcp) == McpControl::Managed
        {
            return None;
        }
        match self.open_relay(run) {
            Ok(relay) => Some(Arc::new(relay)),
            Err(why) => {
                tracing::warn!(
                    session = %run.key.id(),
                    why,
                    "the session's view relay did not open; the session has no views"
                );
                None
            }
        }
    }

    /// Binds the port, opens the relay and writes the token file; each failure names its step,
    /// never the token.
    fn open_relay(self, run: &RunFolders) -> Result<ViewsRelay, &'static str> {
        if run.views_token.to_str().is_none() || run.views_guide.to_str().is_none() {
            return Err("the token file's or the guide's path is not UTF-8");
        }
        let listener = clauseo_sandbox::ports::bind_loopback(ListenerFor::Other)
            .map_err(|_no_port| "no loopback port bound")?;
        let post = self.post;
        let sink: ShowSink = Box::new(move |call| {
            let _gone = post.try_send(Input::View(Box::new(ViewInput::Show(call))));
        });
        let (relay, token) =
            crate::views::open_relay(run.key, listener, run.work.clone(), self.clock, sink)
                .map_err(|_not_open| "the relay did not open")?;
        let mut text = token.expose().as_bytes().to_vec();
        text.push(b'\n');
        let written = crate::write::replace_private_file(&run.views_token, &text);
        text.fill(0);
        if written.is_err() {
            return Err("the token file was not written");
        }
        let guide = clauseo_profile::instructions::VIEWS_GUIDE.as_bytes();
        let folder = run.views_guide.parent().unwrap_or(&run.root);
        let wrote_guide = crate::write::create_dir_all(folder)
            .and_then(|()| crate::write::replace_private_file(&run.views_guide, guide));
        if wrote_guide.is_err() {
            return Err("the guide was not written");
        }
        #[cfg(feature = "test-support")]
        if let Some(tap) = &self.tap {
            tap.push(run.key, relay.addr());
        }
        Ok(ViewsRelay { relay, token })
    }
}

/// `<root>/views-token`.
pub(super) fn token_file(root: &Path) -> PathBuf {
    root.join(TOKEN_FILE)
}

/// `<root>/guides/interactive-views.md`.
pub(super) fn guide_file(root: &Path) -> PathBuf {
    clauseo_profile::instructions::VIEWS_GUIDE_PATH
        .iter()
        .fold(root.to_path_buf(), |path, part| path.join(part))
}

/// The view relay's token, for `run`'s agent's stderr tail to hide.
pub(in crate::actor::turn) fn redacted(run: &RunFolders) -> Option<String> {
    run.views
        .as_ref()
        .map(|views| views.token.expose().to_owned())
}

/// `run`'s session is ending: its view relay's token is revoked and its check dropped.
pub(super) fn end(run: &RunFolders) {
    if let Some(views) = &run.views {
        views.end();
    }
}
