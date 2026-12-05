//! The browser panels of every running session, in memory only (decision record 0065): what
//! each session's guard last said (its tabs, the watched one, a dialog, who holds the browser),
//! its latest frame, and the way back to it. The desktop reads it for the window
//! (`clauseo-browser`, `crates/desktop/src/browser_scheme.rs`) and hands the window's asks to
//! it; the per-launch relays (`relay.rs`) fill it. Nothing here goes to the host thread, the
//! event log, the store or a log line.
//!
//! - [`PanelHub::snapshot`] is every panel's state with a version that moves on at each change,
//!   and [`PanelHub::changed_after`] a wait for the next version.
//! - [`PanelHub::frame`] is a thread's latest frame, numbered, and [`PanelHub::frame_after`] a
//!   wait for the next.
//! - [`PanelHub::send`] passes one of the window's asks, checked here for its shape (one of
//!   [`ASKS`], at most [`MAX_ASK_BYTES`]), to that thread's guard, which checks every field.
//!
//! A thread has one panel at a time: a newer launch's relay takes the thread's place, and an
//! older one's end leaves the newer alone.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use clauseo_protocol::ThreadId;
use futures::channel::oneshot;
use serde_json::{Map, Value, json};

/// The asks the window may send, one per message.
pub const ASKS: [&str; 8] = [
    "watch", "take", "give", "tab", "dialog", "nav", "size", "input",
];
/// The most bytes of one ask.
pub const MAX_ASK_BYTES: usize = 64 * 1024;
/// The most characters of a title, an address or a dialog's text the window gets.
const MAX_TEXT: usize = 2048;
/// The most tabs the window is told of.
const MAX_TABS: usize = 50;

/// One frame: its number, its metadata and the JPEG.
#[derive(Clone, Debug)]
pub struct Frame {
    /// Moves on with each frame of the thread.
    pub seq: u64,
    /// The page's size in CSS pixels (`dw`, `dh`), its scale (`ps`) and its tab.
    pub meta: Value,
    /// The frame, as the browser encoded it.
    pub jpeg: Arc<[u8]>,
}

/// The way to one session's guard: each message, already framed, for its writer.
pub(crate) type ToGuard = std::sync::mpsc::Sender<Vec<u8>>;

#[derive(Default)]
struct Panel {
    launch: u64,
    state: Value,
    frame: Option<Frame>,
    /// The frames' count, rising across launches, so a window's `after` never outruns it.
    frames: u64,
    frame_waiters: Vec<oneshot::Sender<()>>,
    to_guard: Option<ToGuard>,
    /// Whether a window watches, as it last said: told again to a guard that connects.
    watching: bool,
}

#[derive(Default)]
struct Hub {
    version: u64,
    panels: BTreeMap<ThreadId, Panel>,
    waiters: Vec<oneshot::Sender<()>>,
}

impl Hub {
    fn changed(&mut self) {
        self.version += 1;
        for waiter in self.waiters.drain(..) {
            // A wait given up on has dropped its receiver.
            let _gone = waiter.send(());
        }
    }
}

/// The browser panels, shared by the host's relays and the desktop.
#[derive(Default)]
pub struct PanelHub(Mutex<Hub>);

impl std::fmt::Debug for PanelHub {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PanelHub").finish_non_exhaustive()
    }
}

impl PanelHub {
    fn lock(&self) -> MutexGuard<'_, Hub> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Every panel's state and the version: `{"v": n, "panels": [{"thread": id, "frame": n,
    /// ...}]}`.
    pub fn snapshot(&self) -> Value {
        let hub = self.lock();
        let panels: Vec<Value> = hub
            .panels
            .iter()
            .filter(|(_, panel)| panel.to_guard.is_some())
            .map(|(thread, panel)| {
                let mut state = panel.state.as_object().cloned().unwrap_or_default();
                state.insert("thread".to_owned(), json!(thread.to_string()));
                let frame = panel.frame.as_ref().map_or(0, |frame| frame.seq);
                state.insert("frame".to_owned(), json!(frame));
                Value::Object(state)
            })
            .collect();
        json!({"v": hub.version, "panels": panels})
    }

