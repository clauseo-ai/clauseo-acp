//! The guard's own view of the browser's pages, over its own CDP sessions (decision record
//! 0065): the tabs, the one the panel watches, its screencast, and a dialog a page raised.
//!
//! [`Pages::attach`] opens a session on the browser target before agent-browser connects, so
//! the root session's `Target.attachedToTarget` for it reaches no client, and makes it the
//! guard's (`devtools/routes.rs`). On it, `Target.setDiscoverTargets` (pages only) tells every
//! page, those open already included, and the guard attaches to each with
//! `Target.attachToTarget` (flat). Those page sessions are the guard's too: on each it enables
//! `Page` (for dialogs and the screencast) and focus emulation (a headless page has no focused
//! window, and a page that checks `document.hasFocus()` would see none). It never sends
//! `Runtime.enable`, `Target.setAutoAttach`, `Target.createTarget` or `Target.activateTarget`:
//! the panel opens no tab and brings none forward.
//!
//! The watched tab is the first page, then a pop-up its page opens, then, when it closes, the
//! page that opened it or the last one left; the lawyer can pick another. Only it is cast, and
//! only while a window watches (`Page.startScreencast`, JPEG); each frame is acknowledged once it
//! has gone to the host, so a slow window slows the cast instead of queueing frames.
//!
//! While the lawyer holds the browser, the window may ask for the watched tab to be laid out at
//! the size of the panel that shows it ([`viewport`], `Emulation.setDeviceMetricsOverride`), so
//! the page fills the panel instead of a 1280 by 720 picture scaled into it. The size follows the
//! watched tab. A clear from any session ends every session's override of the page (agent-browser
//! sets its own viewport), so the guard reads the page's size before it first sets one, and
//! [`Pages::unsize`] at the hand back clears its own and lays the page out at that size again:
//! the agent finds the page as it left it.

use std::time::Duration;

use serde_json::{Value, json};

use super::super::devtools::Commander;
use super::input;

/// How long the browser has to answer the attach to its own target.
const ATTACH_WAIT: Duration = Duration::from_secs(5);
/// How long a history or target read may take.
const HISTORY_WAIT: Duration = Duration::from_secs(3);
/// The smallest and largest page size, in CSS pixels, the window may ask for.
const MIN_SIDE: u64 = 240;
const MAX_SIDE: u64 = 2560;
/// The most characters of a tab's title, an address, or a dialog's message the panel gets.
const MAX_TITLE: usize = 300;
const MAX_URL: usize = 2048;
const MAX_MESSAGE: usize = 2000;

/// One page.
#[derive(Debug)]
struct Tab {
    id: String,
    title: String,
    url: String,
    opener: Option<String>,
    /// The guard's session on it, once attached.
    session: Option<String>,
}

/// A dialog a page raised, until it closes.
#[derive(Debug)]
struct Dialog {
    target: String,
    session: String,
    kind: String,
    message: String,
    default: String,
}

/// A frame to send to the host, then acknowledge.
#[derive(Debug)]
pub(crate) struct Frame {
    pub(crate) meta: Value,
    pub(crate) jpeg: Vec<u8>,
    session: String,
    ack: i64,
}

/// The pages of one running browser.
pub(crate) struct Pages {
    commander: Commander,
    browser: String,
    tabs: Vec<Tab>,
    watched: Option<String>,
    /// The session being cast.
    cast: Option<String>,
    watching: bool,
    dialog: Option<Dialog>,
    /// The size the window asked for, in CSS pixels, while the lawyer holds the browser.
    size: Option<(u64, u64)>,
    /// The session the size is set on, and the page's own size there before it was.
    sized: Option<(String, Option<(u64, u64)>)>,
}

impl Pages {
    /// Opens the guard's browser-target session, before agent-browser connects.
    pub(crate) fn attach(commander: Commander) -> Result<Pages, String> {
        let attached =
            commander.call("Target.attachToBrowserTarget", json!({}), None, ATTACH_WAIT)?;
        let browser = attached
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or("the browser gave its own target no session")?
            .to_owned();
        commander.own_session(&browser);
        Ok(Pages {
            commander,
            browser,
            tabs: Vec::new(),
            watched: None,
            cast: None,
            watching: false,
            dialog: None,
            size: None,
            sized: None,
        })
    }

