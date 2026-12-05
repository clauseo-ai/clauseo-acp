//! What the launch wiring holds (`LaunchWiring`, the host's per-launch seams and hooks), and
//! its two hook types. Kept apart from `config.rs`, whose `HostConfig` builds it.

use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use crate::actor::turn::HeldRuns;
use crate::agent::login_link::SignIn;
use crate::browser::chrome::ChromeRoots;
use crate::browser::install::InstallTools;
use crate::browser::limits::BrowserSlots;
use crate::browser::rd_policy::RdPolicy;

use super::EgressProxy;

mod stetdoc;
pub(crate) use stetdoc::Stetdoc;

/// A hook run with a session's run folder just before it is removed
/// (`HostConfig::with_run_removal_hook`).
pub(crate) type RunRemovalHook = Arc<dyn Fn(&std::path::Path) + Send + Sync>;

/// A hook run as a session's removal starts waiting for its processes, with the session's
/// claimed Chrome debugging port (`HostConfig::with_tree_wait_hook`).
pub(crate) type TreeWaitHook = Arc<dyn Fn(Option<u16>) + Send + Sync>;

/// A hook run between a skill pack's two reads, with its id (`HostConfig::with_pack_read_hook`).
pub(crate) type PackReadHook = Arc<dyn Fn(&str) + Send + Sync>;

