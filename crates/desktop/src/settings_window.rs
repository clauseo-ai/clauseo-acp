//! The `settings` window: `ui/app`'s `settings.html`, opened beside `main`
//! (`docs/decisions/0028-settings-window.md`).
//!
//! Contract:
//! - Made on open, destroyed on close; never hidden. [`open_or_focus`] brings an open one
//!   forward (unminimised, shown, focused), else builds it: 960 by 700 fitted to the work area
//!   of the monitor `main` is on and centred there (`window_size.rs`; window-state never
//!   restores it), the https scheme like
//!   `main` (one origin, so one local storage), the room's frame (`window_frame.rs`: on the
//!   Mac the overlay title bar with the lights where the page draws its corner lights; on
//!   Windows no decorations, the page's three caption buttons and Snap Layouts on maximise),
//!   the page's CSP on its scripts (`csp.rs`), and in the e2e build the same webview arguments
//!   and init script as `main`, since `WebView2` webviews sharing a profile must match.
//! - Callers: the `open_settings` command (granted to `main` only) and, on the Mac, the app
//!   menu's "Settings…" item on Cmd+, (`menu.rs`). No menu on Windows or Linux.
//! - Each window's destruction drops its bridge stream ([`on_destroyed`]), one its page's
//!   `open_stream` still waiting for the host included; destroying `main` destroys `settings`
//!   too, so closing `main` still ends the app. Only a build that worked is recorded.
//! - The page retitles its window in the app's language (`set_title`, granted to `settings`
//!   alone, [`TITLE_PERMISSION`]); [`TITLE`] is the English one it opens with.
//! - Nothing here is main-like: main-only behaviour stays keyed on `MAIN_WINDOW`.

use tauri::{Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::bridge::Bridge;
use crate::view_check::VIEW_CHECK_WINDOW;
use crate::window_size::WorkArea;
use crate::{MAIN_WINDOW, csp, window_frame, window_size};

/// The settings window's label. `capabilities/settings.json` grants by it
/// (`"windows": ["settings"]`), and `capabilities/frame.json` names it beside `main`.
pub(crate) const SETTINGS_WINDOW: &str = "settings";

/// The one core permission `capabilities/settings.json` grants beside the drag pair: the page
/// sets its window's title in the app's language (Windows shows it in the taskbar and Alt+Tab).
/// `main` does not have it. A test holds the file to it.
#[cfg(test)]
pub(crate) const TITLE_PERMISSION: &str = "core:window:allow-set-title";

/// The page it shows, an entry of `ui/app`'s build.
const PAGE: &str = "settings.html";

/// The window's title (the Mac hides it; Windows shows it in the taskbar).
const TITLE: &str = "Settings";

/// A part of the settings window `open_settings` can open it at (R24: the room's case-law hint
/// and banner open Connectors; R17: UC's first-run button opens Protection; U12: the toolbar's
/// plan card opens Plan and usage; UD1: the first screen's "What's sent" opens Privacy; run 3:
/// Home's suggested-tools line opens Tools, and the library's browser opens Web and views). Closed,
/// as the app
/// asked: a value the build does not know is refused when the command's arguments decode, never
/// ignored, and a new section is added here together with the page that shows it (ADR 0002's
/// rule for commands, which a webview sends).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[cfg_attr(test, derive(specta::Type))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum SettingsSection {
    /// The Connectors section.
    Connectors,
    /// The Protection section: the sandbox's state, its set-up and removal (decision record
    /// 0051). The page is the app's.
    Protection,
    /// Plan and usage: each agent's plan and its limits.
    Usage,
    /// The Privacy section: the anonymous counts and what they include.
    Privacy,
    /// The Tools section: the lawyer's MCP servers and the suggested tools.
    Tools,
    /// The Web and views section: web search, the browser, interactive views and the unsafe
    /// sites the lawyer let through.
    Web,
    /// Bring over from other apps: tools, skills and old chats from `ChatGPT`, Claude, Claude
    /// Code and Codex (decision record 0066); Home's card opens it.
    BringOver,
}

