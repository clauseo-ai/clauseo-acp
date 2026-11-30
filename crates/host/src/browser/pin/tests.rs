use super::super::chrome::{Platform, version};
use super::super::install::system::CURL_FLAGS;
use super::{CFT_VERSION, CFT_ZIPS, DOWNLOAD_BASE, for_platform, zip_url};

/// Every machine the download serves has exactly one pinned zip, and every pinned zip a machine:
/// the code's platforms and the pin never part.
#[test]
fn each_machine_with_a_download_has_one_pin_and_each_pin_a_machine() {
    let machines = [
        Platform::MacArm64,
        Platform::MacX64,
        Platform::WindowsX64,
        Platform::WindowsArm64,
        Platform::Linux,
        Platform::Other,
    ];
    let served: Vec<&str> = machines.iter().filter_map(|m| m.cft_name()).collect();
    let pinned: Vec<&str> = CFT_ZIPS.iter().map(|zip| zip.platform).collect();
    assert_eq!(served, pinned);
    for machine in machines {
        assert_eq!(
            machine.cft_name().and_then(for_platform).is_some(),
            machine.cft_name().is_some(),
            "{machine:?}"
        );
    }
}

/// The pin is well formed: a dotted version, a 64-digit lower case SHA-256, a size curl's cap
/// lets through, and Google's address for the version and machine.
#[test]
fn the_pin_is_well_formed() {
    assert!(version(CFT_VERSION).is_some_and(|parts| parts.len() == 4));
    let cap: u64 = CURL_FLAGS
        .iter()
        .position(|flag| *flag == "--max-filesize")
        .and_then(|at| CURL_FLAGS.get(at + 1))
        .and_then(|cap| cap.parse().ok())
        .unwrap();
    for zip in CFT_ZIPS {
        assert_eq!(zip.sha256.len(), 64, "{zip:?}");
        assert!(
            zip.sha256
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
            "{zip:?}"
        );
        assert!(zip.size > 0 && zip.size <= cap, "{zip:?}");
        let pinned = for_platform(zip.platform).unwrap();
        assert_eq!(pinned.version, CFT_VERSION);
        assert_eq!(pinned.size, zip.size);
        assert_eq!(pinned.sha256, zip.sha256);
        assert_eq!(
            pinned.url,
            format!(
                "{DOWNLOAD_BASE}{CFT_VERSION}/{p}/chrome-{p}.zip",
                p = zip.platform
            )
        );
        assert_eq!(pinned.url, zip_url(zip.platform));
    }
    assert!(DOWNLOAD_BASE.starts_with("https://storage.googleapis.com/"));
}
