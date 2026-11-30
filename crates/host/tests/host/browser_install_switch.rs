//! The browser's switch, the firm's policy and the Mac's own download (run 2): turning the
//! switch off stops a download that runs, and leaves no working folder behind; a policy that
//! keeps the browser off means no download, and on a block no copy; the firm's proxy routes it.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use clauseo_host::HostConfig;
use clauseo_protocol::{
    BrowserInstallFailure, BrowserInstallState, HostCommand, ToolsPatch, ToolsUnavailableReason,
};
use clauseo_settings::chromium_policy::{Found, RemoteDebugging, RemoteDebuggingPolicy};

use super::{Fake, browsers, pinned, roots, states, subscribe};
use crate::support::Dir;

/// The download the host started by itself runs; the lawyer turns the browser off: it ends as
/// `Failed { cancelled }` with `browsers/` empty, and nothing starts again.
#[test]
fn turning_the_browser_off_stops_a_running_download() {
    let dir = Dir::new("browser_install_switch_off", &[]);
    let (tools, handles) = Fake::new(true);
    let found = roots(&dir);
    let host = dir.start_with(0, move |config: HostConfig| {
        config
            .with_browser_install_tools(tools)
            .with_browser_pin(pinned())
            .with_chrome_roots(found)
            .with_browser_auto_install(true)
    });
    let mut sub = subscribe(&host);
    handles
        .starts
        .recv_timeout(Duration::from_secs(30))
        .unwrap();
    host.ok(HostCommand::SetToolSettings {
        patch: ToolsPatch {
            browser: Some(false),
            ..ToolsPatch::default()
        },
    });
    let last = states(&mut sub).pop();
    assert!(
        matches!(
            last,
            Some(BrowserInstallState::Failed {
                code: BrowserInstallFailure::Cancelled,
                ..
            })
        ),
        "{last:?}"
    );
    assert_eq!(browsers(&dir), Vec::<String>::new());
    assert!(
        handles
            .starts
            .recv_timeout(Duration::from_millis(300))
            .is_err()
    );
    host.shutdown();
}

/// The next browser availability on `sub`, skipping other events.
fn availability(
    sub: &mut clauseo_host::AppSubscription,
) -> Option<clauseo_protocol::ToolsUnavailableReason> {
    crate::support::wait("the browser's availability", async {
        loop {
            let item = futures::StreamExt::next(sub)
                .await
                .expect("the app stream ended");
            if let clauseo_protocol::HostEvent::BrowserAvailability { reason } =
                crate::settings::decode(&item)
            {
                return reason;
            }
        }
    })
}

/// The host's own download with the firm's policy `found`, and a pinned copy already there:
/// what the browser's availability then says, whether a download started, and what
/// `browsers/` holds.
fn with_policy(
    name: &str,
    found: Found,
) -> (
    Option<clauseo_protocol::ToolsUnavailableReason>,
    bool,
    Vec<String>,
) {
    let dir = Dir::new(name, &[]);
    let copy = dir.data().join("app").join("browsers").join(format!(
        "chrome-{}",
        clauseo_host::browser::pin::CFT_VERSION
    ));
    crate::write::create_dir_all(&copy);
    let (tools, handles) = Fake::new(false);
    let found_roots = roots(&dir);
    let host = dir.start_with(0, move |config: HostConfig| {
        config
            .with_browser_install_tools(tools)
            .with_browser_pin(pinned())
            .with_chrome_roots(found_roots)
            .with_remote_debugging_policy(Arc::new(crate::browser_policy::Says(found)))
            .with_browser_auto_install(true)
    });
    let mut sub = subscribe(&host);
    let said = availability(&mut sub);
    let started = handles
        .starts
        .recv_timeout(Duration::from_millis(300))
        .is_ok();
    let left = browsers(&dir);
    host.shutdown();
    (said, started, left)
}

