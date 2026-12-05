//! `PickBringIn` (Attach files): the main window's read reaches the host, which opens the file
//! picker it is wired with (none in these tests, so the host's own refusal comes back), and the
//! settings window is refused it by the bridge.

use clauseo_protocol::ErrorCode;
use serde_json::json;

use super::*;

#[test]
fn pick_bring_in_reaches_the_host_from_main_and_is_refused_from_settings() {
    let scratch = Scratch::new("admit-pick-bring-in", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let body = json!({"pick_bring_in": {"matter": host.scratch()}});
    let query: HostQuery = serde_json::from_value(body).unwrap();
    let refusal = block_on(bridge.query(MAIN, query.clone())).unwrap_err();
    assert_eq!(
        refusal.code(),
        ErrorCode::MatterBringInDeclined,
        "{refusal:?}"
    );
    assert!(
        refusal.to_string().contains("no file picker is wired"),
        "the host's answer, not the bridge's: {refusal}"
    );
    let refusal = block_on(bridge.query(SETTINGS, query)).unwrap_err();
    assert_eq!(refusal.code(), ErrorCode::CommandInvalid, "{refusal:?}");
    assert!(
        refusal.to_string().contains("reads only the settings"),
        "{refusal}"
    );
}
