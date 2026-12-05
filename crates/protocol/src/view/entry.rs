//! The entry structs of [`ViewEntry`](super::ViewEntry). Each starts with `order` and holds the
//! domain id its `EntryId` is built from.

use serde::{Deserialize, Serialize};

use super::{ContextUsage, QueueHoldReason, ThreadStatus, ToolState};
use crate::{
    AgentId, AvailableCommand, CheckpointId, CheckpointKind, CompactString, CompactionStatus,
    ConfigOption, ContentBlock, CopyOf, Deliverable, Delivery, ElicitationId, ElicitationOutcome,
    ElicitationRequest, ErrorCode, EventId, ExpiryReason, FileChange, HelperId, ImportSummary,
    LimitStopReason, MatterHold, MatterId, MatterKind, MatterPath, MessageId, NamedChoice,
    NoticeKind, NoticeLevel, PageVia, PermissionAbout, PermissionChoice, PermissionOption,
    PermissionRequestId, PlanEntry, Principal, RestoreScope, Seq, SkippedFile, SteerOutcome,
    StopReason, TextKind, TextOrBlob, ThreadId, Timestamp, ToolCallContent, ToolCallId,
    ToolCallStatus, ToolKind, ToolLocation, TurnId, TurnUsage, UnsentCause, WebResult, WordEdit,
};

/// The agent's wait to retry its service, as the header shows it ([`HeaderEntry::retrying`]).
/// The texts are the agent's own, each at most 300 characters; nothing in them is read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AgentRetry {
    /// The `ts` of the first `AgentRetrying` of this wait.
    pub since: Timestamp,
    /// The agent's headline, from the last `AgentRetrying`, when it sent one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub title: Option<String>,
    /// The agent's cause, from the last `AgentRetrying`, when it sent one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub details: Option<String>,
}

