//! The profile hook's MCP servers for one session, and above all its `browser` entry (S27's
//! agent-browser behind `clauseo-mcp browser-guard`, decision record 0030), which the profile
//! offers Codex alone (`clauseo_profile::servers::browser_mcp`); Claude has the browser as a
//! shell tool ([`shell_env`], [`shell_state`]).
//!
//! The hook sees only the agent's id, so the entry comes with tokens
//! (`clauseo_profile::placeholders::IN_SERVERS`). The host fills them here, once per session,
//! or drops the entry and says why in the thread header. In this order:
//!
//! 1. `tools.browser` off: `Off`, or `LockedOff` when policy set it (or could not be read).
//! 2. The firm's `managed-mcp.json` ([`McpControl::Managed`]): no Clauseo server at all goes,
//!    so `ManagedByFirm`.
//! 3. No free browser slot: `TooManyBrowsers`.
//! 4. An entry that asks for the session's proxy (it holds `{proxy_port}`: Codex's entry,
//!    whose proxy runs in open mode and enforces the unsafe-site block list, ADR 0053) with no
//!    proxy set: `NoProxy`.
//! 5. The firm's Chrome or Edge policy turns remote debugging off and its Clauseo policy does
//!    not allow Clauseo's browser anyway (`browser::rd_policy`): `BrowserBlockedByPolicy`; or,
//!    with no false, a place of that policy could not be read: `BrowserPolicyUnreadable`. On
//!    Windows each installed browser's own policy counts, so only every one off blocks, named
//!    `BrowserBlockedEdge`, `BrowserBlockedChrome` or (both) `BrowserBlockedByPolicy`; and the
//!    only Chrome a per-user one the guard cannot start: `BrowserPerUserChromeOnly`.
//! 6. No Chrome picked, a sidecar (`clauseo-mcp` or agent-browser) missing, or the session's
//!    ports or socket folder not claimed (`browser::session`): `BrowserNotInstalled`.
//! 7. For an entry that asks for it, the session's proxy did not open, so it has no port and
//!    no password file (`{proxy_secret_file}`, the browser listener's, which the launch prep
//!    writes once the proxy opened; a file not written counts as no proxy): `NoProxy`, or the
//!    proxy's own reason when the launch prep gives one (none does now: a missing block list
//!    no longer stops the proxy, so `BlockListNotLoaded` is not produced). The proxy opens
//!    only after 6 found everything, and only for such an entry
//!    (`actor/turn/launch_checks/egress.rs`).
//!
//! Each value is filled into one decoded string (one argument, one variable's value) in one
//! pass, so a folder whose name holds a token stays literal; MCP arguments go as a list with no
//! shell, so nothing more is escaped.

use std::collections::BTreeMap;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

use clauseo_acp::McpServer;
use clauseo_profile::instructions::BrowserPart;
use clauseo_profile::placeholders::{
    self, BROWSER_DIR, BROWSER_EXECUTABLE, CDP_PORT, DAEMON_PORT, IN_SERVERS, MATTER_DOWNLOADS,
    MATTER_FALLBACK_DOWNLOADS, PANEL_PORT, PANEL_TOKEN_FILE, PROXY_PORT, PROXY_SECRET_FILE,
    SESSION_ID, SOCKET_DIR,
};
use clauseo_profile::servers::BROWSER;
use clauseo_protocol::{ClauseoTool, ToolAvailability, ToolState, ToolsUnavailableReason};

use super::McpControl;

/// The matter's folder for what the browser saves, `<session folder>/downloads`
/// (`{matter_downloads}`), which the guard makes.
pub(crate) const DOWNLOADS_FOLDER: &str = "downloads";

/// Clauseo's own downloads folder for a matter, `<data>/agent-state/<matter id>/downloads`
/// (`{matter_fallback_downloads}`), beside the matter's `notes` folder (`RunFolders::notes`):
/// where the guard saves a file, marked, when the matter's drive cannot keep the "downloaded
/// from the internet" mark. The guard makes it; its parent is made with the notes folder.
pub(crate) fn fallback_downloads(notes: &Path) -> PathBuf {
    notes.with_file_name(DOWNLOADS_FOLDER)
}

/// [`fallback_downloads`] of `matter` under the data folder `data`, for the desktop's reveal of
/// a file the guard saved there (`NoticeKind::DownloadOutsideMatter`).
pub fn matter_fallback_downloads(data: &Path, matter: clauseo_protocol::MatterId) -> PathBuf {
    crate::agent::matter_state_dir(data, matter).join(DOWNLOADS_FOLDER)
}

