use std::sync::Arc;

use tauri::Url;
use tauri::http::header::{
    ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE,
    REFERRER_POLICY, X_CONTENT_TYPE_OPTIONS,
};
use tauri::http::{Response, StatusCode};

use super::checks::{PageChecks, Posted};
use super::respond::{self, CHECK_CSP, FRAME_CSP, PAGE_ORIGINS, frame_csp};
use super::route::{AssetKind, FIXED_ASSETS, Refused, Route, is_navigable, is_token, route};
use super::{CHECK_HTML, FRAME_HTML, is_kind};

const TOKEN: &str = "0123456789abcdef0123456789abcdef";
const MAIN: &str = "main";
const CHECK: &str = "view-check";

fn get<'a>(path: &'a str, webview: &str) -> Result<Route<'a>, Refused> {
    route("GET", Some("localhost"), path, webview)
}

#[test]
fn the_frame_and_the_assets_answer_main_and_the_check_window() {
    for webview in [MAIN, CHECK] {
        assert_eq!(get("/frame", webview), Ok(Route::Frame));
        for (path, kind) in FIXED_ASSETS {
            assert_eq!(get(path, webview), Ok(Route::Asset(path, kind)), "{path}");
        }
        let font = "/fonts/AnekLatin-var-latin.woff2";
        assert_eq!(get(font, webview), Ok(Route::Asset(font, AssetKind::Font)));
    }
}

#[test]
fn the_fixed_assets_are_the_five_the_frame_loads() {
    let paths: Vec<&str> = FIXED_ASSETS.iter().map(|(path, _)| *path).collect();
    assert_eq!(
        paths,
        [
            "/view/frame.js",
            "/view/kit.js",
            "/view/tokens.css",
            "/view/kit.css",
            "/view/d3.js"
        ]
    );
}

#[test]
fn the_checks_routes_answer_the_check_window_only() {
    let top = format!("/check/{TOKEN}");
    let page = format!("/check/{TOKEN}/page");
    let report = format!("/check/{TOKEN}/report");
    assert_eq!(get(&top, CHECK), Ok(Route::CheckTop(TOKEN)));
    assert_eq!(get(&page, CHECK), Ok(Route::CheckPage(TOKEN)));
    assert_eq!(
        route("POST", Some("localhost"), &report, CHECK),
        Ok(Route::CheckReport(TOKEN))
    );
    for webview in [MAIN, "settings", "other"] {
        assert_eq!(get(&top, webview), Err(Refused::NotFound), "{webview}");
        assert_eq!(get(&page, webview), Err(Refused::NotFound), "{webview}");
        assert_eq!(
            route("POST", Some("localhost"), &report, webview),
            Err(Refused::NotFound),
            "{webview}"
        );
    }
}

#[test]
fn other_webviews_get_nothing() {
    for webview in ["settings", "other", ""] {
        assert_eq!(get("/frame", webview), Err(Refused::NotFound));
        assert_eq!(get("/view/kit.js", webview), Err(Refused::NotFound));
    }
}

#[test]
fn windows_host_form_is_served_and_no_other_host() {
    assert_eq!(
        route("GET", Some("clauseo-page.localhost"), "/frame", MAIN),
        Ok(Route::Frame)
    );
    for host in [
        None,
        Some("evil.test"),
        Some("localhost.evil.test"),
        Some("clauseo-page.localhost.evil.test"),
        Some("tauri.localhost"),
        Some(""),
    ] {
        assert_eq!(
            route("GET", host, "/frame", MAIN),
            Err(Refused::NotFound),
            "{host:?}"
        );
    }
}

