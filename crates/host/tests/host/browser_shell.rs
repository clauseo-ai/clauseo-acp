//! The browser as a shell tool (`ProfileHook::browser_tool`): a session whose launch prep
//! finds a Chrome gets agent-browser's variables, the tools folder on its agent's `PATH`, the
//! instructions' browser part and `Available` in its header; a session with no Chrome, or with
//! `tools.browser` off, gets none of them, a no-browser line and the reason in its header; a
//! browser installed while the host runs reaches the next session.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_host::browser::chrome::{ChromeRoots, Platform};
use clauseo_profile::{BrowserSidecars, ClauseoProfile, ProfilePaths};
use clauseo_protocol::{ClauseoTool, ToolsUnavailableReason};
use clauseo_settings::Locations;
use serde_json::{Value, json};

use crate::profile_rig::{
    CODEX, Hook, Seen, Wired, agents, codex_lines, first_frame_tools, settings, template, tool,
    turn,
};
use crate::support::Dir;
use crate::write;

/// `tools.browser` on: the default on macOS and Windows, not on Linux.
const ON: &str = r#"{"tools": {"browser": true}}"#;

/// The variables the shell tool sets, by name.
const NAMES: [&str; 6] = [
    "AGENT_BROWSER_IDLE_TIMEOUT_MS",
    "AGENT_BROWSER_SESSION",
    "AGENT_BROWSER_CONFIG",
    "AGENT_BROWSER_DOWNLOAD_PATH",
    "AGENT_BROWSER_PROFILE",
    "AGENT_BROWSER_EXECUTABLE_PATH",
];

/// The launch profile under `root`, with the launch instructions (`{browser}` among them).
fn profile(root: &Path) -> ClauseoProfile {
    let paths = ProfilePaths::new(
        &Locations::under_root(root),
        root.join("app").join("clauseo"),
        root.join("stetdoc").join("stetdoc"),
        BrowserSidecars {
            clauseo_mcp: root.join("app").join("clauseo-mcp"),
            agent_browser: root.join("app").join("clauseo-agent-browser"),
        },
    )
    .unwrap();
    ClauseoProfile::new(paths, None)
}

/// One Codex turn on a host wired with the shell tool (`<data>/tools`, holding an
/// `agent-browser` file) and a hook's `<data>/python` session folder (as desktop gives Clauseo's
/// Python runtime), `chrome` as the session's Chrome (none: a search of empty roots) and
/// `extra` settings; the launch seen, its developer instructions and its header's tools.
fn launch(
    name: &str,
    chrome: Option<&Path>,
    extra: &str,
) -> (Dir, Seen, String, Vec<clauseo_protocol::ToolState>) {
    let dir = Dir::new(name, &[]);
    let codex = template(&dir, name, &codex_lines(name, &json!({})));
    let extra: Value = serde_json::from_str(extra).unwrap();
    settings(&dir, agents(&[(CODEX, &codex, json!({}))]), extra);
    let tools = dir.data().join("tools");
    let command = format!("agent-browser{}", std::env::consts::EXE_SUFFIX);
    write::write(&tools.join(command), b"stand-in");
    let hook = Hook {
        profile: Some(Arc::new(profile(dir.data()))),
        browser_tool: Some(tools),
        agent_path: vec![dir.data().join("python")],
        ..Hook::default()
    };
    let empty = ChromeRoots {
        platform: Platform::MacArm64,
        root: dir.data().join("no-root"),
        home: None,
        program_files: None,
        program_files_x86: None,
        local_app_data: None,
        app_data: dir.data().join("no-app"),
    };
    let stetdoc = dir.data().join("stetdoc");
    let launcher = Wired::new(&dir);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        config
            .with_profile_hook(Box::new(hook))
            .with_agent_path_prepend(stetdoc.clone())
            .with_browser_executable(chrome.map(Path::to_path_buf))
            .with_chrome_roots(empty)
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    let thread = host.create_thread(matter, CODEX);
    turn(&host, thread);
    let header = first_frame_tools(&host, thread);
    host.shutdown();
    let [seen]: [Seen; 1] = launcher.seen().try_into().unwrap();
    let config = seen.codex_config().expect("a CODEX_CONFIG");
    let instructions = config["developer_instructions"]
        .as_str()
        .unwrap()
        .to_owned();
    (dir, seen, instructions, header)
}

