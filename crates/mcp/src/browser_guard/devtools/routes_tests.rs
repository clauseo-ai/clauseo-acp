//! The routing rules the browser panel added (decision record 0065): the guard's own sessions
//! and the `Runtime.enable` gate.

use serde_json::{Value, json};

use super::{FromBrowser, FromClient, Routes, ToGuard};

fn from_client(routes: &mut Routes, message: &Value) -> FromClient {
    routes.client_message(&message.to_string())
}

fn from_browser(routes: &mut Routes, message: &Value) -> FromBrowser {
    routes.browser_message(message.to_string().as_bytes())
}

fn answered(verdict: &FromClient) -> Value {
    let FromClient::Refuse(text) = verdict else {
        panic!("forwarded: {verdict:?}");
    };
    serde_json::from_str(text).unwrap()
}

#[test]
fn messages_on_the_guards_sessions_and_those_attached_through_them_reach_the_guard_only() {
    let mut routes = Routes::default();
    routes.own_session("GUARD");
    let attached = json!({"method": "Target.attachedToTarget", "sessionId": "GUARD",
        "params": {"sessionId": "PAGE", "targetInfo": {"targetId": "T", "type": "page"}}});
    let routed = from_browser(&mut routes, &attached);
    assert!(!routed.forward);
    assert!(matches!(routed.guard, ToGuard::Session(_)));
    // The page session attached through the guard's is the guard's too: its frames and
    // dialogs never reach agent-browser, which would otherwise ack the frames itself.
    for event in ["Page.screencastFrame", "Page.javascriptDialogOpening"] {
        let routed = from_browser(&mut routes, &json!({"method": event, "sessionId": "PAGE"}));
        assert!(!routed.forward, "{event}");
        assert!(matches!(routed.guard, ToGuard::Session(_)), "{event}");
    }
    // A reply on its session with an id of agent-browser's range is nobody's.
    let stray = from_browser(
        &mut routes,
        &json!({"id": 7, "sessionId": "PAGE", "result": {}}),
    );
    assert!(!stray.forward);
    assert_eq!(stray.guard, ToGuard::Nothing);
    // agent-browser's own page session is untouched.
    let theirs = from_browser(
        &mut routes,
        &json!({"method": "Page.frameNavigated", "sessionId": "AB"}),
    );
    assert!(theirs.forward);
    assert_eq!(theirs.guard, ToGuard::Nothing);
    // Once detached, the session is no longer the guard's.
    let detached = json!({"method": "Target.detachedFromTarget", "sessionId": "GUARD",
        "params": {"sessionId": "PAGE"}});
    assert!(!from_browser(&mut routes, &detached).forward);
    assert!(
        from_browser(
            &mut routes,
            &json!({"method": "Page.loadEventFired", "sessionId": "PAGE"})
        )
        .forward
    );
}

#[test]
fn agent_browser_cannot_send_on_or_name_a_guard_session() {
    let mut routes = Routes::default();
    routes.own_session("GUARD");
    let on = from_client(
        &mut routes,
        &json!({"id": 1, "method": "Input.insertText",
        "sessionId": "GUARD", "params": {"text": "x"}}),
    );
    assert_eq!(
        answered(&on)["error"]["message"],
        "the guard owns this session"
    );
    let named = from_client(
        &mut routes,
        &json!({"id": 2, "method": "Target.detachFromTarget",
        "params": {"sessionId": "GUARD"}}),
    );
    assert_eq!(
        answered(&named)["error"]["message"],
        "the guard owns this session"
    );
    let own = from_client(
        &mut routes,
        &json!({"id": 3, "method": "Page.enable", "sessionId": "AB"}),
    );
    assert!(matches!(own, FromClient::Forward(_)), "{own:?}");
}

#[test]
fn runtime_enable_is_answered_here_until_the_guard_turns_runtime_on() {
    let mut routes = Routes::default();
    for (id, session) in [(1, "A"), (2, "B")] {
        let verdict = from_client(
            &mut routes,
            &json!({"id": id, "method": "Runtime.enable",
            "sessionId": session}),
        );
        assert_eq!(answered(&verdict), json!({"id": id, "result": {}}));
    }
    let disable = from_client(
        &mut routes,
        &json!({"id": 3, "method": "Runtime.disable",
        "sessionId": "B"}),
    );
    assert_eq!(answered(&disable), json!({"id": 3, "result": {}}));
    // Other Runtime commands go on: evaluating needs no enable.
    let evaluate = from_client(
        &mut routes,
        &json!({"id": 4, "method": "Runtime.evaluate",
        "sessionId": "A", "params": {"expression": "1"}}),
    );
    assert!(matches!(evaluate, FromClient::Forward(_)));
    let run = from_client(
        &mut routes,
        &json!({"id": 5, "method": "Runtime.runIfWaitingForDebugger",
        "sessionId": "A"}),
    );
    assert!(matches!(run, FromClient::Forward(_)));
    // Turned on: the sessions still asking are given back once, and later enables pass.
    assert_eq!(routes.turn_runtime_on(), vec!["A".to_owned()]);
    assert_eq!(routes.turn_runtime_on(), Vec::<String>::new());
    let later = from_client(
        &mut routes,
        &json!({"id": 6, "method": "Runtime.enable",
        "sessionId": "C"}),
    );
    assert!(matches!(later, FromClient::Forward(_)), "{later:?}");
}

#[test]
fn a_new_client_starts_with_no_runtime_asks() {
    let mut routes = Routes::default();
    drop(from_client(
        &mut routes,
        &json!({"id": 1, "method": "Runtime.enable", "sessionId": "A"}),
    ));
    routes.client_connected();
    assert_eq!(routes.turn_runtime_on(), Vec::<String>::new());
}