impl SettingsSection {
    /// The page's fragment for it: `settings.html#connectors`, `settings.html#protection`,
    /// `settings.html#usage`, `settings.html#privacy`, `settings.html#tools`, `settings.html#web`,
    /// `settings.html#bring-over`.
    fn fragment(self) -> &'static str {
        match self {
            Self::Connectors => "connectors",
            Self::Protection => "protection",
            Self::Usage => "usage",
            Self::Privacy => "privacy",
            Self::Tools => "tools",
            Self::Web => "web",
            Self::BringOver => "bring-over",
        }
    }
}

/// In tests, the fragments [`open_or_focus`] set on an open window, when the app manages one:
/// the mock runtime runs no script, so this is how a test sees the hash change.
#[cfg(test)]
#[derive(Debug, Default)]
pub(crate) struct HashesSet(pub(crate) std::sync::Mutex<Vec<&'static str>>);

/// Brings the settings window forward, building it when there is none; at `section` when one
/// is named. A new window opens at `settings.html#<section>`; an open one has its
/// `location.hash` set to it (a fixed string from [`SettingsSection`], never the caller's
/// text), which the page will follow on `hashchange` (U15's page; no listener exists yet).
pub(crate) fn open_or_focus<R: Runtime, M: Manager<R>>(
    manager: &M,
    section: Option<SettingsSection>,
) -> tauri::Result<()> {
    let open_at = |window: &WebviewWindow<R>| {
        if let Some(section) = section {
            #[cfg(test)]
            if let Some(set) = manager.try_state::<HashesSet>()
                && let Ok(mut set) = set.0.lock()
            {
                set.push(section.fragment());
            }
            window.eval(format!("location.hash = {:?};", section.fragment()))?;
        }
        raise(window)
    };
    if let Some(window) = manager.get_webview_window(SETTINGS_WINDOW) {
        return open_at(&window);
    }
    build(manager, section).or_else(|error| match manager.get_webview_window(SETTINGS_WINDOW) {
        // Two opens at once: the other built it.
        Some(window) => open_at(&window),
        None => Err(error),
    })
}

/// Unminimises, shows and focuses `window`.
fn raise<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    window
        .unminimize()
        .and_then(|()| window.show())
        .and_then(|()| window.set_focus())
}

/// Builds the settings window (see the contract).
fn build<R: Runtime, M: Manager<R>>(
    manager: &M,
    section: Option<SettingsSection>,
) -> tauri::Result<()> {
    // The release build opens on the monitor `main` is on, fitted to its work area and centred
    // there. The e2e and marks builds open at the size whatever the work area, like `main`, and
    // Tauri centres them; so do the unit tests, whose mock runtime has no monitor to ask.
    let area = if cfg!(any(feature = "e2e", test)) {
        None
    } else {
        window_size::main_work_area(manager.app_handle())
    };
    let (width, height) = window_size::fit(window_size::SETTINGS_SIZE, area.map(WorkArea::size));
    let page = match section {
        Some(section) => format!("{PAGE}#{}", section.fragment()),
        None => PAGE.to_owned(),
    };
    let builder = WebviewWindowBuilder::new(manager, SETTINGS_WINDOW, WebviewUrl::App(page.into()))
        .title(TITLE)
        .use_https_scheme(true)
        .inner_size(width, height);
    let builder = match area {
        Some(area) => {
            let (x, y) = window_size::centred((width, height), area);
            builder.position(x, y)
        }
        None => builder.center(),
    };
    let builder = window_size::with_ground(window_frame::with_frame(builder));
    // Windows, centred on `main`'s monitor: built hidden and shown once moved, so it never shows
    // first where tao put it
    let moving = move_to(cfg!(windows), (width, height), area);
    let builder = if moving.is_some() {
        builder.visible(false)
    } else {
        builder
    };
    let builder = csp::on_scripts(builder, manager);
    let builder = crate::navigation::guard(builder, manager);
    #[cfg(feature = "e2e")]
    let builder = builder.initialization_script(crate::e2e::init_script());
    let built = number_build(manager);
    let window = builder.build()?;
    // Windows takes the centre in pixels: a logical one could open on another monitor with mixed
    // scaling (window_size::centred_px)
    if let Some((x, y)) = moving {
        moved_then_shown(
            || window.set_position(tauri::PhysicalPosition::new(x, y)),
            || window.show(),
        );
    }
    window_size::paint_first_frame(&window);
    // The Windows maximise cover makes a Win32 child window and subclasses this one, which must
    // happen on the window's own thread; `open_settings` builds from an async command's thread.
    let framed = window.clone();
    // Off Windows it was built hidden: shown after, in the ground (window_size.rs).
    window.run_on_main_thread(move || {
        window_frame::after_build(&framed);
        window_size::show_first_frame(&framed);
    })?;
    on_destroyed(&window, built);
    Ok(())
}