#[test]
fn unknown_paths_are_404_whatever_the_method() {
    let cases = [
        "/",
        "",
        "/frame/",
        "/frame.html",
        "/Frame",
        "/fr%61me",
        "/frame/../frame",
        "/index.html",
        "/view/",
        "/view/other.js",
        "/view/../index.html",
        "/view/frame.js/",
        "/fonts/",
        "/fonts/.woff2",
        "/fonts/.hidden.woff2",
        "/fonts/x.woff",
        "/fonts/x.ttf",
        "/fonts/a/b.woff2",
        "/fonts/..%2Findex.woff2",
        "/fonts/a..b.woff2",
        "/fonts/a b.woff2",
        "/check",
        "/check/",
        "/check/0123",
        "/check/0123456789ABCDEF0123456789ABCDEF",
        "/check/0123456789abcdef0123456789abcdeg",
        "/check/0123456789abcdef0123456789abcdef0",
        "/check/0123456789abcdef0123456789abcdef/",
        "/check/0123456789abcdef0123456789abcdef/other",
        "/check/0123456789abcdef0123456789abcdef/page/",
        "/check/0123456789abcdef0123456789abcdef/report/x",
    ];
    for path in cases {
        for method in ["GET", "POST", "PUT", "HEAD"] {
            assert_eq!(
                route(method, Some("localhost"), path, CHECK),
                Err(Refused::NotFound),
                "{method} {path}"
            );
        }
    }
    let long = format!("/fonts/{}.woff2", "a".repeat(123));
    assert_eq!(get(&long, MAIN), Err(Refused::NotFound));
    let longest = format!("/fonts/{}.woff2", "a".repeat(122));
    assert!(get(&longest, MAIN).is_ok());
}

#[test]
fn a_known_path_with_another_method_is_405() {
    let top = format!("/check/{TOKEN}");
    let page = format!("/check/{TOKEN}/page");
    let report = format!("/check/{TOKEN}/report");
    for method in ["POST", "PUT", "DELETE", "HEAD", "OPTIONS", "get"] {
        for path in ["/frame", "/view/frame.js", "/fonts/a.woff2", &top, &page] {
            assert_eq!(
                route(method, Some("localhost"), path, CHECK),
                Err(Refused::MethodNotAllowed),
                "{method} {path}"
            );
        }
    }
    for method in ["GET", "PUT", "HEAD", "post"] {
        assert_eq!(
            route(method, Some("localhost"), &report, CHECK),
            Err(Refused::MethodNotAllowed),
            "{method}"
        );
    }
}

#[test]
fn only_the_frame_and_a_checks_top_page_are_pages() {
    assert!(is_navigable("/frame"));
    assert!(is_navigable(&format!("/check/{TOKEN}")));
    for path in [
        format!("/check/{TOKEN}/page"),
        format!("/check/{TOKEN}/report"),
        "/view/frame.js".to_owned(),
        "/fonts/a.woff2".to_owned(),
        "/".to_owned(),
        "/frame/".to_owned(),
    ] {
        assert!(!is_navigable(&path), "{path}");
    }
}

#[test]
fn a_token_is_32_lowercase_hex_digits() {
    assert!(is_token(TOKEN));
    for bad in [
        "",
        "0123456789abcdef0123456789abcde",
        "0123456789abcdef0123456789abcdef0",
        "0123456789ABCDEF0123456789abcdef",
        "0123456789abcdef0123456789abcdeg",
        "0123456789abcdef0123456789abcd\u{e9}",
    ] {
        assert!(!is_token(bad), "{bad}");
    }
}

/// The frame's policy, written out as the shared contract states it.
#[test]
fn the_frame_policy_is_the_contracts() {
    assert_eq!(
        FRAME_CSP,
        "default-src 'none'; \
         script-src 'unsafe-inline' clauseo-page: https://clauseo-page.localhost; \
         style-src 'unsafe-inline' clauseo-page: https://clauseo-page.localhost; \
         font-src clauseo-page: https://clauseo-page.localhost; \
         img-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; \
         worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; \
         frame-ancestors tauri://localhost https://tauri.localhost \
         clauseo-page: https://clauseo-page.localhost"
    );
}

