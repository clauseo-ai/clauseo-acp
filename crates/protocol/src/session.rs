//! The agent session behind a thread: what the agent can do, why it went away, and the session
//! state it reports (modes, config options, commands, plan, usage, notices, compaction).
//!
//! The shapes follow ACP v1's stable `session/update` variants (schema 1.11.0), as Clauseo's own
//! types: `protocol` never depends on `agent-client-protocol`.

use serde::{Deserialize, Serialize};

use crate::open_enum::{open_data_enum, open_unit_enum};
use crate::{CompactString, Count, Finite, MatterPath, PackId};

/// The agent's stable ACP v1 capabilities, plus Clauseo's steering capability.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AgentCapabilities {
    /// The agent replays a session's history on `session/load`.
    pub load_session: bool,
    /// The block kinds its prompts accept besides text and resource links.
    pub prompt: PromptCapabilities,
    /// The session methods it supports.
    pub session: SessionCapabilities,
    /// How it takes a steer, when it can; `None` when it has no `_session/steering`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub steering: Option<SteeringCapability>,
}

/// ACP's `promptCapabilities`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PromptCapabilities {
    /// Image blocks.
    pub image: bool,
    /// Audio blocks.
    pub audio: bool,
    /// Embedded resource blocks.
    pub embedded_context: bool,
}

/// ACP's `sessionCapabilities`: the stable session methods Clauseo uses.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SessionCapabilities {
    /// `session/list`.
    pub list: bool,
    /// `session/resume`.
    pub resume: bool,
    /// `session/close`.
    pub close: bool,
}

/// How an agent takes a message steered into its running turn. `acp` fills both.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SteeringCapability {
    /// The agent advertises `_session/steering`.
    pub native: bool,
    /// A steer that arrives after the turn ended goes back to the host instead of starting a
    /// turn of the agent's own (only `claude-agent-acp`).
    pub idle_fallback_to_host: bool,
}

open_data_enum! {
    /// Why an agent session ended.
    ///
    /// A plain string for a unit variant, a one-key object for `Exited`; a kind from a newer
    /// Clauseo decodes to `Unknown`.
    #[derive(Debug, Clone, PartialEq, Eq)]
    pub enum DetachReason {
        /// The agent process exited.
        Exited = "exited" {
            /// Its exit code; `None` when a signal ended it.
            #[serde(skip_serializing_if = "Option::is_none", default)]
            code: Option<i32>,
            /// The end of its stderr, at most 4 KiB, redacted.
            stderr_tail: String,
        },
        /// Clauseo closed the session.
        Closed = "closed",
        /// Clauseo is restarting the agent.
        Restarting = "restarting",
        /// Clauseo stopped the idle agent to save memory.
        IdleStopped = "idle_stopped",
        /// The lawyer moved the conversation to another agent.
        Switched = "switched",
        _ =>
        /// A reason from a newer Clauseo; written back as the plain string `kind`.
        Unknown,
    }
    test mod detach_reason with [
        DetachReason::Exited {
            code: Some(-1),
            stderr_tail: "panic".to_owned(),
        },
        DetachReason::Closed,
        DetachReason::Restarting,
        DetachReason::IdleStopped,
        DetachReason::Switched,
    ];
}

/// A session config option the agent offers (ACP's `session/set_config_option`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ConfigOption {
    /// The option's id, sent back in `SetConfigOption`.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub id: CompactString,
    /// Its name.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub name: CompactString,
    /// A description to show.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub description: Option<String>,
    /// What it configures.
    pub category: ConfigCategory,
    /// Its type and current value.
    pub kind: ConfigOptionKind,
}

open_unit_enum! {
    /// What a config option configures: ACP's categories plus `Other`. `acp` maps ACP's
    /// missing category to `Other`; a category from a newer Clauseo decodes to `Unknown`.
    pub enum ConfigCategory {
        /// The session mode.
        Mode,
        /// The model.
        Model,
        /// How much the model thinks.
        ThoughtLevel,
        /// Anything else.
        Other,
    }
    test mod config_category;
}