/// A firm's policy that turns remote debugging off: nothing downloads, the copy there goes,
/// and the browser's availability says the policy blocks it.
#[test]
fn a_blocking_policy_downloads_nothing_and_keeps_no_copy() {
    let (said, started, left) = with_policy("browser_install_blocked", Found::Disallowed);
    assert_eq!(said, Some(ToolsUnavailableReason::BrowserBlockedByPolicy));
    assert!(!started, "a download started");
    assert_eq!(left, Vec::<String>::new());
}

/// A place of the policy that can't be read: nothing downloads, but the copy stays (the next
/// read may pass), and the availability says the policy wasn't read.
#[test]
fn an_unreadable_policy_downloads_nothing_and_keeps_the_copy() {
    let (said, started, left) = with_policy(
        "browser_install_unreadable",
        Found::Unreadable("denied".to_owned()),
    );
    assert_eq!(said, Some(ToolsUnavailableReason::BrowserPolicyUnreadable));
    assert!(!started, "a download started");
    assert_eq!(
        left,
        [format!(
            "chrome-{}",
            clauseo_host::browser::pin::CFT_VERSION
        )]
    );
}

/// A firm's policy that says false until IT lifts it (`lifted`), then nothing.
#[derive(Debug, Default)]
struct Lifts {
    lifted: AtomicBool,
}

impl RemoteDebuggingPolicy for Lifts {
    fn read(&self) -> RemoteDebugging {
        let found = if self.lifted.load(Ordering::SeqCst) {
            Found::Absent
        } else {
            Found::Disallowed
        };
        crate::browser_policy::Says(found).read()
    }
}

/// The policy held the download; IT lifts it and the lawyer presses Try again: the clean
/// re-read starts the download then, not at Clauseo's next start.
#[test]
fn a_lifted_policy_starts_the_held_download_on_the_clean_reread() {
    let dir = Dir::new("browser_install_lifted", &[]);
    let (tools, handles) = Fake::new(false);
    let found_roots = roots(&dir);
    let policy = Arc::new(Lifts::default());
    let read = Arc::clone(&policy);
    let host = dir.start_with(0, move |config: HostConfig| {
        config
            .with_browser_install_tools(tools)
            .with_browser_pin(pinned())
            .with_chrome_roots(found_roots)
            .with_remote_debugging_policy(read)
            .with_browser_auto_install(true)
    });
    let mut sub = subscribe(&host);
    assert_eq!(
        availability(&mut sub),
        Some(ToolsUnavailableReason::BrowserBlockedByPolicy)
    );
    assert!(
        handles
            .starts
            .recv_timeout(Duration::from_millis(300))
            .is_err(),
        "a download started under the block"
    );
    policy.lifted.store(true, Ordering::SeqCst);
    host.ok(HostCommand::RecheckBrowserPolicy {});
    handles
        .starts
        .recv_timeout(Duration::from_secs(30))
        .expect("no download after the clean re-read");
    host.shutdown();
}

/// The firm's `network.upstream_proxy` routes the host's own download, as it does the block
/// list's: the download is handed that proxy.
#[test]
fn the_firms_proxy_routes_the_download() {
    let dir = Dir::new("browser_install_proxy", &[]);
    dir.set_settings(
        &[],
        serde_json::json!({"network": {"upstream_proxy": "http://proxy.firm.example:3128"}}),
    );
    let (tools, handles) = Fake::new(false);
    let fake = Arc::clone(&tools);
    let found = roots(&dir);
    let host = dir.start_with(0, move |config: HostConfig| {
        config
            .with_browser_install_tools(tools)
            .with_browser_pin(pinned())
            .with_chrome_roots(found)
            .with_browser_auto_install(true)
    });
    handles
        .starts
        .recv_timeout(Duration::from_secs(30))
        .unwrap();
    host.shutdown();
    assert_eq!(
        *fake.proxies.lock().unwrap(),
        [Some("http://proxy.firm.example:3128".to_owned())]
    );
}
