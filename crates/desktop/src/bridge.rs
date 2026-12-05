//! The bridge between the webview's commands and the session host. It holds the host's
//! [`HostCell`] (every call waits there for the host's start), each window's channel and
//! stream state (`window.rs`, driven by `pump.rs`), and the folder refs this run's
//! `pick_folder` issued. Every host call runs as `Principal::LocalDesktop`; the webview never
//! names a principal.
//!
//! A window's entry lives from its page's `open_stream` until the window is destroyed
//! (`close_window`, from `settings_window::on_destroyed`): then its channel, pumps, app pump and
//! watchdog go. What a window may dispatch or query depends on its label (`admit.rs`, `query`),
//! and so does which setup commands it may send (`setup.rs`, which the bridge holds).

use std::collections::{HashMap, HashSet};
use std::path::{MAIN_SEPARATOR, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Instant;

use clauseo_host::HostHandle;
use clauseo_protocol::{
    Ack, AgentChoiceId, ChatsFrom, CommandEnvelope, CommandId, CommandOutcome, ErrorCode,
    FolderRefId, HostCommand, HostError, HostQuery, KnownPage, Language, PermissionEntry,
    PermissionRequestId, Principal, QueryResult, RefreshWhy, SetupCommand, SkillFrom, StreamId,
    ThreadId, ViewPosition,
};
use tauri::ipc::Channel;

use crate::dialogs::{Confirm, Picker};
use crate::frame::Frame;
use crate::host_start::HostCell;
use crate::picked::{self, PickedFolder};
use crate::settings_window::SETTINGS_WINDOW;
use crate::setup::Setup;
use crate::window_events::FullScreen;

mod admit;
mod permission;
mod pump;
mod search;
mod throttle;
mod window;

use pump::Window;
use throttle::RefreshThrottle;
use window::{AckError, Feed};

// The tests (`tests.rs`, `tests/permission.rs`) name these through this module.
#[cfg(test)]
use clauseo_protocol::{MatterSource, ViewEntry};
#[cfg(test)]
use permission::needs_confirm;

/// The principal of every call: the desktop app on this computer.
const PRINCIPAL: Principal = Principal::LocalDesktop;

/// The option ids claude-agent-acp 0.89.1 offers when it leaves plan mode that switch the
/// session to `bypassPermissions` (`exit-plan-bypass`, `exit-plan-clear-bypass`) or to auto
/// mode (`exit-plan-auto`, `exit-plan-clear-auto`). Choosing one is a mode change, refused for
/// the reason `SetMode` is (see `dispatch`). The host's session meta sends
/// `allowDangerouslySkipPermissions: false`, so the bypass options are no longer offered; the
/// refusal stays for an adapter that offers them anyway, and for the auto options.
const MODE_OPTIONS: [&str; 4] = [
    "exit-plan-bypass",
    "exit-plan-clear-bypass",
    "exit-plan-auto",
    "exit-plan-clear-auto",
];

/// codex-acp 2.2.2's session answers (`dist/index.js:32023-32041, 32228-32250`): Codex keeps
/// them in memory for the rest of the conversation only, never past it
/// (`clauseo-host`'s `agent::codex_options`), so the card says "For this conversation" and
/// answering one asks no "Always allow?" confirm, though its kind is `allow_always`.
const CONVERSATION_OPTIONS: [&str; 3] = [
    "allow_for_session",
    "allow_session",
    "allow_permissions_session",
];

/// A window's stream, with the number of the `open_stream` call that made it.
type Numbered = (u64, Arc<Mutex<Window>>);

/// What the commands share: the host, the windows and the folder refs issued.
pub(crate) struct Bridge {
    /// Where the host's start lands.
    cell: Arc<HostCell>,
    /// Each window's stream, by webview label.
    windows: Mutex<HashMap<String, Numbered>>,
    /// The number the next `open_stream` call or window build takes, in the order they arrive.
    opens: AtomicU64,
    /// The number of each label's latest successful build (`window_built`): a window destroyed
    /// after a newer one of its label was built leaves that one's stream alone (`close_window`).
    builds: Mutex<HashMap<String, u64>>,
    /// Per label, the number below which every `open_stream` belongs to a destroyed window
    /// (`close_window`): a call still waiting for the host when its window closed drops its
    /// stream instead of keeping it. Locked only inside `windows`' lock.
    closed: Mutex<HashMap<String, u64>>,
    /// The folder refs `pick_folder` issued in this run, with each folder's path; `CreateMatter`
    /// takes no other.
    issued: Mutex<HashMap<FolderRefId, PathBuf>>,
    /// The paths `pick_skill` returned in this run; `AddSkill` takes no other.
    pub(super) skills_picked: Mutex<HashSet<String>>,
    /// The data exports `pick_skill` returned this run (decision record 0066), each with the
    /// window it was returned to: the only paths a `PreviewChats` export from that window may
    /// name.
    pub(super) exports_picked: Mutex<HashSet<(String, String)>>,
    /// The settings window's `RefreshLimits`, at most one per agent per 10 s.
    refreshes: RefreshThrottle,
    /// The `setup` command's path and its events (`setup.rs`, 0048).
    setup: Setup,
    /// Whether `main` is in the OS's own full screen, for its app feed (`window_events.rs`).
    full_screen: Arc<FullScreen>,
}

/// Locks `mutex`, taking the data of one a panicking holder left: every critical section here
/// leaves the state whole between statements.
pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A `command.invalid` failure with `message`.
fn invalid(message: impl Into<String>) -> HostError {
    HostError::new(ErrorCode::CommandInvalid, message)
}

impl Bridge {
    /// Tests: a bridge to the host whose start lands in `cell`, with no window yet, and setup
    /// on an unscripted `StubBackend`, silent; the app's bridge is [`Bridge::with_setup`]
    /// with the backend over `Agents`.
    #[cfg(test)]
    pub(crate) fn new(cell: Arc<HostCell>) -> Self {
        Self::with_setup(
            cell,
            Setup::new(Arc::new(crate::setup::StubBackend::default())),
        )
    }

    /// [`Bridge::new`] with `setup` answering the `setup` command.
    pub(crate) fn with_setup(cell: Arc<HostCell>, setup: Setup) -> Self {
        Self {
            cell,
            windows: Mutex::new(HashMap::new()),
            opens: AtomicU64::new(0),
            builds: Mutex::new(HashMap::new()),
            closed: Mutex::new(HashMap::new()),
            issued: Mutex::new(HashMap::new()),
            skills_picked: Mutex::new(HashSet::new()),
            exports_picked: Mutex::new(HashSet::new()),
            refreshes: RefreshThrottle::default(),
            setup,
            full_screen: Arc::default(),
        }
    }

    /// Keeps whether `main` is in the OS's own full screen, and sends it on the app feed of
    /// every window that follows it when it changed (`FullScreen::set`). Returns whether it
    /// changed.
    pub(crate) fn window_full_screen(&self, full: bool) -> bool {
        self.full_screen.set(full)
    }

    /// Runs the window `label`'s setup command (`setup.rs`): its allow-list first.
    pub(crate) async fn setup(
        &self,
        label: &str,
        command: SetupCommand,
    ) -> Result<CommandOutcome, HostError> {
        self.setup.run(label, command).await
    }

    /// The host's cell, for exit.
    pub(crate) fn cell(&self) -> Arc<HostCell> {
        Arc::clone(&self.cell)
    }

    /// The host, once its start finished: every call waits here, and after a failed start
    /// gets that start's error.
    pub(crate) async fn host(&self) -> Result<&HostHandle, HostError> {
        self.cell.host().await
    }

    /// Where new matters go, as the host's `GetDefaultLocation` shows it (its display): the host's
    /// own state, read without the disk. `None` when the host is not started or has no default
    /// folder. For the picker's start folder (`dialogs::matters_from_display`).
    pub(crate) async fn default_location(&self) -> Option<String> {
        let host = self.host().await.ok()?;
        match host.query(PRINCIPAL, HostQuery::GetDefaultLocation).await {
            Ok(QueryResult::DefaultLocation(location)) => Some(location.display),
            _ => None,
        }
    }

    /// The app's language (`ui.language`), for the words Rust draws: English when the settings
    /// do not read or the host did not start.
    pub(crate) async fn language(&self) -> Language {
        let Ok(host) = self.host().await else {
            return Language::En;
        };
        match host.query(PRINCIPAL, HostQuery::GetSettings).await {
            Ok(QueryResult::Settings(settings)) => settings.ui.language,
            _ => Language::En,
        }
    }

    /// Checks `command`'s shape and that the window `label` may send it (`admit`), and runs it.
    pub(crate) async fn dispatch(
        &self,
        label: &str,
        command: CommandEnvelope,
    ) -> Result<CommandOutcome, HostError> {
        self.dispatch_at(label, command, pump::now()).await
    }

    /// `command`'s page when it is an `OpenKnownPage` the window `label` may send (`admit`):
    /// desktop opens it itself (`commands::dispatch`) and never forwards it to the host. `None`
    /// for any other command, which `dispatch` checks.
    pub(crate) fn known_page(
        &self,
        label: &str,
        command: &CommandEnvelope,
    ) -> Result<Option<KnownPage>, HostError> {
        let HostCommand::OpenKnownPage { page } = command.command else {
            return Ok(None);
        };
        self.admit(label, &command.command)?;
        Ok(Some(page))
    }

    /// `dispatch` at `now`. A `RefreshLimits` from the settings window that its throttle holds
    /// back (`throttle.rs`) answers `Done` and reaches no host.
    async fn dispatch_at(
        &self,
        label: &str,
        command: CommandEnvelope,
        now: Instant,
    ) -> Result<CommandOutcome, HostError> {
        let checked = command.validate().map_err(HostError::invalid_command)?;
        self.admit(label, checked.command())?;
        if label == SETTINGS_WINDOW
            && let HostCommand::RefreshLimits { agent, .. } = checked.command()
            && !self.refreshes.pass(*agent, now)
        {
            return Ok(CommandOutcome::Done);
        }
        self.host().await?.dispatch(checked.into_envelope()).await
    }

    /// A window got focus: `RefreshLimits { agent: None, why: Shown }`, from Rust. The host
    /// reads only limits older than the agent kind's `shown_after_ms` (2 minutes for Claude, 1
    /// for Codex), so the bridge does not throttle it.
    pub(crate) async fn shown(&self) -> Result<CommandOutcome, HostError> {
        let shown = HostCommand::RefreshLimits {
            agent: None,
            why: RefreshWhy::Shown,
        };
        self.run(shown).await
    }

    /// The host's `KeychainReadAgain`, once the lawyer's Allow in the permissions step left
    /// every Clauseo keychain item readable: the host reads again what the keychain refused at
    /// its start (the case-law credential, saved tool secrets, the allow-list's hash) and sends
    /// its changed events. Only the desktop sends it; no window may (`admit.rs`).
    pub(crate) async fn keychain_read_again(&self) -> Result<CommandOutcome, HostError> {
        self.run(HostCommand::KeychainReadAgain {}).await
    }

    /// Runs `command`, which the bridge itself makes, under a new command id.
    /// Whether the window `label` may send `command` (`admit.rs`).
    fn admit(&self, label: &str, command: &HostCommand) -> Result<(), HostError> {
        admit::admit(self, label, command)
    }

    async fn run(&self, command: HostCommand) -> Result<CommandOutcome, HostError> {
        let command_id =
            CommandId::new(uuid::Uuid::now_v7()).map_err(HostError::invalid_command)?;
        let envelope = CommandEnvelope {
            command_id,
            command,
        };
        let checked = envelope.validate().map_err(HostError::invalid_command)?;
        self.host().await?.dispatch(checked.into_envelope()).await
    }

    /// Answers the window `label`'s `query`. `main` may send every read the host has: the
    /// match is an allow-list like `admit_main`'s, so a read the host adds does not compile here
    /// until the bridge rules on it. The `settings` window reads the settings (0028), the
    /// updater's state (0037), the skill packs (0040), the protection view (0051) and the
    /// allowed sites (0053) alone, and
    /// any other window nothing.
    pub(crate) async fn query(
        &self,
        label: &str,
        query: HostQuery,
    ) -> Result<QueryResult, HostError> {
        match label {
            crate::MAIN_WINDOW => {}
            SETTINGS_WINDOW
                if matches!(
                    query,
                    HostQuery::GetSettings
                        | HostQuery::GetUpdate
                        | HostQuery::ListSkillPacks
                        | HostQuery::ListAddons { .. }
                        | HostQuery::SearchSkills { .. }
                        | HostQuery::PreviewSkill { .. }
                        | HostQuery::SuggestedSkills
                        | HostQuery::WrittenSkill { .. }
                        | HostQuery::Protection
                        | HostQuery::AllowedSites
                        | HostQuery::OtherApps
                        | HostQuery::PreviewChats { .. }
                ) => {}
            SETTINGS_WINDOW => {
                return Err(invalid(
                    "the settings window reads only the settings, the update state, the skill \
                     packs, the skills and tools list, the skill search and preview, the \
                     suggested and written skills, the protection view, the allowed sites and \
                     other apps' chats",
                ));
            }
            _ => return Err(invalid(format!("window {label} may send no query"))),
        }
        // Other apps' chats and skills (0066) are the settings window's alone: their titles and
        // folders are the lawyer's, and nothing in the room needs them (Home's card only opens
        // Settings).
        let other_apps = matches!(
            query,
            HostQuery::OtherApps
                | HostQuery::PreviewChats { .. }
                | HostQuery::PreviewSkill {
                    from: SkillFrom::App(_)
                }
        );
        if other_apps && label != SETTINGS_WINDOW {
            return Err(invalid(
                "other apps' chats and skills are read from the settings window only",
            ));
        }
        match &query {
            HostQuery::ListMatters
            | HostQuery::GetDefaultLocation
            | HostQuery::ListThreads { .. }
            | HostQuery::PageEntries { .. }
            | HostQuery::CompareVersions { .. }
            // The Word blackline: copies a matter document's two sides outside the matter and
            // runs stetdoc on them; writes nothing in the matter.
            | HostQuery::WordBlackline { .. }
            | HostQuery::PreviewRestore { .. }
            // Undo's "changed after Clauseo's edit" ask (#360): reads the folder, writes nothing.
            | HostQuery::PreviewUndo { .. }
            | HostQuery::ReadBlob { .. }
            | HostQuery::GetSettings
            // The updater's state (0037): both windows show it.
            | HostQuery::GetUpdate
            // How the last run ended (the room's notice): a flag, kinds, ids and counts.
            | HostQuery::LastExit
            | HostQuery::ListAgents
            // H8's wall (#131): reads the folder's stats, and names files by refs.
            | HostQuery::ListPapers { .. }
            // The skill packs and their states (0040): reads the packs folder, writes nothing.
            // Both windows show them: Settings' Skills pane and the main window's matter picker.
            | HostQuery::ListSkillPacks
            // Every skill and tool in one list (the main window's Skills and Connectors place
            // and Settings): reads the packs folder and the settings, writes nothing.
            | HostQuery::ListAddons { .. }
            // The skills.sh catalogue's search (0040, "Adding from a link"): the host sends
            // the words to skills.sh only, and writes nothing but its log.
            | HostQuery::SearchSkills { .. }
            // A preview of a skills.sh name or an https link: the host downloads it into its
            // own staging folder, nothing else (0040, "Adding from a link"). A suggested skill's
            // stages a copy built into Clauseo, by id: nothing is read from the lawyer's disk or
            // downloaded (0064). The built-in list reads no file.
            | HostQuery::PreviewSkill {
                from:
                    SkillFrom::SkillsSh(_)
                    | SkillFrom::Url(_)
                    | SkillFrom::Suggested(_)
                    // Another app's skills (0066): only the app folders desktop configured.
                    | SkillFrom::App(_),
            }
            // What other apps keep on this computer (0066): counts of the folders desktop
            // configured, and a list of an app's chats there; writes nothing.
            | HostQuery::OtherApps
            | HostQuery::PreviewChats {
                from: ChatsFrom::App(_),
            }
            | HostQuery::SuggestedSkills
            // A skill the lawyer wrote here, for Edit: reads that one pack's SKILL.md.
            | HostQuery::WrittenSkill { .. }
            // The sandbox's view (0051): the host's cache, read only. Both windows show it.
            | HostQuery::Protection
            // The sites allowed despite the block list (0053, PR 2): stored state, no paths.
            | HostQuery::AllowedSites
            // The room's tracked changes in a Word file: the host reads a private copy with
            // stetdoc and writes nothing.
            | HostQuery::ListRevisions { .. }
            // What bringing paths into a matter would do: the host stats each path and counts a
            // folder's files; it names no file inside a folder and writes nothing. The copy
            // waits for the native confirm (`bring_in.rs`).
            | HostQuery::PreviewBringIn { .. }
            // Attach files: the host opens the native file picker, drawn here in Rust
            // (`bring_in/picker.rs`), and previews only what the lawyer chose in it. A matter
            // id is all the page names; it can't fill the picker or name a path.
            | HostQuery::PickBringIn { .. } => {}
            HostQuery::Search(request) => return search::page(self, label, request.clone()).await,
            // The New matter dialog's folder warning: only a ref this run's picker issued, as
            // for `CreateMatter`.
            HostQuery::FolderSupport { source } => admit::picked_source(self, source)?,
            // A preview of a path reads it: only one this run's `pick_skill` returned, as for
            // `AddSkill`.
            HostQuery::PreviewSkill {
                from: SkillFrom::Path(path),
            } => admit::picked_skill(self, path)?,
            // An export's chats: only a file this run's `pick_skill` (export) returned to this
            // window.
            HostQuery::PreviewChats {
                from: ChatsFrom::Export(path),
            } => admit::picked_export(self, label, path)?,
        }
        self.host().await?.query(PRINCIPAL, query).await
    }

    /// The window `label`'s stream, or `command.invalid` before its `open_stream`.
    fn window(&self, label: &str) -> Result<Arc<Mutex<Window>>, HostError> {
        lock(&self.windows)
            .get(label)
            .map(|(_, window)| Arc::clone(window))
            .ok_or_else(|| invalid(format!("window {label} has not opened its stream")))
    }

    /// Makes `channel` the window's one channel, and follows the limits on it: the host sends
    /// the current view first, then each change. A window that had one (a page reload) drops
    /// it and every subscription it had. Calls that wait together for the host's start (a
    /// reload while it starts) wake in any order: the one that arrived last wins, so a dead
    /// page's channel never replaces the new page's. A call that arrived before its window was
    /// destroyed (`close_window`) drops its stream when it wakes.
    pub(crate) async fn open_stream(
        &self,
        label: &str,
        channel: Channel<Frame>,
    ) -> Result<(), HostError> {
        // Numbered before the wait: the order the calls arrived in, not the order they wake.
        let number = self.opens.fetch_add(1, Ordering::Relaxed);
        let host = self.host().await?;
        let app_events = pump::AppEvents::of(label);
        let window = Window::open(
            host.clone(),
            channel,
            app_events,
            self.setup.events(),
            Arc::clone(&self.full_screen),
        );
        let mut windows = lock(&self.windows);
        let newer = windows.get(label).is_some_and(|(kept, _)| *kept > number);
        let dead = lock(&self.closed)
            .get(label)
            .is_some_and(|below| number < *below);
        // A later call's window is in place, or this call's window was destroyed while it
        // waited: this one, a dead page's, is dropped instead.
        let old = if newer || dead {
            Some(window)
        } else {
            // Only the kept window follows the limits: a dropped one's channel is dead. `main`
            // and the settings window (its Plan and usage, U12) show them; no other label does.
            if crate::follows_limits(label) {
                pump::follow_limits(host, &window);
            }
            windows
                .insert(label.to_owned(), (number, window))
                .map(|(_, old)| old)
        };
        drop(windows);
        drop(old);
        Ok(())
    }

    /// Numbers a window's build, before it is built: every `open_stream` its page sends gets a
    /// higher number. Recorded with `window_built` once the build worked.
    pub(crate) fn number_build(&self) -> u64 {
        self.opens.fetch_add(1, Ordering::Relaxed)
    }

    /// Records that the window `label` was built as `number` (`number_build`). Only a build
    /// that worked is recorded: a second open that fails on the existing label must not make
    /// the first window's close look late. The number goes to `close_window` when that window
    /// is destroyed.
    pub(crate) fn window_built(&self, label: &str, number: u64) {
        let mut builds = lock(&self.builds);
        let latest = builds.entry(label.to_owned()).or_insert(number);
        *latest = (*latest).max(number);
    }

    /// For tests: the number of the window `label`'s latest recorded build.
    #[cfg(test)]
    pub(crate) fn latest_build(&self, label: &str) -> Option<u64> {
        lock(&self.builds).get(label).copied()
    }

    /// Drops the stream of the window `label` built as number `built`, which was destroyed: its
    /// channel, every pump, the app pump and the watchdog, so their host subscriptions go. When a
    /// newer window of that label was built since, only a stream opened before that build goes:
    /// a late close never removes the newer page's stream. Tauri removes a destroyed window
    /// before its handlers run and builds a window on the event loop only after them, so on Wry
    /// the guard never fires; it holds whatever order a runtime keeps. An `open_stream` of the
    /// destroyed window still waiting for the host drops its stream when it wakes (`closed`).
    pub(crate) fn close_window(&self, label: &str, built: u64) {
        let newer = {
            let mut builds = lock(&self.builds);
            match builds.get(label).copied() {
                Some(latest) if latest > built => Some(latest),
                _ => {
                    builds.remove(label);
                    None
                }
            }
        };
        // Every stream numbered below this is the destroyed window's: before the newer build,
        // or with none, every one numbered so far.
        let below = newer.unwrap_or_else(|| self.opens.fetch_add(1, Ordering::Relaxed));
        let mut windows = lock(&self.windows);
        let mut closed = lock(&self.closed);
        let tombstone = closed.entry(label.to_owned()).or_insert(below);
        *tombstone = (*tombstone).max(below);
        drop(closed);
        let stale = windows
            .get(label)
            .is_some_and(|(opened, _)| *opened < below);
        let old = if stale { windows.remove(label) } else { None };
        drop(windows);
        // Dropped outside the lock: aborting the pumps takes the window's own lock.
        drop(old);
    }

    /// Follows `stream` on the window's channel from `after`.
    pub(crate) async fn subscribe(
        &self,
        label: &str,
        stream: StreamId,
        after: Option<ViewPosition>,
    ) -> Result<(), HostError> {
        let window = self.window(label)?;
        // Before `follow`: a stream followed with no host would never be forgotten.
        let host = self.host().await?;
        let after = after.map(|position| (position.epoch, position.cursor));
        let restart = pump::follow(&window, stream, after);
        pump::start(host, &window, restart)
            .await
            .inspect_err(|_| pump::forget(&window, restart))
    }

    /// Follows the app-wide events on the window's channel (`pump::follow_feed`), and for a
    /// window that may send setup commands the setup events too, which start with the latest
    /// states (0048).
    pub(crate) async fn subscribe_app(&self, label: &str) -> Result<(), HostError> {
        let window = self.window(label)?;
        let host = self.host().await?;
        let feeds: &[Feed] = if crate::setup::may_setup(label) {
            &[Feed::App, Feed::Setup]
        } else {
            &[Feed::App]
        };
        for &feed in feeds {
            let restart = pump::follow_feed(&window, feed);
            pump::start_feed(host, &window, feed, restart, false)
                .await
                .inspect_err(|_| pump::forget_feed(&window, feed, restart))?;
        }
        Ok(())
    }

    /// Stops following `stream` on the window's channel.
    pub(crate) fn unsubscribe(&self, label: &str, stream: StreamId) -> Result<(), HostError> {
        let window = self.window(label)?;
        pump::unfollow(&window, stream);
        Ok(())
    }

    /// Answers a permission request with `option`, which it must have offered (`permission.rs`).
    pub(crate) async fn answer_permission(
        &self,
        confirm: &dyn Confirm,
        thread: ThreadId,
        request: PermissionRequestId,
        option: AgentChoiceId,
    ) -> Result<(), HostError> {
        permission::answer(self, confirm, thread, request, option).await
    }

    /// The permission entry `request` of `thread`'s view, when it is pending (`permission.rs`).
    async fn pending_permission(
        &self,
        thread: ThreadId,
        request: PermissionRequestId,
    ) -> Result<PermissionEntry, HostError> {
        permission::pending(self, thread, request).await
    }

    /// Records the window's ack, `messages` channel messages processed since `open_stream` and
    /// the stream positions in `positions` (maybe none), and passes each position of a stream
    /// the window follows on to the host. An ack naming a stream twice, or more messages than
    /// were sent, is refused whole.
    pub(crate) async fn ack(
        &self,
        label: &str,
        positions: Vec<Ack>,
        messages: u32,
    ) -> Result<(), HostError> {
        let window = self.window(label)?;
        let followed = pump::ack(&window, &positions, messages).map_err(|error| match error {
            AckError::TooManyMessages => invalid(format!(
                "ack of {messages} messages is more than the window was sent"
            )),
            AckError::RepeatedStream(stream) => {
                invalid(format!("ack names stream {stream} more than once"))
            }
        })?;
        let host = self.host().await?;
        for position in followed {
            host.ack(PRINCIPAL, position.stream, position.epoch, position.cursor)
                .await?;
        }
        Ok(())
    }

    /// Asks `picker` for a folder and registers it, with the display `picked::display` gives
    /// it under `home`, both with Windows' short names spelt out (`picked::long_name`), so the
    /// registry never keeps one; `None` when the lawyer cancelled. Whether the folder may be a
    /// matter is the host's rule: `CreateMatter` refuses a refused folder with one
    /// `matter.folder_*` code per reason (decision record 0022).
    pub(crate) async fn pick_folder(
        &self,
        picker: &dyn Picker,
        home: Option<&Path>,
    ) -> Result<Option<PickedFolder>, HostError> {
        let Some(path) = picker.pick().await else {
            return Ok(None);
        };
        let path = picked::long_name(&path);
        let home = home.map(picked::long_name);
        let display = picked::display(&path, home.as_deref(), MAIN_SEPARATOR);
        // The mount table is read by a child process (`/sbin/mount`), so off the async thread.
        let place = path.clone();
        let asked_home = home.clone();
        let permission = tauri::async_runtime::spawn_blocking(move || {
            crate::permissions::pick_permission(&place, asked_home.as_deref())
        })
        .await
        .ok()
        .flatten();
        let folder = self.host().await?.register_folder(path.clone()).await?;
        lock(&self.issued).insert(folder, path);
        Ok(Some(PickedFolder {
            folder,
            display,
            permission,
        }))
    }

    /// Asks `picker` for a skill's folder or file and records its path, with Windows' short names
    /// spelt out (`picked::long_name`), so `AddSkill` and a `path` preview admit it; `None` when
    /// the lawyer cancelled, or for a path that is not UTF-8 (the wire carries text; logged
    /// without the path). Whether it holds a skill is the host's rule.
    pub(crate) async fn pick_skill(&self, picker: &dyn Picker) -> Option<String> {
        let path = picked::long_name(&picker.pick().await?);
        let Some(path) = path.to_str().map(str::to_owned) else {
            tracing::warn!("a skill folder picked has a path that is not UTF-8; not added");
            return None;
        };
        lock(&self.skills_picked).insert(path.clone());
        Some(path)
    }

    /// Asks `picker` for another app's data export and records its path for the window
    /// `label`, so a `PreviewChats` of it from that window is admitted; `None` when cancelled or
    /// not UTF-8.
    pub(crate) async fn pick_export(&self, label: &str, picker: &dyn Picker) -> Option<String> {
        let path = picked::long_name(&picker.pick().await?);
        let Some(path) = path.to_str().map(str::to_owned) else {
            tracing::warn!("an export picked has a path that is not UTF-8; not read");
            return None;
        };
        lock(&self.exports_picked).insert((label.to_owned(), path.clone()));
        Some(path)
    }

    /// The path of the folder `pick_folder` issued as `folder` in this run, if it did.
    pub(crate) fn picked_path(&self, folder: FolderRefId) -> Option<PathBuf> {
        lock(&self.issued).get(&folder).cloned()
    }

    /// Tests: the folder refs issued so far.
    #[cfg(test)]
    pub(crate) fn issued(&self) -> HashSet<FolderRefId> {
        lock(&self.issued).keys().copied().collect()
    }
}

#[cfg(test)]
mod tests;