/// Where the settings window is moved to after its build, in physical px: on Windows
/// (`windows`) with `main`'s work area to centre on, [`window_size::centred_px`]; else nowhere,
/// the builder having placed it. A window that moves is built hidden and shown after the move.
pub(crate) fn move_to(
    windows: bool,
    size: (f64, f64),
    area: Option<WorkArea>,
) -> Option<(i32, i32)> {
    area.filter(|_| windows)
        .map(|area| window_size::centred_px(size, area))
}

/// Moves the window (`set_position`), then shows it (`show`). A refused move or show is logged
/// and the build goes on: the window stays where it was built rather than lost, since a `?`
/// here would skip the frame, the first frame and the bridge's record of the window.
pub(crate) fn moved_then_shown<E: std::fmt::Display>(
    set_position: impl FnOnce() -> Result<(), E>,
    show: impl FnOnce() -> Result<(), E>,
) {
    if let Err(error) = set_position() {
        tracing::warn!(%error, "the settings window was not moved to main's monitor");
    }
    if let Err(error) = show() {
        tracing::warn!(%error, "the settings window built hidden for its move was not shown");
    }
}

/// Numbers a window's build in the bridge, before it is built (`None` when no bridge is
/// managed, in tests). Nothing is recorded until [`on_destroyed`], after the build worked.
pub(crate) fn number_build<R: Runtime, M: Manager<R>>(manager: &M) -> Option<u64> {
    manager
        .try_state::<Bridge>()
        .map(|bridge| bridge.number_build())
}

/// Records in the bridge that `window` was built as number `built` (`Bridge::window_built`),
/// and when it is destroyed runs [`closed`] for it. Called only once the build worked: a second
/// open that failed on the label records nothing.
pub(crate) fn on_destroyed<R: Runtime>(window: &WebviewWindow<R>, built: Option<u64>) {
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    if let (Some(built), Some(bridge)) = (built, app.try_state::<Bridge>()) {
        bridge.window_built(&label, built);
    }
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            closed(&app, &label, built);
        }
    });
}

/// What follows the window `label`, built as number `built`, being destroyed: the bridge drops
/// its stream (`Bridge::close_window`), and when it is `main` the settings window and the view
/// check's hidden one are destroyed too, so the app ends as it did with one window.
pub(crate) fn closed<R: Runtime, M: Manager<R>>(manager: &M, label: &str, built: Option<u64>) {
    if let (Some(built), Some(bridge)) = (built, manager.try_state::<Bridge>()) {
        bridge.close_window(label, built);
    }
    if label != MAIN_WINDOW {
        return;
    }
    for other in [SETTINGS_WINDOW, VIEW_CHECK_WINDOW] {
        if let Some(window) = manager.get_webview_window(other) {
            // Best effort: a window that cannot be destroyed stays, and closing it ends the app.
            let _destroyed = window.destroy();
        }
    }
}

#[cfg(test)]
mod tests;