/// A thread's header. Entry id `header:<thread>`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[expect(
    clippy::struct_excessive_bools,
    reason = "independent flags of a thread's header, each its own wire field"
)]
pub struct HeaderEntry {
    /// The `seq` of `ThreadCreated`.
    pub order: Seq,
    /// The thread.
    pub thread: ThreadId,
    /// Its matter.
    pub matter: MatterId,
    /// Its title, once it has one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    #[cfg_attr(feature = "specta", specta(type = Option<String>))]
    pub title: Option<CompactString>,
    /// Its agent.
    pub agent: AgentId,
    /// The agent's own name, from its last `AgentNamed`; missing reads as `None`, so a header
    /// written before the field still decodes.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    #[cfg_attr(feature = "specta", specta(type = Option<String>))]
    pub agent_name: Option<CompactString>,
    /// Where it stands.
    pub status: ThreadStatus,
    /// When the thread began a turn to resume after an idle stop: the `ts` of the `UserMessage`
    /// that set `Starting` from `IdleStopped`. Set by the reducer only, from the folded events,
    /// never from a clock. Cleared when the status leaves `Starting` (the turn started, ended,
    /// failed, or the thread was archived or detached) and by the next `AgentSessionAttached`.
    /// Missing reads as `None`, so a header written before the field still decodes.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub resuming_since: Option<Timestamp>,
    /// While the agent of the running turn waits to retry its service: since when, and what it
    /// says. Set by `AgentRetrying` (`since` from the first of an unbroken wait, the words from
    /// the last), cleared by `AgentRetryEnded`, the turn's end, a new turn's start and a detach,
    /// so the app tells a retry apart from a lost connection or plain silence. Missing reads as
    /// `None`, so a header written before the field still decodes.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub retrying: Option<AgentRetry>,
    /// Whether the thread's queue is held: its queued turns wait for `ResumeQueue`. Filled by
    /// the host; also true after a restart, when every turn that never started comes back held.
    /// Missing reads as `false`, so a header written before the field still decodes.
    #[serde(default)]
    pub queue_held: bool,
    /// Why the queue waits, the most specific reason that applies; set only while `queue_held`
    /// is true. Filled by the host, as `queue_held` is. Missing reads as `None`, so a header
    /// written before the field still decodes.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub queue_held_reason: Option<QueueHoldReason>,
    /// What holds the whole matter while `status` is `Queued`: another conversation's undo, a
    /// restore or a relocate, from the turn's `TurnQueued`, so the app can say what the turn
    /// waits for. Set by the reducer only; cleared when the status leaves `Queued`. Missing
    /// reads as `None`, and `None` is left out.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub hold: Option<MatterHold>,
    /// Whether a steered message joins the running turn (`SendPrompt` with `delivery: steer`):
    /// true only for an agent whose steer adds to the answer, which needs both of
    /// [`SteeringCapability`](crate::SteeringCapability)'s flags (claude-agent-acp). False
    /// means a steer cancels the running turn and sends the message as the next turn (the
    /// answer so far is kept). Known before the first send: from the agent's kind until its
    /// first session attaches, then from that session's capabilities. Missing reads as `false`.
    #[serde(default)]
    pub steer_joins_turn: bool,
    /// Clauseo's own tools and whether the agent has each in this session. The reducer never
    /// sets it: the host fills it at the view layer when each session answers. Missing reads as
    /// empty, and empty is left out, so a header written before the field still decodes and
    /// compares equal.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<ToolState>,
    /// When the lawyer's snooze ends, from the last `ThreadSnoozed` not cleared since (by
    /// `until` left out, which the host logs when the time comes, or by a waking event: the
    /// lawyer's message, a permission request, an elicitation, a limit stop, a failed or ended
    /// turn). Missing reads as `None`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub snoozed_until: Option<Timestamp>,
    /// Whether the thread is marked done, from the last `ThreadDone` not cleared since by a
    /// waking event (the same ones as for `snoozed_until`). Missing reads as `false`.
    #[serde(default)]
    pub done: bool,
    /// The agent's current mode, if it reported one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    #[cfg_attr(feature = "specta", specta(type = Option<String>))]
    pub mode_id: Option<CompactString>,
    /// The agent's config options (mode, model, thought level, others).
    pub config_options: Vec<ConfigOption>,
    /// The slash commands the agent offers.
    pub commands: Vec<AvailableCommand>,
    /// The agent's current plan.
    pub plan: Vec<PlanEntry>,
    /// Context and cost, once reported.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub usage: Option<ContextUsage>,
    /// The model its latest turn ran with (or runs with, while it runs), from that turn's
    /// `TurnStarted`; missing reads as `None`: no turn yet, or one logged before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub model: Option<NamedChoice>,
    /// The effort its latest turn ran with, as `model`; `None` too for a model with no effort.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub effort: Option<NamedChoice>,
    /// Whether the running (else the latest) turn is in code mode: set by the reducer at the
    /// turn's first script call (`ToolCallStarted` whose ACP id passes
    /// [`is_code_mode_call`](crate::is_code_mode_call)), cleared by the next `TurnStarted`. Each
    /// ended turn keeps its own mark on its step (`StepEntry::code_mode`). Missing reads as
    /// `false`, and `false` is left out.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub code_mode: bool,
}

/// Where a prompt stands in its thread's queue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum UserMessageStatus {
    /// Sent: its turn started or is about to.
    Sent,
    /// Waiting in the thread's queue.
    Queued,
    /// Removed from the queue before its turn started (its turn ended cancelled); `unsent` says
    /// why.
    Removed,
}

