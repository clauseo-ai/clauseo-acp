//! The launch prep's browser panel part (decision record 0065): the session's panel relay
//! (`browser_panel/relay.rs`), opened on the launch-prep thread once the session's `browser`
//! entry can go (its Chrome found and its claims made, not the shell tool), and its token file.
//!
//! A session gets one only when the host has a [`PanelHub`] (`HostConfig::with_browser_panels`,
//! the desktop's). Then a loopback port binds, the relay opens for the session's thread and
//! launch, and the token goes to `<run>/panel-token` through `write::replace_private_file`. A
//! failed step leaves the session without a panel and its browser as before: the entry then
//! drops its two panel variables (`agent::loads::browser`). The token reaches the agent's stderr
//! redactor and nothing else. [`end`] revokes it and takes the panel out of the hub, before the
//! run folder goes.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_connectors::Secret;
use clauseo_sandbox::ports::ListenerFor;

use super::RunFolders;
use crate::browser_panel::PanelHub;
use crate::browser_panel::relay::PanelRelay;
use crate::clock::Clock;

/// The token file's name in the session's run folder.
pub(crate) const TOKEN_FILE: &str = "panel-token";

/// One session's open panel relay and its token.
pub(crate) struct Panel {
    relay: PanelRelay,
    /// Kept for the agent's stderr redactor.
    token: Secret,
}

impl std::fmt::Debug for Panel {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Panel")
            .field("relay", &self.relay)
            .finish_non_exhaustive()
    }
}

impl Panel {
    /// The relay's port, for `CLAUSEO_PANEL=127.0.0.1:<port>`.
    pub(crate) fn port(&self) -> u16 {
        self.relay.port()
    }
}

/// What the launch prep needs for a session's panel relay.
pub(super) struct PanelPrep {
    hub: Option<Arc<PanelHub>>,
    clock: Arc<dyn Clock>,
}

/// The panel part of a launch prep, from the actor's wiring and clock.
pub(super) fn panel_prep(hub: Option<Arc<PanelHub>>, clock: Arc<dyn Clock>) -> PanelPrep {
    PanelPrep { hub, clock }
}

impl PanelPrep {
    /// The session's panel relay with its token file written, or none (the module header).
    pub(super) fn open(self, run: &RunFolders) -> Option<Arc<Panel>> {
        let hub = self.hub?;
        let entry = run.chrome.is_some() && run.browser_session.is_some() && !run.browser_shell;
        if !entry {
            return None;
        }
        match open_relay(hub, self.clock, run) {
            Ok(panel) => Some(Arc::new(panel)),
            Err(why) => {
                tracing::warn!(
                    session = %run.key.id(),
                    why,
                    "the session's browser panel relay did not open; its browser has no panel"
                );
                None
            }
        }
    }
}

/// Binds the port, opens the relay and writes the token file; each failure names its step,
/// never the token.
fn open_relay(
    hub: Arc<PanelHub>,
    clock: Arc<dyn Clock>,
    run: &RunFolders,
) -> Result<Panel, &'static str> {
    if run.panel_token.to_str().is_none() {
        return Err("the token file's path is not UTF-8");
    }
    let listener = clauseo_sandbox::ports::bind_loopback(ListenerFor::Other)
        .map_err(|_no_port| "no loopback port bound")?;
    let key = (run.key.thread, run.key.launch);
    let (relay, token) = crate::browser_panel::relay::open(key, listener, hub, clock)
        .map_err(|_not_open| "the relay did not open")?;
    let mut text = token.expose().as_bytes().to_vec();
    text.push(b'\n');
    let written = crate::write::replace_private_file(&run.panel_token, &text);
    text.fill(0);
    if written.is_err() {
        relay.end();
        return Err("the token file was not written");
    }
    Ok(Panel { relay, token })
}

/// `<root>/panel-token`.
pub(super) fn token_file(root: &Path) -> PathBuf {
    root.join(TOKEN_FILE)
}

/// The panel relay's token, for `run`'s agent's stderr tail to hide.
pub(in crate::actor::turn) fn redacted(run: &RunFolders) -> Option<String> {
    run.panel
        .as_ref()
        .map(|panel| panel.token.expose().to_owned())
}

/// `run`'s session is ending: its panel relay's token is revoked, its panel leaves the hub, and
/// the token file goes if the guard never took it (it deletes the file as it reads it).
pub(super) fn end(run: &RunFolders) {
    if let Some(panel) = &run.panel {
        panel.relay.end();
        if crate::write::remove_file_no_follow(&run.panel_token).is_err() {
            tracing::warn!(session = %run.key.id(), "the panel's token file was not removed");
        }
    }
}
