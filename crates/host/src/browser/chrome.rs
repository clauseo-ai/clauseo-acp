//! Which Chrome a session's browser runs (S27, "Which Chrome"; decision record 0029). The host
//! looks on the launch-prep thread, never on the actor, and fills `{browser_executable}` with
//! what it found. None found is `BrowserNotInstalled`. On macOS and Linux the launch prep asks
//! the firm's Chrome, Edge, Chromium and (on macOS) Brave policy (`super::rd_policy`) before it
//! looks, so nothing here runs when that blocks; on Windows it asks each browser's own policy over
//! [`windows_installed`]. Nothing found is kept: every launch looks again, so a browser installed
//! while Clauseo runs is there for the next conversation.
//!
//! On macOS only Chrome for Testing that Clauseo downloaded into
//! `<app data>/browsers/chrome-<version>/` (`super::install`, which the host keeps current from
//! its start), the highest version first and none below [`MIN_CFT_VERSION`], with the binary
//! where the Chrome for Testing zip puts it; otherwise none. Never the lawyer's own Google
//! Chrome, Edge, Brave or Chromium (decision record 0029, run 2): an installed Chrome updates and
//! tidies its own bundle as it starts, and macOS charged that to Clauseo, which started it, as
//! "Clauseo wants to manage apps".
//!
//! On Windows, in this order, and only from Program Files:
//! 1. Microsoft Edge (`%ProgramFiles(x86)%`, then `%ProgramFiles%`, with
//!    `\Microsoft\Edge\Application\msedge.exe`), while [`EDGE_ALLOWED`] is true.
//! 2. Google Chrome (`%ProgramFiles%`, then `%ProgramFiles(x86)%`, with
//!    `\Google\Chrome\Application\chrome.exe`).
//! 3. Otherwise none.
//!
//! Never a per-user Chrome (`%LOCALAPPDATA%`) and never Chrome for Testing on Windows: the guard
//! drives the browser over a `DevTools` pipe, and Chrome's own sandbox cannot start a browser from
//! a per-user folder, whose ACL lacks ALL APPLICATION PACKAGES (a Windows 11 test of Chrome for
//! Testing showed "cannot access executable"; a per-user Chrome install sits under the same
//! folder rules, so it is taken to fail the same way, not tried). Program Files installs work.
//! A per-user Chrome is still looked for, to tell the lawyer why it is not used
//! ([`WindowsBrowsers::per_user_chrome`], `BrowserPerUserChromeOnly`) rather than to install
//! what they already have.
//!
//! On Linux (development and CI only) the host takes `/usr/bin/google-chrome`, then
//! `/usr/bin/chromium`.
//!
//! On macOS every app is taken only from a real bundle (no link) whose `Contents/Info.plist`
//! says the expected `CFBundleIdentifier` ([`MAC_BUNDLE_IDS`]), so a folder or a link dressed up
//! with a browser's name does not pick another program.
//!
//! Every root comes in through [`ChromeRoots`], so the tests use fixture folders.

use std::path::{Path, PathBuf};

use clauseo_settings::chromium_policy::Browser;

/// Whether the host takes Microsoft Edge on Windows, where it is the first browser looked for.
/// It was false while G17 item 4 had not shown that Edge works with agent-browser (its issues
/// #177 and #1867). That reason was agent-browser's, not the sandbox's or the guard's:
/// agent-browser's own search never finds Edge, but it launches any Chromium it is given as
/// `AGENT_BROWSER_EXECUTABLE_PATH`, which the host passes. Edge comes first since a Windows 11
/// test showed it starts over the guard's `DevTools` pipe from Program Files, where Edge always
/// installs itself; Chrome may be a per-user install, which cannot. Off, Windows has only a
/// Program Files Chrome.
pub const EDGE_ALLOWED: bool = true;

/// macOS: the `CFBundleIdentifier` each app the host takes must have, by its bundle's name.
pub const MAC_BUNDLE_IDS: [(&str, &str); 1] = [(
    "Google Chrome for Testing.app",
    "com.google.chrome.for.testing",
)];

/// The largest `Info.plist` read for a bundle's id; a larger one is no browser's.
const MAX_INFO_PLIST: u64 = 1024 * 1024;

