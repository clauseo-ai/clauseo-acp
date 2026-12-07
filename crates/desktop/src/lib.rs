//! The Tauri shell: the `main` window showing `ui/app`, the `settings` window showing its
//! `settings.html` when opened, the fixed plugin set, and the bridge from the windows' commands
//! to the session host (`clauseo-host`).
//!
//! Contract:
//! - Two windows, both built in code (`tauri.conf.json` has none): `main` at setup, and
//!   `settings` on `open_settings` or, on the Mac, the app menu's "Settings…" on Cmd+,
//!   (`menu.rs`, `settings_window.rs`, `docs/decisions/0028-settings-window.md`).
//!   `settings` is made on open and destroyed on close; a window's destruction drops its stream,
//!   and `main`'s destroys `settings`, so closing `main` still ends the app. A third, hidden one,
//!   `view-check`, lives for one interactive view's check (`view_check.rs`); no capability
//!   grants it anything, and `main`'s destruction destroys it too.
//! - The private address `clauseo-page` (`page_scheme.rs`) is registered on the builder: the
//!   sealed frame interactive views are shown in, and the check window's pages. The host gets
//!   the checker over it (`view_check::with_view_checker`).
//! - The private address `clauseo-browser` (`browser_scheme.rs`) is registered on the builder:
//!   the browser panel's frames, state and the lawyer's asks, from the panel hub the host's
//!   config gets (decision record 0065).
//! - The private address `clauseo-paper` (`paper_scheme.rs`) is registered on the builder: a
//!   paper's bytes for its preview, by its file ref, in ranges (decision record 0068).
//! - Setup opens the window first, then starts the host on a thread of its own
//!   (`host_start.rs`), so the webview never waits for the store; a command sent before the host
//!   is ready waits for it, and after a failed start gets that start's error. That thread starts
//!   the Documents lookup on one more (`host_start::documents_later`: a share may be down), which
//!   the host takes when it answers; the host runs with the effective settings (`Effective::load`,
//!   system policy sources), the `PassthroughLauncher`, the refused folders of `refused_folders`,
//!   the launch profile (`profile.rs`, built on that thread; none when it cannot be built) and
//!   egress proxies (`egress.rs`). Exit waits for the start, then `HostHandle::shutdown`,
//!   `HostJoin::join` and the proxies' stop, on their own thread, then exits.
//! - Every quit runs the agents' stop before the process ends (`quit.rs`): a closed window or
//!   `AppHandle::exit` through `RunEvent::ExitRequested`; on Unix the first SIGTERM, SIGINT or
//!   SIGHUP through `AppHandle::exit(0)` (`quit_signals.rs`: caught by handlers on Tauri's
//!   runtime, never blocked, so the agents start with their default actions; a second one exits
//!   at once with `128 + signo`); and macOS's own quit (the app menu's Quit,
//!   the Dock, logout, shutdown), which reaches only `RunEvent::Exit`, synchronously there within
//!   `EXIT_STOP_WAIT` (13 s). Windows needs none of this: the Job Object's kill-on-close ends
//!   each agent's tree when the process dies, however it dies, so a logoff or shutdown
//!   (`WM_ENDSESSION`) waits at most `SESSION_END_WAIT`, 3.5 s. SIGKILL or a crash leaves the
//!   agents' groups running on Unix. Every quit hides the windows as it starts: on
//!   `ExitRequested` after `prevent_exit` and the window state's save on the main thread (never
//!   from another thread), then the stopper starts; `RunEvent::Exit` after the plugin's own
//!   save. The window state never saves the visibility. `RunEvent::Exit` with nothing running
//!   returns at once (a Windows logoff reaches it through tao's `WM_ENDSESSION`), and a second
//!   start during a quit raises nothing (`quit::on_second_start`).
//! - On Windows, `run` first checks the `WebView2` runtime; when it is missing or older than
//!   `minimumWebview2Version`, a task dialog says so and `run` returns without building the app.
//! - The host's pre-write guard hook runs this executable with `--pre-write-guard`, which `main`
//!   answers before anything starts ([`guard_requested`], `pre_write_guard.rs`).
//! - Every other start first asks whether it runs inside the agent sandbox ([`launch`],
//!   `jailed.rs`): inside, it prints one line and exits with [`SANDBOXED_EXIT`] before `run`,
//!   so no window, no single-instance hand-off and no settings read.
//! - Twenty-four async commands (`commands.rs`), each granted by its own permission in
//!   `capabilities/main.json` (`count_ui` in `capabilities/counts.json`, `main` only) and
//!   listed in `build.rs`'s `AppManifest`. Beside them that file
//!   grants only the two window commands of Tauri's drag script, and `window_frame.rs` adds
//!   the caption buttons' four on Windows and Linux (0015). `capabilities/settings.json`
//!   grants the settings window seven of the commands (`dispatch`, `query`, `open_stream`,
//!   `subscribe_app`, `ack`, `display_info`, `setup`) and the same drag pair, and the bridge admits
//!   from it only `SetUiSettings`, `SetToolSettings`, `SetPrivacySettings` and `GetSettings`
//!   (and `RefreshLimits`, and the updater's `SetUpdateMode`, `CheckForUpdate` and
//!   `GetUpdate`, 0037), and of the app feed only `settings_changed` and `update_changed`:
//!   never the matter and thread lists (0028). `setup` (0048, `setup.rs`) has its own
//!   allow-list per window, and its events go to both windows.
//!   Every argument is checked in Rust first, and every host call runs as `LocalDesktop`.
//!   The `e2e` build adds `perf_channel_bytes` (`e2e.rs`, granted by `capabilities/e2e.json`),
//!   and the `marks` build `marks_memory` and `marks_finish` (`marks.rs`,
//!   `capabilities/marks.json`), granted to `main` alone. `tauri.conf.json` names `main`,
//!   `settings` and `counts`: those builds add the two at setup (`e2e::grant_scoreboard`), and the
//!   default build has neither.
//! - The start-up logs its steps in host.log (`startup.rs`): `clauseo_desktop::startup::lifecycle`
//!   lines from `run` to the main window's page load, and one `clauseo_desktop::page::lifecycle`
//!   line with the page's own marks (`page_marks`), each in ms since `run` began.
//! - Each command call logs one `clauseo_desktop::ipc::lifecycle` line in host.log, the first
//!   300 of a run (`ipc.rs`): its name, start, length, outcome, and no argument.
//! - One `ipc::Channel` per window carries its stream (`bridge/`): each message an event's JSON
//!   as the host encoded it, a setup event (0048), a fragment of either, or a stream failure,
//!   always below 8 KB (and in the `e2e` build an event with its receive time, `timed`). At most
//!   256 KB unacknowledged per window; a 5 s watchdog that fires once per stall. A window's
//!   channel lives until the window is destroyed (`Bridge::close_window`).
//!   `docs/decisions/0012-desktop-bridge.md` records the commands, the capability and the message
//!   format. Never Tauri events. Opening `main`'s or the `settings` window's channel follows the
//!   limits on it (`HostHandle::subscribe_limits`, `follows_limits`), counted and restarted like
//!   the window's other messages; a restart sends the current view only, never the account
//!   changes it missed. No other window follows the limits.
//! - The host's log file (`host_log.rs`, 0047): started in `run` before the app, its guard in
//!   managed state, flushed by the stop thread after the host stops.
//! - The anonymous usage counts (`counts.rs`, 0036): opened on the host's start thread and
//!   handed to the host (`HostConfig::with_counts`), saved and sent by one task on Tauri's
//!   runtime every 60 s and at exit, with `time_open` from the two windows' focus.
//! - The native focus of `main` or the `settings` window dispatches
//!   `RefreshLimits { agent: None, why: Shown }` from Rust; the host throttles it.
//! - Both windows' scripts carry `app.security.csp` like its page, the colouring worker's
//!   included: Tauri sends the header with `.html` only (`csp.rs`).
//! - No command takes a path but `chooser_list`'s typed one (`chooser.rs`, checked there; the
//!   chooser admits only through a native confirm): folders come from a dialog drawn in Rust,
//!   files are named by the refs the host issued; `reveal` names a matter or the data folder.
//! - Plugins are called from Rust only. Each is registered with `plugin_rust_only`, which drops the
//!   script a plugin would inject into the page (`rust_only.rs`). clippy's `disallowed-methods`
//!   (`clippy.toml`) forbids the other public ways we know of to register a plugin, grant a
//!   permission at runtime, or build or change the context (its config, assets and permissions)
//!   after `tauri-config` has checked it.
//! - The eight plugins below are the whole set. `cargo xtask check` fails on any other
//!   `tauri-plugin-*` dependency, and on the `devtools` or `protocol-asset` features of `tauri`.
//! - The TypeScript bindings in `ui/app/src/transport/bindings.ts` are written by a unit test
//!   (`src/commands/bindings.rs`); tauri-specta and specta are dev-dependencies only.

