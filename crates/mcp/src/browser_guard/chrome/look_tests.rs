use std::path::Path;

use super::{Os, is_edge, major_of, plist_value, user_agent_arg};

#[test]
fn the_user_agent_is_a_visible_chromes_of_the_same_major_with_no_headless_word() {
    let mac = user_agent_arg(157, Os::Mac, false);
    assert_eq!(
        mac,
        "--user-agent=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 \
         (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36"
    );
    let edge = user_agent_arg(150, Os::Windows, true);
    assert!(edge.contains("(Windows NT 10.0; Win64; x64)"), "{edge}");
    assert!(
        edge.ends_with("Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0"),
        "{edge}"
    );
    for os in [Os::Mac, Os::Windows, Os::Linux] {
        assert!(!user_agent_arg(157, os, false).contains("Headless"));
    }
}

#[test]
fn the_major_version_is_read_from_a_bundles_plist() {
    let plist = "<dict>\n\t<key>CFBundleName</key>\n\t<string>Chrome</string>\n\
        \t<key>CFBundleShortVersionString</key>\n\t<string>157.0.8103.50</string>\n</dict>";
    let version = plist_value(plist, "CFBundleShortVersionString").unwrap();
    assert_eq!(version, "157.0.8103.50");
    assert_eq!(major_of(&version), Some(157));
    assert_eq!(plist_value(plist, "CFBundleVersionMissing"), None);
    assert_eq!(major_of("not.a.version"), None);
    assert_eq!(major_of("3.0.0.1"), None, "no Chrome is that old");
}

#[test]
fn edge_is_told_by_its_program_name() {
    assert!(is_edge(Path::new(
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
    )));
    assert!(!is_edge(Path::new(
        "C:/Program Files/Google/Chrome/Application/chrome.exe"
    )));
    assert!(!is_edge(Path::new(
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    )));
}

/// This Mac's Chrome, where it is installed: the version comes out of its real bundle.
#[cfg(target_os = "macos")]
#[test]
fn an_installed_chromes_major_is_found_when_it_is_there() {
    let chrome = Path::new("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
    if chrome.is_file() {
        assert!(super::major_version(chrome).is_some_and(|major| major > 100));
    }
}