/// A `tools.*` switch as the settings hold it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Switch {
    /// Its value.
    pub(crate) on: bool,
    /// Whether policy set it, or an unreadable policy source locked it.
    pub(crate) locked: bool,
}

impl Switch {
    /// The reason an off switch gives: `Off` for the lawyer's, `LockedOff` for the firm's.
    pub(crate) fn off_reason(self) -> ToolsUnavailableReason {
        if self.locked {
            ToolsUnavailableReason::LockedOff
        } else {
            ToolsUnavailableReason::Off
        }
    }
}

/// What the `browser` entry of one session needs.
#[derive(Debug, Clone, Copy)]
pub(crate) struct BrowserInputs<'a> {
    /// `tools.browser`.
    pub(crate) switch: Switch,
    /// Who controls MCP on this machine.
    pub(crate) control: McpControl,
    /// Whether this session holds a browser slot or one is free (`browser::limits`).
    pub(crate) slot_free: bool,
    /// Whether a proxy is set (`HostConfig::with_egress_proxy`).
    pub(crate) proxy_set: bool,
    /// The port of this session's proxy, if it opened.
    pub(crate) port: Option<u16>,
    /// The file holding that proxy's browser listener password, `<run>/proxy-secret`
    /// (`{proxy_secret_file}`), once the launch prep wrote it: none when the proxy did not open
    /// or the file was not written. The password itself never reaches the entry.
    pub(crate) secret_file: Option<&'a Path>,
    /// Why that proxy did not open, when it gave the browser its own reason in place of
    /// `NoProxy`. The launch prep gives none now (`EgressPrep::open`); kept as plumbing.
    pub(crate) proxy_refused: Option<ToolsUnavailableReason>,
    /// Why the firm's browser policy left the browser out, if it did (`browser::rd_policy`).
    pub(crate) blocked_by_policy: Option<ToolsUnavailableReason>,
    /// The Chrome picked for this session, if any.
    pub(crate) executable: Option<&'a Path>,
    /// The session's browser state folder, `<data>/run/<session id>/browser`.
    pub(crate) browser_dir: &'a Path,
    /// The matter's downloads folder, `<session folder>/downloads`, where the guard delivers
    /// what the browser saves (`{matter_downloads}`).
    pub(crate) matter_downloads: &'a Path,
    /// Clauseo's own downloads folder for the matter ([`fallback_downloads`]), where the guard
    /// saves what the matter's drive cannot keep marked (`{matter_fallback_downloads}`).
    pub(crate) fallback_downloads: &'a Path,
    /// The session's claimed ports, socket folder and agent-browser name, if they were claimed.
    pub(crate) claims: Option<Claims<'a>>,
    /// The session's browser panel relay's port and token file (`{panel_port}`,
    /// `{panel_token_file}`, decision record 0065), when it opened; none drops the entry's two
    /// panel variables and keeps the entry.
    pub(crate) panel: Option<(u16, &'a Path)>,
}

/// What a session's `browser::session::BrowserSession` fills: plain values, so the fill is
/// tested without claiming anything.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Claims<'a> {
    /// agent-browser's session name, `{session_id}`.
    pub(crate) name: &'a str,
    /// `{cdp_port}`.
    pub(crate) cdp_port: u16,
    /// `{daemon_port}`, Windows only.
    pub(crate) daemon_port: Option<u16>,
    /// `{socket_dir}`, macOS and Linux only: the folder as made (`/tmp/...`), never its
    /// canonical form.
    pub(crate) socket_dir: Option<&'a Path>,
}

impl<'a> Claims<'a> {
    /// The values of `session`.
    pub(crate) fn of(session: &'a crate::browser::session::BrowserSession) -> Self {
        Self {
            name: &session.name,
            cdp_port: session.ports.cdp.port(),
            daemon_port: session
                .ports
                .daemon
                .as_ref()
                .map(clauseo_sandbox::ports::PortClaim::port),
            #[cfg(unix)]
            socket_dir: Some(session.socket_dir.path()),
            #[cfg(not(unix))]
            socket_dir: None,
        }
    }
}

/// The hook's servers for this session, tokens filled, and the browser's header state (none
/// when the hook offers no `browser`). Under [`McpControl::Managed`] no server goes at all.
pub(crate) fn hook_servers(
    hook: Vec<McpServer>,
    inputs: &BrowserInputs<'_>,
) -> (Vec<McpServer>, Option<ToolState>) {
    let mut servers = Vec::new();
    let mut state = None;
    for server in hook {
        if server.name() != BROWSER {
            if inputs.control == McpControl::Clauseo {
                servers.push(server);
            }
            continue;
        }
        let availability = match browser_entry(server, inputs) {
            Ok(filled) => {
                servers.push(filled);
                ToolAvailability::Available
            }
            Err(reason) => ToolAvailability::Unavailable { reason },
        };
        state = Some(ToolState {
            tool: ClauseoTool::Browser,
            availability,
        });
    }
    (servers, state)
}

