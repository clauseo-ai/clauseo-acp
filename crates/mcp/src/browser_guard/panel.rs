//! The browser panel, the guard's side (decision record 0065): the lawyer watches the hidden
//! browser in Clauseo's window and can take it over there.
//!
//! - The host gives the guard its panel relay's address and token (`CLAUSEO_PANEL`,
//!   `CLAUSEO_PANEL_TOKEN_FILE`, `env.rs`); without them there is no panel and nothing below
//!   runs, but [`ASK_TOOL`] still answers (that the panel is not there).
//! - At each browser start, before agent-browser connects, [`Panel::attach`] gives the guard
//!   sessions of its own on the browser (`page.rs`) and connects to the host (`link.rs`). One
//!   worker thread then owns the pages and the connection: the browser's messages on the
//!   guard's sessions, the host's asks, and the frames of the watched tab go through it, in
//!   order. It sends the host the state (the tabs, the watched one, a dialog, who holds the
//!   browser) whenever it changes.
//! - Who holds the browser (`control.rs`): the agent, or the lawyer. The lawyer's input
//!   (`input.rs`) reaches the page only while the lawyer holds it, and what they type is kept
//!   from the agent (`typed.rs`). The agent's [`ASK_TOOL`] hands it to the lawyer and waits up
//!   to [`ASK_WAIT`] for the hand back ([`Panel::ask`]); while the lawyer holds it, the agent's
//!   other browser tools but [`READ_WHILE_LAWYER`] are refused (`relay/pumps.rs`), and the idle
//!   stop waits.
//!
//! Nothing here is written to disk or logged: the frames, the input and the typed text live in
//! memory, and the guard's notes name steps only.

mod control;
mod input;
mod link;
mod page;
mod typed;
pub(crate) mod wire;

use std::net::SocketAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::devtools::{Devtools, SessionSink};
use super::{note, now};
pub(crate) use control::{Control, Holder, Waited};
pub(crate) use link::Config;
use link::Link;
use page::Pages;
use typed::Typed;

/// The guard's own tool: hand the browser to the lawyer and wait.
pub(crate) const ASK_TOOL: &str = "agent_browser_ask_lawyer";
/// The tools the agent may still call while the lawyer holds the browser: they read no page.
pub(crate) const READ_WHILE_LAWYER: &[&str] = &[
    "agent_browser_get_url",
    "agent_browser_get_title",
    "agent_browser_tab_list",
    "agent_browser_tools_profiles",
];
/// agent-browser's tools that read the page's console and errors: a call turns Runtime on
/// (`devtools/routes.rs`). Neither is on the filter's list today, so Runtime stays off.
pub(crate) const RUNTIME_TOOLS: &[&str] = &["agent_browser_console", "agent_browser_errors"];
/// The longest one [`ASK_TOOL`] call waits; the agent calls again to wait on.
pub(crate) const ASK_WAIT: Duration = Duration::from_secs(50);
/// The most characters of the agent's reason.
pub(crate) const MAX_REASON: usize = 500;
/// The shortest time between two tries to reach the host.
const RETRY_EVERY: Duration = Duration::from_secs(2);

/// [`ASK_TOOL`]'s definition, added to agent-browser's `tools/list` (`filter/schema.rs`).
pub(crate) fn ask_tool() -> Value {
    json!({
        "name": ASK_TOOL,
        "title": "Ask the lawyer to act in the browser",
        "description": "Show the browser to the lawyer in Clauseo and wait while they act in \
            it themselves: sign in, enter a one-time code, solve a captcha, pay, or answer a \
            question the page asks. Use it whenever a page needs the lawyer's credentials, \
            payment details or a check only a person can pass; never ask for those in the \
            chat. Say in `reason` what the lawyer should do, as one short instruction that \
            starts with a verb, such as \"Sign in to the court's e-filing portal\". Clauseo \
            shows it as the heading of its request and already tells the lawyer that what \
            they type stays hidden and how to hand the browser back, so leave that out. It \
            returns when the lawyer hands the browser back, or after about 50 seconds while \
            they are still at it: then call it again with the same reason.",
        "inputSchema": {
            "type": "object",
            "properties": {"reason": {"type": "string", "maxLength": MAX_REASON,
                "description": "What the lawyer should do in the browser."}},
            "required": ["reason"],
            "additionalProperties": false,
        },
        "annotations": {"readOnlyHint": false, "destructiveHint": false,
            "openWorldHint": true},
    })
}

