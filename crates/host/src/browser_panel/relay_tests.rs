use std::net::{TcpListener, TcpStream};
use std::sync::Arc;

use clauseo_protocol::ThreadId;
use serde_json::{Value, json};

use super::open;
use crate::browser_panel::PanelHub;
use crate::browser_panel::wire::{self, Message};

fn thread() -> ThreadId {
    ThreadId::new(
        uuid::Builder::from_unix_timestamp_millis(1_790_000_000_000, &[7; 10]).into_uuid(),
    )
    .unwrap()
}

fn connect(port: u16, token: &str) -> (TcpStream, Option<Value>) {
    connect_with(port, &json!({"hello": 1, "token": token}))
}

fn connect_with(port: u16, hello: &Value) -> (TcpStream, Option<Value>) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    wire::send(&mut stream, &wire::json(hello)).unwrap();
    let answer = match wire::read(&mut stream) {
        Ok(Message::Json(answer)) => Some(answer),
        _ => None,
    };
    (stream, answer)
}

#[test]
fn only_the_launch_token_connects_and_the_guards_messages_reach_the_hub_and_back() {
    let hub = Arc::new(PanelHub::default());
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let clock: Arc<dyn crate::clock::Clock> = Arc::new(crate::clock::SystemClock);
    let (relay, token) = open((thread(), 4), listener, Arc::clone(&hub), clock).unwrap();
    let (_, refused) = connect(relay.port(), &"0".repeat(64));
    assert_eq!(refused, None, "a wrong token is closed unanswered");
    let (_first, answer) = connect(relay.port(), token.expose());
    let answer = answer.unwrap();
    assert_eq!(answer["ok"], 1);
    let resume = answer["resume"].as_str().unwrap().to_owned();
    // Once a guard is in, the token alone takes its place no more; the guard's resume does.
    let (_, stolen) = connect(relay.port(), token.expose());
    assert_eq!(stolen, None, "the token alone, after the guard connected");
    let (mut guard, again) = connect_with(
        relay.port(),
        &json!({"hello": 1, "token": token.expose(), "resume": resume}),
    );
    assert_eq!(
        again.unwrap()["ok"],
        1,
        "the guard reconnects with its resume"
    );
    let waiting = hub.changed_after(hub.snapshot()["v"].as_u64().unwrap());
    wire::send(
        &mut guard,
        &wire::json(&json!({"state": {"running": true, "holder": "agent"}})),
    )
    .unwrap();
    wire::send(&mut guard, &wire::frame(&json!({"dw": 800}), &[0xff, 0xd8])).unwrap();
    if let Some(waiting) = waiting {
        futures::executor::block_on(waiting).unwrap();
    }
    // The frame follows the state on the same stream: wait for it.
    loop {
        if let Some(frame) = hub.frame(thread()) {
            assert_eq!(&*frame.jpeg, &[0xff, 0xd8]);
            break;
        }
        if let Some(next) = hub.frame_after(thread(), 0) {
            futures::executor::block_on(next).unwrap();
        }
    }
    assert!(hub.send(thread(), br#"{"watch":true}"#));
    assert_eq!(
        wire::read(&mut guard).unwrap(),
        Message::Json(json!({"watch": true}))
    );
    relay.end();
    assert_eq!(hub.snapshot()["panels"], json!([]));
    assert!(
        wire::read(&mut guard).is_err(),
        "the end closes the guard's connection"
    );
    let (_, after) = connect_or_none(relay.port(), token.expose());
    assert_eq!(after, None, "the token is revoked");
}

fn connect_or_none(port: u16, token: &str) -> (Option<TcpStream>, Option<Value>) {
    match TcpStream::connect(("127.0.0.1", port)) {
        Ok(mut stream) => {
            if wire::send(
                &mut stream,
                &wire::json(&json!({"hello": 1, "token": token})),
            )
            .is_err()
            {
                return (None, None);
            }
            match wire::read(&mut stream) {
                Ok(Message::Json(answer)) => (Some(stream), Some(answer)),
                _ => (None, None),
            }
        }
        Err(_) => (None, None),
    }
}
