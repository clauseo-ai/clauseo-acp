use super::{NO_PANEL, Panel, config};

#[test]
fn the_relay_must_be_on_loopback_with_a_64_hex_token() {
    let token = "a".repeat(64);
    assert!(config("127.0.0.1:4100", &token).is_some());
    assert!(config("10.0.0.2:4100", &token).is_none(), "loopback only");
    assert!(config("127.0.0.1:4100", "short").is_none());
    assert!(config("127.0.0.1", &token).is_none());
    let shown = format!("{:?}", config("127.0.0.1:4100", &token).unwrap());
    assert!(!shown.contains(&token), "{shown}");
}

#[test]
fn with_no_host_the_ask_says_so_at_once_and_nothing_holds_the_browser() {
    let panel = Panel::off();
    assert_eq!(panel.ask("Sign in, please"), NO_PANEL);
    assert!(!panel.lawyer_holds());
    assert!(!panel.connected());
}