open_data_enum! {
    /// A config option's type and current value.
    #[derive(Debug, Clone, PartialEq, Eq)]
    pub enum ConfigOptionKind {
        /// One value out of a list.
        Select = "select" {
            /// The current value's id.
            #[cfg_attr(feature = "specta", specta(type = String))]
            current_value: CompactString,
            /// The values to choose from, ACP's groups flattened in order.
            options: Vec<ConfigChoice>,
        },
        /// On or off.
        Boolean = "boolean" {
            /// The current value.
            current_value: bool,
        },
        _ =>
        /// A kind from a newer Clauseo; written back as the plain string `kind`.
        Unknown,
    }
    test mod config_option_kind with [
        ConfigOptionKind::Select {
            current_value: CompactString::const_new("fast"),
            options: vec![ConfigChoice {
                value: CompactString::const_new("fast"),
                name: CompactString::const_new("Fast"),
                description: Some("Quicker answers".to_owned()),
                group: None,
                takes_effort: false,
            }],
        },
        ConfigOptionKind::Boolean {
            current_value: true,
        },
    ];
}

/// One value of a `Select` config option.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ConfigChoice {
    /// The value's id, sent back in `SetConfigOption`.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub value: CompactString,
    /// Its name.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub name: CompactString,
    /// A description to show.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub description: Option<String>,
    /// The name of the ACP group it came from, if the agent grouped its values.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub group: Option<String>,
    /// For a model choice: whether the model offers an effort (`thought_level`) option, so the
    /// app can hide its effort picker for one that does not. The host learns it from the
    /// sessions that ran the model: claude-agent-acp 0.89.1 sends a `thought_level` option only
    /// while the current model takes an effort, and sends no per-model flag. True when unknown,
    /// for every other choice, and in an entry written before the field.
    #[serde(default = "takes_effort_unknown")]
    pub takes_effort: bool,
}

/// What `ConfigChoice::takes_effort` reads as when an entry lacks it: true.
const fn takes_effort_unknown() -> bool {
    true
}

/// A slash command the agent offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AvailableCommand {
    /// Its name, without the slash.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub name: CompactString,
    /// What it does.
    pub description: String,
    /// A hint for its input, when it takes one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub input_hint: Option<String>,
}

/// One entry of the agent's plan. ACP v1 sends the full plan each time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PlanEntry {
    /// What the entry says.
    pub content: String,
    /// How important it is.
    pub priority: PlanPriority,
    /// Where it stands.
    pub status: PlanStatus,
}

open_unit_enum! {
    /// A plan entry's priority.
    pub enum PlanPriority {
        /// High.
        High,
        /// Medium.
        Medium,
        /// Low.
        Low,
    }
    test mod plan_priority;
}

open_unit_enum! {
    /// A plan entry's status.
    pub enum PlanStatus {
        /// Not started.
        Pending,
        /// Being worked on.
        InProgress,
        /// Done.
        Completed,
    }
    test mod plan_status;
}

/// The session's cost so far, as the agent reports it (an estimate at list prices).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Cost {
    /// The amount, in `currency`.
    pub amount: Finite,
    /// The ISO 4217 currency code, such as `USD`.
    pub currency: String,
}

/// Token counts for one turn, when the agent reports them. Each count is at most
/// [`MAX_SAFE`](crate::MAX_SAFE).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct TurnUsage {
    /// Every token the turn used.
    pub total: Count,
    /// Input tokens.
    pub input: Count,
    /// Output tokens.
    pub output: Count,
    /// Thinking tokens, when reported apart.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub thought: Option<Count>,
    /// Input tokens read from the agent's cache.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub cached_read: Option<Count>,
    /// Input tokens written to the agent's cache.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub cached_write: Option<Count>,
}

open_unit_enum! {
    /// How prominent a notice is.
    pub enum NoticeLevel {
        /// For information.
        Info,
        /// Something the lawyer should look at.
        Warning,
    }
    test mod notice_level;
}

