use tauri::Url;
use tauri::http::Uri;

use super::{Refused, Route, route};

const THREAD: &str = "0198a5b6-f600-7000-8000-000000000001";

fn routed(method: &str, uri: &str, origin: Option<&str>, webview: &str) -> Result<Route, Refused> {
    let uri: Uri = uri.parse().unwrap();
    route(method, &uri, origin, webview, None)
}

#[test]
fn the_main_window_at_the_apps_origin_gets_each_route() {
    let mac = Some("tauri://localhost");
    assert_eq!(
        routed(
            "GET",
            "clauseo-browser://localhost/state?after=7",
            mac,
            "main"
        ),
        Ok(Route::State { after: 7 })
    );
    let windows = Some("https://tauri.localhost");
    let frame = format!("https://clauseo-browser.localhost/frame?thread={THREAD}&after=3");
    assert!(matches!(
        routed("GET", &frame, windows, "main"),
        Ok(Route::Frame { after: 3, .. })
    ));
    let send = format!("clauseo-browser://localhost/send?thread={THREAD}");
    assert!(matches!(
        routed("POST", &send, mac, "main"),
        Ok(Route::Send { .. })
    ));
}

#[test]
fn another_window_origin_host_path_or_method_is_refused() {
    let mac = Some("tauri://localhost");
    let state = "clauseo-browser://localhost/state";
    assert_eq!(
        routed("GET", state, mac, "settings"),
        Err(Refused::NotFound)
    );
    assert_eq!(
        routed("GET", state, mac, "view-check"),
        Err(Refused::NotFound)
    );
    // A view's sealed frame has the origin "null"; a page elsewhere has its own.
    assert_eq!(
        routed("GET", state, Some("null"), "main"),
        Err(Refused::Forbidden)
    );
    assert_eq!(routed("GET", state, None, "main"), Err(Refused::Forbidden));
    assert_eq!(
        routed("GET", state, Some("http://tauri.localhost"), "main"),
        Err(Refused::Forbidden)
    );
    assert_eq!(
        routed("GET", "clauseo-browser://evil.test/state", mac, "main"),
        Err(Refused::NotFound)
    );
    assert_eq!(
        routed("GET", "clauseo-browser://localhost/files", mac, "main"),
        Err(Refused::NotFound)
    );
    assert_eq!(routed("POST", state, mac, "main"), Err(Refused::Method));
    assert_eq!(
        routed(
            "GET",
            "clauseo-browser://localhost/frame?thread=nope",
            mac,
            "main"
        ),
        Err(Refused::NotFound)
    );
    assert_eq!(
        routed(
            "GET",
            "clauseo-browser://localhost/state?after=-1",
            mac,
            "main"
        ),
        Err(Refused::NotFound)
    );
}

#[test]
fn a_development_build_takes_its_dev_servers_origin_too() {
    let dev: Url = "http://localhost:1420".parse().unwrap();
    let uri: Uri = "clauseo-browser://localhost/state".parse().unwrap();
    assert_eq!(
        route(
            "GET",
            &uri,
            Some("http://localhost:1420"),
            "main",
            Some(&dev)
        ),
        Ok(Route::State { after: 0 })
    );
    assert_eq!(
        route("GET", &uri, Some("http://localhost:1420"), "main", None),
        Err(Refused::Forbidden)
    );
}
