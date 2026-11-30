//! The browser's switch and the Mac's own download (run 2): turning the switch off stops a
//! download that runs, and leaves no working folder behind.

use std::time::Duration;

use clauseo_host::HostConfig;
use clauseo_protocol::{BrowserInstallFailure, BrowserInstallState, HostCommand, ToolsPatch};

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