open_data_enum! {
    /// Which notice the host gave, so the app shows it in its own words, in the lawyer's
    /// language. Host notices get a kind; agent notices never do, and keep their free text.
    ///
    /// A plain string for a unit variant; a kind from a newer Clauseo decodes to `Unknown`, and
    /// the app then shows the notice's `text`. Data, not unit-only, because a later kind carries
    /// fields.
    #[derive(Debug, Clone, PartialEq, Eq)]
    pub enum NoticeKind {
        /// The agent started a new session after earlier turns, so it does not remember them.
        ContextNotRestored = "context_not_restored",
        /// Papers an undo removed are in the folder again: a sync client put them back
        /// (`OneDrive` on macOS can, seconds later, as cloud-only placeholders). Clauseo did not
        /// remove them again.
        FilesCameBack = "files_came_back" {
            /// The first of them, at most five, sorted by path bytes.
            files: Vec<MatterPath>,
            /// How many more came back beyond `files`.
            more: u32,
        },
        /// A skill pack the launch left out: which pack, and why. The app words it by kind; the
        /// notice's `text` is the fallback.
        SkillPackNotLoaded = "skill_pack_not_loaded" {
            /// The pack's id.
            pack: PackId,
            /// Why the launch left it out.
            reason: PackSkipReason,
        },
        /// Claude Code's `auto` permission mode is not available for this session (the account,
        /// the settings or the agent ruled it out, or the model did and the host knows no name
        /// for it), so Claude runs in `acceptEdits` and asks before running commands.
        AutoModeUnavailable = "auto_mode_unavailable",
        /// As `auto_mode_unavailable`, because the session's model offers no `auto` (Claude
        /// Code moved the session to `acceptEdits` itself). A host before this kind sent
        /// `auto_mode_unavailable` for it; an older reader decodes this one to `Unknown` and
        /// shows the notice's `text`.
        AutoModeUnavailableForModel = "auto_mode_unavailable_for_model" {
            /// The model's display name, as the agent names it in its model choices, such as
            /// "Haiku 4.5".
            model: String,
        },
        /// Clauseo's data fence refused a request of the agent's without asking the lawyer: it
        /// reached outside this matter (Clauseo's own data folder, another matter). Once a turn.
        OutsideMatterBlocked = "outside_matter_blocked",
        /// Clauseo declined, without asking the lawyer, a shell command of the agent's that needed
        /// the internet (curl, wget, a network approval, extra network permissions). Once a turn.
        ShellNetworkBlocked = "shell_network_blocked",
        /// As `shell_network_blocked`, in a session without web search (the firm or the lawyer
        /// turned it off), so the words offer no web search instead. Once a turn.
        ShellNetworkBlockedNoWebSearch = "shell_network_blocked_no_web_search",
        /// Clauseo's pre-write guard refused a step of the agent's that would change a paper
        /// Word (or another program) has open. Codex sends no event of its own for it.
        HeldOpenBlocked = "held_open_blocked" {
            /// The paper's name, the last part of its path in the matter, cut to a length the
            /// line can show. A newer host sends no folder, an older one the whole path.
            file: MatterPath,
        },
        /// Clauseo's pre-write guard refused a step of the agent's that would change the
        /// matter's `.codex` folder, the agent's own settings there.
        CodexFolderBlocked = "codex_folder_blocked",
        /// Clauseo's pre-write guard refused a step of the agent's, the paper not named: the
        /// guard's record named none the matter holds.
        GuardStepBlocked = "guard_step_blocked",
        /// Clauseo's pre-write guard refused `more` steps of the agent's in the turn beyond the
        /// ones already told, told once at the turn's end.
        GuardStepsMore = "guard_steps_more" {
            /// How many.
            more: u32,
        },
        /// The browser saved a file outside the matter folder, in Clauseo's own folder for this
        /// matter (`<data>/agent-state/<matter id>/downloads`): the matter's drive cannot keep
        /// the "downloaded from the internet" mark. The app shows the file in Finder or File
        /// Explorer by the thread's matter and `name`, never by a path.
        DownloadOutsideMatter = "download_outside_matter" {
            /// The file's name in that folder: one component, no separator.
            name: String,
        },
        /// Claude's sandbox could not be set up for this session on macOS or Linux (a `*` or `?`
        /// in a path, a path that is not UTF-8, no short temp folder), so Claude runs in
        /// `acceptEdits` and asks before running commands, and the session has no browser
        /// (without the sandbox Claude's shell could reach the browser's debugging port). Once a
        /// thread.
        SandboxOff = "sandbox_off",
        /// A Case Law call of this thread's agent (or of a helper it ran, through the same
        /// session) was refused for lack of credit. Once a turn. It carries no pay link: the app
        /// reads that, and whether credits came, from the connectors' state, so it can say
        /// "ask again" once they do.
        CaseLawOutOfCredit = "case_law_out_of_credit",
        /// A prompt's own model or effort pick (`SendPrompt::config`) could not be used: the
        /// session does not offer it, or the agent refused it. The answer ran with what the
        /// session holds, named here by display name as the agent's choices name it. Once a
        /// turn.
        PickNotUsed = "pick_not_used" {
            /// The model the answer ran with; left out when the session names none.
            #[serde(default, skip_serializing_if = "Option::is_none")]
            model: Option<String>,
            /// Its effort; left out when the session names none.
            #[serde(default, skip_serializing_if = "Option::is_none")]
            effort: Option<String>,
        },
        /// A script Claude ran in Claude Code's Code Mode failed or was refused before it ran,
        /// and Claude went on another way. Claude Code's own sentence is not passed on.
        ScriptFailed = "script_failed",
        /// A tool the lawyer added (an MCP server) or a built-in one did not start for this
        /// session, so the answer runs without it. The notice's `text` is the host's words and
        /// names the tool; the app shows the text.
        ToolNotStarted = "tool_not_started",
        _ =>
        /// A kind from a newer Clauseo; written back as the plain string `kind`.
        Unknown,
    }
    test mod notice_kind with [
        NoticeKind::ContextNotRestored,
        NoticeKind::OutsideMatterBlocked,
        NoticeKind::ShellNetworkBlocked,
        NoticeKind::ShellNetworkBlockedNoWebSearch,
        NoticeKind::HeldOpenBlocked {
            file: MatterPath::new("Drafts/Lease.docx").unwrap(),
        },
        NoticeKind::CodexFolderBlocked,
        NoticeKind::GuardStepBlocked,
        NoticeKind::GuardStepsMore { more: 3 },
        NoticeKind::SandboxOff,
        NoticeKind::FilesCameBack {
            files: vec![MatterPath::new("Drafts/memo.docx").unwrap()],
            more: 2,
        },
        NoticeKind::SkillPackNotLoaded {
            pack: PackId::new("nda-kit").unwrap(),
            reason: PackSkipReason::Changed,
        },
        NoticeKind::AutoModeUnavailable,
        NoticeKind::DownloadOutsideMatter {
            name: "judgment.pdf".to_owned(),
        },
        NoticeKind::AutoModeUnavailableForModel {
            model: "Haiku 4.5".to_owned(),
        },
        NoticeKind::CaseLawOutOfCredit,
        NoticeKind::PickNotUsed {
            model: Some("Opus 5.5".to_owned()),
            effort: None,
        },
        NoticeKind::ScriptFailed,
        NoticeKind::ToolNotStarted,
    ];
}