#[test]
fn the_check_policy_reaches_only_its_own_scheme() {
    assert_eq!(
        CHECK_CSP,
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; \
         connect-src clauseo-page: https://clauseo-page.localhost; \
         frame-src clauseo-page: https://clauseo-page.localhost; \
         img-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; \
         frame-ancestors 'none'"
    );
}

#[test]
fn a_dev_build_lets_its_dev_url_frame_the_frame() {
    assert_eq!(frame_csp(None), FRAME_CSP);
    let dev = Url::parse("http://localhost:1420/").unwrap();
    assert_eq!(
        frame_csp(Some(&dev)),
        format!("{FRAME_CSP} http://localhost:1420")
    );
    let opaque = Url::parse("data:text/html,x").unwrap();
    assert_eq!(frame_csp(Some(&opaque)), FRAME_CSP);
}

/// `tauri.conf.json`'s app CSP lets the app frame exactly the scheme's origins.
#[test]
fn the_app_policy_frames_the_page_origins() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tauri.conf.json");
    let config: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let csp = config["app"]["security"]["csp"].as_str().unwrap();
    for directive in ["frame-src", "child-src"] {
        let found = csp
            .split("; ")
            .find(|part| part.starts_with(&format!("{directive} ")))
            .unwrap();
        assert_eq!(found, format!("{directive} 'self' {PAGE_ORIGINS}"));
    }
}

fn header<'a>(
    response: &'a Response<std::borrow::Cow<'static, [u8]>>,
    name: &str,
) -> Option<&'a str> {
    response
        .headers()
        .get(name)
        .map(|value| value.to_str().unwrap())
}

/// Every response's three headers, `no-cache` only on assets.
fn assert_base(response: &Response<std::borrow::Cow<'static, [u8]>>, cache: &str) {
    assert_eq!(
        header(response, X_CONTENT_TYPE_OPTIONS.as_str()),
        Some("nosniff")
    );
    assert_eq!(
        header(response, REFERRER_POLICY.as_str()),
        Some("no-referrer")
    );
    assert_eq!(header(response, "x-dns-prefetch-control"), Some("off"));
    assert_eq!(header(response, CACHE_CONTROL.as_str()), Some(cache));
}

/// Nothing serves `http://clauseo-page.localhost` (every window uses the https scheme), and a
/// `*.localhost` name reaches 127.0.0.1: no policy, the app's included, may name it.
#[test]
fn no_policy_names_the_http_form() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tauri.conf.json");
    let config = std::fs::read_to_string(path).unwrap();
    for (name, policy) in [
        ("frame", FRAME_CSP),
        ("check", CHECK_CSP),
        ("tauri.conf.json", config.as_str()),
        ("page origins", PAGE_ORIGINS),
    ] {
        assert!(!policy.contains("http://clauseo-page"), "{name}");
    }
    assert!(!frame_csp(None).contains("http://clauseo-page"));
}