// The admin copy's refresh at start-up runs on Windows; its decision is tested everywhere, and
// the updater's arm64 gate (update/arch.rs) reads it wherever the updater is built.
#[cfg(any(test, not(target_os = "linux")))]
mod admin_refresh;
#[cfg(test)]
mod agent_browser_pin;
mod blocklist;
mod bridge;
mod bring_in;
mod browser_scheme;
mod chooser;
mod commands;
mod connectors;
mod counts;
mod csp;
mod delete_app_data;
mod dialogs;
#[cfg(feature = "e2e")]
mod e2e;
mod egress;
mod frame;
mod host_log;
mod host_start;
mod ipc;
mod jailed;
mod last_run;
mod machine_memory;
#[cfg(feature = "marks")]
mod marks;
mod mcp;
#[cfg(any(test, target_os = "macos", windows))]
mod menu;
mod native_mark;
mod navigation;
mod no_webrtc;
mod open;
mod page_scheme;
mod paper_scheme;
mod permissions;
mod picked;
mod pre_write_guard;
mod profile;
mod program_tools;
mod quit;
#[cfg(unix)]
mod quit_signals;
mod rust_only;
mod settings_window;
mod setup;
mod smart_app_control;
mod startup;
#[cfg(test)]
mod stetdoc_pin;
#[cfg(test)]
mod test_support;
#[cfg(test)]
mod tests;
mod ui_language;
mod update;
mod view_check;
mod webview2;
mod window_events;
mod window_frame;
mod window_size;

