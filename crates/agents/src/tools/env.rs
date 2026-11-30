//! The environment an install step starts from: the few variables of the app's own that a
//! runtime needs to find its home, its temporary folder, its locale and the network, and nothing
//! else. The launcher clears the inherited environment, so a `PIP_*`, `npm_config_*`,
//! `NODE_OPTIONS` or `PYTHON*` variable of the lawyer's never reaches npm or pip; each step then
//! adds its own (`install.rs`).

use std::collections::BTreeMap;
use std::ffi::OsString;

use crate::platform::Os;

/// The variables kept by name: on Windows in any case, as Windows matches them.
const KEPT: [&str; 9] = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "LANGUAGE",
];

/// The proxy variables, kept in any case on every OS: curl's convention, which npm and pip
/// follow, reads both `https_proxy` and `HTTPS_PROXY`.
const PROXY: [&str; 4] = ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"];

/// The locale variables' prefix (`LC_ALL`, `LC_CTYPE`, ...).
const LOCALE: &str = "LC_";

/// What of `base` (the app's environment) a step starts from.
pub(crate) fn kept(base: &BTreeMap<OsString, OsString>, os: Os) -> BTreeMap<OsString, OsString> {
    base.iter()
        .filter(|(name, _)| name.to_str().is_some_and(|name| allowed(name, os)))
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect()
}

fn allowed(name: &str, os: Os) -> bool {
    let upper = name.to_ascii_uppercase();
    let by_name = match os {
        Os::Win32 => upper.as_str(),
        Os::Darwin | Os::Linux => name,
    };
    KEPT.contains(&by_name) || by_name.starts_with(LOCALE) || PROXY.contains(&upper.as_str())
}
