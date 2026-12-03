//! The browser panel (decision record 0065) with the real guard, agent-browser and Chrome: the
//! test stands in for the host's panel relay (its hello, the guard's state and frames, the
//! window's asks) and drives local fixture pages (`pages/`, served by the test's proxy as
//! `http://page.test/panel/...`): a sign-in form with a one-time code, a text-image captcha, a
//! checkout with a confirm, a pop-up window, a link to a new tab, a download and an alert.
//!
//! The lawyer's part goes only through the panel's input (mouse and key events in the page's
//! pixels); the agent's only through its tools. Each wait is for a state, a frame or a reply,
//! with a deadline, but the download's, which looks for the file every 50 ms.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::{binaries, call, command, handshake, matter_downloads, request};
use crate::page_proxy::{PageProxy, RECEIPT_TEXT};
use crate::support::{Guard, Scratch};
use crate::write;

/// How long any one wait may take.
const WAIT: Duration = Duration::from_secs(45);
/// The token the stand-in host hands the guard.
const TOKEN: &str = "5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1e5ab1";
/// The resume secret the stand-in hands the guard at each hello.
const RESUME: &str = "0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e0e5e";
/// What the agent asks the lawyer.
const SIGN_IN: &str = "Please sign in with your one-time code.";

/// One message from the guard: a state, or a frame's metadata and JPEG.
enum FromGuard {
    State(Value),
    Frame(Value, Vec<u8>),
}

/// The stand-in for the host's panel relay.
struct Host {
    to_guard: Arc<Mutex<Option<TcpStream>>>,
    inbox: Receiver<FromGuard>,
    state: Value,
}

impl Host {
    /// Listens, writes the token file, and gives the guard's two variables.
    fn start(scratch: &Scratch) -> (Host, Vec<(String, String)>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let token_file = scratch.path().join("panel-token");
        write::write(&token_file, format!("{TOKEN}\n")).unwrap();
        let to_guard = Arc::new(Mutex::new(None));
        let (tell, inbox) = mpsc::channel();
        {
            let to_guard = Arc::clone(&to_guard);
            // Ends with the test process.
            drop(thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    let mut stream = stream;
                    let Some((1, hello, _)) = read_message(&mut stream) else {
                        continue;
                    };
                    assert_eq!(hello["hello"], 1);
                    assert_eq!(hello["token"], TOKEN);
                    write_json(&mut stream, &json!({"ok": 1, "resume": RESUME}));
                    *to_guard.lock().unwrap() = Some(stream.try_clone().unwrap());
                    while let Some((kind, value, jpeg)) = read_message(&mut stream) {
                        let message = if kind == 1 {
                            FromGuard::State(value["state"].clone())
                        } else {
                            FromGuard::Frame(value, jpeg)
                        };
                        if tell.send(message).is_err() {
                            return;
                        }
                    }
                }
            }));
        }
        let env = vec![
            ("CLAUSEO_PANEL".to_owned(), format!("127.0.0.1:{port}")),
            (
                "CLAUSEO_PANEL_TOKEN_FILE".to_owned(),
                token_file.to_str().unwrap().to_owned(),
            ),
        ];
        let host = Host {
            to_guard,
            inbox,
            state: Value::Null,
        };
        (host, env)
    }

    /// Sends one of the window's asks.
    fn ask(&self, ask: &Value) {
        let mut guard = self.to_guard.lock().unwrap();
        write_json(guard.as_mut().expect("the guard has not connected"), ask);
    }

    /// The lawyer's input events.
    fn input(&self, events: &[Value]) {
        self.ask(&json!({"input": events}));
    }

    /// Waits for a state `fits`; its `what` names it in a failure.
    fn state_where(&mut self, what: &str, fits: impl Fn(&Value) -> bool) -> Value {
        let deadline = Instant::now() + WAIT;
        loop {
            if fits(&self.state) {
                return self.state.clone();
            }
            let left = deadline.saturating_duration_since(Instant::now());
            match self.inbox.recv_timeout(left) {
                Ok(FromGuard::State(state)) => self.state = state,
                Ok(FromGuard::Frame(..)) => {}
                Err(timeout) => panic!(
                    "no state where {what} ({timeout}); the last: {}",
                    self.state
                ),
            }
        }
    }

    /// Waits for a frame.
    fn frame(&mut self) -> (Value, Vec<u8>) {
        let deadline = Instant::now() + WAIT;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            match self.inbox.recv_timeout(left) {
                Ok(FromGuard::State(state)) => self.state = state,
                Ok(FromGuard::Frame(meta, jpeg)) => return (meta, jpeg),
                Err(timeout) => panic!("no frame ({timeout}); the last state: {}", self.state),
            }
        }
    }
}