use std::sync::{Arc, atomic::Ordering};

use bridge::Bridge;
use clauseo_host::HostConfig;
use clauseo_settings::{Locations, PlatformDirs as _, SystemDirs, SystemEnv};
use host_start::{HostCell, HostStart, host_config, load_effective};
pub(crate) use host_start::{host_launcher, host_spawn_options};
pub use jailed::{
    AppStages, Launched, REFUSAL, SANDBOXED_EXIT, SandboxProbe, Signal, Stages, SystemProbe,
    launch, refusal,
};
#[cfg(windows)]
pub use navigation::keep_no_dns_in_env;
pub use pre_write_guard::guard_requested;
use profile::{DesktopProfile, with_profile};
use quit::{Exit, SetupStop};
use rust_only::PluginRustOnly;
use tauri::webview::PageLoadEvent;
use tauri::{App, AppHandle, Manager, RunEvent, Runtime, WebviewUrl, WebviewWindowBuilder};
pub(crate) use window_events::{follows_limits, on_any_window_event, raise_main_window};
#[cfg(windows)]
pub use window_size::ground_in_env;

/// Bumped by `cargo xtask buildtime` to time an edit to this crate. Nothing reads it.
pub const BUILDTIME_MARKER: u64 = 0;

/// What `tests/canary.rs` drives: the counts opened and ticked as the app opens and ticks them.
/// Not an interface.
#[doc(hidden)]
pub mod counts_for_tests {
    pub use crate::counts::{about, counts_on, open, open_with, tick_once};
}