    /// Starts discovering the pages, those open already included: on the panel's worker, once
    /// it holds these pages, so no page's event comes before them.
    pub(crate) fn discover(&self) {
        let filter = json!({"discover": true, "filter": [{"type": "page"}]});
        self.commander
            .send("Target.setDiscoverTargets", filter, Some(&self.browser));
    }

    /// Pages on a browser session the test names, with nothing behind the commander.
    #[cfg(test)]
    pub(crate) fn for_tests(browser: &str) -> Pages {
        Pages {
            commander: Commander::detached(),
            browser: browser.to_owned(),
            tabs: Vec::new(),
            watched: None,
            cast: None,
            watching: false,
            dialog: None,
            size: None,
            sized: None,
        }
    }

    /// One message on the guard's sessions; a frame of the watched tab to send on.
    pub(crate) fn on_message(&mut self, message: &Value) -> Option<Frame> {
        let session = message.get("sessionId").and_then(Value::as_str)?;
        let method = message.get("method").and_then(Value::as_str)?;
        let params = message.get("params").unwrap_or(&Value::Null);
        if session == self.browser {
            self.on_browser_event(method, params);
            return None;
        }
        match method {
            "Page.screencastFrame" => return self.frame(session, params),
            // Chrome tells a title change late or not at all: read it again once the page has
            // loaded, on this worker (never the relay's reader thread).
            "Page.loadEventFired" | "Page.domContentEventFired" => {
                if let Some(id) = self.tab_of(session).map(|tab| tab.id.clone()) {
                    self.refresh(&id);
                }
            }
            "Page.javascriptDialogOpening" => {
                let target = self.tab_of(session)?.id.clone();
                let field = |name: &str, max: usize| {
                    cut(params.get(name).and_then(Value::as_str).unwrap_or(""), max)
                };
                self.dialog = Some(Dialog {
                    target,
                    session: session.to_owned(),
                    kind: field("type", 20),
                    message: field("message", MAX_MESSAGE),
                    default: field("defaultPrompt", MAX_MESSAGE),
                });
            }
            "Page.javascriptDialogClosed"
                if self.dialog.as_ref().is_some_and(|d| d.session == session) =>
            {
                self.dialog = None;
            }
            _ => {}
        }
        None
    }

    fn on_browser_event(&mut self, method: &str, params: &Value) {
        let info = params.get("targetInfo");
        let field = |name: &str| info.and_then(|info| info.get(name)).and_then(Value::as_str);
        match method {
            "Target.targetCreated" if field("type") == Some("page") => {
                let Some(id) = field("targetId") else { return };
                if self.tabs.iter().any(|tab| tab.id == id) {
                    return;
                }
                let opener = field("openerId").map(str::to_owned);
                self.tabs.push(Tab {
                    id: id.to_owned(),
                    title: cut(field("title").unwrap_or(""), MAX_TITLE),
                    url: cut(field("url").unwrap_or(""), MAX_URL),
                    opener: opener.clone(),
                    session: None,
                });
                let attach = json!({"targetId": id, "flatten": true});
                self.commander
                    .send("Target.attachToTarget", attach, Some(&self.browser));
                // A pop-up of the watched page takes the view, as it would in a window.
                if self.watched.is_none() || opener.is_some() && opener == self.watched {
                    self.watched = Some(id.to_owned());
                    self.recast();
                }
            }
            "Target.targetInfoChanged" => {
                let Some(id) = field("targetId") else { return };
                if let Some(tab) = self.tabs.iter_mut().find(|tab| tab.id == id) {
                    tab.title = cut(field("title").unwrap_or(""), MAX_TITLE);
                    tab.url = cut(field("url").unwrap_or(""), MAX_URL);
                }
            }
            "Target.targetDestroyed" => {
                let Some(id) = params.get("targetId").and_then(Value::as_str) else {
                    return;
                };
                let Some(at) = self.tabs.iter().position(|tab| tab.id == id) else {
                    return;
                };
                let gone = self.tabs.remove(at);
                if self.dialog.as_ref().is_some_and(|d| d.target == gone.id) {
                    self.dialog = None;
                }
                if self.watched.as_deref() == Some(id) {
                    let opener = gone.opener.filter(|o| self.tabs.iter().any(|t| &t.id == o));
                    self.watched = opener.or_else(|| self.tabs.last().map(|t| t.id.clone()));
                    if self.cast == gone.session {
                        self.cast = None;
                    }
                    self.recast();
                }
            }
            "Target.attachedToTarget" => {
                let Some(id) = field("targetId") else { return };
                let Some(child) = params.get("sessionId").and_then(Value::as_str) else {
                    return;
                };
                let Some(tab) = self.tabs.iter_mut().find(|tab| tab.id == id) else {
                    return;
                };
                tab.session = Some(child.to_owned());
                self.commander.send("Page.enable", json!({}), Some(child));
                let focus = json!({"enabled": true});
                self.commander
                    .send("Emulation.setFocusEmulationEnabled", focus, Some(child));
                self.recast();
            }
            "Target.detachedFromTarget" => {
                let Some(child) = params.get("sessionId").and_then(Value::as_str) else {
                    return;
                };
                for tab in &mut self.tabs {
                    if tab.session.as_deref() == Some(child) {
                        tab.session = None;
                    }
                }
                if self.cast.as_deref() == Some(child) {
                    self.cast = None;
                }
                if self
                    .sized
                    .as_ref()
                    .is_some_and(|(session, _)| session == child)
                {
                    self.sized = None;
                }
            }
            _ => {}
        }
    }