/// One message of the panel's wire (`browser_guard/panel/wire.rs`): kind, JSON, JPEG.
fn read_message(stream: &mut TcpStream) -> Option<(u8, Value, Vec<u8>)> {
    let mut head = [0_u8; 5];
    stream.read_exact(&mut head).ok()?;
    let [kind, a, b, c, d] = head;
    let mut body = vec![0_u8; u32::from_be_bytes([a, b, c, d]) as usize];
    stream.read_exact(&mut body).ok()?;
    if kind == 1 {
        return Some((1, serde_json::from_slice(&body).ok()?, Vec::new()));
    }
    let meta_len = u32::from_be_bytes(body[..4].try_into().ok()?) as usize;
    let meta = serde_json::from_slice(&body[4..4 + meta_len]).ok()?;
    Some((kind, meta, body[4 + meta_len..].to_vec()))
}

fn write_json(stream: &mut TcpStream, value: &Value) {
    let body = value.to_string().into_bytes();
    let mut message = vec![1_u8];
    message.extend_from_slice(&u32::try_from(body.len()).unwrap().to_be_bytes());
    message.extend_from_slice(&body);
    stream.write_all(&message).unwrap();
}

/// A left click at the page's `(x, y)`.
fn click(x: f64, y: f64) -> Vec<Value> {
    ["down", "up"]
        .map(|kind| {
            json!({"t": "mouse", "type": kind, "x": x, "y": y, "button": "left", "clicks": 1,
                "buttons": i32::from(kind == "down")})
        })
        .to_vec()
}

/// `text` typed key by key, each key with its text, as the panel sends a keyboard's typing.
fn keys(text: &str) -> Vec<Value> {
    text.chars()
        .flat_map(|c| {
            let code = u32::from(c.to_ascii_uppercase()).min(255);
            let key = c.to_string();
            [
                json!({"t": "key", "type": "down", "key": key, "code": "KeyA", "keyCode": code,
                    "text": key}),
                json!({"t": "key", "type": "up", "key": key, "code": "KeyA", "keyCode": code}),
            ]
        })
        .collect()
}

/// Sends `tool` as request `id` and does not wait for its reply.
fn start_call(guard: &mut Guard, id: u64, tool: &str, arguments: &Value) {
    guard.send(&json!({"jsonrpc": "2.0", "id": id, "method": "tools/call",
        "params": {"name": tool, "arguments": arguments}}));
}

/// The reply to request `id`, skipping the others.
fn reply_to(guard: &mut Guard, id: u64) -> Value {
    loop {
        let reply = guard.read();
        if reply["id"] == json!(id) {
            return reply;
        }
    }
}

fn watched_url(state: &Value) -> String {
    let watched = &state["watched"];
    state["tabs"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|tab| &tab["id"] == watched)
        .and_then(|tab| tab["url"].as_str())
        .unwrap_or_default()
        .to_owned()
}

/// The page's text as the agent reads it.
fn page_text(guard: &mut Guard, id: u64) -> String {
    call(
        guard,
        id,
        "agent_browser_get_text",
        &json!({"selector": "body"}),
    )
    .to_string()
}

/// The whole flow: the agent opens a sign-in page and asks for the lawyer; the lawyer signs in
/// with a password and a one-time code through the panel while the agent's other calls are
/// refused; the agent carries on at the hand back without the code; the lawyer solves a
/// text-image captcha the same way; the agent's click raises a confirm the panel answers; the
/// lawyer opens a pop-up and a new tab, which the panel shows and the guard never opened itself,
/// downloads a file into the matter, and meets an alert.
#[test]
fn a_lawyer_signs_in_solves_a_captcha_and_pays_in_the_panel_while_the_agent_waits() {
    let Some(binaries) = binaries() else { return };
    let scratch = Scratch::new("real_panel");
    let proxy = PageProxy::start();
    let (mut host, panel_env) = Host::start(&scratch);
    let mut command = command(&scratch, &binaries, &proxy);
    command.envs(panel_env);
    let mut guard = Guard::start(command);
    handshake(&mut guard);
    let tools = request(&mut guard, 3, "tools/list", &json!({})).to_string();
    assert!(tools.contains("agent_browser_ask_lawyer"), "{tools}");
    looks_like_chrome(&mut guard);
    follows_the_agent(&mut guard, &mut host);
    signs_in(&mut guard, &mut host);
    solves_the_captcha(&mut guard, &mut host);
    answers_the_confirm(&mut guard, &mut host);
    follows_a_popup(&mut host);
    let checkout = watches_either_tab(&mut host);
    downloads_and_meets_an_alert(&mut guard, &mut host, &scratch, &checkout);
    call(&mut guard, 99, "agent_browser_close", &json!({}));
    host.state_where("the browser stopped", |s| s["running"] == false);
    let (status, _) = guard.finish();
    assert_eq!(status.code(), Some(0));
}