#[test]
fn each_response_has_its_headers() {
    let frame = respond::frame(FRAME_HTML, None);
    assert_base(&frame, "no-store");
    assert_eq!(
        header(&frame, CONTENT_TYPE.as_str()),
        Some("text/html; charset=utf-8")
    );
    assert_eq!(
        header(&frame, CONTENT_SECURITY_POLICY.as_str()),
        Some(FRAME_CSP)
    );

    let check = respond::check_page(CHECK_HTML);
    assert_base(&check, "no-store");
    assert_eq!(
        header(&check, CONTENT_SECURITY_POLICY.as_str()),
        Some(CHECK_CSP)
    );

    let page = respond::pending_html("<p>x</p>");
    assert_base(&page, "no-store");
    assert_eq!(
        header(&page, CONTENT_TYPE.as_str()),
        Some("text/plain; charset=utf-8")
    );
    assert_eq!(
        header(&page, CONTENT_SECURITY_POLICY.as_str()),
        Some("default-src 'none'; sandbox")
    );
    assert_eq!(page.body().as_ref(), b"<p>x</p>");

    let script = respond::asset(b"x".to_vec(), AssetKind::Script);
    assert_base(&script, "no-cache");
    assert_eq!(
        header(&script, CONTENT_TYPE.as_str()),
        Some("text/javascript")
    );
    assert_eq!(header(&script, ACCESS_CONTROL_ALLOW_ORIGIN.as_str()), None);
    let style = respond::asset(b"x".to_vec(), AssetKind::Style);
    assert_eq!(header(&style, CONTENT_TYPE.as_str()), Some("text/css"));
    assert_eq!(header(&style, ACCESS_CONTROL_ALLOW_ORIGIN.as_str()), None);
    let font = respond::asset(b"x".to_vec(), AssetKind::Font);
    assert_base(&font, "no-cache");
    assert_eq!(header(&font, CONTENT_TYPE.as_str()), Some("font/woff2"));
    assert_eq!(
        header(&font, ACCESS_CONTROL_ALLOW_ORIGIN.as_str()),
        Some("*")
    );

    let json = respond::json("{\"done\":true}".to_owned());
    assert_base(&json, "no-store");
    assert_eq!(
        header(&json, CONTENT_TYPE.as_str()),
        Some("application/json")
    );

    for (refused, status) in [
        (Refused::NotFound, StatusCode::NOT_FOUND),
        (Refused::MethodNotAllowed, StatusCode::METHOD_NOT_ALLOWED),
    ] {
        let response = respond::refused(refused);
        assert_eq!(response.status(), status);
        assert_base(&response, "no-store");
        assert!(response.body().is_empty());
    }
}

/// The resolver's fallback for a missing path is `index.html`: never served as an asset.
#[test]
fn an_asset_is_served_only_with_its_own_type() {
    assert!(is_kind("text/javascript", AssetKind::Script));
    assert!(is_kind("text/css", AssetKind::Style));
    assert!(is_kind("font/woff2", AssetKind::Font));
    assert!(is_kind("Text/JavaScript; charset=utf-8", AssetKind::Script));
    for kind in [AssetKind::Script, AssetKind::Style, AssetKind::Font] {
        assert!(!is_kind("text/html", kind));
        assert!(!is_kind("", kind));
    }
    assert!(!is_kind("text/css", AssetKind::Script));
}

#[test]
fn the_frame_page_loads_the_starter_and_nothing_else() {
    assert!(FRAME_HTML.contains("<script src=\"/view/frame.js\"></script>"));
    assert_eq!(FRAME_HTML.matches("<script").count(), 1);
    assert!(!FRAME_HTML.contains("http"));
}

#[test]
fn the_check_page_seals_its_frame_and_posts_its_report() {
    assert!(CHECK_HTML.contains("frame.setAttribute(\"sandbox\", \"allow-scripts\")"));
    assert!(!CHECK_HTML.contains("allow-same-origin"));
    assert!(CHECK_HTML.contains("frame.src = \"/frame\""));
    assert!(CHECK_HTML.contains("event.origin !== \"null\""));
    assert!(CHECK_HTML.contains("event.source !== frame.contentWindow"));
    assert!(CHECK_HTML.contains("mode: \"check\""));
    assert!(CHECK_HTML.contains("base + \"/report\""));
    assert!(CHECK_HTML.contains("var READY_MS = 5000;"));
    assert!(!CHECK_HTML.contains("http"));
}

/// A check's routes, through the registry: once each, and gone with the check.
#[test]
fn a_checks_pages_are_served_once_and_go_with_it() {
    let checks: Arc<PageChecks<u32>> = Arc::new(PageChecks::default());
    let entry = checks.open(Arc::from("<p>page</p>")).unwrap();
    let token = entry.token().to_owned();
    assert!(is_token(&token));
    assert_eq!(
        checks.take_page(&token),
        None,
        "the page before the top page"
    );
    assert!(checks.take_top(&token));
    assert!(!checks.take_top(&token), "the top page twice");
    assert!(!entry.page_served());
    assert_eq!(checks.take_page(&token).as_deref(), Some("<p>page</p>"));
    assert!(entry.page_served());
    assert_eq!(checks.take_page(&token), None, "the page twice");
    assert!(!checks.take_top(TOKEN), "another token");
    drop(entry);
    assert_eq!(checks.len(), 0);
    assert!(!checks.take_top(&token));
}

