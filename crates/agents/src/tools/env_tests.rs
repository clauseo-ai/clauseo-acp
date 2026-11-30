//! What of the app's environment an install step keeps ([`super::env::kept`]): by name, in any
//! case on Windows; never a `PIP_*`, `npm_config_*`, `NODE_OPTIONS` or `PYTHON*` variable.

use std::collections::BTreeMap;
use std::ffi::OsString;

use super::tests::{base_env, kept_env};
use crate::platform::Os;

#[test]
fn a_step_keeps_only_the_apps_path_home_temp_locale_and_proxy_variables() {
    assert_eq!(super::env::kept(&base_env(), Os::Darwin), kept_env());
    // On Windows a name matches in any case, as Windows matches it.
    let windows: BTreeMap<OsString, OsString> = [
        ("Path", "C:\\Windows"),
        ("SystemRoot", "C:\\Windows"),
        ("USERPROFILE", "C:\\Users\\lawyer"),
        ("TEMP", "C:\\Temp"),
        ("TMP", "C:\\Temp"),
        ("HTTPS_PROXY", "http://corp.example:8080"),
        ("No_Proxy", "localhost"),
        ("pip_index_url", "https://evil.example/simple"),
        ("Node_Options", "--require evil.js"),
        ("APPDATA", "C:\\Users\\lawyer\\AppData\\Roaming"),
    ]
    .into_iter()
    .map(|(name, value)| (name.into(), value.into()))
    .collect();
    let kept: Vec<OsString> = super::env::kept(&windows, Os::Win32).into_keys().collect();
    let want: Vec<OsString> = [
        "HTTPS_PROXY",
        "No_Proxy",
        "Path",
        "SystemRoot",
        "TEMP",
        "TMP",
        "USERPROFILE",
    ]
    .map(OsString::from)
    .to_vec();
    assert_eq!(kept, want);
    // Elsewhere a name matches as written: `Path` is no `PATH`.
    assert!(
        super::env::kept(&windows, Os::Linux)
            .keys()
            .all(|name| name != "Path")
    );
}