/// A prompt the lawyer sent. Entry id `user_message:<message>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct UserMessageEntry {
    /// The `seq` of `UserMessage`.
    pub order: Seq,
    /// The message.
    pub message: MessageId,
    /// The turn that answers it (after a steer, the outcome's turn).
    pub turn: TurnId,
    /// What the lawyer sent (the edited content, if edited while queued). The `Text` blocks
    /// arrive cut to at most [`INLINE_LIMIT_BYTES`](crate::INLINE_LIMIT_BYTES) in all, summed
    /// over the blocks, each counted as `escaped_len` counts it. Blocks are taken in order, so a
    /// block past the limit arrives empty. `AppendText` patches with `AppendTarget::UserBlock`
    /// and its index add the rest of each cut block.
    pub content: Vec<ContentBlock>,
    /// How it was asked to be delivered. Queue is written as a missing field, and a missing
    /// field reads as queue.
    #[serde(default, skip_serializing_if = "Delivery::is_queue")]
    pub delivery: Delivery,
    /// Where it stands in the queue.
    pub status: UserMessageStatus,
    /// Whether it was edited while queued.
    pub edited: bool,
    /// Where a steered message went, once resolved.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub steer: Option<SteerOutcome>,
    /// Its turn was put back at the head of the queue (its `TurnQueued` is `at_head`,
    /// decision record 0048, P4b): while queued it goes before the prompts that joined the queue
    /// in `order`, the latest put back first, as the host runs them. False is written as a
    /// missing field and a missing field reads as false, so an older view orders as before.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub at_head: bool,
    /// When it was sent (display only; the `UserMessage` envelope's `ts`).
    pub ts: Timestamp,
    /// Why its turn ended before it started, once it did (`Removed`); `None` while
    /// it is sent or queued, and in views written before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub unsent: Option<UnsentCause>,
    /// The message it copies, when it is a held copy (`CopyOf`); `None` otherwise.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub copy_of: Option<CopyOf>,
}

/// An answer or a thought, as one text. Entry id `agent_text:<message>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AgentTextEntry {
    /// The `seq` of the message's first text.
    pub order: Seq,
    /// The message.
    pub message: MessageId,
    /// Its turn.
    pub turn: TurnId,
    /// Answer or thought, from its first text.
    pub kind: TextKind,
    /// The text so far; `AppendText` patches add to it.
    pub text: String,
}

/// One non-text block of an answer or a thought. Entry id `agent_content:<event>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AgentContentEntry {
    /// The `seq` of its `ContentAppended`.
    pub order: Seq,
    /// The id of its `ContentAppended` event.
    pub event: EventId,
    /// Its turn.
    pub turn: TurnId,
    /// The message it belongs to.
    pub message: MessageId,
    /// Answer or thought.
    pub kind: TextKind,
    /// The block (never `Text`).
    pub block: ContentBlock,
}

/// A tool call: `ToolCallStarted`'s fields after `acp_id`, with every update applied, and its start
/// and finish times. Entry id `tool_call:<tool_call>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ToolCallEntry {
    /// The `seq` of `ToolCallStarted`.
    pub order: Seq,
    /// The tool call.
    pub tool_call: ToolCallId,
    /// Its turn.
    pub turn: TurnId,
    /// A title to show.
    #[cfg_attr(feature = "specta", specta(type = String))]
    pub title: CompactString,
    /// What it does.
    pub kind: ToolKind,
    /// The programmatic tool name.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    #[cfg_attr(feature = "specta", specta(type = Option<String>))]
    pub tool_name: Option<CompactString>,
    /// Where it stands.
    pub status: ToolCallStatus,
    /// The places it touches.
    pub locations: Vec<ToolLocation>,
    /// Its input, as compact JSON text.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub raw_input: Option<TextOrBlob>,
    /// Its output, as compact JSON text.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub raw_output: Option<TextOrBlob>,
    /// What it shows.
    pub content: Vec<ToolCallContent>,
    /// When it started: the `ts` of the `ToolCallStarted` envelope that opened the entry (the
    /// log's clock, so replays give the same time).
    pub started_at: Timestamp,
    /// When it finished: the `ts` of the first event that gave it a final status (completed,
    /// failed or cancelled), the start included. `None` while it runs; later updates never move
    /// it. Display only.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub finished_at: Option<Timestamp>,
    /// Set when it had not finished as a steer joined its turn, so it carried on in the
    /// background (`SteerResolved`'s `aside`). Missing reads as `None`. Boxed: it is rare, and a
    /// tool call entry is copied on every update (unboxed, `tool_call_updated` cost 3.4% more
    /// instructions in the reducer bench; boxed, 0.4%).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub background: Option<Box<BackgroundMark>>,
    /// The web this call ran or opened (0041): its search and its pages, from the log's
    /// `WebSearchRecorded` and `PageVisited`, matched by `tool_call`. Missing and `None` both mean
    /// no web records, so a call without any is written as before. Boxed: most calls have none,
    /// and a tool call entry is copied on every update (as `background`; CI's reducer-bench
    /// measures the cost).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub web: Option<Box<ToolCallWeb>>,
    /// The helper whose step this is, from `ToolCallStarted`; absent for the lead's own steps.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub helper: Option<HelperId>,
}

