//! The settings window on the mock runtime: one window however often it is opened, its page,
//! and what its destruction does to the bridge. The mock runtime of tauri 2.12.4 never removes
//! a destroyed window from the app (`test/mock_runtime.rs`: `DestroyWindow` drops only its own
//! record, and no `Destroyed` event is sent), so a rebuild after a close is not reachable here;
//! `bridge/tests/app.rs` covers the streams of a rebuilt window.

use tauri::test::{MockRuntime, mock_builder};

use super::*;
use crate::test_support::{Scratch, block_on, collector};

/// An app on the mock runtime with the app's context and `bridge` managed.
fn app(bridge: Option<Bridge>) -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .build(crate::context::<MockRuntime>())
        .unwrap();
    if let Some(bridge) = bridge {
        app.manage(bridge);
    }
    app
}

#[test]
fn opening_twice_gives_one_settings_window_showing_its_page() {
    let app = app(None);
    open_or_focus(&app, None).unwrap();
    let first = app.get_webview_window(SETTINGS_WINDOW).unwrap();
    open_or_focus(&app, None).unwrap();
    let windows = app.webview_windows();
    assert_eq!(windows.len(), 1, "{:?}", windows.keys());
    let second = &windows[SETTINGS_WINDOW];
    assert_eq!(first.label(), second.label());
    let url = second.url().unwrap();
    assert!(url.path().ends_with("/settings.html"), "{url}");
    assert!(
        app.get_webview_window(MAIN_WINDOW).is_none(),
        "settings is not main"
    );
}

/// A build of the window `label` that worked, as `build` and `on_destroyed` record it.
fn built(bridge: &Bridge, label: &str) -> u64 {
    let number = bridge.number_build();
    bridge.window_built(label, number);
    number
}

/// The settings window's destruction drops its stream in the bridge and leaves main's.
#[test]
fn a_destroyed_window_drops_its_stream_only() {
    let scratch = Scratch::new("settings-closed", &[]);
    let host = scratch.start(Vec::new());
    let app = app(Some(host.bridge()));
    let bridge = app.state::<Bridge>();
    let main_built = Some(built(&bridge, MAIN_WINDOW));
    let (main_channel, _main) = collector();
    block_on(bridge.open_stream(MAIN_WINDOW, main_channel)).unwrap();
    let built = Some(built(&bridge, SETTINGS_WINDOW));
    assert!(built > main_built, "{built:?} {main_built:?}");
    let (channel, _page) = collector();
    block_on(bridge.open_stream(SETTINGS_WINDOW, channel)).unwrap();

    closed(&app, SETTINGS_WINDOW, built);
    let refusal = block_on(bridge.subscribe_app(SETTINGS_WINDOW));
    assert!(refusal.is_err(), "the closed window kept its stream");
    block_on(bridge.subscribe_app(MAIN_WINDOW)).unwrap();

    closed(&app, MAIN_WINDOW, main_built);
    assert!(block_on(bridge.subscribe_app(MAIN_WINDOW)).is_err());
}

/// Two opens at once (a double click, or the menu and Cmd+, together): the second build fails on
/// the label the first took, and records nothing, so the first window's close still drops its
/// page's stream.
#[test]
fn a_second_open_that_fails_leaves_the_first_windows_close_whole() {
    let scratch = Scratch::new("settings-two-opens", &[]);
    let host = scratch.start(Vec::new());
    let app = app(Some(host.bridge()));
    let bridge = app.state::<Bridge>();
    open_or_focus(&app, None).unwrap();
    let first = bridge.latest_build(SETTINGS_WINDOW).unwrap();
    let (channel, _page) = collector();
    block_on(bridge.open_stream(SETTINGS_WINDOW, channel)).unwrap();

    // The other open's build, past its own check: the label is taken.
    assert!(
        build(&app, None).is_err(),
        "a second settings window was built"
    );
    assert_eq!(bridge.latest_build(SETTINGS_WINDOW), Some(first));

    closed(&app, SETTINGS_WINDOW, Some(first));
    let refusal = block_on(bridge.subscribe_app(SETTINGS_WINDOW));
    assert!(
        refusal.is_err(),
        "the first window's stream survived its close"
    );
}

/// `main`'s monitor: a second one, right of a first of 1920 px, at 150%.
const SECOND: window_size::WorkArea = window_size::WorkArea {
    origin_px: (1920, 0),
    size_px: (2880, 1800),
    scale: 1.5,
};

/// On Windows, with `main`'s work area, the window moves to its centre in pixels (and so is
/// built hidden); elsewhere, or with no area, it does not move, the builder having placed it.
#[test]
fn only_windows_moves_the_built_window_to_mains_monitor() {
    let size = (960.0, 700.0);
    assert_eq!(
        move_to(true, size, Some(SECOND)),
        Some(window_size::centred_px(size, SECOND))
    );
    assert_eq!(move_to(true, size, None), None);
    assert_eq!(move_to(false, size, Some(SECOND)), None);
}

/// A refused move is logged and the window is still shown: the build goes on to its frame, its
/// first frame and the bridge's record, rather than leave a hidden window nothing tracks.
#[test]
fn a_refused_move_still_shows_the_window() {
    let shown = std::cell::Cell::new(false);
    moved_then_shown(
        || Err("the monitor went away"),
        || {
            shown.set(true);
            Ok(())
        },
    );
    assert!(shown.get());
    let order = std::cell::RefCell::new(Vec::new());
    moved_then_shown::<&str>(
        || {
            order.borrow_mut().push("move");
            Ok(())
        },
        || {
            order.borrow_mut().push("show");
            Ok(())
        },
    );
    assert_eq!(*order.borrow(), ["move", "show"]);
}