/// What `tests/quit_on_signal.rs` drives: the signal thread the app starts (`quit_signals.rs`).
/// Not an interface.
#[cfg(unix)]
#[doc(hidden)]
pub mod quit_signals_for_tests {
    pub use crate::quit_signals::{QuitSignals, exit_code};
}

/// The main window's label. `capabilities/main.json` grants by it (`"windows": ["main"]`), so
/// rename both together: a window whose label no capability names gets no IPC at all.
pub(crate) const MAIN_WINDOW: &str = "main";

/// The main window's class, not tao's shared one: `admin_copy.nsh` and the e2e close find it.
pub(crate) const MAIN_WINDOW_CLASS: &str = "ClauseoMainWindow";

/// The app's context, from the checked `tauri.conf.json` and capabilities. Generic, so the
/// mock-runtime tests run under the same capabilities as the app.
#[expect(
    clippy::disallowed_methods,
    reason = "generate_context! expands to Context::new; it is the one place a context is built"
)]
fn context<R: Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

/// The window-state plugin. Not decorations: the frame is the room's (`window_frame.rs`), never a
/// saved one. The state lives in the local data folder, not Roaming `AppData`, so a share that is
/// down cannot stall start or quit (`app.appDirectoriesOverride` in tauri.conf.json). The Roaming
/// state is not migrated: a saved window size is lost once.
fn window_state<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_window_state::Builder::new()
        .with_state_flags(window_size::state_flags())
        .with_denylist(window_size::state_denylist())
        .build()
}

/// `builder` with the app's private addresses: the views' `clauseo-page` (`page_scheme.rs`) and
/// the browser panel's `clauseo-browser` with its hub (`browser_scheme.rs`, decision record 0065),
/// and the previews' `clauseo-paper` (`paper_scheme.rs`, decision record 0068).
fn with_schemes<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    paper_scheme::register(browser_scheme::register(page_scheme::register(builder)))
}