    /// A wait for the version after `after`; none when it is past `after` already.
    pub fn changed_after(&self, after: u64) -> Option<oneshot::Receiver<()>> {
        let mut hub = self.lock();
        if hub.version > after {
            return None;
        }
        let (tell, told) = oneshot::channel();
        hub.waiters.retain(|waiter| !waiter.is_canceled());
        hub.waiters.push(tell);
        Some(told)
    }

    /// `thread`'s latest frame.
    pub fn frame(&self, thread: ThreadId) -> Option<Frame> {
        self.lock().panels.get(&thread)?.frame.clone()
    }

    /// A wait for `thread`'s frame after `after`; none when there is one already. With no panel
    /// for the thread, a wait for the hub's next change instead.
    pub fn frame_after(&self, thread: ThreadId, after: u64) -> Option<oneshot::Receiver<()>> {
        let mut hub = self.lock();
        let (tell, told) = oneshot::channel();
        let Some(panel) = hub.panels.get_mut(&thread) else {
            hub.waiters.retain(|waiter| !waiter.is_canceled());
            hub.waiters.push(tell);
            return Some(told);
        };
        if panel.frame.as_ref().is_some_and(|frame| frame.seq > after) {
            return None;
        }
        panel.frame_waiters.retain(|waiter| !waiter.is_canceled());
        panel.frame_waiters.push(tell);
        Some(told)
    }

    /// Passes the window's `ask` to `thread`'s guard; false when it is not one of [`ASKS`]
    /// alone, is over [`MAX_ASK_BYTES`], or no guard is connected for the thread.
    pub fn send(&self, thread: ThreadId, ask: &[u8]) -> bool {
        if ask.len() > MAX_ASK_BYTES {
            return false;
        }
        let Ok(Value::Object(ask)) = serde_json::from_slice::<Value>(ask) else {
            return false;
        };
        let one_known = ask.len() == 1 && ask.keys().all(|key| ASKS.contains(&key.as_str()));
        if !one_known {
            return false;
        }
        let mut hub = self.lock();
        let Some(panel) = hub.panels.get_mut(&thread) else {
            return false;
        };
        if let Some(watch) = ask.get("watch").and_then(Value::as_bool) {
            panel.watching = watch;
        }
        let Some(to_guard) = panel.to_guard.as_ref() else {
            return false;
        };
        to_guard
            .send(super::wire::json(&Value::Object(ask)))
            .is_ok()
    }

    /// A relay's guard for `thread`, launch `launch`, connected: the newest launch wins.
    pub(crate) fn connected(&self, thread: ThreadId, launch: u64, to_guard: ToGuard) {
        let mut hub = self.lock();
        let panel = hub.panels.entry(thread).or_default();
        if panel.launch > launch {
            return;
        }
        if panel.launch < launch {
            *panel = Panel {
                launch,
                frames: panel.frames,
                watching: panel.watching,
                ..Panel::default()
            };
        }
        // A guard that connects, or connects again, hears whether a window watches.
        if panel.watching {
            // A guard gone already: its relay notices and says so.
            if to_guard
                .send(super::wire::json(&json!({"watch": true})))
                .is_err()
            {}
        }
        panel.to_guard = Some(to_guard);
        hub.changed();
    }

    /// The guard's state for `thread`, kept to its known fields.
    pub(crate) fn set_state(&self, thread: ThreadId, launch: u64, state: &Value) {
        let mut hub = self.lock();
        let Some(panel) = hub.panels.get_mut(&thread).filter(|p| p.launch == launch) else {
            return;
        };
        panel.state = clean(state);
        hub.changed();
    }

