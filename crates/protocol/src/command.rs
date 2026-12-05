//! Commands: what a client asks the host to do, and what the host answers.
//!
//! Every command travels in a [`CommandEnvelope`] with a client-made [`CommandId`] and is
//! idempotent: a repeat returns the stored [`CommandOutcome`], and the same id with another body
//! is `command.conflict` (the host's check). Commands refuse fields they do not know
//! (`deny_unknown_fields` on every struct and enum here), and `HostCommand` has no catch-all: a
//! command this version does not know fails to decode. Commands never carry file-system paths:
//! folders and prompt files are named by opaque ids, and undo and restore by a matter-relative
//! [`MatterPath`] that `matters` resolves inside the matter. Typed fields ([`Title`],
//! [`AgentChoiceId`], [`MatterPath`], the ids) are checked when they decode;
//! [`CommandEnvelope::validate`] checks the rest of the shape (counts, sums, rules across
//! fields) and makes the [`ValidatedCommand`] the host takes; state checks (is a turn running,
//! was the option offered) are the host's.

use serde::{Deserialize, Serialize};

use crate::{
    AddonScope, AgentChoiceId, AgentId, AgentKind, AgentPrefs, AllowScope, BlockedSiteId,
    CheckpointId, ClientName, CommandId, ConfigPicks, Date, DecideRevisions, Delivery,
    ElicitationId, ElicitationResponse, FieldChange, FileDecision, FolderRefId, ImportChats,
    InstallWhen, MatterId, PackId, PackList, PermissionRequestId, PrivacyPatch, PromptBlock,
    RemoveAddon, SetAddonOn, SetAddonScope, ThreadId, Timestamp, Title, ToolsPatch, TurnId,
    UiPatch, UndoWordEdit, UpdateMode, WriteComment, WrittenSkill,
};
#[cfg(doc)]
use crate::{FileChoice, MatterPath, RawPayload};

mod connectors;
mod known_page;
mod mcp;
mod outcome;
mod requests;
mod sources;
mod suggested_tool;
mod validate;

pub use connectors::{ConnectorCommand, MAX_CONNECTOR_ID_BYTES};
pub use known_page::KnownPage;
pub use mcp::{
    MAX_MCP_LIST, MAX_MCP_NAME_BYTES, MAX_MCP_TEXT_BYTES, McpCommand, McpSecretEdit,
    McpSecretValue, McpServerEdit,
};
pub use outcome::CommandOutcome;
pub use requests::{DeliveryRequest, RestoreRequest};
pub use sources::{ConfigValue, MatterSource, RefreshWhy};
pub use suggested_tool::SuggestedToolCommand;
pub use validate::{
    MAX_ALLOWED_HOST_BYTES, MAX_ELICITATION_VALUES_BYTES, MAX_FILE_LIST, MAX_MATTER_NAME_BYTES,
    MAX_PATH_LIST_BYTES, MAX_PROMPT_BLOCKS, MAX_PROMPT_FILES, MAX_PROMPT_TEXT_BYTES,
    ValidatedCommand,
};

/// Most turns queued in one thread. A `SendPrompt` that would queue one more is refused with
/// [`ErrorCode::ThreadQueueFull`](crate::ErrorCode::ThreadQueueFull) (the host's check, since the
/// queue is state).
pub const MAX_QUEUED_TURNS: usize = 10;

/// How far ahead a `SnoozeThread` may snooze, in milliseconds (366 days). A later `until` is
/// refused with [`ErrorCode::CommandInvalid`](crate::ErrorCode::CommandInvalid) (the host's
/// check, since it needs the host's clock).
pub const MAX_SNOOZE_AHEAD_MS: i64 = 366 * 24 * 60 * 60 * 1000;

/// How far a `SweepDone`'s `day_start` may be from the host's now, either way, in
/// milliseconds (26 hours: a day plus the widest gap between two time zones' midnights that a
/// clock change can open). A `day_start` further away is refused with
/// [`ErrorCode::CommandInvalid`](crate::ErrorCode::CommandInvalid) (the host's check).
pub const MAX_DAY_START_SKEW_MS: i64 = 26 * 60 * 60 * 1000;

/// One command as a client sends it. It names no principal: the surface that takes it (the
/// desktop bridge, the transport, the cli) knows who sent it from its connection and passes the
/// principal to the host itself, so a client cannot claim to be someone else.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct CommandEnvelope {
    /// Made by the client; a repeat with the same id returns the stored outcome.
    pub command_id: CommandId,
    /// What to do.
    pub command: HostCommand,
}