/// The lowest Chrome for Testing version the host takes, and downloads: Stable on 2026-11-30
/// (158.0.8127.88) by its major. A copy below it is passed over, and a version list whose Stable
/// is below it is refused. The one home of the pin; raise it on purpose, with a release.
pub const MIN_CFT_VERSION: &str = "158.0.0.0";

/// The folder under the app data folder that holds Chrome for Testing downloads.
pub const BROWSERS_DIR: &str = "browsers";

/// The prefix of one Chrome for Testing download's folder: `chrome-<version>`.
pub const CFT_PREFIX: &str = "chrome-";

/// The machine the host looks on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    /// macOS on Apple silicon.
    MacArm64,
    /// macOS on Intel.
    MacX64,
    /// Windows on x64.
    WindowsX64,
    /// Windows on ARM64.
    WindowsArm64,
    /// Linux, for development and CI.
    Linux,
    /// Any other system: no browser.
    Other,
}

impl Platform {
    /// Whether this is macOS, where an app must be its expected bundle ([`MAC_BUNDLE_IDS`]).
    pub fn is_mac(self) -> bool {
        matches!(self, Self::MacArm64 | Self::MacX64)
    }

    /// The machine this host was built for.
    pub fn current() -> Self {
        if cfg!(target_os = "macos") {
            if cfg!(target_arch = "aarch64") {
                Self::MacArm64
            } else {
                Self::MacX64
            }
        } else if cfg!(windows) {
            if cfg!(target_arch = "aarch64") {
                Self::WindowsArm64
            } else {
                Self::WindowsX64
            }
        } else if cfg!(target_os = "linux") {
            Self::Linux
        } else {
            Self::Other
        }
    }

    /// Windows, x64 or ARM64.
    pub fn is_windows(self) -> bool {
        matches!(self, Self::WindowsX64 | Self::WindowsArm64)
    }

    /// Chrome for Testing's name for this platform in its version list and its zip
    /// (`chrome-<name>.zip`), or `None` where Clauseo downloads no Chrome for Testing: macOS
    /// only. Never on Windows, where it would sit in a per-user folder that Chrome's sandbox
    /// cannot start a piped browser from (the module doc), so the download is refused there.
    pub fn cft_name(self) -> Option<&'static str> {
        match self {
            Self::MacArm64 => Some("mac-arm64"),
            Self::MacX64 => Some("mac-x64"),
            Self::WindowsX64 | Self::WindowsArm64 | Self::Linux | Self::Other => None,
        }
    }

    /// The Chrome for Testing binary inside one download's folder, as the zip lays it out, or
    /// `None` where Clauseo uses no Chrome for Testing.
    pub(crate) fn cft_binary(self) -> Option<PathBuf> {
        let mac = |folder: &str| {
            Path::new(folder)
                .join("Google Chrome for Testing.app")
                .join("Contents")
                .join("MacOS")
                .join("Google Chrome for Testing")
        };
        match self {
            Self::MacArm64 => Some(mac("chrome-mac-arm64")),
            Self::MacX64 => Some(mac("chrome-mac-x64")),
            Self::WindowsX64 | Self::WindowsArm64 | Self::Linux | Self::Other => None,
        }
    }
}

/// Where the host looks. Production takes them from the system ([`ChromeRoots::system`]);
/// tests point each at a fixture folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChromeRoots {
    /// The machine.
    pub platform: Platform,
    /// The file system root for absolute paths: `/` on macOS and Linux. On macOS
    /// `Applications/...` is looked for under it, on Linux `usr/bin/...`.
    pub root: PathBuf,
    /// macOS: the home folder, for `~/Applications`.
    pub home: Option<PathBuf>,
    /// Windows: `%ProgramFiles%`.
    pub program_files: Option<PathBuf>,
    /// Windows: `%ProgramFiles(x86)%`.
    pub program_files_x86: Option<PathBuf>,
    /// Windows: `%LOCALAPPDATA%`, only to find a per-user Chrome that is never taken.
    pub local_app_data: Option<PathBuf>,
    /// Clauseo's app data folder, which holds `browsers/`.
    pub app_data: PathBuf,
}