    /// A frame of the cast session, decoded, to send; any other session's is acknowledged.
    fn frame(&mut self, session: &str, params: &Value) -> Option<Frame> {
        let ack = params.get("sessionId").and_then(Value::as_i64)?;
        if self.cast.as_deref() != Some(session) {
            self.ack_frame(session, ack);
            return None;
        }
        let jpeg = base64_decode(params.get("data").and_then(Value::as_str)?)?;
        let meta = params.get("metadata").unwrap_or(&Value::Null);
        let number = |name: &str| meta.get(name).and_then(Value::as_f64).unwrap_or(0.0);
        Some(Frame {
            meta: json!({
                "tab": self.watched,
                "dw": number("deviceWidth"),
                "dh": number("deviceHeight"),
                "ps": number("pageScaleFactor"),
            }),
            jpeg,
            session: session.to_owned(),
            ack,
        })
    }

    /// Acknowledges a frame that went to the host (or did not), so the next comes.
    pub(crate) fn ack(&self, frame: &Frame) {
        self.ack_frame(&frame.session, frame.ack);
    }

    fn ack_frame(&self, session: &str, ack: i64) {
        self.commander.send(
            "Page.screencastFrameAck",
            json!({"sessionId": ack}),
            Some(session),
        );
    }

    /// Whether a window watches: the watched tab is cast only then.
    pub(crate) fn set_watching(&mut self, watching: bool) {
        self.watching = watching;
        self.recast();
    }

    /// The lawyer picked tab `id` (an open one) to watch.
    pub(crate) fn watch(&mut self, id: &str) {
        if self.tabs.iter().any(|tab| tab.id == id) {
            self.watched = Some(id.to_owned());
            self.recast();
        }
    }

    /// Starts the cast of the watched tab and stops any other, as watching asks; the size the
    /// window asked for moves to the watched tab with it.
    fn recast(&mut self) {
        self.apply_size();
        let wanted = if self.watching {
            self.watched_tab().and_then(|tab| tab.session.clone())
        } else {
            None
        };
        if wanted == self.cast {
            return;
        }
        if let Some(old) = self.cast.take() {
            self.commander
                .send("Page.stopScreencast", json!({}), Some(&old));
        }
        if let Some(new) = &wanted {
            let params = json!({"format": "jpeg", "quality": 70, "maxWidth": 1600,
                "maxHeight": 1600, "everyNthFrame": 1});
            self.commander
                .send("Page.startScreencast", params, Some(new));
        }
        self.cast = wanted;
    }

    /// Lays the watched tab out at `width` by `height` CSS pixels, from now until
    /// [`Pages::unsize`].
    pub(crate) fn resize(&mut self, width: u64, height: u64) {
        if self.size == Some((width, height)) {
            return;
        }
        self.size = Some((width, height));
        self.apply_size();
    }