/// The `browser` entry with its tokens filled, or why it is left out.
fn browser_entry(
    server: McpServer,
    inputs: &BrowserInputs<'_>,
) -> Result<McpServer, ToolsUnavailableReason> {
    if !inputs.switch.on {
        return Err(inputs.switch.off_reason());
    }
    if inputs.control == McpControl::Managed {
        return Err(ToolsUnavailableReason::ManagedByFirm);
    }
    if !inputs.slot_free {
        return Err(ToolsUnavailableReason::TooManyBrowsers);
    }
    let wants_proxy = asks_for_proxy(&server);
    if wants_proxy && !inputs.proxy_set {
        return Err(ToolsUnavailableReason::NoProxy);
    }
    if let Some(reason) = inputs.blocked_by_policy {
        return Err(reason);
    }
    let executable = inputs
        .executable
        .ok_or(ToolsUnavailableReason::BrowserNotInstalled)?;
    let claims = inputs
        .claims
        .ok_or(ToolsUnavailableReason::BrowserNotInstalled)?;
    let (port, secret_file) = if wants_proxy {
        let not_open = inputs
            .proxy_refused
            .unwrap_or(ToolsUnavailableReason::NoProxy);
        let port = inputs.port.ok_or(not_open)?;
        let file = inputs.secret_file.ok_or(not_open)?;
        let Some(file) = dunce::simplified(file).to_str() else {
            tracing::warn!("the proxy's secret file is not UTF-8: the browser is left out");
            return Err(ToolsUnavailableReason::BrowserNotInstalled);
        };
        (Some(port.to_string()), Some(file))
    } else {
        (None, None)
    };
    let (Some(executable), Some(browser_dir), Some(matter_downloads), Some(fallback)) = (
        executable.to_str(),
        dunce::simplified(inputs.browser_dir).to_str(),
        dunce::simplified(inputs.matter_downloads).to_str(),
        dunce::simplified(inputs.fallback_downloads).to_str(),
    ) else {
        tracing::warn!(
            "the Chrome, the session's browser folder or a downloads folder is not UTF-8: the \
             browser is left out"
        );
        return Err(ToolsUnavailableReason::BrowserNotInstalled);
    };
    let cdp_port = claims.cdp_port.to_string();
    let daemon_port = claims.daemon_port.map(|port| port.to_string());
    let socket_dir = match claims.socket_dir.map(Path::to_str) {
        Some(Some(text)) => Some(text),
        Some(None) => {
            tracing::warn!("the browser's socket folder is not UTF-8: the browser is left out");
            return Err(ToolsUnavailableReason::BrowserNotInstalled);
        }
        None => None,
    };
    // A token whose value is absent here (`{daemon_port}` off Windows, `{socket_dir}` on
    // Windows) is unfillable if the entry holds it, which leaves the browser out below.
    let mut values = vec![
        (BROWSER_DIR, browser_dir),
        (MATTER_DOWNLOADS, matter_downloads),
        (MATTER_FALLBACK_DOWNLOADS, fallback),
        (SESSION_ID, claims.name),
        (BROWSER_EXECUTABLE, executable),
        (CDP_PORT, cdp_port.as_str()),
    ];
    values.extend(port.as_deref().map(|port| (PROXY_PORT, port)));
    values.extend(secret_file.map(|file| (PROXY_SECRET_FILE, file)));
    values.extend(daemon_port.as_deref().map(|port| (DAEMON_PORT, port)));
    values.extend(socket_dir.map(|dir| (SOCKET_DIR, dir)));
    let panel_port = inputs.panel.map(|(port, _)| port.to_string());
    let panel_file = inputs
        .panel
        .and_then(|(_, file)| dunce::simplified(file).to_str());
    let panel = panel_port.as_deref().zip(panel_file);
    if let Some((port, file)) = panel {
        values.extend([(PANEL_PORT, port), (PANEL_TOKEN_FILE, file)]);
    }
    // No panel: its two variables go, and the browser stays.
    let panel_var = |value: &str| value.contains(PANEL_PORT) || value.contains(PANEL_TOKEN_FILE);
    let fill = |text: &str| placeholders::fill(text, &IN_SERVERS, &values);
    let McpServer::Stdio {
        name,
        command,
        args,
        env,
    } = server
    else {
        tracing::error!("the browser entry is not a stdio server: the browser is left out");
        return Err(ToolsUnavailableReason::BrowserNotInstalled);
    };
    let filled = (|| -> Result<McpServer, placeholders::Unfilled> {
        Ok(McpServer::Stdio {
            name,
            command,
            args: args.iter().map(|arg| fill(arg)).collect::<Result<_, _>>()?,
            env: env
                .iter()
                .filter(|(_, value)| panel.is_some() || !panel_var(value))
                .map(|(key, value)| Ok((key.clone(), fill(value)?)))
                .collect::<Result<_, _>>()?,
        })
    })();
    filled.map_err(|unfilled| {
        // A token the profile sends that this OS's claims do not fill: leave the browser out.
        tracing::error!(%unfilled, "the browser entry has a token the host cannot fill");
        ToolsUnavailableReason::BrowserNotInstalled
    })
}