impl ChromeRoots {
    /// This machine's roots, with `app_data` the host's data folder. Reads the environment
    /// (`HOME`, `ProgramFiles`, `ProgramFiles(x86)`, `LOCALAPPDATA`), so it runs off the actor
    /// with the rest of the launch prep.
    pub fn system(app_data: &Path) -> Self {
        let var = |name: &str| {
            std::env::var_os(name)
                .filter(|value| !value.is_empty())
                .map(PathBuf::from)
        };
        Self {
            platform: Platform::current(),
            root: PathBuf::from("/"),
            home: var("HOME"),
            program_files: var("ProgramFiles"),
            program_files_x86: var("ProgramFiles(x86)"),
            local_app_data: var("LOCALAPPDATA"),
            app_data: app_data.to_owned(),
        }
    }

    /// Windows' places for Microsoft Edge, in order: `%ProgramFiles(x86)%` (where Edge installs
    /// itself), then `%ProgramFiles%`. None on any other machine.
    pub fn edge(&self) -> Vec<PathBuf> {
        if !self.platform.is_windows() {
            return Vec::new();
        }
        let edge_exe = Path::new("Microsoft")
            .join("Edge")
            .join("Application")
            .join("msedge.exe");
        [&self.program_files_x86, &self.program_files]
            .into_iter()
            .flatten()
            .map(|base| base.join(&edge_exe))
            .collect()
    }

    /// The places to look for an installed Chrome, in order: on Windows after Edge and from
    /// Program Files only, on Linux `/usr/bin`. None on macOS, which takes Chrome for Testing
    /// alone.
    fn installed(&self) -> Vec<PathBuf> {
        let chrome_exe = Path::new("Google")
            .join("Chrome")
            .join("Application")
            .join("chrome.exe");
        match self.platform {
            Platform::WindowsX64 | Platform::WindowsArm64 => {
                [&self.program_files, &self.program_files_x86]
                    .into_iter()
                    .flatten()
                    .map(|base| base.join(&chrome_exe))
                    .collect()
            }
            Platform::Linux => ["google-chrome", "chromium"]
                .into_iter()
                .map(|name| self.root.join("usr").join("bin").join(name))
                .collect(),
            Platform::MacArm64 | Platform::MacX64 | Platform::Other => Vec::new(),
        }
    }
}

/// The Chrome this machine offers, or `None` (`BrowserNotInstalled`). File system calls: off
/// the actor.
pub fn find(roots: &ChromeRoots) -> Option<PathBuf> {
    find_with(roots, EDGE_ALLOWED)
}

/// [`find`] with Windows' Edge switch given, so its test covers both values.
fn find_with(roots: &ChromeRoots, edge_allowed: bool) -> Option<PathBuf> {
    if roots.platform.is_windows() {
        return windows_installed_with(roots, edge_allowed)
            .usable
            .into_iter()
            .next()
            .map(|(_, path)| path);
    }
    if roots.platform.is_mac() {
        return chrome_for_testing(roots);
    }
    let usable = |path: &PathBuf| usable(roots.platform, path);
    roots.installed().into_iter().find(usable)
}

/// Whether `binary` can be taken: a regular file and, on macOS, inside its expected bundle.
fn usable(platform: Platform, binary: &Path) -> bool {
    is_file(binary) && (!platform.is_mac() || in_expected_bundle(binary))
}

/// Whether `binary`, at `<name>.app/Contents/MacOS/<binary>`, sits in a bundle that is a real
/// folder (a link is passed over: `symlink_metadata` does not follow it) whose `Info.plist`
/// gives the `CFBundleIdentifier` [`MAC_BUNDLE_IDS`] expects for `<name>.app`.
fn in_expected_bundle(binary: &Path) -> bool {
    let Some(bundle) = binary.ancestors().nth(3) else {
        return false;
    };
    let expected = bundle.file_name().and_then(|name| {
        MAC_BUNDLE_IDS
            .iter()
            .find(|(app, _)| name == *app)
            .map(|(_, id)| *id)
    });
    let Some(expected) = expected else {
        return false;
    };
    std::fs::symlink_metadata(bundle).is_ok_and(|meta| meta.is_dir())
        && bundle_id(&bundle.join("Contents").join("Info.plist")).as_deref() == Some(expected)
}

