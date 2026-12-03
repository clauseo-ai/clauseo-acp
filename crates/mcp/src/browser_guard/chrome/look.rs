//! The hidden browser looks like a plain Chrome to the sites it visits (decision record 0065).
//!
//! Chrome's `--headless=new` differs from a visible Chrome, as a page sees it, in two places
//! (measured on Chrome 157, macOS, 2026-12-03; client hints, `navigator.webdriver`, plugins and
//! permissions were already a visible Chrome's): its user agent says `HeadlessChrome/<v>` where
//! Chrome's says `Chrome/<v>`, which some sites' bot protection refuses; and its screen is
//! 800 x 600. So the browser gets `--user-agent`, the reduced user agent a visible Chrome of the
//! same major version sends on this OS (`Edg/<v>` added for Edge), and `--screen-info` with a
//! common desktop screen. Nothing else is changed: no fingerprint beyond those two.
//!
//! The major version comes from the browser's files, before it starts: on macOS its bundle's
//! `Info.plist` (`CFBundleShortVersionString`), on Windows the version-named folder beside the
//! program, on Linux `<program> --version`. When it cannot be read the user agent stays
//! Chrome's own.

use std::path::Path;

/// The screen a page sees: a common desktop one, larger than the 1280 x 720 window.
pub(crate) const SCREEN_ARG: &str = "--screen-info={1920x1080}";

/// The OS the user agent names.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Os {
    Mac,
    Windows,
    Linux,
}

impl Os {
    /// This computer's.
    pub(crate) fn here() -> Os {
        if cfg!(target_os = "macos") {
            Os::Mac
        } else if cfg!(windows) {
            Os::Windows
        } else {
            Os::Linux
        }
    }
}

/// The `--user-agent` argument for a browser of `major` on `os`; `edge` adds Edge's token.
pub(crate) fn user_agent_arg(major: u32, os: Os, edge: bool) -> String {
    let platform = match os {
        Os::Mac => "Macintosh; Intel Mac OS X 10_15_7",
        Os::Windows => "Windows NT 10.0; Win64; x64",
        Os::Linux => "X11; Linux x86_64",
    };
    let edge = if edge {
        format!(" Edg/{major}.0.0.0")
    } else {
        String::new()
    };
    format!(
        "--user-agent=Mozilla/5.0 ({platform}) AppleWebKit/537.36 (KHTML, like Gecko) \
         Chrome/{major}.0.0.0 Safari/537.36{edge}"
    )
}

/// Whether `executable` is Microsoft Edge (`msedge`, `msedge.exe`, `Microsoft Edge`).
pub(crate) fn is_edge(executable: &Path) -> bool {
    executable
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            let name = name.to_ascii_lowercase();
            name.starts_with("msedge") || name.starts_with("microsoft edge")
        })
}

/// The major version of the browser at `executable`, read from its files (the module header).
pub(crate) fn major_version(executable: &Path) -> Option<u32> {
    match Os::here() {
        Os::Mac => {
            let contents = executable.parent()?.parent()?;
            let plist = std::fs::read_to_string(contents.join("Info.plist")).ok()?;
            major_of(&plist_value(&plist, "CFBundleShortVersionString")?)
        }
        Os::Windows => {
            let folder = executable.parent()?;
            std::fs::read_dir(folder)
                .ok()?
                .flatten()
                .filter(|entry| entry.path().is_dir())
                .filter_map(|entry| {
                    let name = entry.file_name().into_string().ok()?;
                    is_version(&name).then(|| major_of(&name)).flatten()
                })
                .max()
        }
        Os::Linux => linux_version(executable),
    }
}

/// `<executable> --version`'s major version (`Google Chrome 157.0.8103.50`), within 5 s; a
/// browser that has not answered by then is killed.
#[cfg(not(any(target_os = "macos", windows)))]
fn linux_version(executable: &Path) -> Option<u32> {
    use std::io::Read as _;
    use std::process::{Command, Stdio};
    let mut child = Command::new(executable)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let (tell, told) = std::sync::mpsc::channel();
    // Ends at the output's end, which the kill below brings if the browser hangs.
    drop(std::thread::spawn(move || {
        let mut text = String::new();
        drop(tell.send(stdout.read_to_string(&mut text).map(|_| text)));
    }));
    let answer = told.recv_timeout(std::time::Duration::from_secs(5));
    if answer.is_err() {
        // A browser that would not answer: it may be gone already.
        if child.kill().is_err() {}
    }
    // Reaped either way, so no zombie is left.
    if child.wait().is_err() {}
    let text = answer.ok()?.ok()?;
    text.split_whitespace()
        .find(|word| is_version(word))
        .and_then(major_of)
}

#[cfg(any(target_os = "macos", windows))]
fn linux_version(_executable: &Path) -> Option<u32> {
    None
}

/// The `<string>` value after `<key>{key}</key>` in an XML property list.
pub(crate) fn plist_value(plist: &str, key: &str) -> Option<String> {
    let at = plist.find(&format!("<key>{key}</key>"))?;
    let rest = plist.get(at..)?;
    let start = rest.find("<string>")? + "<string>".len();
    let end = rest.get(start..)?.find("</string>")? + start;
    Some(rest.get(start..end)?.trim().to_owned())
}

/// Whether `text` is a dotted version of four numbers.
fn is_version(text: &str) -> bool {
    let parts: Vec<&str> = text.split('.').collect();
    parts.len() == 4
        && parts
            .iter()
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
}

/// The first number of a dotted version, when it is a plausible Chrome major (over 50).
pub(crate) fn major_of(version: &str) -> Option<u32> {
    let major: u32 = version.split('.').next()?.parse().ok()?;
    (major > 50 && major < 10_000).then_some(major)
}

#[cfg(test)]
#[path = "look_tests.rs"]
mod tests;