/// The value of `name` in `seen`'s environment, as a path.
fn var(seen: &Seen, name: &str) -> Option<PathBuf> {
    seen.env.get(&OsString::from(name)).map(PathBuf::from)
}

/// `seen`'s `PATH`, split.
fn path_parts(seen: &Seen) -> Vec<PathBuf> {
    let (_, path) = seen
        .env
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case("PATH"))
        .expect("a PATH");
    let separator = if cfg!(windows) { ';' } else { ':' };
    path.to_str()
        .unwrap()
        .split(separator)
        .map(PathBuf::from)
        .collect()
}

/// Whether this OS gives `launch`'s Codex session no browser at all (none does now,
/// `clauseo_profile::servers::no_browser`), whatever the hook, the Chrome and the switch; if so,
/// it checks that the session got none: no shell tool's variables, no tools folder on its
/// `PATH`, the no-browser sentence (never the shell rules nor the no-Chrome line) and no
/// browser in its header (the app then offers no browser action).
fn no_browser_here(
    dir: &Dir,
    seen: &Seen,
    instructions: &str,
    header: &[clauseo_protocol::ToolState],
) -> bool {
    if !clauseo_profile::servers::no_browser(Some(clauseo_protocol::AgentKind::Codex)) {
        return false;
    }
    for name in NAMES {
        assert_eq!(var(seen, name), None, "{name}");
    }
    let parts = path_parts(seen);
    assert!(!parts.contains(&dir.data().join("tools")));
    assert_eq!(parts.get(1), Some(&dir.data().join("python")));
    let off = clauseo_profile::instructions::BROWSER_OFF.trim();
    assert!(instructions.contains(off), "{instructions}");
    assert!(!instructions.contains("agent-browser"), "{instructions}");
    assert!(!instructions.contains("found no Google Chrome"));
    assert!(!instructions.contains("{browser}"));
    assert_eq!(header_browser(header), None, "{instructions}");
    true
}

/// Every file under `dir`, through its folders; none when it is not there.
fn files_under(dir: &std::path::Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .flat_map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                files_under(&path)
            } else {
                vec![path]
            }
        })
        .collect()
}

#[test]
fn a_session_with_a_chrome_gets_the_shell_browser() {
    let chrome = PathBuf::from("/opt/chrome/chrome");
    let (dir, seen, instructions, header) = launch("shell_browser_on", Some(&chrome), ON);
    if no_browser_here(&dir, &seen, &instructions, &header) {
        return;
    }
    assert_eq!(
        header_browser(&header),
        Some(tool(ClauseoTool::Browser, None)),
        "{instructions}"
    );
    let run = seen.run.clone().expect("a run folder");
    let data = dir.data();
    assert!(run.starts_with(data.join("run")));
    let session = run.file_name().unwrap().to_str().unwrap().to_owned();
    assert_eq!(
        var(&seen, "AGENT_BROWSER_SESSION"),
        Some(PathBuf::from(&session))
    );
    // The session's own config and profile in its run folder's `agent-browser` folder, and its
    // downloads in the conversation's work folder, kept across relaunches: places the data
    // fences open to it, never `<data>/browser` (denied to the agents) nor the lawyer's own
    // Chrome profile.
    let own = run.join("agent-browser");
    // (The run folder is gone with the session: `launch_checks`' tests check what is made.)
    assert_eq!(
        var(&seen, "AGENT_BROWSER_CONFIG"),
        Some(own.join("config.json"))
    );
    // `<data>/browser` holds at most the guard's record of its refusals (made for every agent
    // but Claude, `launch_checks/folders.rs`), never a file of the shell browser's.
    let files = files_under(&data.join("browser"));
    assert!(
        files
            .iter()
            .all(|file| file.ends_with("guard-blocks.jsonl")),
        "{files:?}"
    );
    let profile = var(&seen, "AGENT_BROWSER_PROFILE").unwrap();
    assert_eq!(profile, own.join("profile"));
    assert!(profile.starts_with(data));
    assert_eq!(
        var(&seen, "AGENT_BROWSER_DOWNLOAD_PATH"),
        Some(seen.work.clone().expect("a work folder").join("downloads"))
    );
    assert_eq!(var(&seen, "AGENT_BROWSER_EXECUTABLE_PATH"), Some(chrome));
    assert_eq!(
        var(&seen, "AGENT_BROWSER_IDLE_TIMEOUT_MS"),
        Some(PathBuf::from("600000"))
    );
    for name in [
        "AGENT_BROWSER_PROXY",
        "AGENT_BROWSER_STREAM_PORT",
        "AGENT_BROWSER_SOCKET_DIR",
    ] {
        assert_eq!(var(&seen, name), None, "{name}");
    }
    let parts = path_parts(&seen);
    assert_eq!(parts.first(), Some(&data.join("stetdoc")));
    assert_eq!(parts.get(1), Some(&data.join("tools")));
    // The hook's folders (Clauseo's Python runtime) come after the tools folder, so no
    // `agent-browser` there shadows Clauseo's.
    assert_eq!(parts.get(2), Some(&data.join("python")));
    // The shell tool's rules (this hook offers the agent no `browser` entry, so it gets the shell
    // tool whatever its kind: `browser_codex.rs` has Codex's entry).
    assert!(instructions.contains("use the `agent-browser` command in your shell"));
    assert!(!instructions.contains("`browser` MCP server"));
    assert!(!instructions.contains("{browser}"));
    assert_eq!(
        header_browser(&header),
        Some(tool(ClauseoTool::Browser, None))
    );
}