/// Builds the app and runs it until it exits.
pub fn run() -> tauri::Result<()> {
    // The clock of the timing lines in host.log (chooser/trace.rs).
    chooser::trace::launch();
    // The WebView2 runtime's check, then the host's log file, started before the app (startup.rs).
    let Some(host_log) = startup::check_then_log() else {
        return Ok(());
    };
    // The scoreboard's t0, before anything else the app does.
    #[cfg(feature = "e2e")]
    e2e::mark_start();
    let builder = with_schemes(tauri::Builder::default().manage(host_log));
    // Where the quit stands (quit.rs), read by the run loop and the second start's callback.
    let exit = Arc::new(Exit::default());
    let launch_exit = Arc::clone(&exit);
    // The Mac's menu bar (menu.rs). Windows and Linux get none: a menu would be a bar on the
    // undecorated window.
    #[cfg(target_os = "macos")]
    let builder = counts::on_renderer_gone(menu::on_builder(builder));
    let builder = builder
        // First, so a second launch ends before any other plugin starts.
        .plugin_rust_only(tauri_plugin_single_instance::init(
            move |app, _args, _cwd| {
                let _raised = quit::on_second_start(app, &launch_exit);
            },
        ))
        // No URL scheme yet: the scheme is not decided.
        .plugin_rust_only(tauri_plugin_deep_link::init());
    // Reached only through the host's updater (update.rs): release builds, and the e2e build's
    // test release; debug builds get none. Linux is left out: it updates through its package
    // manager (R23), so the plugin never runs there.
    #[cfg(not(target_os = "linux"))]
    let builder = builder.plugin_rust_only(tauri_plugin_updater::Builder::new().build());
    let app = builder
        .plugin_rust_only(window_state())
        // dialog and opener are called from Rust only; the webview gets no permission for them.
        .plugin_rust_only(tauri_plugin_dialog::init())
        .plugin_rust_only(tauri_plugin_opener::init())
        .plugin_rust_only(tauri_plugin_os::init())
        .plugin_rust_only(tauri_plugin_notification::init())
        // The list of COMMANDS in commands.rs; a test checks they agree.
        // Each call stamped as Tauri hands it over, for its line in host.log (`ipc.rs`).
        .invoke_handler(ipc::stamped(tauri::generate_handler![
            commands::dispatch,
            commands::query,
            commands::open_stream,
            commands::subscribe,
            commands::unsubscribe,
            commands::subscribe_app,
            commands::ack,
            commands::answer_permission,
            commands::pick_folder,
            commands::pick_folder_or_choose,
            commands::pick_skill,
            commands::chooser_starts,
            commands::chooser_list,
            commands::chooser_choose,
            commands::chooser_cancel,
            commands::chooser_shown,
            commands::display_info,
            commands::open_external,
            commands::open_file,
            commands::reveal,
            commands::open_settings,
            commands::count_ui,
            commands::setup,
            commands::quit_app,
            commands::open_privacy_settings,
            commands::page_marks,
            commands::set_layout_menu,
            commands::permissions,
            commands::ask_permission,
            #[cfg(feature = "e2e")]
            e2e::perf_channel_bytes,
            #[cfg(feature = "marks")]
            marks::marks_memory,
            #[cfg(feature = "marks")]
            marks::marks_finish,
        ]))
        .on_window_event(on_any_window_event)
        .setup(|app| {
            // Keychain dialogs off before any keychain read (the agents' keys, the host's): none
            // may show unless the lawyer pressed Allow in the permissions step. Another build's
            // item fails to read (errSecAuthFailed) instead; the step's row explains (quiet.rs).
            permissions::quiet_start();
            // A quit signal from here on stops the agents as the normal quit does.
            #[cfg(unix)]
            quit_signals::quit_on_signals(app.handle().clone());
            // The scoreboard commands' capabilities, in the e2e and marks builds only.
            #[cfg(feature = "e2e")]
            e2e::grant_scoreboard(app)?;
            // The caption buttons' window commands, on Windows and Linux.
            window_frame::grant_caption_commands(app)?;
            let locations = Locations::resolve_without_documents(&SystemDirs, &SystemEnv)?;
            last_run::start(app.handle(), locations.data_dir()); // a crash from here counts
            // Managed before the window opens: a command reaching unmanaged state fails.
            app.manage(open::AppData(locations.data_dir().to_path_buf()));
            app.manage(open::OpenGates::default());
            let (cell, start) = HostCell::new();
            // The setup command waits on this cell until the setup thread fills it
            // (setup/start.rs).
            let (backend, backend_start) = setup::BackendCell::new();
            // The quit shuts `Agents` down through it (`stop_host_then_exit`).
            app.manage(SetupStop(Arc::clone(&backend)));
            let setup = setup::Setup::new(backend);
            let parts = setup::SetupParts {
                start: backend_start,
                events: setup.events(),
                host: Arc::new(setup::CellHost::new(Arc::clone(&cell))),
                confirm: Arc::new(setup::NativeSetupConfirm::new(app.handle().clone())),
                opener: Arc::new(open::NativeOpener::new(app.handle().clone())),
                home: SystemDirs.home(),
                counts: Arc::new(counts::AppCounts(app.handle().clone())),
            };
            app.manage(Bridge::with_setup(cell, setup));
            app.manage(counts::CountsState::default());
            app.manage(dialogs::LastPick::default());
            app.manage(chooser::Chooser::started());
            let keys = setup::KeySlot::default(); // a granted keychain Ask reads them again
            app.manage(permissions::KeychainGranted::reading(Arc::clone(&keys)));
            open_main_window(app)?;
            #[cfg(any(target_os = "macos", windows))]
            menu::follow_language(app.handle().clone());
            start_host(app.handle().clone(), start, locations, parts, keys, egress::manage(app))?;
            Ok(())
        })
        .build(context::<tauri::Wry>())?;
    app.run(move |app, event| match event {
        RunEvent::ExitRequested { api, code, .. } if !exit.stopped.load(Ordering::Acquire) => {
            api.prevent_exit();
            // One stopper: a later request (another close, the stopper's own exit racing a
            // second one) only waits for it. The first saves the window state here, on the main
            // thread, then hides the windows, then starts the stopper (quit.rs).
            let _first = quit::on_exit_requested(
                &exit,
                || {
                    // The e2e build keeps the real config folder untouched.
                    #[cfg(not(feature = "e2e"))]
                    window_size::save_state(app);
                },
                || quit::hide_windows(app),
                || stop_host_then_exit(app, Arc::clone(&exit), code.unwrap_or(0)),
            );
        }
        RunEvent::Exit => {
            let _waited = quit::stop_on_exit(app, &exit);
        }
        other => startup::on_run_event(&other),
    });
    Ok(())
}

