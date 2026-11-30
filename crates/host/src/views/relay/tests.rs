//! The view relay as `clauseo-mcp connector views` reaches it: the hello and its refusals, the
//! MCP it answers itself, a `show_view` call handed to the sink and answered, a page refused
//! before the sink, one check at a time, and an ended relay.

use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};

use clauseo_protocol::{MatterId, ThreadId, Timestamp};
use serde_json::{Value, json};

use super::{ShowAnswer, ShowCall, ViewRelay, open};
use crate::ManualClock;
use crate::config::SessionKey;
use crate::pipeline::tests::support::{TempDir, id};
use crate::views::{Outcome, ViewCheckReport, answer, page};
use crate::write;

struct Rig {
    _dir: TempDir,
    relay: ViewRelay,
    token: String,
    calls: mpsc::Receiver<ShowCall>,
}

fn rig(test: &str) -> Rig {
    let dir = TempDir::new(&format!("view-relay-{test}"));
    let work = dir.path().join("work");
    write::create_dir_all(&work.join("views")).unwrap();
    write::write_file(&work.join("views/a.html"), b"<p>A</p>").unwrap();
    let key = SessionKey {
        matter: id::<MatterId>(1),
        thread: id::<ThreadId>(2),
        launch: 3,
    };
    let (sent, calls) = mpsc::channel();
    let sent = Mutex::new(sent);
    let clock = Arc::new(ManualClock::new(Timestamp::new(1_760_000_000_000).unwrap()));
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let sink = Box::new(move |call| sent.lock().unwrap().send(call).unwrap());
    let (relay, token) = open(key, listener, work, clock, sink).unwrap();
    Rig {
        _dir: dir,
        relay,
        token: token.expose().to_owned(),
        calls,
    }
}

/// A connection after `hello`, and the relay's answer to it.
fn hello(rig: &Rig, hello: &Value) -> (BufReader<TcpStream>, TcpStream, Value) {
    let mut stream = TcpStream::connect(("127.0.0.1", rig.relay.port())).unwrap();
    writeln!(stream, "{hello}").unwrap();
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let answer = next(&mut reader);
    (reader, stream, answer)
}

fn connect(rig: &Rig) -> (BufReader<TcpStream>, TcpStream) {
    let good = json!({"clauseo_relay": 1, "token": rig.token, "connector": "views"});
    let (reader, stream, answer) = hello(rig, &good);
    assert_eq!(answer, json!({"clauseo_relay": 1, "ok": true}));
    (reader, stream)
}

fn next(reader: &mut BufReader<TcpStream>) -> Value {
    let mut line = String::new();
    reader.read_line(&mut line).unwrap();
    serde_json::from_str(&line).unwrap_or(Value::Null)
}

fn call(stream: &mut TcpStream, id: u64, path: &str) {
    let line = json!({"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": {
        "name": "show_view", "arguments": {"path": path, "title": "Dates"}}});
    writeln!(stream, "{line}").unwrap();
}

#[test]
fn a_wrong_token_another_version_or_connector_is_refused() {
    let rig = rig("hello");
    let refused = |hello: Value| self::hello(&rig, &hello).2["error"].clone();
    let other = "a".repeat(64);
    assert_eq!(
        refused(json!({"clauseo_relay": 1, "token": other, "connector": "views"})),
        json!("bad_token")
    );
    assert_eq!(
        refused(json!({"clauseo_relay": 1, "token": "short", "connector": "views"})),
        json!("bad_token")
    );
    assert_eq!(refused(json!({"hello": 1})), json!("bad_token"));
    assert_eq!(
        refused(json!({"clauseo_relay": 2, "token": rig.token, "connector": "views"})),
        json!("unsupported_version")
    );
    assert_eq!(
        refused(json!({"clauseo_relay": 1, "token": rig.token, "connector": "case-law"})),
        json!("wrong_connector")
    );
    assert!(rig.calls.try_recv().is_err());
}

#[test]
fn the_relay_answers_mcp_itself_and_hands_a_show_view_call_to_the_sink() {
    let rig = rig("show");
    let (mut reader, mut stream) = connect(&rig);
    writeln!(
        stream,
        "{}",
        json!({"jsonrpc": "2.0", "id": 0, "method": "initialize",
        "params": {"protocolVersion": "2025-06-18"}})
    )
    .unwrap();
    assert_eq!(
        next(&mut reader)["result"]["capabilities"],
        json!({"tools": {}})
    );
    call(&mut stream, 1, "views/A.html");
    let shown = rig.calls.recv().unwrap();
    assert_eq!(shown.name, "views/a.html");
    assert_eq!(&*shown.html, "<p>A</p>");
    assert_eq!(shown.blob.bytes(), b"<p>A</p>");
    assert_eq!(shown.title, "Dates");
    let report = ViewCheckReport {
        outcome: Outcome::Passed,
        lines: vec!["Fine.".to_owned()],
        widths: Vec::new(),
    };
    let answered = answer::Shown {
        title: "Dates".to_owned(),
        version: 1,
        report,
    };
    assert!(shown.reply.send(ShowAnswer::Shown(answered)).is_ok());
    let result = next(&mut reader);
    assert_eq!(result["id"], json!(1));
    assert_eq!(
        result["result"]["content"],
        json!([{"type": "text", "text": "Shown to the lawyer as Dates, version 1."},
            {"type": "text", "text": "Fine."}])
    );
}