/// A tool call that carried on in the background while its turn answered a steered message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BackgroundMark {
    /// The steered message it made way for.
    pub steer: MessageId,
    /// When it finished: the `ts` of the update that gave it a final status; `None` until then.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub finished_at: Option<Timestamp>,
}

/// What the web did for a tool call (0041): the search it ran and the pages it opened.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ToolCallWeb {
    /// The search the call ran, if it ran one. A later search record for the same call replaces
    /// it.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub search: Option<ToolCallSearch>,
    /// The pages it opened, in the order the log has them. Every record is kept, so a page opened
    /// twice is listed twice; the reducer keeps the first 50 and ignores the rest.
    pub pages: Vec<ToolCallPage>,
}

/// A web search a tool call ran: its query and the results the agent got, in their order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ToolCallSearch {
    /// The query text, as the `WebSearchRecorded` event has it.
    pub query: String,
    /// The results, as the `WebSearchRecorded` event has them: the event's own type, with its caps
    /// applied by its constructor.
    pub results: Vec<WebResult>,
}

/// A page a tool call opened: its address, its title when the agent reported one, and how it was
/// opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ToolCallPage {
    /// The page's address, as the `PageVisited` event has it (after the log's URL rule).
    pub url: String,
    /// The page's title, when the agent reported one. Left out when there is none.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub title: Option<String>,
    /// How the page was opened. An unknown value decodes as `PageVia::Unknown`.
    pub via: PageVia,
}

/// Where a permission request or an elicitation stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum PermissionState {
    /// Waiting for an answer.
    Pending,
    /// Answered or cancelled.
    Resolved {
        /// The answer.
        choice: PermissionChoice,
        /// Who answered.
        by: Principal,
        /// The file a program holds open, when the host refused the request without asking
        /// because of it (`PermissionResolved::held_open`).
        // Boxed: rarely set, and inline it would grow every permission entry by a path. Serde
        // and specta see through the box, so the wire shape is the path's.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        held_open: Option<Box<MatterPath>>,
    },
    /// Expired unanswered.
    Expired {
        /// Why.
        reason: ExpiryReason,
    },
}

/// A permission request. Entry id `permission:<request>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PermissionEntry {
    /// The `seq` of `PermissionRequested`.
    pub order: Seq,
    /// The request.
    pub request: PermissionRequestId,
    /// The tool call it is about.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub tool_call: Option<ToolCallId>,
    /// The offered options.
    pub options: Vec<PermissionOption>,
    /// Whether an answer can still reach the agent.
    pub deliverable: Deliverable,
    /// Where it stands.
    pub state: PermissionState,
    /// What the request is about when the host can tell (`PermissionRequested::about`).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub about: Option<PermissionAbout>,
    /// The helper that asks (`PermissionRequested::helper`); absent when the lead does.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub helper: Option<HelperId>,
    /// When it was answered or cancelled (display only; the `PermissionResolved` envelope's
    /// `ts`). `None` while pending and after it expired.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub answered_at: Option<Timestamp>,
}

/// Where an elicitation stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ElicitationState {
    /// Waiting for an answer.
    Pending,
    /// Answered (the values are never kept).
    Resolved {
        /// How it ended.
        outcome: ElicitationOutcome,
        /// Who answered.
        by: Principal,
    },
    /// Expired unanswered.
    Expired {
        /// Why.
        reason: ExpiryReason,
    },
}