/// The hidden browser looks like a plain Chrome.
fn looks_like_chrome(guard: &mut Guard) {
    // The hidden browser looks like a plain Chrome.
    call(
        guard,
        4,
        "agent_browser_open",
        &json!({"url": "http://page.test/panel/agent"}),
    );
    let details = page_text(guard, 5);
    assert!(details.contains("Chrome/"), "{details}");
    assert!(!details.contains("HeadlessChrome"), "{details}");
    assert!(details.contains("Screen: 1920 by 1080"), "{details}");
}

/// The panel follows the agent's browsing, and casts only once a window watches.
fn follows_the_agent(guard: &mut Guard, host: &mut Host) {
    // The panel follows the agent's browsing, and casts only once a window watches.
    call(
        guard,
        6,
        "agent_browser_open",
        &json!({"url": "http://page.test/panel/login"}),
    );
    let state = host.state_where("the sign-in page shows", |s| {
        watched_url(s).ends_with("/panel/login")
    });
    assert_eq!(state["holder"], "agent");
    assert_eq!(
        state["tabs"].as_array().unwrap().len(),
        1,
        "the guard opened no tab: {state}"
    );
    host.ask(&json!({"watch": true}));
    let (meta, jpeg) = host.frame();
    assert_eq!(&jpeg[..2], &[0xff, 0xd8], "a JPEG");
    assert!(meta["dw"].as_f64().unwrap() > 0.0, "{meta}");
}

/// The lawyer signs in for the agent, which carries on without what they typed.
fn signs_in(guard: &mut Guard, host: &mut Host) {
    // The agent hands the browser to the lawyer and waits; its other calls are refused.
    start_call(
        guard,
        10,
        "agent_browser_ask_lawyer",
        &json!({"reason": SIGN_IN}),
    );
    host.state_where("the lawyer is asked", |s| {
        s["holder"] == "lawyer" && s["asked"] == SIGN_IN && s["needs"] == true
    });
    start_call(guard, 11, "agent_browser_snapshot", &json!({}));
    let refused = reply_to(guard, 11);
    assert_eq!(refused["result"]["isError"], true, "{refused}");
    assert!(
        refused
            .to_string()
            .contains("The lawyer is using the browser"),
        "{refused}"
    );

    // The lawyer signs in through the panel.
    let mut lawyer = click(100.0, 36.0);
    lawyer.extend(keys("rohan"));
    lawyer.extend(click(100.0, 86.0));
    lawyer.push(json!({"t": "text", "text": "s3cret-pass"}));
    lawyer.extend(click(100.0, 136.0));
    lawyer.extend(keys("482913"));
    lawyer.extend(click(100.0, 186.0));
    host.input(&lawyer);
    // A frame of the page as it changes; then the hand back.
    host.frame();
    host.ask(&json!({"give": {}}));
    let back = reply_to(guard, 10).to_string();
    assert!(back.contains("handed the browser back"), "{back}");
    assert!(
        back.contains("Sign in (http://page.test/panel/login)"),
        "{back}"
    );

    // The agent carries on: signed in, and what the lawyer typed is not in what it reads.
    let page = page_text(guard, 12);
    assert!(page.contains("Signed in as"), "{page}");
    assert!(page.contains("Code entered"), "{page}");
    for typed in ["482913", "s3cret-pass"] {
        assert!(!page.contains(typed), "{typed} reached the agent: {page}");
    }
}

/// The lawyer solves a text-image captcha the same way.
fn solves_the_captcha(guard: &mut Guard, host: &mut Host) {
    // The captcha: the lawyer reads the picture and types it.
    start_call(
        guard,
        20,
        "agent_browser_ask_lawyer",
        &json!({"reason": "Solve the captcha."}),
    );
    host.state_where("the lawyer is asked again", |s| s["holder"] == "lawyer");
    let mut lawyer = click(100.0, 306.0);
    lawyer.extend(keys("7XK2Q"));
    lawyer.extend(click(100.0, 356.0));
    host.input(&lawyer);
    host.state_where("the captcha led to checkout", |s| {
        watched_url(s).ends_with("/panel/checkout")
    });
    host.ask(&json!({"give": {}}));
    let back = reply_to(guard, 20).to_string();
    assert!(back.contains("Checkout"), "{back}");
}