#[test]
fn a_report_reaches_the_checker_only_while_it_waits() {
    let checks: Arc<PageChecks<u32>> = Arc::new(PageChecks::default());
    let entry = checks.open(Arc::from("x")).unwrap();
    let token = entry.token().to_owned();
    let early = checks.deliver(
        &token,
        Posted {
            body: b"1".to_vec(),
            answer: 1,
        },
    );
    assert_eq!(early.err().map(|posted| posted.answer), Some(1));
    let mut waiting = entry.arm();
    assert!(
        checks
            .deliver(
                &token,
                Posted {
                    body: b"2".to_vec(),
                    answer: 2
                }
            )
            .is_ok()
    );
    let posted = waiting.try_recv().unwrap().unwrap();
    assert_eq!((posted.body.as_slice(), posted.answer), (&b"2"[..], 2));
    let again = checks.deliver(
        &token,
        Posted {
            body: b"3".to_vec(),
            answer: 3,
        },
    );
    assert!(again.is_err(), "one report per wait");
    let unknown = checks.deliver(
        TOKEN,
        Posted {
            body: Vec::new(),
            answer: 4,
        },
    );
    assert!(unknown.is_err());
    let waiting = entry.arm();
    drop(entry);
    assert!(
        futures::executor::block_on(waiting).is_err(),
        "the wait ends with the check"
    );
}

#[test]
fn two_checks_have_two_tokens() {
    let checks: Arc<PageChecks<()>> = Arc::new(PageChecks::default());
    let one = checks.open(Arc::from("a")).unwrap();
    let two = checks.open(Arc::from("b")).unwrap();
    assert_ne!(one.token(), two.token());
    assert_eq!(checks.len(), 2);
}

/// The frame's starter page goes only to a webview whose `WebRTC` `no_webrtc::turn_off`
/// confirmed off: none before, and none after its window goes.
#[test]
fn the_frame_is_served_only_where_webrtc_is_off() {
    use super::webrtc_off;
    use crate::no_webrtc::Sealed;
    assert!(!webrtc_off(None, MAIN), "no record at all");
    let sealed = Sealed::default();
    assert!(!webrtc_off(Some(&sealed), MAIN));
    sealed.insert(MAIN);
    assert!(webrtc_off(Some(&sealed), MAIN));
    assert!(
        !webrtc_off(Some(&sealed), CHECK),
        "one window's switch is not another's"
    );
    sealed.insert(CHECK);
    sealed.remove(CHECK);
    assert!(!webrtc_off(Some(&sealed), CHECK));
}

/// Both windows that show views turn `WebRTC` off, and a check window that could not refuses
/// the page; the check window's retirement forgets its label.
#[test]
fn the_view_windows_turn_webrtc_off() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let read = |file: &str| std::fs::read_to_string(dir.join(file)).unwrap();
    let lib = read("lib.rs");
    let main_at = lib.find("fn open_main_window(").unwrap();
    assert!(lib[main_at..].contains("no_webrtc::turn_off(&sealed).await;"));
    let check = read("view_check.rs");
    assert!(check.contains(
        "if !crate::no_webrtc::turn_off(window.window()).await {\n        \
         // Dropped: retired like any other. The frame is not served there anyway.\n        \
         return could_not_check();"
    ));
    assert!(read("view_check/window.rs").contains("sealed.remove(window.label());"));
    assert!(read("page_scheme.rs").contains("if !webrtc_off(app.try_state::<Sealed>()"));
}