/// What the agent's [`ASK_TOOL`] call is told.
pub(crate) const NO_PANEL: &str = "The browser panel isn't available in this session, so the \
    lawyer can't act in the browser. Say in your answer what the page needs; never ask the \
    lawyer to type a password, a code or card details in the chat.";
pub(crate) const STILL: &str = "The lawyer is still working in the browser. Call \
    agent_browser_ask_lawyer again with the same reason to keep waiting, and use no other \
    browser tool until they hand it back.";
pub(crate) const STOPPED: &str = "The browser closed while the lawyer had it. Open the page \
    again if you still need it.";
pub(crate) const NOT_RUNNING: &str = "The browser isn't open. Open the page first, then ask \
    the lawyer.";
/// What any other browser tool gets while the lawyer holds the browser.
pub(crate) const LAWYER_HOLDS: &str = "The lawyer is using the browser now. Call \
    agent_browser_ask_lawyer to wait until they hand it back.";

/// What the agent is told at the hand back.
pub(crate) fn handed_back(page: &str) -> String {
    format!(
        "The lawyer handed the browser back. The page now: {page}. Take a fresh snapshot \
         before you act: earlier element references may be stale. What the lawyer typed is \
         hidden from you."
    )
}

/// One piece of work for the panel's worker.
pub(crate) enum Job {
    /// A browser started; its pages, to discover.
    Started(Box<Pages>),
    /// The browser stopped.
    Stopped,
    /// A message on the guard's sessions.
    Cdp(Value),
    /// A message from the host, on the connection of that number.
    Host(u64, Value),
    /// The host's connection of that number ended.
    HostGone(u64),
    /// Who holds the browser changed outside the worker (the agent asked).
    Changed,
}

/// The panel for one guard.
pub(crate) struct Panel {
    config: Option<Config>,
    control: Arc<Control>,
    jobs: Option<Mutex<Sender<Job>>>,
    /// The field the lawyer is typing in, which a reply relayed meanwhile is cleaned of.
    typing: typed::Live,
    /// Whether a browser runs now (attached).
    running: AtomicBool,
}

/// Hands the browser's messages on the guard's sessions to the worker.
struct Sink(Mutex<Sender<Job>>);

impl SessionSink for Sink {
    fn on_message(&self, message: &Value) {
        let sender = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        drop(sender.send(Job::Cdp(message.clone())));
    }
}

impl Panel {
    /// The panel, its worker started when the host gave a relay.
    pub(crate) fn new(config: Option<Config>) -> Panel {
        let control = Arc::new(Control::default());
        let typed = Typed::default();
        let typing = typed.live();
        let jobs = config.clone().map(|config| {
            let (sender, inbox) = mpsc::channel();
            let worker = Worker {
                config,
                control: Arc::clone(&control),
                jobs: sender.clone(),
                pages: None,
                link: None,
                tried: None,
                watching: false,
                typed,
                sent: None,
                links: 0,
                resume: None,
            };
            // Never joined: it waits on its inbox for the guard's whole life.
            drop(thread::spawn(move || worker.run(&inbox)));
            Mutex::new(sender)
        });
        Panel {
            config,
            control,
            jobs,
            typing,
            running: AtomicBool::new(false),
        }
    }

    /// A panel with no host: the tool says so, and nothing else runs.
    #[cfg(test)]
    pub(crate) fn off() -> Panel {
        Panel::new(None)
    }

    fn send(&self, job: Job) {
        if let Some(jobs) = &self.jobs {
            let jobs = jobs.lock().unwrap_or_else(PoisonError::into_inner);
            drop(jobs.send(job));
        }
    }