    /// A frame from the guard for `thread`.
    pub(crate) fn set_frame(&self, thread: ThreadId, launch: u64, meta: &Value, jpeg: Vec<u8>) {
        let mut hub = self.lock();
        let Some(panel) = hub.panels.get_mut(&thread).filter(|p| p.launch == launch) else {
            return;
        };
        panel.frames += 1;
        let number = |name: &str| json!(meta.get(name).and_then(Value::as_f64).unwrap_or(0.0));
        panel.frame = Some(Frame {
            seq: panel.frames,
            meta: json!({"dw": number("dw"), "dh": number("dh"), "ps": number("ps"),
                "tab": text(meta.get("tab"))}),
            jpeg: Arc::from(jpeg),
        });
        for waiter in panel.frame_waiters.drain(..) {
            // A wait given up on has dropped its receiver.
            let _gone = waiter.send(());
        }
    }

    /// Launch `launch`'s panel for `thread` has ended: gone from the snapshot, unless a newer
    /// launch holds it; its frame count stays for the thread's next launch.
    pub(crate) fn ended(&self, thread: ThreadId, launch: u64) {
        let mut hub = self.lock();
        if hub.panels.get(&thread).is_some_and(|p| p.launch == launch) {
            // The count stays, so the thread's next launch numbers on from it.
            if let Some(panel) = hub.panels.get_mut(&thread) {
                *panel = Panel {
                    launch: panel.launch,
                    frames: panel.frames,
                    ..Panel::default()
                };
                panel.state = json!({"running": false});
            }
            hub.changed();
        }
    }

    /// Launch `launch`'s guard has gone from `thread` (it may connect again).
    pub(crate) fn disconnected(&self, thread: ThreadId, launch: u64) {
        let mut hub = self.lock();
        if let Some(panel) = hub.panels.get_mut(&thread).filter(|p| p.launch == launch) {
            panel.to_guard = None;
            panel.state = json!({"running": false});
            panel.frame = None;
            hub.changed();
        }
    }
}

/// The guard's state with only the fields the window reads, each of its type and cut short.
fn clean(state: &Value) -> Value {
    let flag = |name: &str| json!(state.get(name).and_then(Value::as_bool).unwrap_or(false));
    let holder = match state.get("holder").and_then(Value::as_str) {
        Some("lawyer") => "lawyer",
        _ => "agent",
    };
    let tabs: Vec<Value> = state
        .get("tabs")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .take(MAX_TABS)
        .map(|tab| {
            json!({"id": text(tab.get("id")), "title": text(tab.get("title")),
                "url": text(tab.get("url"))})
        })
        .collect();
    let dialog = state.get("dialog").filter(|d| d.is_object()).map(|dialog| {
        let kind = dialog
            .get("kind")
            .and_then(Value::as_str)
            .filter(|kind| matches!(*kind, "alert" | "confirm" | "prompt" | "beforeunload"))
            .unwrap_or("alert");
        json!({"kind": kind, "message": text(dialog.get("message")),
            "default": text(dialog.get("default"))})
    });
    let mut out = Map::new();
    out.insert("running".to_owned(), flag("running"));
    out.insert("holder".to_owned(), json!(holder));
    out.insert("needs".to_owned(), flag("needs"));
    out.insert(
        "asked".to_owned(),
        state
            .get("asked")
            .and_then(Value::as_str)
            .map_or(Value::Null, |_| text(state.get("asked"))),
    );
    out.insert("tabs".to_owned(), json!(tabs));
    out.insert("watched".to_owned(), text(state.get("watched")));
    out.insert("dialog".to_owned(), dialog.unwrap_or(Value::Null));
    Value::Object(out)
}

/// A string field cut to [`MAX_TEXT`] characters; any other value is `""`.
fn text(value: Option<&Value>) -> Value {
    json!(
        value
            .and_then(Value::as_str)
            .map(|text| text.chars().take(MAX_TEXT).collect::<String>())
            .unwrap_or_default()
    )
}

#[cfg(test)]
#[path = "hub_tests.rs"]
mod tests;