/// Starts the session host on its own thread (`Host::start` blocks until the store opens),
/// its outcome going into the bridge's cell through `start`. The launch profile is built on
/// that thread too (it runs stetdoc and reads files), and so is the machine's memory, which the
/// host's browser limit takes (`machine_memory`), before the host starts. So are the usage
/// counts, which go to the host and to `app`'s `CountsState`, and whose task starts here. So
/// does the agents' setup, from the same effective settings, on a `clauseo-setup` thread of its
/// own (`setup/start.rs`), and the data connectors with their case-law relays
/// (`connectors.rs`, R24). `proxies` are its egress proxies, on every OS (`egress.rs`). On
/// Windows, an `admin-refresh` thread follows it (`admin_refresh.rs`).
fn start_host<R: Runtime>(
    app: AppHandle<R>,
    start: HostStart,
    locations: Locations,
    setup_parts: setup::SetupParts,
    keys: setup::KeySlot,
    proxies: Arc<egress::DesktopProxies>,
) -> std::io::Result<()> {
    // Tauri's resource folder, where a Windows or Linux release bundles stetdoc (profile.rs).
    let resource_dir = app.path().resource_dir().ok();
    let started = host_start::start_on_thread(start, move || {
        let began = open::now();
        // Off this thread: the host starts without Documents and takes it when it answers.
        let documents = host_start::documents_later(locations.clone(), began, |at| {
            at.with_documents(&SystemDirs, &SystemEnv)
        });
        chooser::trace::mark("host start: Documents lookup started", began, "");
        let profile = DesktopProfile::build(&locations, resource_dir.as_deref())
            .map_err(|err| tracing::warn!(%err, "no launch profile: agents start without it"))
            .ok();
        chooser::trace::mark("host start: launch profile built", began, "");
        let mut effective = load_effective(&locations);
        // Before the host and the registry's follower see it: a first run takes the installer's.
        ui_language::seed_from_registry(&mut effective);
        let setup_read = setup::SetupStart::read(&effective, &locations);
        // The host starts refusing launches until the keys load, and those policy blocks.
        let refusals = setup_read.launch_refusals();
        let registry = setup_read.registry();
        let key_notes = Arc::new(setup::KeyNotes::new());
        let key_retry = key_notes.retry_hook();
        let plans = Arc::new(std::sync::RwLock::new(setup::plans_of(&effective)));
        let network: setup::NetworkSlot =
            Arc::new(std::sync::RwLock::new(setup_read.network_at_start()));
        let python = setup::PythonSlot::default();
        let readers = Arc::new(
            setup::SwappableReaders::new(
                &effective,
                Arc::new(host_launcher(SystemDirs.home())),
                Arc::clone(&keys),
                Arc::clone(&plans),
                Arc::clone(&network),
            )
            .with_blocked(setup_read.blocked()),
        );
        let reused = setup::ReusedLogins::default();
        let reread_at = locations.clone();
        let side = setup::HostSide {
            keys: Arc::clone(&keys),
            readers: Arc::clone(&readers) as Arc<dyn setup::LeaveReaders>,
            reused: reused.clone(),
            plans: Arc::clone(&plans),
            network: Arc::clone(&network),
            python: Arc::clone(&python),
            reread: Box::new(move || load_effective(&reread_at)),
            notes: key_notes,
        };
        if let Err(err) = setup::spawn(setup_read, setup_parts, side) {
            tracing::warn!(%err, "no setup thread: setup commands answer internal");
        }
        let exe = std::env::current_exe().ok();
        let counts = counts::open(&locations, &effective, exe.as_deref());
        let data_dir = effective.data_dir().to_path_buf();
        let config = host_config(effective)
            .with_documents_later(documents)
            .with_login_check(Arc::new(setup::DesktopLoginCheck::new(
                SystemDirs.home(),
                reused,
            )))
            .with_sign_in_again(clauseo_agents::is_sign_in_again)
            .with_last_run_unclean(last_run::unclean(&app))
            .with_key_retry(key_retry)
            .with_limits_reader(readers);
        let config = refusals.into_iter().fold(config, |config, (agent, code)| {
            config.with_launch_refused(agent, code)
        });
        let secrets = connectors::secret_store();
        let config = connectors::with_connectors(config, app.clone(), &data_dir, secrets);
        let config = blocklist::with_blocklist(&app, config, secrets);
        let config = mcp::with_mcp_confirm(mcp::with_mcp_secrets(config, secrets), app.clone());
        let config = mcp::with_mcp_import(config);
        let config = mcp::with_other_apps(config);
        let config = bring_in::with_bring_in_confirm(config, app.clone());
        let config = bring_in::with_bring_in_picker(config, app.clone());
        let config = mcp::with_tool_sign_in(config, app.clone());
        let config =
            program_tools::with_program_tools(config, data_dir, registry, Arc::clone(&network));
        let config = view_check::with_view_checker(&app, config);
        let config = match browser_scheme::panels(&app) {
            Some(hub) => config.with_browser_panels(hub),
            None => config,
        };
        let config = match counts {
            Some(opened) => {
                counts::start(&app, opened.clone());
                config.with_counts(opened.0)
            }
            None => config,
        };
        let config = machine_memory::pass_to(
            config,
            machine_memory::total_bytes,
            HostConfig::with_machine_memory,
        );
        let hook = setup::SetupHook::new(keys, plans, network).with_python(python);
        // The updater, and a watch on the host that exits the app to install (update.rs).
        let config = egress::with_proxies(update::with_updater(&app, config, &locations), &proxies);
        update::start_host(&app, with_profile(config, profile, hook))
    })
    .inspect(|()| startup::mark("host thread spawned"));
    // Once the host start is kicked off; nothing waits for it (admin_refresh.rs).
    #[cfg(windows)]
    admin_refresh::spawn();
    started
}