    /// The browser behind `devtools` started: the guard's own sessions on it, before
    /// agent-browser connects. A failure leaves the panel without this browser, never the agent.
    pub(crate) fn attach(&self, devtools: &Devtools) {
        let Some(jobs) = &self.jobs else { return };
        let sender = jobs.lock().unwrap_or_else(PoisonError::into_inner).clone();
        devtools.set_session_sink(Arc::new(Sink(Mutex::new(sender))));
        match Pages::attach(devtools.commander()) {
            Ok(pages) => {
                self.running.store(true, Ordering::SeqCst);
                self.send(Job::Started(Box::new(pages)));
            }
            Err(error) => note(&format!("the browser panel could not attach: {error}")),
        }
    }

    /// The browser stopped: the lawyer's hold ends with it.
    pub(crate) fn stopped(&self) {
        self.running.store(false, Ordering::SeqCst);
        if self.control.stopped() || self.jobs.is_some() {
            self.send(Job::Stopped);
        }
    }

    /// `line` without what the lawyer is typing right now (once it ends, the redactor takes it
    /// out of every line itself); none when nothing in it matched.
    pub(crate) fn hide_typing(&self, line: &[u8]) -> Option<Vec<u8>> {
        self.typing.hide(line)
    }

    /// Whether the lawyer holds the browser.
    pub(crate) fn lawyer_holds(&self) -> bool {
        self.control.lawyer_holds()
    }

    /// [`ASK_TOOL`]: hands the browser to the lawyer for `reason` and waits up to [`ASK_WAIT`];
    /// the text the agent gets. Blocks: called on a thread of its own.
    pub(crate) fn ask(&self, reason: &str) -> String {
        // A connection down for a moment comes back by itself (`reach_host`), with the state.
        if self.config.is_none() {
            return NO_PANEL.to_owned();
        }
        if !self.running.load(Ordering::SeqCst) {
            return NOT_RUNNING.to_owned();
        }
        let epoch = self.control.ask(reason);
        self.send(Job::Changed);
        match self.control.wait(epoch, ASK_WAIT) {
            Waited::HandedBack(page) => handed_back(&page),
            Waited::Stopped => STOPPED.to_owned(),
            Waited::Still => STILL.to_owned(),
        }
    }
}

/// The worker's state: everything but the holder is its own.
struct Worker {
    config: Config,
    control: Arc<Control>,
    jobs: Sender<Job>,
    pages: Option<Pages>,
    link: Option<Link>,
    /// When the host was last tried.
    tried: Option<Instant>,
    /// Whether a window watches.
    watching: bool,
    typed: Typed,
    /// The state last sent.
    sent: Option<Value>,
    /// How many connections were tried: the current one's number.
    links: u64,
    /// The host's resume secret from the last connection, for the next.
    resume: Option<String>,
}

impl Worker {
    fn run(mut self, inbox: &Receiver<Job>) {
        while let Ok(job) = inbox.recv() {
            self.job(job);
            self.reach_host();
            self.send_state();
        }
    }

    fn job(&mut self, job: Job) {
        match job {
            Job::Started(mut pages) => {
                pages.discover();
                pages.set_watching(self.watching);
                self.pages = Some(*pages);
            }
            Job::Stopped => {
                self.typed.end();
                self.pages = None;
                self.control.stopped();
            }
            Job::Cdp(message) => {
                let Some(pages) = &mut self.pages else { return };
                if let Some(frame) = pages.on_message(&message) {
                    if let Some(link) = &self.link
                        && !link.send_frame(&frame.meta, &frame.jpeg)
                    {
                        self.host_gone();
                    }
                    if let Some(pages) = &self.pages {
                        pages.ack(&frame);
                    }
                }
            }
            // A message or an end of an earlier connection is no longer the host's.
            Job::Host(number, message) if number == self.links => self.host_asks(&message),
            Job::HostGone(number) if number == self.links => self.host_gone(),
            Job::Host(..) | Job::HostGone(_) | Job::Changed => {}
        }
    }