/// The agent's click raises a confirm, which the panel answers.
fn answers_the_confirm(guard: &mut Guard, host: &mut Host) {
    // The agent's click raises a confirm, which the panel shows and answers.
    start_call(
        guard,
        30,
        "agent_browser_click",
        &json!({"selector": "#pay"}),
    );
    let asking = host.state_where("the page asks", |s| s["dialog"]["kind"] == "confirm");
    assert_eq!(asking["needs"], true);
    assert_eq!(
        asking["dialog"]["message"],
        "Pay 100 for the certified copy?"
    );
    host.ask(&json!({"dialog": {"accept": true}}));
    reply_to(guard, 30);
    host.state_where("the question is gone", |s| s["dialog"].is_null());
    assert!(page_text(guard, 31).contains("Paid"));
}

/// A pop-up takes the panel's view and gives it back as it closes.
fn follows_a_popup(host: &mut Host) {
    // The lawyer takes over unasked: a pop-up shows as a tab of the panel and takes the view,
    // and its close gives the view back.
    host.ask(&json!({"take": {}}));
    host.state_where("the lawyer holds it", |s| s["holder"] == "lawyer");
    host.input(&click(100.0, 86.0));
    let popped = host.state_where("the pop-up is watched", |s| {
        watched_url(s).ends_with("/panel/popped")
    });
    assert_eq!(popped["tabs"].as_array().unwrap().len(), 2, "{popped}");
    host.frame();
    host.input(&click(100.0, 36.0));
    host.state_where("the pop-up closed", |s| {
        s["tabs"].as_array().is_some_and(|tabs| tabs.len() == 1)
            && watched_url(s).ends_with("/panel/checkout")
    });
}

/// A new tab the page opens can be watched; the checkout's tab id.
fn watches_either_tab(host: &mut Host) -> Value {
    // A link to a new tab opens one tab (a page's own, so it takes the view as a pop-up does),
    // and the lawyer may watch either; the panel opens none.
    let checkout = host.state["watched"].clone();
    host.input(&click(100.0, 136.0));
    let both = host.state_where("the receipt's tab", |s| {
        s["tabs"].as_array().is_some_and(|tabs| {
            tabs.len() == 2
                && tabs.iter().any(|tab| {
                    tab["url"]
                        .as_str()
                        .unwrap_or("")
                        .ends_with("/panel/receipt")
                })
        })
    });
    let receipt = both["tabs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|tab| {
            tab["url"]
                .as_str()
                .unwrap_or("")
                .ends_with("/panel/receipt")
        })
        .unwrap()["id"]
        .clone();
    host.ask(&json!({"tab": receipt}));
    host.state_where("the receipt is watched", |s| s["watched"] == receipt);
    host.ask(&json!({"tab": checkout}));
    host.state_where("checkout is watched again", |s| s["watched"] == checkout);
    checkout
}

/// A download lands in the matter; an alert is accepted and the page goes on.
fn downloads_and_meets_an_alert(
    guard: &mut Guard,
    host: &mut Host,
    scratch: &Scratch,
    checkout: &Value,
) {
    // A download the lawyer starts lands in the matter's downloads folder.
    host.input(&click(100.0, 186.0));
    let file = matter_downloads(scratch).join("receipt.txt");
    wait_for_file(&file);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), RECEIPT_TEXT);

    // An alert the page raises is accepted, and the page goes on.
    host.input(&click(100.0, 236.0));
    host.ask(&json!({"give": {}}));
    host.state_where("the agent holds it again", |s| s["holder"] == "agent");
    // agent-browser made the new tab its own: back to the checkout's.
    call(
        guard,
        39,
        "agent_browser_tab_switch",
        &json!({"tab": checkout}),
    );
    let deadline = Instant::now() + WAIT;
    let mut id = 40;
    loop {
        let text = page_text(guard, id);
        if text.contains("After the alert") {
            break;
        }
        id += 1;
        assert!(
            Instant::now() < deadline,
            "the alert never went: {text}; {}",
            host.state
        );
    }
}

/// Waits for `file` to be delivered.
fn wait_for_file(file: &Path) {
    let deadline = Instant::now() + WAIT;
    while !file.is_file() {
        assert!(
            Instant::now() < deadline,
            "{} never arrived",
            file.display()
        );
        thread::sleep(Duration::from_millis(50));
    }
}