/// The `{browser}` part of a session the profile offers the `browser` entry (Codex), from the
/// entry's header state ([`hook_servers`]): on when the entry goes; the not-installed sentence
/// when it was left out for want of a Chrome (`chrome_found` false); the no-browser sentence for
/// any other reason (off, the firm's policy or `managed-mcp.json`, no slot, no proxy, no claims).
pub(crate) fn entry_part(state: &ToolState, chrome_found: bool) -> BrowserPart {
    match state.availability {
        ToolAvailability::Available => BrowserPart::On,
        ToolAvailability::Unavailable {
            reason: ToolsUnavailableReason::BrowserNotInstalled,
        } if !chrome_found => BrowserPart::NotInstalled,
        ToolAvailability::Unavailable { .. } | ToolAvailability::Unknown { .. } => BrowserPart::Off,
    }
}

/// Whether an agent of `kind` gets no browser at all on this OS (`windows`): none, on
/// any OS now (`clauseo_profile::servers::no_browser_on`, decision record 0030).
/// Such a session gets no entry, no shell tool (no `agent-browser` on `PATH`, no
/// `AGENT_BROWSER_*` variables, no browser rules), no browser in its header (the app then offers
/// no browser action: no install advice, no switch) and the no-browser sentence
/// (`BrowserPart::Off`).
pub(crate) fn no_browser(kind: Option<clauseo_protocol::AgentKind>, windows: bool) -> bool {
    clauseo_profile::servers::no_browser_on(kind, windows)
}

/// The hook's servers for a session, without the `browser` entry when the agent has no browser
/// here (`none_here`, [`no_browser`]), whatever the hook offers: then [`hook_servers`] gives no
/// header state for the browser.
pub(crate) fn offered(mut servers: Vec<McpServer>, none_here: bool) -> Vec<McpServer> {
    if none_here {
        servers.retain(|server| server.name() != BROWSER);
    }
    servers
}

/// Whether `server` asks for the session's egress proxy: an argument or a variable holds
/// `{proxy_port}`. Codex's entry does (`clauseo_profile::servers::browser`), so its Chrome goes
/// through the session's proxy in open mode, which enforces the unsafe-site block list.
pub(crate) fn asks_for_proxy(server: &McpServer) -> bool {
    let McpServer::Stdio { args, env, .. } = server else {
        return false;
    };
    args.iter()
        .chain(env.iter().map(|(_, value)| value))
        .any(|text| text.contains(PROXY_PORT))
}

/// agent-browser's variables for a session with the browser as a shell tool, which the host
/// forces into the agent's environment (the hook is session-blind): the session's name
/// (`AGENT_BROWSER_SESSION`, the session's id), the session's config file (`AGENT_BROWSER_CONFIG`,
/// `{}`, so the lawyer's `~/.agent-browser/config.json` is never read), the session's own
/// downloads folder and Chrome profile (`AGENT_BROWSER_DOWNLOAD_PATH`, `AGENT_BROWSER_PROFILE`,
/// so never the lawyer's own profile), all three in its run folder's `agent-browser` folder,
/// the one place Claude's data fence opens to this session's agent-browser and to no other
/// session's (`agent::data_fence`), and a writable root of Codex's (`agent::codex_fence`), and
/// the Chrome the launch prep
/// found (`AGENT_BROWSER_EXECUTABLE_PATH`), and [`IDLE_TIMEOUT_MS`]. No proxy or
/// socket folder: the shell tool has none of the guard's claims.
pub(crate) fn shell_env(inputs: &ShellInputs<'_>) -> BTreeMap<OsString, OsString> {
    [
        ("AGENT_BROWSER_IDLE_TIMEOUT_MS", OsStr::new(IDLE_TIMEOUT_MS)),
        ("AGENT_BROWSER_SESSION", OsStr::new(inputs.session)),
        ("AGENT_BROWSER_CONFIG", inputs.config.as_os_str()),
        ("AGENT_BROWSER_DOWNLOAD_PATH", inputs.downloads.as_os_str()),
        ("AGENT_BROWSER_PROFILE", inputs.profile.as_os_str()),
        (
            "AGENT_BROWSER_EXECUTABLE_PATH",
            inputs.executable.as_os_str(),
        ),
    ]
    .into_iter()
    .map(|(name, value)| (OsString::from(name), value.to_owned()))
    .collect()
}