#[test]
fn a_session_with_no_chrome_gets_no_browser_and_is_told_why() {
    let (dir, seen, instructions, header) = launch("shell_browser_none", None, ON);
    if no_browser_here(&dir, &seen, &instructions, &header) {
        return;
    }
    for name in NAMES {
        assert_eq!(var(&seen, name), None, "{name}");
    }
    let parts = path_parts(&seen);
    assert!(!parts.contains(&dir.data().join("tools")));
    // The hook's folders still follow stetdoc's.
    assert_eq!(parts.get(1), Some(&dir.data().join("python")));
    assert!(!instructions.contains("agent-browser"), "{instructions}");
    assert!(
        instructions.contains("found no Google Chrome"),
        "{header:?} {instructions}"
    );
    let run = seen.run.as_ref().unwrap();
    assert!(!run.join("agent-browser").exists());
    assert_eq!(
        header_browser(&header),
        Some(tool(
            ClauseoTool::Browser,
            Some(ToolsUnavailableReason::BrowserNotInstalled)
        ))
    );
}

#[test]
fn a_session_with_the_browser_off_gets_no_browser() {
    let chrome = PathBuf::from("/opt/chrome/chrome");
    let (dir, seen, instructions, header) = launch(
        "shell_browser_off",
        Some(&chrome),
        r#"{"tools": {"browser": false}}"#,
    );
    if no_browser_here(&dir, &seen, &instructions, &header) {
        return;
    }
    for name in NAMES {
        assert_eq!(var(&seen, name), None, "{name}");
    }
    assert!(!path_parts(&seen).contains(&dir.data().join("tools")));
    assert!(!instructions.contains("agent-browser"), "{instructions}");
    assert!(instructions.contains("You have no browser in this session."));
    assert!(!instructions.contains("found no Google Chrome"));
    assert_eq!(
        header_browser(&header),
        Some(tool(
            ClauseoTool::Browser,
            Some(ToolsUnavailableReason::Off)
        ))
    );
}