    /// Clears the size the window asked for, the page laid out at its own size again before the
    /// hand back goes on: the agent's next look at the page sees what it left.
    pub(crate) fn unsize(&mut self) {
        self.size = None;
        if let Some((old, own)) = self.sized.take() {
            self.give_back(&old, own);
        }
    }

    /// Whether a size is set, and on which session (tests).
    #[cfg(test)]
    pub(crate) fn sized(&self) -> (Option<(u64, u64)>, Option<&str>) {
        (
            self.size,
            self.sized.as_ref().map(|(session, _)| session.as_str()),
        )
    }

    /// Puts the asked size on the watched tab's session and gives any other its own back.
    fn apply_size(&mut self) {
        let wanted = self
            .size
            .and_then(|_| self.watched_tab().and_then(|tab| tab.session.clone()));
        let current = self.sized.as_ref().map(|(session, _)| session.clone());
        // the same tab at a new size: set it, keeping the page's own size read before
        if let (Some(session), Some((width, height))) = (&wanted, self.size)
            && wanted == current
        {
            let params = json!({"width": width, "height": height, "deviceScaleFactor": 0,
                "mobile": false});
            self.commander
                .send("Emulation.setDeviceMetricsOverride", params, Some(session));
            return;
        }
        if let Some((old, own)) = self.sized.take()
            && Some(&old) != wanted.as_ref()
        {
            self.give_back(&old, own);
        }
        if let (Some(session), Some((width, height))) = (&wanted, self.size) {
            let own = self.own_size(session);
            let params = json!({"width": width, "height": height, "deviceScaleFactor": 0,
                "mobile": false});
            self.commander
                .send("Emulation.setDeviceMetricsOverride", params, Some(session));
            self.sized = Some((session.clone(), own));
        }
    }

    /// The size `session`'s page is laid out at now, in CSS pixels; none when it does not say.
    fn own_size(&self, session: &str) -> Option<(u64, u64)> {
        let metrics = self
            .commander
            .call(
                "Page.getLayoutMetrics",
                json!({}),
                Some(session),
                HISTORY_WAIT,
            )
            .ok()?;
        let viewport = metrics.get("cssLayoutViewport")?;
        let side = |name: &str| viewport.get(name).and_then(Value::as_u64);
        Some((side("clientWidth")?, side("clientHeight")?))
    }

    /// Ends the guard's size on `session` and, where the page's own size was read, lays it out
    /// at that size again; each waits for the browser's answer.
    fn give_back(&self, session: &str, own: Option<(u64, u64)>) {
        let _cleared = self.commander.call(
            "Emulation.clearDeviceMetricsOverride",
            json!({}),
            Some(session),
            HISTORY_WAIT,
        );
        if let Some((width, height)) = own {
            let params = json!({"width": width, "height": height, "deviceScaleFactor": 0,
                "mobile": false});
            let _restored = self.commander.call(
                "Emulation.setDeviceMetricsOverride",
                params,
                Some(session),
                HISTORY_WAIT,
            );
        }
    }

    fn watched_tab(&self) -> Option<&Tab> {
        let watched = self.watched.as_deref()?;
        self.tabs.iter().find(|tab| tab.id == watched)
    }

    fn tab_of(&self, session: &str) -> Option<&Tab> {
        self.tabs
            .iter()
            .find(|tab| tab.session.as_deref() == Some(session))
    }

    /// Sends one checked input event to the watched tab; false when it has no session yet.
    pub(crate) fn input(&self, command: &input::Command) -> bool {
        let Some(session) = self.watched_tab().and_then(|tab| tab.session.as_deref()) else {
            return false;
        };
        self.commander
            .send(command.method, command.params.clone(), Some(session))
    }

    /// Answers the open dialog: accepted (with `text` for a prompt) or dismissed.
    pub(crate) fn answer_dialog(&mut self, accept: bool, text: Option<&str>) {
        let Some(dialog) = self.dialog.take() else {
            return;
        };
        let mut params = json!({"accept": accept});
        if let (true, Some(text)) = (accept, text) {
            params["promptText"] = json!(cut(text, input::MAX_TEXT));
        }
        self.commander
            .send("Page.handleJavaScriptDialog", params, Some(&dialog.session));
    }