/// `AGENT_BROWSER_IDLE_TIMEOUT_MS`, in milliseconds: 10 minutes. agent-browser's daemon leaves
/// the agent's process tree and outlives the session; with no value it closes its Chrome after
/// an hour idle (`DEFAULT_IDLE_TIMEOUT_MS`, `cli/src/native/daemon.rs:165-173` at v0.41.1). An
/// explicit value is read as whole milliseconds (`resolve_idle_timeout`, :184-203), and it also
/// closes a headed browser, which the instructions forbid anyway. The host runs no
/// `agent-browser close` at the session's end: the timeout is the backstop, and the
/// instructions ask the agent to close the browser when done.
pub(crate) const IDLE_TIMEOUT_MS: &str = "600000";

/// What [`shell_env`] fills: plain values, so it is tested without a launch.
#[derive(Debug, Clone, Copy)]
pub(crate) struct ShellInputs<'a> {
    /// The session's id (`SessionKey::id`).
    pub(crate) session: &'a str,
    /// `<data>/run/<session id>/agent-browser/config.json` (`browser::write_session_config`).
    pub(crate) config: &'a Path,
    /// `<data>/agent-state/<matter id>/work/<thread>/downloads`, kept across relaunches.
    pub(crate) downloads: &'a Path,
    /// `<data>/run/<session id>/agent-browser/profile`.
    pub(crate) profile: &'a Path,
    /// The Chrome the launch prep found.
    pub(crate) executable: &'a Path,
}

/// What a session with the shell tool wired (`ProfileHook::browser_tool`) shows in its
/// header and is told in `{browser}`: available once its Chrome was found; else turned off
/// (`tools.browser`), left out by the firm's browser policy, or not installed.
pub(crate) fn shell_state(
    switch: Switch,
    blocked: Option<ToolsUnavailableReason>,
    found: bool,
) -> (ToolState, BrowserPart) {
    let (availability, part) = if found {
        (ToolAvailability::Available, BrowserPart::On)
    } else if !switch.on {
        let reason = switch.off_reason();
        (ToolAvailability::Unavailable { reason }, BrowserPart::Off)
    } else if let Some(reason) = blocked {
        (ToolAvailability::Unavailable { reason }, BrowserPart::Off)
    } else {
        let reason = ToolsUnavailableReason::BrowserNotInstalled;
        (
            ToolAvailability::Unavailable { reason },
            BrowserPart::NotInstalled,
        )
    };
    let state = ToolState {
        tool: ClauseoTool::Browser,
        availability,
    };
    (state, part)
}

/// The Chrome file names a support line may show (`browser::chrome`'s candidates); any other
/// reads `other`, since a Chrome set in the settings could be named anything.
const KNOWN_CHROMES: [&str; 7] = [
    "chrome.exe",
    "msedge.exe",
    "Google Chrome",
    "Google Chrome for Testing",
    "google-chrome",
    "chromium",
    "chrome",
];

/// What the support line for a session's `{browser}` shows (`profile_loads::session_loads`):
/// the part's word (`on`, `off`, `not_installed`) and the Chrome's file name, only when it
/// is one of [`KNOWN_CHROMES`] (`other` for any other, `none` without one). Never a path:
/// one holds the user's name.
pub(crate) fn part_log(
    part: BrowserPart,
    executable: Option<&Path>,
) -> (&'static str, &'static str) {
    let word = match part {
        BrowserPart::On => "on",
        BrowserPart::Off => "off",
        BrowserPart::NotInstalled => "not_installed",
    };
    let name = executable.map_or("none", |path| {
        let file = path.file_name().and_then(OsStr::to_str).unwrap_or_default();
        KNOWN_CHROMES
            .into_iter()
            .find(|known| *known == file)
            .unwrap_or("other")
    });
    (word, name)
}

#[cfg(test)]
#[path = "browser/shell_tests.rs"]
mod shell_tests;