/// A browser that lands while Clauseo runs is there for the next conversation, with no restart:
/// the launch prep looks again at every launch and keeps no "none found". On a Mac only Clauseo's
/// own Chrome for Testing counts (run 2): a first conversation with none gets no browser, nor does
/// a second after Brave lands in `~/Applications`; Clauseo's copy then lands in its browsers
/// folder, and a third conversation on the same host gets it as its
/// `AGENT_BROWSER_EXECUTABLE_PATH`.
#[test]
fn a_browser_installed_while_clauseo_runs_reaches_the_next_conversation() {
    let name = "shell_browser_redetect";
    let dir = Dir::new(name, &[]);
    let codex = template(&dir, name, &codex_lines(name, &json!({})));
    settings(
        &dir,
        agents(&[(CODEX, &codex, json!({}))]),
        serde_json::from_str(ON).unwrap(),
    );
    let tools = dir.data().join("tools");
    write::write(
        &tools.join(format!("agent-browser{}", std::env::consts::EXE_SUFFIX)),
        b"stand-in",
    );
    let hook = Hook {
        profile: Some(Arc::new(profile(dir.data()))),
        browser_tool: Some(tools),
        ..Hook::default()
    };
    let home = dir.data().join("mac-home");
    let roots = ChromeRoots {
        platform: Platform::MacArm64,
        root: dir.data().join("mac-root"),
        home: Some(home.clone()),
        program_files: None,
        program_files_x86: None,
        local_app_data: None,
        app_data: dir.data().join("no-app"),
    };
    let launcher = Wired::new(&dir);
    let host = dir.start_launching(0, Arc::<Wired>::clone(&launcher), |config| {
        config
            .with_profile_hook(Box::new(hook))
            .with_chrome_roots(roots)
    });
    let matter = host.create_matter("m", &dir.folder("m", &[]));
    let first = host.create_thread(matter, CODEX);
    turn(&host, first);
    let before = first_frame_tools(&host, first);

    let bundle = home.join("Applications").join("Brave Browser.app");
    write::write(
        &bundle.join("Contents").join("MacOS").join("Brave Browser"),
        b"stand-in",
    );
    write::write(
        &bundle.join("Contents").join("Info.plist"),
        BRAVE_INFO.as_bytes(),
    );
    let second = host.create_thread(matter, CODEX);
    turn(&host, second);
    let own = dir
        .data()
        .join("no-app")
        .join("browsers")
        .join("chrome-158.0.8127.107")
        .join("chrome-mac-arm64")
        .join("Google Chrome for Testing.app");
    let cft = own
        .join("Contents")
        .join("MacOS")
        .join("Google Chrome for Testing");
    write::write(&cft, b"stand-in");
    write::write(
        &own.join("Contents").join("Info.plist"),
        CFT_INFO.as_bytes(),
    );
    let third = host.create_thread(matter, CODEX);
    turn(&host, third);
    let after = first_frame_tools(&host, third);
    host.shutdown();

    let [seen_before, seen_brave, seen_after]: [Seen; 3] = launcher.seen().try_into().unwrap();
    if clauseo_profile::servers::no_browser(Some(clauseo_protocol::AgentKind::Codex)) {
        return;
    }
    assert_eq!(var(&seen_before, "AGENT_BROWSER_EXECUTABLE_PATH"), None);
    // the lawyer's own Brave is never started
    assert_eq!(var(&seen_brave, "AGENT_BROWSER_EXECUTABLE_PATH"), None);
    assert_eq!(
        header_browser(&before),
        Some(tool(
            ClauseoTool::Browser,
            Some(ToolsUnavailableReason::BrowserNotInstalled)
        ))
    );
    assert_eq!(var(&seen_after, "AGENT_BROWSER_EXECUTABLE_PATH"), Some(cft));
    assert_eq!(
        header_browser(&after),
        Some(tool(ClauseoTool::Browser, None))
    );
}

/// Chrome for Testing's `Info.plist`, as far as the host reads it.
const CFT_INFO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.google.chrome.for.testing</string></dict></plist>
"#;

/// Brave's `Info.plist`, as far as the host reads it: its bundle id.
const BRAVE_INFO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
<key>CFBundleIdentifier</key>
<string>com.brave.Browser</string>
</dict>
</plist>
"#;

/// The header's browser state.
fn header_browser(tools: &[clauseo_protocol::ToolState]) -> Option<clauseo_protocol::ToolState> {
    tools
        .iter()
        .find(|state| state.tool == ClauseoTool::Browser)
        .cloned()
}
