use std::sync::mpsc;

use clauseo_protocol::ThreadId;
use serde_json::json;

use super::PanelHub;
use crate::browser_panel::wire;

fn thread(n: u8) -> ThreadId {
    ThreadId::new(
        uuid::Builder::from_unix_timestamp_millis(1_790_000_000_000, &[n; 10]).into_uuid(),
    )
    .unwrap()
}

#[test]
fn a_guards_state_is_kept_to_its_known_fields_and_each_change_moves_the_version_on() {
    let hub = PanelHub::default();
    let (to_guard, _from_hub) = mpsc::channel();
    hub.connected(thread(1), 1, to_guard);
    let version = hub.snapshot()["v"].as_u64().unwrap();
    let waiting = hub.changed_after(version).unwrap();
    hub.set_state(
        thread(1),
        1,
        &json!({"running": true, "holder": "lawyer", "asked": "Sign in",
        "needs": true, "tabs": [{"id": "T", "title": "x".repeat(3000), "url": "https://a.test/",
        "extra": 1}], "watched": "T", "dialog": {"kind": "evil", "message": "m"},
        "injected": "<b>"}),
    );
    assert!(futures::executor::block_on(waiting).is_ok());
    let snapshot = hub.snapshot();
    let panel = &snapshot["panels"][0];
    assert_eq!(panel["thread"], thread(1).to_string());
    assert_eq!(panel["holder"], "lawyer");
    assert_eq!(panel["asked"], "Sign in");
    assert!(panel.get("injected").is_none());
    assert!(panel["tabs"][0].get("extra").is_none());
    assert_eq!(
        panel["tabs"][0]["title"].as_str().unwrap().chars().count(),
        2048
    );
    assert_eq!(
        panel["dialog"]["kind"], "alert",
        "an unknown kind is an alert"
    );
    assert!(hub.changed_after(version).is_none(), "past it already");
}

#[test]
fn frames_are_numbered_and_waited_for_and_an_older_launch_never_overrides_a_newer() {
    let hub = PanelHub::default();
    let (old, _a) = mpsc::channel();
    let (new, _b) = mpsc::channel();
    hub.connected(thread(2), 2, new);
    hub.connected(thread(2), 1, old);
    hub.set_frame(thread(2), 1, &json!({"dw": 1}), vec![1]);
    assert!(
        hub.frame(thread(2)).is_none(),
        "the older launch's frame is not kept"
    );
    let waiting = hub.frame_after(thread(2), 0).unwrap();
    hub.set_frame(
        thread(2),
        2,
        &json!({"dw": 1280, "dh": 633, "tab": "T"}),
        vec![0xff, 0xd8],
    );
    assert!(futures::executor::block_on(waiting).is_ok());
    let frame = hub.frame(thread(2)).unwrap();
    assert_eq!((frame.seq, &*frame.jpeg), (1, &[0xff, 0xd8][..]));
    assert_eq!(frame.meta["dw"], 1280.0);
    assert!(hub.frame_after(thread(2), 0).is_none());
    hub.ended(thread(2), 1);
    assert!(
        hub.frame(thread(2)).is_some(),
        "the older launch's end leaves the newer"
    );
    hub.ended(thread(2), 2);
    assert!(hub.frame(thread(2)).is_none());
    assert_eq!(hub.snapshot()["panels"], json!([]));
    // The thread's next launch numbers its frames on from the last, and hears the watch again.
    let (next, from_hub) = mpsc::channel();
    assert!(
        !hub.send(thread(2), br#"{"watch":true}"#),
        "no guard to tell yet"
    );
    hub.connected(thread(2), 3, next);
    hub.set_frame(thread(2), 3, &json!({}), vec![0xff]);
    assert_eq!(hub.frame(thread(2)).unwrap().seq, 2);
    assert!(
        from_hub.try_recv().is_ok(),
        "the watch is told to the new guard"
    );
}

#[test]
fn only_one_known_ask_within_its_size_reaches_the_guard() {
    let hub = PanelHub::default();
    let (to_guard, from_hub) = mpsc::channel();
    assert!(!hub.send(thread(3), br#"{"take":{}}"#), "no guard yet");
    hub.connected(thread(3), 1, to_guard);
    assert!(hub.send(thread(3), br#"{"take":{}}"#));
    assert_eq!(
        from_hub.try_recv().unwrap(),
        wire::json(&json!({"take": {}}))
    );
    for refused in [
        &br#"{"eval":"1"}"#[..],
        br#"{"take":{},"give":{}}"#,
        br#"["take"]"#,
        b"not json",
    ] {
        assert!(
            !hub.send(thread(3), refused),
            "{}",
            String::from_utf8_lossy(refused)
        );
    }
    let big = format!(r#"{{"input":"{}"}}"#, "x".repeat(super::MAX_ASK_BYTES));
    assert!(!hub.send(thread(3), big.as_bytes()));
    assert!(from_hub.try_recv().is_err());
}
