use serde_json::{Value, json};

use super::{Pages, base64_decode, viewport};

fn created(id: &str, opener: Option<&str>) -> Value {
    json!({"sessionId": "B", "method": "Target.targetCreated", "params": {"targetInfo":
        {"targetId": id, "type": "page", "title": "", "url": "about:blank", "openerId": opener}}})
}

fn attached(id: &str, session: &str) -> Value {
    json!({"sessionId": "B", "method": "Target.attachedToTarget", "params": {"sessionId": session,
        "targetInfo": {"targetId": id, "type": "page"}}})
}

#[test]
fn the_first_page_is_watched_a_popup_of_it_takes_the_view_and_its_close_gives_it_back() {
    let mut pages = Pages::for_tests("B");
    for message in [created("T1", None), attached("T1", "P1")] {
        assert!(pages.on_message(&message).is_none());
    }
    assert_eq!(pages.state()["watched"], "T1");
    pages.on_message(&created("T2", Some("T1")));
    pages.on_message(&attached("T2", "P2"));
    assert_eq!(
        pages.state()["watched"],
        "T2",
        "the pop-up of the watched page"
    );
    // A tab some other page opened does not take the view.
    pages.on_message(&created("T3", Some("T9")));
    assert_eq!(pages.state()["watched"], "T2");
    pages.on_message(
        &json!({"sessionId": "B", "method": "Target.targetDestroyed",
        "params": {"targetId": "T2"}}),
    );
    assert_eq!(pages.state()["watched"], "T1", "back to its opener");
    let titles = json!({"sessionId": "B", "method": "Target.targetInfoChanged", "params":
        {"targetInfo": {"targetId": "T1", "type": "page", "title": "Sign in",
            "url": "https://example.test/login"}}});
    pages.on_message(&titles);
    assert_eq!(pages.page_line(), "Sign in (https://example.test/login)");
    assert_eq!(pages.state()["tabs"].as_array().unwrap().len(), 2);
    pages.watch("T3");
    assert_eq!(pages.state()["watched"], "T3");
    pages.watch("NOPE");
    assert_eq!(pages.state()["watched"], "T3", "only an open tab");
}

#[test]
fn a_confirm_or_prompt_needs_the_lawyer_an_alert_does_not() {
    let mut pages = Pages::for_tests("B");
    pages.on_message(&created("T1", None));
    pages.on_message(&attached("T1", "P1"));
    let opening = |kind: &str| {
        json!({"sessionId": "P1", "method": "Page.javascriptDialogOpening",
        "params": {"type": kind, "message": "Pay now?", "defaultPrompt": ""}})
    };
    pages.on_message(&opening("alert"));
    assert!(!pages.needs_lawyer());
    pages.on_message(&opening("confirm"));
    assert!(pages.needs_lawyer());
    assert_eq!(pages.state()["dialog"]["message"], "Pay now?");
    pages.on_message(
        &json!({"sessionId": "P1", "method": "Page.javascriptDialogClosed",
        "params": {}}),
    );
    assert!(!pages.needs_lawyer());
    assert_eq!(pages.state()["dialog"], Value::Null);
}

#[test]
fn only_the_cast_sessions_frames_go_on_and_only_while_watched() {
    let mut pages = Pages::for_tests("B");
    pages.on_message(&created("T1", None));
    pages.on_message(&attached("T1", "P1"));
    let frame = json!({"sessionId": "P1", "method": "Page.screencastFrame", "params": {
        "data": "/9j/", "sessionId": 3, "metadata": {"deviceWidth": 1280, "deviceHeight": 633, "pageScaleFactor": 1}}});
    assert!(pages.on_message(&frame).is_none(), "no window watches");
    pages.set_watching(true);
    let sent = pages.on_message(&frame).unwrap();
    assert_eq!(sent.jpeg, vec![0xff, 0xd8, 0xff]);
    assert_eq!(sent.meta["dw"], 1280.0);
    assert_eq!(sent.meta["tab"], "T1");
}

#[test]
fn base64_decodes_with_and_without_padding() {
    assert_eq!(base64_decode("aGk=").unwrap(), b"hi");
    assert_eq!(base64_decode("aGVsbG8=").unwrap(), b"hello");
    assert_eq!(base64_decode("aGVsbG8h").unwrap(), b"hello!");
    assert!(base64_decode("a$==").is_none());
}

#[test]
fn a_size_ask_is_held_to_its_bounds_and_anything_else_is_no_size() {
    assert_eq!(viewport(&json!({"w": 900, "h": 1300})), Some((900, 1300)));
    assert_eq!(viewport(&json!({"w": 10, "h": 99999})), Some((240, 2560)));
    assert_eq!(viewport(&json!({"w": 900})), None);
    assert_eq!(viewport(&json!({"w": -5, "h": 600})), None);
    assert_eq!(viewport(&json!({"w": "900", "h": 600})), None);
    assert_eq!(viewport(&json!([900, 600])), None);
}

#[test]
fn the_asked_size_follows_the_watched_tab_and_the_hand_back_clears_it() {
    let mut pages = Pages::for_tests("B");
    for message in [
        created("T1", None),
        attached("T1", "P1"),
        created("T2", None),
        attached("T2", "P2"),
    ] {
        pages.on_message(&message);
    }
    assert_eq!(pages.sized(), (None, None), "no size until the window asks");
    pages.resize(900, 1300);
    assert_eq!(pages.sized(), (Some((900, 1300)), Some("P1")));
    pages.watch("T2");
    assert_eq!(
        pages.sized(),
        (Some((900, 1300)), Some("P2")),
        "it moves with the view"
    );
    pages.on_message(
        &json!({"sessionId": "B", "method": "Target.detachedFromTarget",
        "params": {"sessionId": "P2"}}),
    );
    assert_eq!(pages.sized().1, None, "a detached tab holds no size");
    pages.watch("T1");
    pages.unsize();
    assert_eq!(
        pages.sized(),
        (None, None),
        "the hand back gives the browser its own size"
    );
}