    fn host_gone(&mut self) {
        self.link = None;
        self.watching = false;
        if let Some(pages) = &mut self.pages {
            pages.set_watching(false);
        }
    }

    /// One of the host's asks (the module header of `wire.rs` in the host lists them).
    fn host_asks(&mut self, message: &Value) {
        let lawyer = self.control.lawyer_holds();
        if let Some(watch) = message.get("watch").and_then(Value::as_bool) {
            self.watching = watch;
            if let Some(pages) = &mut self.pages {
                pages.set_watching(watch);
            }
        }
        if message.get("take").is_some() && self.pages.is_some() {
            self.control.take();
        }
        if message.get("give").is_some() {
            self.typed.end();
            if let Some(pages) = &mut self.pages {
                pages.unsize();
            }
            let page = self
                .pages
                .as_mut()
                .map(Pages::fresh_page_line)
                .unwrap_or_default();
            self.control.give(page);
        }
        let Some(pages) = &mut self.pages else { return };
        if let Some(tab) = message.get("tab").and_then(Value::as_str) {
            self.typed.end();
            pages.watch(tab);
        }
        if let Some(dialog) = message.get("dialog") {
            let accept = dialog
                .get("accept")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let text = dialog.get("text").and_then(Value::as_str);
            if let Some(text) = text {
                self.typed.give(text);
            }
            pages.answer_dialog(accept, text);
        }
        if !lawyer {
            return;
        }
        if let Some(what) = message.get("nav").and_then(Value::as_str) {
            self.typed.end();
            pages.navigate(what);
        }
        if let Some((width, height)) = message.get("size").and_then(page::viewport) {
            pages.resize(width, height);
        }
        for event in message
            .get("input")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let Some(command) = input::command(event) else {
                continue;
            };
            match &command.typing {
                input::Typing::Text(text) => self.typed.push(text),
                input::Typing::Backspace => self.typed.backspace(),
                input::Typing::Break => self.typed.end(),
                input::Typing::Nothing => {}
            }
            pages.input(&command);
        }
    }

    /// Connects to the host while a browser runs and none is connected, at most every
    /// [`RETRY_EVERY`].
    fn reach_host(&mut self) {
        if self.link.is_some() || self.pages.is_none() {
            return;
        }
        if self.tried.is_some_and(|at| now() < at + RETRY_EVERY) {
            return;
        }
        self.tried = Some(now());
        self.links += 1;
        let connected = Link::connect(
            &self.config,
            self.resume.as_deref(),
            self.jobs.clone(),
            self.links,
        );
        match connected {
            Ok((link, resume)) => {
                self.link = Some(link);
                self.resume = Some(resume);
                self.sent = None;
            }
            Err(_) => note("the browser panel could not reach Clauseo"),
        }
    }

    /// Sends the state when it changed.
    fn send_state(&mut self) {
        let Some(link) = &self.link else { return };
        let (holder, asked) = self.control.now();
        let mut state = self
            .pages
            .as_ref()
            .map_or_else(|| json!({"running": false}), Pages::state);
        state["holder"] = json!(match holder {
            Holder::Agent => "agent",
            Holder::Lawyer => "lawyer",
        });
        state["asked"] = json!(asked);
        state["needs"] =
            json!(asked.is_some() || self.pages.as_ref().is_some_and(Pages::needs_lawyer));
        if self.sent.as_ref() == Some(&state) {
            return;
        }
        if link.send_json(&json!({"state": state})) {
            self.sent = Some(state);
        } else {
            self.host_gone();
        }
    }
}

/// The panel's relay from the guard's environment, or none (`env.rs` reads it).
pub(crate) fn config(addr: &str, token: &str) -> Option<Config> {
    let addr: SocketAddr = addr.parse().ok()?;
    let token_ok = token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit());
    (addr.ip().is_loopback() && token_ok).then(|| Config {
        addr,
        token: token.to_owned(),
    })
}

#[cfg(test)]
#[path = "panel/panel_tests.rs"]
mod tests;