/// The `CFBundleIdentifier` of an `Info.plist` (XML or binary), or `None` when it is missing,
/// larger than [`MAX_INFO_PLIST`], not a property list dictionary, or holds no string id.
fn bundle_id(info: &Path) -> Option<String> {
    let meta = std::fs::metadata(info).ok()?;
    if !meta.is_file() || meta.len() > MAX_INFO_PLIST {
        return None;
    }
    plist::Value::from_file(info)
        .ok()?
        .into_dictionary()?
        .remove("CFBundleIdentifier")?
        .into_string()
}

/// What Windows has: the browsers the host can take, and a Chrome it found but cannot use.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WindowsBrowsers {
    /// Each browser installed, in the order the host takes them, with whose policy it reads:
    /// Edge (while [`EDGE_ALLOWED`]), then Google Chrome, each from Program Files only and at
    /// most once.
    pub usable: Vec<(Browser, PathBuf)>,
    /// A Google Chrome installed for this user only,
    /// `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe`: present but not usable (the
    /// module doc). Never taken; with nothing usable, the lawyer is told why
    /// (`BrowserPerUserChromeOnly`).
    pub per_user_chrome: Option<PathBuf>,
}

/// On Windows, the browsers installed ([`WindowsBrowsers`]). The launch prep takes the first
/// usable one the firm's policy leaves on (`super::rd_policy`). Empty on any other machine. File
/// system calls: off the actor.
pub fn windows_installed(roots: &ChromeRoots) -> WindowsBrowsers {
    windows_installed_with(roots, EDGE_ALLOWED)
}

/// [`windows_installed`] with the Edge switch given.
fn windows_installed_with(roots: &ChromeRoots, edge_allowed: bool) -> WindowsBrowsers {
    if !roots.platform.is_windows() {
        return WindowsBrowsers::default();
    }
    let edge = edge_allowed
        .then(|| roots.edge())
        .into_iter()
        .flatten()
        .find(|path| is_file(path))
        .map(|path| (Browser::Edge, path));
    let chrome = roots
        .installed()
        .into_iter()
        .find(|path| is_file(path))
        .map(|path| (Browser::Chrome, path));
    let per_user_chrome = roots
        .local_app_data
        .as_ref()
        .map(|base| {
            base.join("Google")
                .join("Chrome")
                .join("Application")
                .join("chrome.exe")
        })
        .filter(|path| is_file(path));
    WindowsBrowsers {
        usable: edge.into_iter().chain(chrome).collect(),
        per_user_chrome,
    }
}

/// The highest-versioned Chrome for Testing under `<app data>/browsers/` whose binary is there.
/// A version folder must be a real folder (a link is passed over, by `file_type`, which does not
/// follow it), and the binary, links resolved, must still sit under the browsers folder, so a
/// link planted in the folder cannot pick another program. The folder must be outside what an
/// agent can write (record 0029).
fn chrome_for_testing(roots: &ChromeRoots) -> Option<PathBuf> {
    let binary = roots.platform.cft_binary()?;
    let browsers = roots.app_data.join(BROWSERS_DIR);
    let real_browsers = dunce::canonicalize(&browsers).ok()?;
    let mut found: Vec<(Vec<u64>, PathBuf)> = std::fs::read_dir(&browsers)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            if !entry.file_type().ok()?.is_dir() {
                return None;
            }
            let name = entry.file_name();
            let version = version(name.to_str()?.strip_prefix(CFT_PREFIX)?)?;
            if !at_least_minimum(&version) {
                return None;
            }
            let path = entry.path().join(&binary);
            let inside =
                dunce::canonicalize(&path).is_ok_and(|real| real.starts_with(&real_browsers));
            (inside && usable(roots.platform, &path)).then_some((version, path))
        })
        .collect();
    found.sort();
    found.pop().map(|(_, path)| path)
}

/// Whether a Chrome for Testing version is at least [`MIN_CFT_VERSION`].
pub(crate) fn at_least_minimum(found: &[u64]) -> bool {
    version(MIN_CFT_VERSION).is_some_and(|minimum| found >= minimum.as_slice())
}

/// A dotted version, such as `131.0.6778.85`, as numbers to compare; `None` when it is not one.
pub(crate) fn version(text: &str) -> Option<Vec<u64>> {
    text.split('.')
        .map(|part| {
            (!part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
                .then(|| part.parse().ok())
                .flatten()
        })
        .collect()
}

/// A regular file, following links (an installed Chrome may be a link).
fn is_file(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|meta| meta.is_file())
}

#[cfg(test)]
mod tests;
