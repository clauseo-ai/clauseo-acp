use super::{DNS_PREFETCHING, LOOKAHEAD_FEATURES, left_on};

fn read(path: &str) -> String {
    std::fs::read_to_string(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path)).unwrap()
}

/// A switch counts as off only when it reads back off: on, or missing, is reported.
#[test]
fn a_lookahead_switch_is_off_only_when_it_reads_back_off() {
    assert_eq!(
        left_on(&[(DNS_PREFETCHING, Some(false))]),
        Vec::<&str>::new()
    );
    assert_eq!(
        left_on(&[
            (DNS_PREFETCHING, Some(true)),
            ("LinkPreconnect", Some(false)),
            ("LinkPrefetchEnabled", None),
        ]),
        [DNS_PREFETCHING, "LinkPrefetchEnabled"]
    );
}

/// The features turned off are the ones that look ahead: preconnect (markup and early hints),
/// prefetch and speculation rules' prefetch; preload stays on (`LOOKAHEAD_FEATURES`).
#[test]
fn the_lookahead_features_are_the_four() {
    assert_eq!(
        LOOKAHEAD_FEATURES,
        [
            "LinkPreconnect",
            "LinkPreconnectEarlyHintsEnabled",
            "LinkPrefetchEnabled",
            "SpeculationRulesPrefetchEnabled",
        ]
    );
}

/// The lookahead switches are set in the same call as `WebRTC`'s, on the same preferences, and
/// the frame gate stays on `WebRTC` alone: `dns-prefetch` still looked up with its switch off.
#[test]
fn the_lookahead_goes_off_with_webrtc_and_the_gate_stays_on_webrtc() {
    let macos = read("src/no_webrtc/macos.rs");
    let lookahead = macos.find("lookahead_off(&preferences)").unwrap();
    let webrtc = macos.find("_setPeerConnectionEnabled: Bool::NO").unwrap();
    let start = macos.find("pub(super) async fn turn_off").unwrap();
    assert!(start < lookahead && lookahead < webrtc);
    let scheme = read("src/page_scheme.rs");
    let gate = scheme.find("fn webrtc_off(").unwrap();
    let body = &scheme[gate..gate + scheme[gate..].find("\n}\n").unwrap()];
    assert!(body.contains("sealed.contains(webview)"), "{body}");
    assert!(
        !scheme.contains("left_on"),
        "the gate never reads the lookahead switches"
    );
}
