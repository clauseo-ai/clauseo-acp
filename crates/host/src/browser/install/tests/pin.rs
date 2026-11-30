//! The download against this release's pin (`super::super::pin`), its cleanup, and the firm's
//! proxy: split from `tests.rs` for its length.

use clauseo_protocol::BrowserInstallFailure;
use clauseo_sandbox::Upstream;

use super::support::{Fake, VERSION, pin_of};
use super::{browsers, job, run_with};
use crate::browser::chrome::Platform;
use crate::browser::install::Cancel;
use crate::pipeline::tests::support::TempDir;
use crate::write;

/// The pinned copy already in place from an earlier start: the run calls no tool at all (no
/// network) and answers the copy there.
#[test]
fn the_pinned_copy_in_place_downloads_nothing() {
    let dir = TempDir::new("cft-current");
    let job = job(dir.path(), Platform::MacArm64);
    let (first, _) = run_with(&job, &Fake::working(), &Cancel::new());
    let first = first.unwrap();
    let again = Fake::working();
    let (second, states) = run_with(&job, &again, &Cancel::new());
    assert_eq!(second.unwrap(), first);
    assert_eq!(states, []);
    assert_eq!(again.calls(), Vec::<&str>::new());
}

/// A zip whose SHA-256 differs from the pin's is refused (`host_refused`), before it unpacks,
/// and nothing is left; one of the pin's size but other bytes is the hash's to catch.
#[test]
fn a_zip_that_is_not_the_pinned_one_is_refused() {
    let dir = TempDir::new("cft-hash");
    let tools = Fake::working();
    let mut other = tools.zip.clone();
    if let Some(last) = other.last_mut() {
        *last ^= 1;
    }
    let mut pinned = job(dir.path(), Platform::MacArm64);
    pinned.pin = Some(pin_of(&other));
    let (result, _) = run_with(&pinned, &tools, &Cancel::new());
    let failure = result.unwrap_err();
    assert_eq!(
        failure.code,
        BrowserInstallFailure::HostRefused,
        "{failure:?}"
    );
    assert!(failure.message.contains("SHA-256"), "{}", failure.message);
    assert_eq!(tools.calls(), ["download"]);
    assert_eq!(browsers(dir.path()), Vec::<String>::new());
}

/// A zip whose size differs from the pin's is refused (`size_mismatch`), though it matched its
/// own `Content-Length`.
#[test]
fn a_zip_of_another_size_than_the_pin_is_refused() {
    let dir = TempDir::new("cft-pin-size");
    let tools = Fake::working();
    let mut pinned = job(dir.path(), Platform::MacArm64);
    let mut pin = pin_of(&tools.zip);
    pin.size += 1;
    pinned.pin = Some(pin);
    let (result, _) = run_with(&pinned, &tools, &Cancel::new());
    assert_eq!(
        result.unwrap_err().code,
        BrowserInstallFailure::SizeMismatch
    );
    assert_eq!(browsers(dir.path()), Vec::<String>::new());
}

/// Every other copy goes once the pinned one is in place: no session of this host runs any but
/// the pinned (`chrome::find` takes no other); a folder that is no version stays.
#[test]
fn only_the_pinned_copy_stays() {
    let dir = TempDir::new("cft-prune");
    let folder = dir.path().join("app").join("browsers");
    for old in ["chrome-157.0.1.1", "chrome-159.0.2.1", "chrome-latest"] {
        write::create_dir_all(&folder.join(old)).unwrap();
    }
    let (result, _) = run_with(
        &job(dir.path(), Platform::MacArm64),
        &Fake::working(),
        &Cancel::new(),
    );
    result.unwrap();
    assert_eq!(
        browsers(dir.path()),
        [&format!("chrome-{VERSION}"), "chrome-latest"]
    );
}

/// The zip's request takes the firm's route: a fixed proxy goes to curl as `--proxy`, straight
/// as none; a setting that does not read downloads nothing (`network`), never around the proxy.
#[test]
fn the_download_goes_through_the_firms_proxy() {
    let dir = TempDir::new("cft-proxy");
    let tools = Fake::working();
    let mut proxied = job(dir.path(), Platform::MacArm64);
    proxied.upstream = Some(Upstream::Fixed(
        url::Url::parse("http://proxy.firm.example:3128").unwrap(),
    ));
    run_with(&proxied, &tools, &Cancel::new()).0.unwrap();
    assert_eq!(
        *tools.proxies.lock().unwrap(),
        [Some("http://proxy.firm.example:3128".to_owned())]
    );
    let straight = Fake::working();
    let dir = TempDir::new("cft-direct");
    run_with(
        &job(dir.path(), Platform::MacArm64),
        &straight,
        &Cancel::new(),
    )
    .0
    .unwrap();
    assert_eq!(*straight.proxies.lock().unwrap(), [None]);
    let unread = Fake::working();
    let dir = TempDir::new("cft-proxy-refused");
    let mut refused = job(dir.path(), Platform::MacArm64);
    refused.upstream = None;
    let failure = run_with(&refused, &unread, &Cancel::new()).0.unwrap_err();
    assert_eq!(failure.code, BrowserInstallFailure::Network);
    assert_eq!(unread.calls(), Vec::<&str>::new());
}