/// Stops the usage counts' task, then, off the UI thread, the agents' jobs (`Agents::shutdown`,
/// at most [`AGENTS_STOP_WAIT`]) and the host (waits for its start, shuts it down, joins it),
/// flushes the log, saves the counts and makes their send at quit, installs an update when the
/// host stopped for one (`update::after_host`, which then restarts the app), then exits with
/// `code`.
fn stop_host_then_exit<R: Runtime>(app: &AppHandle<R>, exit: Arc<Exit>, code: i32) {
    // The counts' task first, so no tick asks a host that is shutting down (`counts.rs`).
    if let Some(counts) = app.try_state::<counts::CountsState>() {
        drop(counts.stop_ticker());
    }
    let fallback = app.clone();
    let fallback_exit = Arc::clone(&exit);
    let app = app.clone();
    let stopper = std::thread::Builder::new()
        .name("clauseo-host-stop".to_owned())
        .spawn(move || {
            // The install (0037); returns when there is none. It does not run once
            // `RunEvent::Exit` holds the main thread (`quit::stop_on_exit`). The window state was
            // saved on the main thread before this thread started.
            quit::stop_steps(&app, |ended, agents_stopped| {
                quit::after_host_unless_exiting(&exit, ended, agents_stopped, |ended, stopped| {
                    // Marked ended right before a restart, which skips `prevent_exit`; never
                    // before the install, which an exit meanwhile must wait for.
                    update::after_host(&app, ended, stopped, || exit.mark_stopped());
                });
            });
            exit.mark_stopped();
            // The e2e build ends the process itself once the host has joined. On a Windows
            // session with no visible window (session 0, as in CI) `app.exit` never yields
            // `RunEvent::Exit`: tao's loop ends only after a paint on a visible window (tao
            // 0.37.2 `event_loop.rs:271`, `:2290`). `cleanup_before_exit` clears resources and
            // hides windows; it does not send `RunEvent::Exit`, so window-state (which saves on
            // that event only) writes nothing to the real config folder. The default build
            // keeps `app.exit`.
            #[cfg(feature = "e2e")]
            #[expect(
                clippy::exit,
                reason = "e2e build only: app.exit never ends the loop without a visible window"
            )]
            {
                app.cleanup_before_exit();
                std::process::exit(code);
            }
            #[cfg(not(feature = "e2e"))]
            app.exit(code);
        });
    if stopper.is_err() {
        // No thread for it: exit now; the host's next start repairs what it left open.
        fallback_exit.mark_stopped();
        host_log::flush_app(&fallback);
        last_run::closed(&fallback);
        fallback.exit(code);
    }
}