open_unit_enum! {
    /// Why a launch left a skill pack out: one of six reasons, as the notice names it. Every
    /// refusal of a pack's files other than a missing folder reads as `invalid`.
    pub enum PackSkipReason {
        /// The matter uses the pack, but it is not turned on.
        NotTurnedOn,
        /// The skill pack settings on this computer do not admit it.
        NotAdmitted,
        /// Its files changed since it was turned on, so it does not load until it is turned on
        /// again.
        Changed,
        /// Clauseo could not find its folder on this computer.
        Missing,
        /// Its files are not a valid skill pack.
        Invalid,
        /// Past the most packs a launch loads.
        TooMany,
    }
    test mod pack_skip_reason;
}

open_unit_enum! {
    /// Where context compaction stands.
    pub enum CompactionStatus {
        /// The agent started compacting its context.
        Started,
        /// It finished.
        Completed,
        /// It failed: the agent keeps its context as it was.
        Failed,
        /// It was cancelled before it finished: by the agent; by a stopped turn, which the host
        /// logs before the turn's end; or, in the reducer's fold, by the agent's exit, close or
        /// switch with it still open.
        Cancelled,
    }
    test mod compaction_status;
}

open_unit_enum! {
    /// Who renamed a thread.
    pub enum RenameSource {
        /// The lawyer.
        Lawyer,
        /// The agent (`session_info_update`).
        Agent,
        /// Clauseo's stand-in title (the first words), until the agent's arrives.
        Placeholder,
    }
    test mod rename_source;
}

open_unit_enum! {
    /// Who marked a thread done or not done.
    pub enum DoneBy {
        /// The lawyer (`MarkThreadDone`).
        Lawyer,
        /// The host's morning sweep (`SweepDone`), which marks quiet threads done once a day.
        MorningSweep,
    }
    test mod done_by;
}

open_unit_enum! {
    /// Who set or cleared a thread's snooze.
    pub enum SnoozeBy {
        /// The lawyer (`SnoozeThread`).
        Lawyer,
        /// The host, when the snooze's time came (always with `until` left out).
        Expired,
    }
    test mod snooze_by;
}

open_unit_enum! {
    /// Which stream of an agent's message a chunk belongs to.
    pub enum TextKind {
        /// The answer.
        Answer,
        /// The agent's thinking.
        Thought,
    }
    test mod text_kind;
}
