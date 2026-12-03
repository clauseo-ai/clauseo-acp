//! The browser panel's host part (decision record 0065): the lawyer watches the agent's hidden
//! browser in Clauseo's window and can take it over there.
//!
//! - `hub.rs`: [`PanelHub`], every running session's panel in memory, shared with the desktop
//!   (`HostConfig::with_browser_panels`), which serves it to the window over the
//!   `clauseo-browser` scheme and hands it the window's asks.
//! - `relay.rs`: one loopback relay per launch whose session gets the `browser` entry, its token
//!   in `<run>/panel-token`, reached by that session's browser guard
//!   (`clauseo_mcp`'s `browser_guard/panel.rs`), which sends its state and frames and takes the
//!   window's asks.
//! - `wire.rs`: the messages between them, the guard's own copy kept equal by a test.
//!
//! Nothing here reaches the host thread, the event log, the store, a receipt or a log line: the
//! frames, the page's titles and addresses and the lawyer's input pass through memory only.

mod hub;
pub(crate) mod relay;
mod wire;

pub use hub::{ASKS, Frame, MAX_ASK_BYTES, PanelHub};