#[test]
fn a_page_the_rules_refuse_never_reaches_the_sink() {
    let rig = rig("refused");
    let (mut reader, mut stream) = connect(&rig);
    call(&mut stream, 2, "../a.html");
    let result = next(&mut reader);
    assert_eq!(result["result"]["isError"], json!(true));
    assert_eq!(result["result"]["content"][0]["text"], json!(page::PARENT));
    assert!(rig.calls.try_recv().is_err());
}

#[test]
fn a_second_call_waits_for_the_first_check() {
    let rig = rig("one-at-a-time");
    let (mut reader, mut stream) = connect(&rig);
    call(&mut stream, 1, "views/a.html");
    let first = rig.calls.recv().unwrap();
    call(&mut stream, 2, "views/a.html");
    // A ping is still answered while the first call waits.
    writeln!(
        stream,
        "{}",
        json!({"jsonrpc": "2.0", "id": 3, "method": "ping"})
    )
    .unwrap();
    assert_eq!(next(&mut reader)["id"], json!(3));
    assert!(rig.calls.try_recv().is_err(), "the second call waits");
    let stopped = ViewCheckReport {
        outcome: Outcome::Hung,
        lines: Vec::new(),
        widths: Vec::new(),
    };
    assert!(first.reply.send(ShowAnswer::Stopped(stopped)).is_ok());
    let result = next(&mut reader);
    assert_eq!(result["id"], json!(1));
    assert_eq!(result["result"]["isError"], json!(true));
    assert_eq!(result["result"]["content"][0]["text"], json!(answer::HUNG));
    let second = rig.calls.recv().unwrap();
    assert!(
        second
            .reply
            .send(ShowAnswer::Refused(answer::NO_TURN))
            .is_ok()
    );
    assert_eq!(
        next(&mut reader)["result"]["content"][0]["text"],
        json!(answer::NO_TURN)
    );
}

#[test]
fn an_ended_relay_drops_its_check_and_refuses_every_token() {
    let rig = rig("ended");
    let (_reader, mut stream) = connect(&rig);
    call(&mut stream, 1, "views/a.html");
    let waiting = rig.calls.recv().unwrap();
    let mut cancel =
        futures::future::Abortable::new(futures::future::pending::<()>(), waiting.cancel);
    rig.relay.end();
    assert_eq!(
        futures::executor::block_on(&mut cancel),
        Err(futures::future::Aborted)
    );
    let good = json!({"clauseo_relay": 1, "token": rig.token, "connector": "views"});
    assert_eq!(hello(&rig, &good).2["error"], json!("bad_token"));
}

#[test]
fn past_one_check_and_two_waiting_a_call_is_refused_busy() {
    let rig = rig("busy");
    let (mut reader, mut stream) = connect(&rig);
    call(&mut stream, 1, "views/a.html");
    let first = rig.calls.recv().unwrap();
    call(&mut stream, 2, "views/a.html");
    call(&mut stream, 3, "views/a.html");
    call(&mut stream, 4, "views/a.html");
    let busy = next(&mut reader);
    assert_eq!(busy["id"], json!(4), "{busy}");
    assert_eq!(busy["result"]["isError"], json!(true));
    assert_eq!(busy["result"]["content"][0]["text"], json!(answer::BUSY));
    assert!(rig.calls.try_recv().is_err(), "the waiting calls wait");
    // Once the first is answered, the next goes, and a new call is let in again.
    assert!(
        first
            .reply
            .send(ShowAnswer::Refused(answer::NO_TURN))
            .is_ok()
    );
    assert_eq!(next(&mut reader)["id"], json!(1));
    let second = rig.calls.recv().unwrap();
    assert!(
        second
            .reply
            .send(ShowAnswer::Refused(answer::NO_TURN))
            .is_ok()
    );
    assert_eq!(next(&mut reader)["id"], json!(2));
    let third = rig.calls.recv().unwrap();
    assert!(
        third
            .reply
            .send(ShowAnswer::Refused(answer::NO_TURN))
            .is_ok()
    );
    assert_eq!(next(&mut reader)["id"], json!(3));
}

#[test]
fn an_ended_relay_answers_a_waiting_call_that_it_ended() {
    let rig = rig("ended-answer");
    let (mut reader, mut stream) = connect(&rig);
    call(&mut stream, 1, "views/a.html");
    let _waiting = rig.calls.recv().unwrap();
    rig.relay.end();
    let result = next(&mut reader);
    assert_eq!(result["id"], json!(1), "{result}");
    assert_eq!(result["result"]["content"][0]["text"], json!(answer::ENDED));
}