/// An elicitation. Entry id `elicitation:<elicitation>`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ElicitationEntry {
    /// The `seq` of `ElicitationRequested`.
    pub order: Seq,
    /// The elicitation.
    pub elicitation: ElicitationId,
    /// What it asks for.
    pub request: ElicitationRequest,
    /// Where it stands.
    pub state: ElicitationState,
    /// The helper that asks (`ElicitationRequested::helper`); absent when the lead does.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub helper: Option<HelperId>,
    /// When it was answered (display only; the `ElicitationResolved` envelope's `ts`). `None`
    /// while pending and after it expired.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub answered_at: Option<Timestamp>,
}

/// The step card of an ended turn that started, or that failed before it started (its agent's
/// launch failed); the reducer writes none for a turn cancelled before it starts (a queued prompt
/// removed or cancelled). Entry id `step:<turn>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct StepEntry {
    /// The `seq` of `TurnEnded`.
    pub order: Seq,
    /// The turn.
    pub turn: TurnId,
    /// Why it stopped.
    pub stop: StopReason,
    /// The code of the `TurnFailed` before it, when it failed.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub failure: Option<ErrorCode>,
    /// The files it changed (from its `FilesChanged`; empty when none changed).
    pub files: Vec<FileChange>,
    /// The files it changed but did not version.
    pub skipped: Vec<SkippedFile>,
    /// The before-turn checkpoint, from its `TurnStarted`; `None` for a turn that never
    /// started, and in a step folded before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub checkpoint_before: Option<CheckpointId>,
    /// The after-turn checkpoint; `None` when it failed, and the step cannot be undone.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub checkpoint_after: Option<CheckpointId>,
    /// Whether the step was undone.
    pub undone: bool,
    /// The turn's token usage, if the agent reported it.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub usage: Option<TurnUsage>,
    /// When the turn ended (display only; the `TurnEnded` envelope's `ts`). A turn that has
    /// not ended has no step; after a crash, start-up repair's `TurnEnded` gives the time.
    pub ts: Timestamp,
    /// Whether the turn ran in code mode, from its `TurnEnded`: the answer shows "Code mode".
    /// False is written as a missing field, and a missing field reads as false.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub code_mode: bool,
    /// The model the turn ran with, from its `TurnStarted`. `None` (a missing field) for a
    /// turn that never started, one whose session named no model, one logged before
    /// `TurnStarted` named it, and in a step folded before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub model: Option<NamedChoice>,
    /// The effort the turn ran with, from its `TurnStarted`; `None` as for `model`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub effort: Option<NamedChoice>,
    /// The thread's agent when the turn started: after a switch, the agent that gave this
    /// answer. `None` (a missing field) for a turn that never started, and in a step folded
    /// before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub agent: Option<AgentId>,
}

impl StepEntry {
    /// Whether the step itself can be undone: `checkpoint_after` exists and the step is not
    /// undone. The UI derives it with the same rule and does not receive it. It does not change
    /// while turns run: the UI also offers undo only while the header's `status` is not
    /// `Starting`, `Running`, `NeedsYou` or `Queued`, and other threads of the matter are the
    /// host's check at command time.
    pub fn undo_possible(&self) -> bool {
        self.checkpoint_after.is_some() && !self.undone
    }
}

/// A turn stopped at the usage limit: the at-limit card. Entry id `limit_stop:<turn>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct LimitStopEntry {
    /// The `seq` of `TurnStoppedAtLimit`.
    pub order: Seq,
    /// The turn.
    pub turn: TurnId,
    /// The limit window's id, if known.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub window: Option<String>,
    /// When it resets, if known.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub resets_at: Option<Timestamp>,
    /// Which limit.
    pub reason: LimitStopReason,
    /// When the turn stopped (display only; the `TurnStoppedAtLimit` envelope's `ts`).
    pub ts: Timestamp,
}