    /// Back, Forward or Reload on the watched tab.
    pub(crate) fn navigate(&self, what: &str) {
        let Some(session) = self.watched_tab().and_then(|tab| tab.session.clone()) else {
            return;
        };
        if what == "reload" {
            self.commander
                .send("Page.reload", json!({}), Some(&session));
            return;
        }
        let step: i64 = match what {
            "back" => -1,
            "forward" => 1,
            _ => return,
        };
        let Ok(history) = self.commander.call(
            "Page.getNavigationHistory",
            json!({}),
            Some(&session),
            HISTORY_WAIT,
        ) else {
            return;
        };
        let at = history
            .get("currentIndex")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let entry = history
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| entries.get(usize::try_from(at + step).ok()?))
            .and_then(|entry| entry.get("id"))
            .and_then(Value::as_i64);
        if let Some(entry) = entry {
            self.commander.send(
                "Page.navigateToHistoryEntry",
                json!({"entryId": entry}),
                Some(&session),
            );
        }
    }

    /// Whether a dialog the agent cannot answer (a confirm or a prompt) is open.
    pub(crate) fn needs_lawyer(&self) -> bool {
        self.dialog
            .as_ref()
            .is_some_and(|dialog| matches!(dialog.kind.as_str(), "confirm" | "prompt"))
    }

    /// The panel's part of the state the host gets.
    pub(crate) fn state(&self) -> Value {
        let tabs: Vec<Value> = self
            .tabs
            .iter()
            .map(|tab| json!({"id": tab.id, "title": tab.title, "url": tab.url}))
            .collect();
        let dialog = self.dialog.as_ref().map(|dialog| {
            json!({"kind": dialog.kind, "message": dialog.message, "default": dialog.default})
        });
        json!({"running": true, "tabs": tabs, "watched": self.watched, "dialog": dialog})
    }

    /// Reads tab `id`'s title and address again (`Target.getTargetInfo`).
    fn refresh(&mut self, id: &str) {
        let Ok(info) = self.commander.call(
            "Target.getTargetInfo",
            json!({"targetId": id}),
            Some(&self.browser),
            HISTORY_WAIT,
        ) else {
            return;
        };
        let info = info.get("targetInfo").unwrap_or(&Value::Null);
        let field = |name: &str| info.get(name).and_then(Value::as_str);
        if let Some(tab) = self.tabs.iter_mut().find(|tab| tab.id == id) {
            if let Some(title) = field("title") {
                tab.title = cut(title, MAX_TITLE);
            }
            if let Some(url) = field("url") {
                tab.url = cut(url, MAX_URL);
            }
        }
    }

    /// The watched page's title and address, read again now, for the agent at the hand back.
    pub(crate) fn fresh_page_line(&mut self) -> String {
        if let Some(id) = self.watched.clone() {
            self.refresh(&id);
        }
        self.page_line()
    }

    /// The watched page's title and address, for the agent at the hand back.
    pub(crate) fn page_line(&self) -> String {
        self.watched_tab()
            .map(|tab| format!("{} ({})", tab.title, tab.url))
            .unwrap_or_default()
    }
}

/// The page size a window's `size` ask names, `{"w": .., "h": ..}` in CSS pixels, held to
/// [`MIN_SIDE`] and [`MAX_SIDE`]; none for anything else.
pub(crate) fn viewport(size: &Value) -> Option<(u64, u64)> {
    let side = |name: &str| {
        size.get(name)
            .and_then(Value::as_u64)
            .map(|n| n.clamp(MIN_SIDE, MAX_SIDE))
    };
    Some((side("w")?, side("h")?))
}

/// `text`, cut to `max` characters.
fn cut(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

/// Standard base64 (with padding) to bytes; none on any other character.
fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let value = |c: u8| -> Option<u32> {
        Some(u32::from(match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        }))
    };
    let bytes = text.trim_end_matches('=').as_bytes();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut n = 0_u32;
        for (i, c) in chunk.iter().enumerate() {
            n |= value(*c)? << (18 - 6 * i);
        }
        let [_, a, b, c] = n.to_be_bytes();
        out.push(a);
        if chunk.len() > 2 {
            out.push(b);
        }
        if chunk.len() > 3 {
            out.push(c);
        }
        if chunk.len() == 1 {
            return None;
        }
    }
    Some(out)
}

#[cfg(test)]
#[path = "page_tests.rs"]
mod tests;