/// What the browser entry and the agents' `PATH` need beyond the hook: the proxy, stetdoc's
/// folder, where to look for Chrome, and the browser slots.
#[derive(Clone)]
pub(crate) struct LaunchWiring {
    pub(crate) proxy: Option<Arc<dyn EgressProxy>>,
    pub(crate) path_prepend: Option<PathBuf>,
    /// A Chrome the tests force, in place of the search.
    pub(crate) browser_executable: Option<PathBuf>,
    /// Where the launch prep looks for Chrome; `None` is this machine's roots
    /// (`ChromeRoots::system` with the data folder as app data).
    pub(crate) chrome_roots: Option<ChromeRoots>,
    /// Reads the firm's Chrome, Edge and Chromium `RemoteDebuggingAllowed` before any browser
    /// is picked (`browser::rd_policy`): this machine's stores in production, nothing set in
    /// tests (`RdPolicy::wired`) unless a test passes a fake.
    pub(crate) rd_policy: Arc<RdPolicy>,
    /// The browser slots: the limit from the machine's memory, and the sessions holding one.
    pub(crate) browser_slots: BrowserSlots,
    /// macOS and Linux: where the browser socket folders go and the start-up sweep looks;
    /// `None` is `/tmp`. Tests pass a folder of their own.
    #[cfg(unix)]
    pub(crate) browser_socket_root: Option<PathBuf>,
    /// The environment an agent's spec starts from, in place of the host's own
    /// (`std::env::vars_os` at launch), for tests; `None` reads the host's.
    pub(crate) inherited_env: Option<Vec<(OsString, OsString)>>,
    /// The Chrome for Testing download's tools; `None` is `SystemTools` (curl, ditto, tar).
    pub(crate) install_tools: Option<Arc<dyn InstallTools>>,
    /// The download's pin in place of this release's (`browser::pin`), for tests whose fake
    /// tools write their own zip; `None` is the release's pin for the machine.
    pub(crate) browser_pin: Option<crate::browser::pin::Pinned>,
    /// The download's route when `network.upstream_proxy` is unset: the system's proxy in
    /// production; straight in this crate's tests and its dependents' (`test-support`), so no
    /// test asks this machine's proxy settings or PAC.
    pub(crate) browser_upstream: clauseo_sandbox::Upstream,
    /// Whether the host keeps its own Chrome for Testing current by itself on a Mac: at its start
    /// and when the browser's switch turns on (`actor/browser_install.rs`). Off unless the
    /// desktop turns it on, so no test reaches the network.
    pub(crate) browser_auto_install: bool,
    /// The sign-in hook, the sign-in-again test, and the host's sign-in state.
    pub(crate) sign_in: SignIn,
    /// Run between a skill pack's two reads, for tests (`actor/settings/packs.rs`).
    pub(crate) pack_read_hook: Option<PackReadHook>,
    /// The case-law connector's relays (R24); `None`: no session gets case law.
    pub(crate) relays: Option<crate::connectors::Relays>,
    /// The connector commands' wiring (R24, `with_connectors`); `None`: each is refused.
    pub(crate) connectors: Option<crate::connectors::ConnectorsWiring>,
    /// The keychain the lawyer's MCP server values live in (`HostConfig::with_mcp_secrets`);
    /// `None`: no value can be saved (`mcp.secret_store_failed`) and no server that names one
    /// starts.
    pub(crate) mcp_secrets: Option<Arc<dyn clauseo_connectors::SecretStore>>,
    /// The browser sign-in of the lawyer's remote servers (`HostConfig::with_tool_sign_in`);
    /// `None`: a `SignIn` is refused and no server is probed or sent a token.
    pub(crate) tool_sign_in: Option<clauseo_connectors::ToolSignIn>,
    /// What opens a tool's sign-in page (`HostConfig::with_tool_sign_in`).
    pub(crate) tool_opener: Option<Arc<dyn crate::connectors::ConnectorOpener>>,
    /// Finds a lawyer's MCP server's program at a save and a launch
    /// (`HostConfig::with_mcp_resolver`); by default the settings crate's resolver.
    pub(crate) mcp_resolve: crate::agent::loads::lawyer::Resolve,
    /// The confirm before a server is added or its launch changes (`HostConfig::with_mcp_confirm`);
    /// `None` declines every such save.
    pub(crate) mcp_confirm: Option<Arc<dyn super::mcp::McpLaunchConfirm>>,
    /// The confirm before a bring-in copies (`HostConfig::with_bring_in_confirm`); `None`
    /// declines every bring-in.
    pub(crate) bring_in_confirm: Option<Arc<dyn super::bring_in::BringInConfirm>>,
    /// The native file picker for `PickBringIn` (`HostConfig::with_bring_in_picker`); `None`
    /// refuses every pick.
    pub(crate) bring_in_picker: Option<Arc<dyn super::bring_in::BringInPicker>>,
    /// Finds the MCP servers other apps set up, for Settings › Tools' import
    /// (`HostConfig::with_mcp_import`); `None`: nothing is importable.
    pub(crate) mcp_find: Option<crate::config::mcp::McpFinder>,
    /// The other apps' folders "Bring over from other apps" reads
    /// (`HostConfig::with_other_apps`); `None`: no app's folder is read.
    pub(crate) other_apps: Option<Arc<super::other_apps::AppFolders>>,
    /// Run off the actor with a run folder's path just before the folder is removed, for tests
    /// (`launch_checks::discard`).
    pub(crate) run_removal_hook: Option<RunRemovalHook>,
    /// How long a run folder's removal waits for the agent's tree and its Chrome to be gone
    /// (`HostConfig::with_tree_wait`, default `DEFAULT_TREE_WAIT`).
    pub(crate) tree_wait: Duration,
    /// Run off the actor as a session's removal starts its wait, with the session's claimed
    /// Chrome debugging port, for tests (`HostConfig::with_tree_wait_hook`).
    pub(crate) tree_wait_hook: Option<TreeWaitHook>,
    /// Whether a run folder removal's thread fails to start, for tests
    /// (`HostConfig::with_removal_thread_failing`).
    pub(crate) removal_thread_fails: bool,
    /// The sessions whose removal ran past [`Self::tree_wait`]: their proxy, relay and claims,
    /// held until the host stops (`launch_checks::straggler`).
    pub(crate) held: HeldRuns,
    /// The block list's seams (ADR 0053, `BlockListSeams::apply`); `None`, or nothing
    /// enforcing the list (`blocklist::needed`): no fetch. Boxed, so the actor (which keeps
    /// this wiring) stays within the host thread's close-future budget.
    pub(crate) blocklist: Option<Box<crate::blocklist::BlockListSeams>>,
    /// The stetdoc the Word blackline and tracked changes run (`HostConfig::with_stetdoc`);
    /// `None`: refused.
    pub(crate) stetdoc: Option<Stetdoc>,
    /// The fake server skill downloads and searches go to, for tests
    /// (`HostConfig::with_skill_server`); `None`: GitHub and skills.sh over https.
    pub(crate) skill_server: Option<String>,
    /// Where every suggested tool's address moves for a test (`with_suggested_origin`); `None`
    /// in every release, where the list's own addresses stand.
    pub(crate) suggested_origin: Option<String>,
    /// The program tools' installer and launches (`HostConfig::with_program_tools`); `None`:
    /// an add is `mcp.runtime_missing`, and a saved program tool starts in no session.
    pub(crate) program_tools: Option<Arc<dyn super::program_tools::ProgramTools>>,
    /// The interactive views' check (`HostConfig::with_view_checker`); `NoViewChecker` checks
    /// nothing.
    pub(crate) view_checker: Arc<dyn crate::views::ViewChecker>,
    /// The browser panels (`HostConfig::with_browser_panels`, decision record 0065): none, the
    /// default, opens no panel relay.
    pub(crate) browser_panels: Option<Arc<crate::browser_panel::PanelHub>>,
    /// Hears each view relay a launch opens, for tests (`HostConfig::with_view_relay_tap`).
    #[cfg(feature = "test-support")]
    pub(crate) view_tap: Option<crate::views::ViewRelayTap>,
}