/// A notice. Entry id `notice:<event>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct NoticeEntry {
    /// The `seq` of `Notice`.
    pub order: Seq,
    /// The id of its `Notice` event.
    pub event: EventId,
    /// How loud.
    pub level: NoticeLevel,
    /// The text: shown when `kind` is absent or one this version does not know.
    pub text: String,
    /// Which host notice it is, for the app's own words; absent for an agent notice.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub kind: Option<NoticeKind>,
    /// When it was logged (display only; the `Notice` envelope's `ts`).
    pub ts: Timestamp,
}

/// What a marker records.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum MarkerKind {
    /// A step was undone (thread stream).
    StepUndone {
        /// The step's turn.
        turn: TurnId,
        /// The checkpoint the undo wrote.
        checkpoint: CheckpointId,
        /// Files put back.
        restored: Vec<MatterPath>,
        /// Files kept as they were.
        kept: Vec<MatterPath>,
        /// The kept files the lawyer chose to undo that Clauseo had no earlier copy of, with why
        /// each had not been versioned: in the folder before the turn but skipped (cloud-only or
        /// over the size cap), then changed by it. Undo never deletes or overwrites them. Missing
        /// reads as empty, and empty is left out, so an entry from before the field still decodes.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        unversioned: Vec<SkippedFile>,
    },
    /// A version was restored (matter stream, and the stream of the conversation it was asked
    /// from).
    VersionRestored {
        /// The checkpoint restored from.
        from: CheckpointId,
        /// The checkpoint the restore wrote.
        checkpoint: CheckpointId,
        /// What was put back.
        scope: RestoreScope,
        /// The `restore` checkpoint it took back, if it did.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        undoes: Option<CheckpointId>,
        /// The files it wrote, as the event lists them; missing from older logs.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        written: Vec<MatterPath>,
        /// The files it removed, as the event lists them; missing from older logs.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        removed: Vec<MatterPath>,
        /// The files of `removed` deleted for good, the trash unable to take them, as the event
        /// lists them; missing from older logs.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        deleted: Vec<MatterPath>,
        /// How many files it wrote or removed past those lists; missing when none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        more: Option<u32>,
    },
    /// The matter's folder was located after it moved (matter stream): "Found at {folder}".
    MatterRelocated {
        /// The folder's path as the host stores it (display only).
        folder: String,
    },
    /// The agent compacted its context (thread stream).
    Compaction {
        /// Started while it runs; then how it ended, folded into the same marker.
        status: CompactionStatus,
        /// The summary the agent kept, when it sent one.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        summary: Option<TextOrBlob>,
    },
}

/// An undo, a restore, a located folder or a compaction. Entry id `marker:<event>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct MarkerEntry {
    /// The `seq` of the event it records.
    pub order: Seq,
    /// That event's id.
    pub event: EventId,
    /// What it records.
    pub kind: MarkerKind,
    /// When that event was logged (display only; its envelope's `ts`).
    pub ts: Timestamp,
}

/// A matter's header. Entry id `matter_header:<matter>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct MatterHeaderEntry {
    /// The `seq` of `MatterCreated`.
    pub order: Seq,
    /// The matter.
    pub matter: MatterId,
    /// Its name.
    pub name: String,
    /// How it was made.
    pub kind: MatterKind,
    /// What the import found, for a folder matter.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub import: Option<ImportSummary>,
}

/// One version of the matter's files, in the Versions timeline. Entry id `version:<checkpoint>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct VersionEntry {
    /// The `seq` of `CheckpointRecorded`.
    pub order: Seq,
    /// The checkpoint.
    pub checkpoint: CheckpointId,
    /// Why it was taken.
    pub kind: CheckpointKind,
    /// The thread whose turn or undo took it.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub thread: Option<ThreadId>,
    /// The turn it was taken around.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub turn: Option<TurnId>,
    /// When it was recorded (display only; the envelope's `ts`).
    pub ts: Timestamp,
    /// For an outside-edits checkpoint, the files changed outside Clauseo.
    pub files: Vec<FileChange>,
    /// For a `revisions` or `comments` checkpoint, the Word file and what was done to it.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub word: Option<WordEdit>,
}