/// Builds the `main` window in code, not in `tauri.conf.json`, so builds can add webview arguments
/// here, and give it the page's frame (`window_frame.rs`) and size (`window_size.rs`). The https
/// scheme is fixed before the first release: changing it moves web storage. The title is
/// `productName` from `tauri.conf.json`.
fn open_main_window(app: &App) -> tauri::Result<()> {
    let title = app.package_info().name.clone();
    // The e2e and marks builds open at WINDOW_SIZE whatever the work area; the release build
    // fits it to the primary monitor.
    let fitted = window_size::fitted(window_size::primary_work_area(app.handle()));
    let (width, height) = if cfg!(feature = "e2e") {
        window_size::WINDOW_SIZE
    } else {
        fitted
    };
    let builder = WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::App("index.html".into()))
        .title(title)
        .window_classname(MAIN_WINDOW_CLASS)
        .use_https_scheme(true);
    let builder = window_size::with_size(builder, (width, height)).center();
    // The first frame's ground: on Windows before WebView2, elsewhere shown after (window_size.rs).
    let builder = window_size::with_ground(window_frame::with_frame(builder));
    // Tauri sends the CSP with the page only; the scripts, the colouring worker's among them,
    // get the same policy here (csp.rs). It goes nowhere but the app's pages (navigation.rs).
    let builder = navigation::guard(csp::on_scripts(builder, app), app);
    // The app's language, before any page script: the first paint is in it (ui_language.rs).
    let builder = match ui_language::first_paint_script() {
        Some(script) => builder.initialization_script(script),
        None => builder,
    };
    // The page's perf globals, before any page script.
    #[cfg(feature = "e2e")]
    let builder = builder.initialization_script(e2e::init_script());
    // The page's load, for the start-up's marks (startup.rs); the native mark goes with the first.
    let builder = builder.on_page_load(|window, payload| match payload.event() {
        PageLoadEvent::Started => startup::mark("main window page load started"),
        PageLoadEvent::Finished => {
            startup::mark("main window page load finished");
            native_mark::remove(&window);
        }
    });
    let built = settings_window::number_build(app);
    // On Windows the build waits for WebView2's environment and controller (wry's
    // `wait_with_pump`): the two marks around it time that. The window shows the quiet mark
    // through it on Windows (native_mark.rs).
    startup::mark("main window build started");
    let window = native_mark::through_build(|| builder.build())?;
    startup::mark("main window built");
    window_size::paint_first_frame(&window);
    window_frame::after_build(&window);
    window_size::show_first_frame(&window);
    #[cfg(windows)]
    window_frame::quit_item::add(&window);
    counts::watch_renderer(&window);
    // Off the main thread: the switch is set there, and this waits for its answer. The sealed
    // frame is served to `main` only once it is off (`no_webrtc.rs`).
    let sealed = window.clone();
    drop(tauri::async_runtime::spawn(async move {
        no_webrtc::turn_off(&sealed).await;
    }));
    // Destroyed: the bridge drops main's stream, and the settings window goes too.
    settings_window::on_destroyed(&window, built);
    Ok(())
}