impl Default for LaunchWiring {
    fn default() -> Self {
        Self {
            proxy: None,
            path_prepend: None,
            browser_executable: None,
            chrome_roots: None,
            rd_policy: Arc::new(RdPolicy::wired()),
            browser_slots: BrowserSlots::new(None),
            #[cfg(unix)]
            browser_socket_root: None,
            inherited_env: None,
            install_tools: None,
            browser_pin: None,
            #[cfg(any(test, feature = "test-support"))]
            browser_upstream: clauseo_sandbox::Upstream::Direct,
            #[cfg(not(any(test, feature = "test-support")))]
            browser_upstream: clauseo_sandbox::Upstream::System,
            browser_auto_install: false,
            sign_in: SignIn::default(),
            pack_read_hook: None,
            relays: None,
            connectors: None,
            mcp_secrets: None,
            tool_sign_in: None,
            tool_opener: None,
            mcp_resolve: Arc::new(crate::agent::loads::lawyer::resolve_here),
            mcp_confirm: None,
            bring_in_confirm: None,
            bring_in_picker: None,
            mcp_find: None,
            other_apps: None,
            suggested_origin: None,
            program_tools: None,
            run_removal_hook: None,
            tree_wait: super::DEFAULT_TREE_WAIT,
            tree_wait_hook: None,
            removal_thread_fails: false,
            held: HeldRuns::default(),
            blocklist: None,
            stetdoc: None,
            skill_server: None,
            view_checker: Arc::new(crate::views::NoViewChecker),
            browser_panels: None,
            #[cfg(feature = "test-support")]
            view_tap: None,
        }
    }
}

impl std::fmt::Debug for LaunchWiring {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LaunchWiring")
            .field("proxy", &self.proxy.is_some())
            .field("path_prepend", &self.path_prepend)
            .field("browser_executable", &self.browser_executable)
            .field("chrome_roots", &self.chrome_roots)
            .field("rd_policy", &self.rd_policy)
            .field("browser_slots", &self.browser_slots)
            // Names and values stay out: the environment holds secrets.
            .field("inherited_env", &self.inherited_env.is_some())
            .field("install_tools", &self.install_tools.is_some())
            .field("sign_in", &self.sign_in)
            .field("relays", &self.relays)
            .field("connectors", &self.connectors)
            .field("mcp_secrets", &self.mcp_secrets.is_some())
            .field("tool_sign_in", &self.tool_sign_in.is_some())
            .field("mcp_confirm", &self.mcp_confirm.is_some())
            .field("bring_in_confirm", &self.bring_in_confirm.is_some())
            .field("bring_in_picker", &self.bring_in_picker.is_some())
            .field("tree_wait", &self.tree_wait)
            .field("stetdoc", &self.stetdoc)
            .finish_non_exhaustive()
    }
}