/// What a client asks the host to do. JSON: `{"send_prompt": {...}}`; unknown fields and unknown
/// commands are refused.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum HostCommand {
    /// Make a matter from a folder.
    CreateMatter {
        /// The matter's name; for [`MatterSource::NewFolder`], [`MatterSource::DefaultLocation`]
        /// and [`MatterSource::Sample`] also the new folder's name.
        name: Title,
        /// Where its folder comes from.
        source: MatterSource,
        /// The client it is for; missing means none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        client: Option<ClientName>,
        /// Its next date, such as a hearing; missing means none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        next_date: Option<Date>,
    },
    /// Change a matter's details. Each field: missing leaves it, `null` clears it (`skill_packs`:
    /// back to the global `skills.enabled`), a value sets it (`[]` for `skill_packs`: no pack
    /// for the matter). A command that changes nothing answers `Done` too.
    UpdateMatter {
        /// The matter.
        matter: MatterId,
        /// The client it is for.
        #[serde(default, skip_serializing_if = "FieldChange::is_keep")]
        #[cfg_attr(feature = "specta", specta(type = Option<Option<ClientName>>))]
        client: FieldChange<ClientName>,
        /// Its next date.
        #[serde(default, skip_serializing_if = "FieldChange::is_keep")]
        #[cfg_attr(feature = "specta", specta(type = Option<Option<Date>>))]
        next_date: FieldChange<Date>,
        /// The skill packs the matter may load, from those turned on (decision record 0040).
        #[serde(default, skip_serializing_if = "FieldChange::is_keep")]
        #[cfg_attr(feature = "specta", specta(type = Option<Option<PackList>>))]
        skill_packs: FieldChange<PackList>,
        /// Whether it is pinned to the top of the rail.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pinned: Option<bool>,
        /// The picks a new conversation starts with, per agent kind (`CreateThread::config`).
        #[serde(default, skip_serializing_if = "FieldChange::is_keep")]
        #[cfg_attr(feature = "specta", specta(type = Option<Option<AgentPrefs>>))]
        agent_prefs: FieldChange<AgentPrefs>,
    },
    /// The lawyer opened a matter: its `last_opened` becomes now, which orders "Recent".
    OpenMatter {
        /// The matter.
        matter: MatterId,
    },
    /// Take a matter off Clauseo's list and stop its threads' agents; refused with
    /// `matter.turn_running` while a turn, undo or restore runs in it or turns wait. The
    /// folder, its `.clauseo` and the matter's history are left as they are: importing the
    /// folder again brings the matter back with its threads and versions.
    ForgetMatter {
        /// The matter.
        matter: MatterId,
    },
    /// "Locate folder": the matter's folder moved, and the lawyer picked where it is now. The
    /// host accepts the folder only when its `.clauseo/matter.json` names this matter, then
    /// stores it as the matter's folder and logs `matter_relocated`; it answers `Done`.
    /// Refused while a turn or an undo holds the matter's writer (`matter.turn_running`); a
    /// folder that is not there is `matter.folder_missing`; one with no marker, an unreadable one
    /// or one naming another matter is `matter.folder_not_a_matter`; a folder import would
    /// refuse is `matter.folder_refused`, and one that is, holds or sits inside another
    /// matter's folder is `matter.folder_is_matter`, `matter.folder_holds_matter` or
    /// `matter.folder_inside_matter`, as for a new matter. A refusal changes nothing.
    RelocateMatter {
        /// The matter.
        matter: MatterId,
        /// The folder the lawyer picked.
        folder: FolderRefId,
    },
    /// The lawyer has seen a thread up to now: the host keeps the thread's last `seq` as its seen
    /// mark, so `ThreadSummary::seen` is true until a turn ends after it, and a `ready` or
    /// `stopped` status from turns that ended before clears. Answers `Done`. JSON:
    /// `{"mark_seen": {"thread": "..."}}`.
    MarkSeen {
        /// The thread.
        thread: ThreadId,
    },
    /// Snooze a thread until `until`, or clear its snooze by hand (`until` left out): logs
    /// `thread_snoozed` and answers `Done`, archived threads included. The host refuses an
    /// `until` not after its clock's now, or more than [`MAX_SNOOZE_AHEAD_MS`] ahead
    /// (`command.invalid`). JSON: `{"snooze_thread": {"thread": "...", "until": 1760000000000}}`.
    SnoozeThread {
        /// The thread.
        thread: ThreadId,
        /// When the snooze ends; left out to clear it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        until: Option<Timestamp>,
    },
    /// Mark a thread done or not done by the lawyer: logs `thread_done` with `by: lawyer` and
    /// answers `Done`, archived threads included.
    MarkThreadDone {
        /// The thread.
        thread: ThreadId,
        /// Done, or no longer done.
        done: bool,
    },
    /// The morning sweep. The host knows no time zone, so the app sends this at its first moment
    /// after 05:00 local each day (and at launch, when after 05:00), with `day_start` the local
    /// midnight that began today. In every listed matter, each thread not archived, not done,
    /// not snoozed past now, with nothing pending (no permission, question or limit choice), no
    /// turn running or queued, its last ending seen (`MarkSeen`), no commit in flight and its
    /// newest event before `day_start` is marked done (`thread_done`, `by: morning_sweep`), all
    /// in one commit; answers `Done`. A second sweep the same day finds nothing new. The host
    /// refuses a `day_start` more than [`MAX_DAY_START_SKEW_MS`] from its now
    /// (`command.invalid`).
    SweepDone {
        /// Today's local midnight.
        day_start: Timestamp,
    },
    /// Start a thread in a matter with an agent.
    CreateThread {
        /// The matter.
        matter: MatterId,
        /// The agent's registry id.
        agent: AgentId,
        /// Model and effort to start with, set after the session starts and before the first
        /// prompt (`model`, `thought_level` options; one the agent refuses is dropped). Missing:
        /// the matter's `agent_prefs` for the agent's kind, else its defaults; `{}` sets none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        config: Option<ConfigPicks>,
    },
    /// Send a prompt. Never refused because a turn is running: it is queued, sent now or steered.
    SendPrompt {
        /// The thread.
        thread: ThreadId,
        /// The prompt: 1 to [`MAX_PROMPT_BLOCKS`] blocks, no empty `Text` block, at least one
        /// character that shows (as [`check_display_title`](crate::check_display_title) counts
        /// it) or one `File` block, at most [`MAX_PROMPT_TEXT_BYTES`] of text (JSON-escaped
        /// bytes) and [`MAX_PROMPT_FILES`] `File` blocks.
        content: Vec<PromptBlock>,
        /// How to deliver it while a turn runs; missing means queue, and queue is written as a
        /// missing field. A mode this version does not know is refused when the command decodes.
        #[serde(default, skip_serializing_if = "Delivery::is_queue")]
        delivery: DeliveryRequest,
        /// Model and effort for this prompt, set on the agent's session before its turn starts
        /// (the effort checked against the model's answer), and before its session starts when
        /// the thread has none yet. One the session does not offer, or the agent refuses, is not
        /// used: the turn runs with what the session holds, and the thread gets one notice
        /// (`NoticeKind::PickNotUsed`). A steer cannot change the running answer's model: its
        /// config is ignored. Missing sets none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        config: Option<ConfigPicks>,
        /// The agent to answer it, by registry id. Another agent than the thread's moves the
        /// conversation to it when the message's turn starts, with a handover of the earlier
        /// conversation; refused with `thread.background_work` while the thread's agent may
        /// still be working in the background, and with `command.invalid` for an agent that is
        /// not in the settings. Missing, or the thread's own agent: no switch. A steer naming
        /// another agent never joins the running turn: it waits as the next turn.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        agent: Option<AgentId>,
    },
    /// Replace a queued prompt's text; the turn keeps its id, its place and its file blocks.
    EditQueuedPrompt {
        /// The thread.
        thread: ThreadId,
        /// The queued turn.
        turn: TurnId,
        /// The new text: it replaces the prompt's first text block, its other text blocks are
        /// dropped, and every file block stays where it was. At most
        /// [`MAX_PROMPT_TEXT_BYTES`] JSON-escaped bytes. Empty keeps only the files, so the
        /// host refuses it for a prompt without one (`command.invalid`).
        text: String,
    },
    /// Remove a queued prompt; its turn ends cancelled without starting.
    RemoveQueuedPrompt {
        /// The thread.
        thread: ThreadId,
        /// The queued turn.
        turn: TurnId,
    },
    /// Cancel the running turn and start this queued turn next.
    SendQueuedNow {
        /// The thread.
        thread: ThreadId,
        /// The queued turn.
        turn: TurnId,
    },
    /// Start the head of a held queue.
    ResumeQueue {
        /// The thread.
        thread: ThreadId,
    },
    /// Stop the thread's current turn; its queued turns stay, held.
    Cancel {
        /// The thread.
        thread: ThreadId,
    },
    /// Start the thread's agent again; refused while a turn runs.
    RestartAgent {
        /// The thread.
        thread: ThreadId,
    },
    /// Answer a permission request; the first valid answer wins.
    AnswerPermission {
        /// The thread.
        thread: ThreadId,
        /// The request.
        request: PermissionRequestId,
        /// One of the offered options' ids.
        option_id: AgentChoiceId,
    },
    /// Answer an elicitation.
    AnswerElicitation {
        /// The thread.
        thread: ThreadId,
        /// The elicitation.
        elicitation: ElicitationId,
        /// The answer. An `Accept`'s values are a JSON object ([`RawPayload::Map`] with string
        /// keys) of at most [`MAX_ELICITATION_VALUES_BYTES`].
        response: ElicitationResponse,
    },
    /// Set one of the agent's config options: only a select option of category `model` or
    /// `thought_level` (else `command.invalid`); a success keeps the pick in `agent_prefs`.
    SetConfigOption {
        /// The thread.
        thread: ThreadId,
        /// The option's id.
        option_id: AgentChoiceId,
        /// The new value.
        value: ConfigValue,
    },
    /// Set the agent's mode, when it has no mode config option.
    SetMode {
        /// The thread.
        thread: ThreadId,
        /// The mode's id.
        mode_id: AgentChoiceId,
    },
    /// Rename a thread.
    RenameThread {
        /// The thread.
        thread: ThreadId,
        /// The new title.
        title: Title,
        /// `true` for a title Clauseo made up (the first words), which the agent's own title
        /// replaces; `false` for one the lawyer typed. Missing means `false`.
        #[serde(default)]
        placeholder: bool,
    },
    /// Archive a thread; refused while a turn runs.
    ArchiveThread {
        /// The thread.
        thread: ThreadId,
    },
    /// Undo a step, file by file; refused while a turn runs in the matter.
    UndoStep {
        /// The thread.
        thread: ThreadId,
        /// The step's turn.
        turn: TurnId,
        /// Each named file's choice ([`FileChoice::Undo`] or [`FileChoice::Keep`]); files the
        /// list leaves out are kept as they are. The list needs at least one `Undo`: an empty
        /// list, or one of only `Keep`, undoes nothing and is refused. The host refuses a path
        /// that is not in the step's `FilesChanged`.
        files: Vec<FileDecision>,
    },
    /// Restore an earlier version; refused while a turn runs in the matter.
    RestoreVersion {
        /// The matter.
        matter: MatterId,
        /// The version.
        checkpoint: CheckpointId,
        /// What to put back. A `Files` scope names at least one file; a kind or field this
        /// version does not know is refused when the command decodes.
        scope: RestoreRequest,
        /// The `restore` checkpoint this restore takes back: the files it added go too.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        undoes: Option<CheckpointId>,
        /// The conversation it was asked from, of this matter: its stream records the restore.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<ThreadId>,
    },
    /// Change the display settings; answers `Done`, and every app subscriber gets
    /// `HostEvent::SettingsChanged`. A patch naming a key the firm's policy sets is refused
    /// whole with `settings.locked`, and a font size out of range with `command.invalid`;
    /// either way nothing changes.
    SetUiSettings {
        /// The fields to change.
        patch: UiPatch,
    },
    /// Change the tool switches (`tools.web_search`, `tools.browser`); answers `Done`, and every
    /// app subscriber gets `HostEvent::SettingsChanged`. A patch naming a key the firm's policy
    /// sets is refused whole with `settings.locked`; nothing changes. A session reads the
    /// switches at its start, so the change applies to the next session started: a session
    /// already running keeps the tools its header shows. Only the settings window sends it.
    SetToolSettings {
        /// The switches to change.
        patch: ToolsPatch,
    },
    /// Turn the skill pack `id` on or off (decision record 0040); answers `Done`, and every
    /// app subscriber gets `HostEvent::SettingsChanged` when `skills.enabled` changed. On:
    /// the pack must be admitted by `skills.extra` (and `skills.curated`), then it is read and
    /// hashed off the host thread and its hash recorded. Refused with `settings.locked` when
    /// the firm's policy locks `skills.enabled` or decides the pack is not admitted, and with
    /// `settings.refused` when the lawyer's own `skills.extra` does not admit it, or the pack
    /// is missing, invalid or changed while it was read; `ListSkillPacks` gives the reason.
    /// Off: removes its entry, refused only while `skills.enabled` is locked. Nothing changes
    /// on a refusal, and its message names no pack text but the id. Only the settings
    /// window sends it.
    SetSkillPack {
        /// The pack.
        id: PackId,
        /// Whether to turn it on.
        on: bool,
    },
    /// Add a skill from this computer as a skill pack, and turn it on (decision record 0040).
    /// `path` is a folder holding `SKILL.md`, or a `SKILL.md` file itself. Off the host thread,
    /// the host reads it (symlinks skipped, never followed), makes the pack's id from the
    /// frontmatter's `name`, writes its own `clauseo-pack.json` marked as added on this computer,
    /// copies the files with `SKILL.md`'s frontmatter cut to `name` and `description`, then
    /// records the pack's hash in `skills.enabled`. Adding a skill whose id is a pack added on
    /// this computer replaces it. Answers `Done`, and every app subscriber gets
    /// `HostEvent::SettingsChanged`. Refused with `skill.no_skill_md` or `skill.invalid`, and with
    /// `settings.locked` when the firm's policy locks `skills.enabled` or does not admit the
    /// pack; nothing changes on a refusal. Only the settings window sends it, with a path
    /// `pick_skill` returned.
    AddSkill {
        /// The folder or `SKILL.md` file, as `pick_skill` returned it.
        path: String,
    },
    /// Add the skills `pick` names (each a `SkillPreview` skill's `name`) from the preview
    /// `token`, each as its own skill pack added on this computer and turned on, with `scope`
    /// (decision record 0040, "Adding from a link"). Off the host thread. Adding a name added
    /// before replaces it. Answers `Done`, then `HostEvent::AddonsChanged`. Refused with
    /// `skill.preview_expired` (preview again), `skill.invalid`, `settings.locked`,
    /// `command.unknown_matter` for a scope's matter the host does not know, and
    /// `command.invalid` for an empty `pick` or a name the preview does not hold.
    AddSkills {
        /// The preview's token.
        token: String,
        /// The skills to add, by name.
        pick: Vec<String>,
        /// Where they are on: `{"matter": X}` puts each in X only, as `SetAddonScope` does.
        scope: AddonScope,
    },
    /// Copy what the preview `token` (`HostQuery::PreviewBringIn`) found ready into the matter's
    /// folder, at the paths it named (`bring_in.rs`), on the matter's thread; the originals are
    /// left as they are. Answers `Done` with no receipt (a repeat finds its token used). The next
    /// checkpoint records the copies as the lawyer's change. Refused with
    /// `matter.turn_running` while a turn, an undo or a restore runs or waits in the matter,
    /// `matter.bring_in_stale` for a token unknown, used, over 10 minutes old or another
    /// matter's, or when a path it named is taken or its source changed since (nothing is
    /// copied then), `matter.folder_missing` and `command.unknown_matter`. Every copy waits for
    /// the desktop's native confirm, asked off the actor, but a `PickBringIn` preview's, whose
    /// files the lawyer chose in the native picker: a Cancel, or no confirm wired, is
    /// `matter.bring_in_declined`; a turn that started meanwhile, `matter.turn_running`. A copy
    /// that fails part way is `matter.bring_in_failed`. Only the main window sends it.
    /// JSON: `{"bring_in": {"matter": "..", "token": ".."}}`.
    BringIn {
        /// The matter.
        matter: MatterId,
        /// The preview's token.
        token: String,
    },
    /// Save a skill the lawyer wrote, or approved and edited from a draft the agent showed, as
    /// its own skill pack added on this computer and turned on, with `scope` (`skill_add.rs`).
    /// The agent never writes a skill: only this command does, from the lawyer's Save. Off the
    /// host thread. `replaces` names a skill written here before, which it replaces (Edit);
    /// without it a new id is taken, so no other skill is overwritten. Answers `Done`, then
    /// `HostEvent::AddonsChanged`. Refused with `skill.invalid` for text no skill can hold (such
    /// as the shell marker), `settings.locked`, `command.unknown_matter`, `addon.unknown` for a
    /// `replaces` that is no skill written here, and `command.invalid` for an empty or too long
    /// field.
    SaveSkill {
        /// What it says.
        skill: WrittenSkill,
        /// Where a new skill is on; an edit (`replaces`) keeps the skill's scope and every
        /// matter's switch, and ignores this.
        scope: AddonScope,
        /// The skill written here before that this one replaces.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        replaces: Option<PackId>,
    },
    /// Remove the skill pack `id` added on this computer: deletes its folder and its
    /// `skills.enabled` entry. Answers `Done`, and every app subscriber gets
    /// `HostEvent::SettingsChanged`. Refused with `settings.refused` for a pack not added on
    /// this computer. Only the settings window sends it.
    RemoveSkill {
        /// The pack.
        id: PackId,
    },
    /// Change the privacy switches (`privacy.counts`, `privacy.crash_reports`); answers `Done`,
    /// and every app subscriber gets `HostEvent::SettingsChanged`. A patch naming a key the
    /// firm's policy sets is refused whole with `settings.locked`; nothing changes. Before the
    /// lawyer's first act, a patch naming `counts` is that first act (decision record 0036).
    /// Turning counts off always saves; turning them on while the old counts folder cannot be
    /// deleted is refused with `store.io` and changes nothing. Logs only the receipt.
    SetPrivacySettings {
        /// The switches to change.
        patch: PrivacyPatch,
    },
    /// The lawyer's first act (the welcome's button): from now on the usage counts are saved and
    /// sent, unless `counts` is `false`, which turns them off. Answers `Done`, and every app
    /// subscriber gets `HostEvent::SettingsChanged` with `counts_started`. Once the first act
    /// has happened, another changes nothing and answers `Done`. A policy lock on
    /// `privacy.counts` stands over `counts`. Logs only the receipt (decision record 0036).
    FirstAct {
        /// The switch as the lawyer left it.
        counts: bool,
    },
    /// Change where new matters are made: `matters.default_location` becomes the folder's path
    /// (a ref `pick_folder` issued). Answers `Done`, and every app subscriber gets
    /// `HostEvent::SettingsChanged`. Existing matters never move, and nothing on disk is created or
    /// moved. A policy that sets `matters.default_location` refuses it with `settings.locked`, a
    /// ref the host did not issue with `command.invalid`, and a failed write with `store.io`;
    /// nothing changes then. Only the main window sends it. Logs only the receipt. JSON:
    /// `{"set_default_location": {"folder": "…"}}`.
    SetDefaultLocation {
        /// The folder, as `pick_folder` returned it.
        folder: FolderRefId,
    },
    /// Refresh account limits. Answers `Done` and logs nothing. `Shown` reads only data older
    /// than 5 minutes; `TryAgain` reads now unless a read is in flight or the last read started
    /// less than 10 s ago (it then re-emits the view). No read starts while the agent has a
    /// permission or an elicitation pending; it starts once that is answered.
    /// `agent: None` means every agent. JSON: `{"refresh_limits": {"why": "shown"}}`, with
    /// `"agent": "claude"` (or `"codex"`) when one agent is named.
    RefreshLimits {
        /// The agent, or `None` for every agent; left out of the JSON when `None`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        agent: Option<AgentKind>,
        /// What asked for the refresh.
        why: RefreshWhy,
    },
    /// Scan a folder before it becomes a matter: count its files and bytes as an import would,
    /// count its cloud-only files without reading them, and tell where it lives. Progress
    /// reaches app subscribers as `HostEvent::FolderScanned`, the last with `done`; the
    /// command answers `Done` when the walk ends. Nothing is stored. One scan runs at a time:
    /// a newer `ScanFolder` cancels the one running. A folder import would refuse is
    /// `matter.folder_refused`.
    ScanFolder {
        /// The folder.
        folder: FolderRefId,
    },
    /// Cancel the scan of `folder`; its last `FolderScanned` says `cancelled`. Answers
    /// `Done`, also when no scan of it runs.
    CancelScan {
        /// The folder.
        folder: FolderRefId,
    },
    /// Download Chrome for Testing into the app data folder, after the lawyer agreed. Answers
    /// `Done` once the download has started, with no receipt (a repeated id starts it again
    /// when none runs); every app subscriber then gets `HostEvent::BrowserInstall` as it goes,
    /// ending with `Done` or `Failed`. While one runs it answers `Done` and does nothing: the
    /// running download's events already say one is under way. Only the main window sends it,
    /// from its consent dialog. JSON: `{"install_browser": {}}`.
    InstallBrowser {},
    /// Stop the running Chrome for Testing download: it ends `Failed` with `cancelled` and
    /// leaves no folder. With none running it does nothing. Answers `Done`, with no receipt.
    /// JSON: `{"cancel_browser_install": {}}`.
    CancelBrowserInstall {},
    /// Read the firm's browser policy again now, after the lawyer's "Try again" on a browser
    /// whose policy could not be read (`BrowserPolicyUnreadable`). Answers `Done` at once and
    /// logs nothing; every app subscriber gets `HostEvent::BrowserPolicy` with `Checking`, then
    /// what the read found. One read at a time: while one runs it answers `Done` and the running
    /// read's event answers both. No session restarts: the next session started reads the policy
    /// again, as every launch does. Only the main window sends it. JSON:
    /// `{"recheck_browser_policy": {}}`.
    RecheckBrowserPolicy {},
    /// Check for a newer version now, from `idle` or `failed` (decision record 0037). Answers
    /// `Done`; the state reaches app subscribers as `HostEvent::UpdateChanged`. In a state that
    /// does not take it, `command.invalid`. JSON: `{"check_for_update": {}}`, an object like every
    /// command's, so a window can test a command's kind with `in`.
    CheckForUpdate {},
    /// Install the `ready` version: `now` stops running turns first, `after_turn` waits until
    /// no thread has one (`scheduled`). Answers `Done` before the host starts to stop. In a
    /// state that does not take it, `command.invalid`. Only the main window sends it.
    InstallUpdate {
        /// When to install.
        when: InstallWhen,
    },
    /// Take a `scheduled` install back to `ready`. Answers `Done`; in another state,
    /// `command.invalid`. Only the main window sends it. JSON: `{"cancel_scheduled_update": {}}`.
    CancelScheduledUpdate {},
    /// Change `update.mode` to `auto` or `notify`; `none` is refused as `command.invalid`,
    /// since it comes only from policy. A policy-locked key gives `settings.locked`. Answers
    /// `Done`. Only the settings window sends it.
    SetUpdateMode {
        /// The new mode.
        mode: UpdateMode,
    },
    /// The data connectors and the case-law hint (R24, `command/connectors.rs`). None stores a
    /// receipt; each answers `Done`, and the state reaches app subscribers as
    /// `HostEvent::ConnectorsChanged`. JSON: `{"connector": {"add": {"id": "case-law"}}}`.
    Connector(ConnectorCommand),
    /// Try the sandbox's set-up or check again (decision record 0051): the set-up, with its
    /// administrator prompt, when `ProtectionView::retry_asks_admin`, else a check. Answered
    /// when it ends: `Done`, `sandbox.setup_refused` or `sandbox.setup_failed`; a second one
    /// while it runs joins it. Each matter whose protection changes gets
    /// `HostEvent::ProtectionChanged`. No receipt. `command.invalid` with no sandbox, or while a
    /// removal runs. JSON: `{"retry_protection": {}}`.
    RetryProtection {},
    /// Remove the sandbox's set-up from this computer, after one administrator prompt (decision
    /// record 0051); each matter then gets `HostEvent::ProtectionChanged`. Answered as
    /// `RetryProtection` is. No receipt. `command.invalid` with no set-up, or while a set-up
    /// runs. JSON: `{"remove_sandbox_setup": {}}`.
    RemoveSandboxSetup {},
    /// Allow the site a `HostEvent::SiteBlocked` notice named, although the unsafe-site block
    /// list names it (decision record 0053, PR 2): the exact host the notice named, for the
    /// notice's matter (`Matter`) or every matter (`Always`). Running agents get it at their
    /// next request. A `block_id` the host no longer keeps (it keeps each thread's latest 64
    /// notices) is `blocklist.notice_expired`; while `network.allow_unsafe_site_override` is
    /// off, `blocklist.override_off`. Answers `Done`, with no receipt. Only the main window
    /// sends it. JSON: `{"allow_blocked_site": {"block_id": "…", "scope": "matter"}}`.
    AllowBlockedSite {
        /// The notice's id.
        block_id: BlockedSiteId,
        /// How far the allow reaches.
        scope: AllowScope,
    },
    /// Take an allow back: the block list refuses `host` again at the next request. `matter`
    /// names the matter of a `Matter` allow and is left out for `Always`. Taking back an allow
    /// that is not there does nothing. Answers `Done`, with no receipt; allowed whatever the
    /// policy says. The main and settings windows send it.
    RevokeAllowedSite {
        /// The host, exactly as `HostQuery::AllowedSites` lists it.
        host: String,
        /// The allow's scope.
        scope: AllowScope,
        /// The allow's matter, for `Matter`; left out for `Always`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        matter: Option<MatterId>,
    },
    /// Accept or reject tracked changes of a matter's Word file (`revisions.rs`); refused
    /// while a turn runs in the matter. Answers `RevisionsDecided`; undo it with
    /// `RestoreVersion` of its `before` for its one file. JSON: `{"decide_revisions": {..}}`.
    DecideRevisions(DecideRevisions),
    /// Reply to, resolve or reopen a comment thread of a matter's Word file (`comments.rs`),
    /// written as `DecideRevisions` writes: refused while a turn runs in the matter, and while
    /// Word holds the file (`matter.file_locked`). Answers `CommentWritten`; undo it with
    /// `RestoreVersion` of its `before` for its one file. JSON: `{"write_comment": {..}}`.
    WriteComment(WriteComment),
    /// Take back the last decision or comment write of a matter's Word file (`comments.rs`):
    /// `RestoreVersion` of its `before` for that one file, refused (`word.revisions_stale`) when
    /// the file is no longer the bytes it left. Answers what `RestoreVersion` answers.
    /// JSON: `{"undo_word_edit": {..}}`.
    UndoWordEdit(UndoWordEdit),
    /// The window's network signal (D-050): `false` at the webview's `offline` event, `true` at
    /// `online`, sent on change only. While offline, a running turn whose agent sends nothing for
    /// 30 s ends `agent.offline`. Answers `Done`, no receipt; only the main window sends it.
    SetNetwork {
        /// Whether the window's `navigator.onLine` says the computer is online.
        online: bool,
    },
    /// The lawyer's own MCP servers, Settings › Tools (`command/mcp.rs`): add, replace, remove,
    /// turn on or off, import from another app. Each answers `Done` with a receipt, or a
    /// refusal; the new list reaches app subscribers as `HostEvent::McpToolsChanged`. A secret
    /// value it carries encodes as `[redacted]`.
    /// JSON: `{"mcp": {"remove_server": {"name": "github"}}}`.
    Mcp(McpCommand),
    /// An entry of the host's built-in list of suggested tools, by id only
    /// (`command/suggested_tool.rs`, decision record 0063): add it as the lawyer's server, or
    /// sign in to it. First start sends it from the main window, which may not send `Mcp`.
    /// JSON: `{"suggested_tool": {"add": {"id": "lex_uk"}}}`.
    SuggestedTool(SuggestedToolCommand),
    /// Open one of the app's fixed pages (`command/known_page.rs`) in the default browser. The
    /// desktop opens it itself, as `open_external` opens a plain web link (its link check and
    /// gate), and answers `Done`; it never reaches the host, which refuses it as
    /// `command.invalid`. The main and settings windows send it.
    /// JSON: `{"open_known_page": {"page": "claude_pricing"}}`.
    OpenKnownPage {
        /// The page.
        page: KnownPage,
    },
    /// Read the keychain again: desktop's own step once the lawyer allowed Clauseo to use it,
    /// never a window's (the desktop bridge refuses it from every window). The host reads again
    /// what the keychain refused before (an error, not "no item"): case law's saved sign-in
    /// (then `HostEvent::ConnectorsChanged`), each MCP server value a launch was refused (then
    /// `HostEvent::McpToolsChanged` and `HostEvent::AddonsChanged`), and the unsafe-site allow
    /// list's integrity hash, saving this run's allows once it reads. Answers `Done` at once,
    /// with no receipt; the events follow the reads. JSON: `{"keychain_read_again": {}}`.
    KeychainReadAgain {},
    /// Write chats a `PreviewChats` listed as documents into a matter (`bring_over.rs`).
    ImportChats(ImportChats),
    /// Where a skill or tool is on (`addons/change.rs`). Answers `Done`, and every app
    /// subscriber gets `HostEvent::AddonsChanged`. Refused with `addon.unknown` for no such
    /// item, `addon.built_in` for a built-in, `settings.locked` while the firm decides it, and
    /// as `SetSkillPack` refuses turning a skill on. The main and settings windows send it.
    SetAddonScope(SetAddonScope),
    /// One matter's switch for a skill or tool (`addons/change.rs`); a built-in tool may be
    /// switched, a built-in skill is `addon.built_in`. Answers and refuses as `SetAddonScope`.
    SetAddonOn(SetAddonOn),
    /// Remove an added skill (as `RemoveSkill` does) or tool (as `remove_server` does, its
    /// keychain items too), then every matter's switch for it. Answers and refuses as
    /// `SetAddonScope`; a built-in is `addon.built_in`.
    RemoveAddon(RemoveAddon),
}
