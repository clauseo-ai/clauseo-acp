//! View patches, the host events a subscriber receives, and the parameters of the subscription
//! calls.
//!
//! Cursors live in host memory: text patches reach the screen before their events are durable,
//! so a cursor cannot come from `seq`. The host mints a [`ViewEpoch`] each time it loads a stream,
//! shared by every subscriber of that stream; a [`Subscribe`] whose epoch differs gets a `Reset`.
//! The webview applies only the next cursor, and `AppendText` only when the text it extends is
//! `from_len` UTF-16 units long.
//!
//! The call shapes follow the host's `HostHandle` and `transport_ws`'s frames:
//! `subscribe(stream, after: Option<(epoch, cursor)>)`, `subscribe_events(stream, after_seq:
//! Option<Seq>)` and `ack(stream, epoch, cursor)`.

use serde::{Deserialize, Serialize};

use crate::{
    AccountLimits, BlockedSiteId, BrowserInstallState, BrowserPolicyState, ConnectorsState, Cursor,
    EntryId, Envelope, FolderScanned, HeaderEntry, LimitsView, MatterHeaderEntry, MatterId,
    MattersChanged, McpToolsView, MessageId, Protection, ProtectionView, Seq, SettingsView,
    SiteTag, StreamId, ThreadId, ThreadsChanged, Timestamp, ToolsUnavailableReason, TurnId,
    UpdateView, ViewEntry, ViewEpoch,
};

/// One change to a stream's view, at its cursor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ViewPatch {
    /// The patch's place in the stream's patch sequence; each patch is the previous one plus 1.
    pub cursor: Cursor,
    /// The change.
    pub body: ViewPatchBody,
}

/// What a view patch changes. JSON: `{"upsert": {"entry": {...}}}`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ViewPatchBody {
    /// Add an entry, or replace the entry with the same id.
    Upsert {
        /// The whole entry.
        entry: Box<ViewEntry>,
    },
    /// Remove an entry (no event does this yet).
    Remove {
        /// The entry.
        entry_id: EntryId,
    },
    /// Append text to a message, only if the text it extends is `from_len` long. No patch
    /// carries more than [`INLINE_LIMIT_BYTES`](crate::INLINE_LIMIT_BYTES) of text, so a long
    /// message goes out as an `Upsert` with its long text cut, then `AppendText` patches.
    AppendText {
        /// The message: an `AgentText` entry's or a `UserMessage` entry's, as `target` says.
        message_id: MessageId,
        /// Which text of the message grows.
        target: AppendTarget,
        /// The extended text's length before this append, in UTF-16 code units (JavaScript's
        /// `string.length`; see [`utf16_len`](crate::utf16_len)).
        from_len: u32,
        /// The text to append; its `escaped_len` is at most
        /// [`INLINE_LIMIT_BYTES`](crate::INLINE_LIMIT_BYTES).
        text: String,
    },
    /// Drop the view the subscriber holds and show this window of it instead; the patch's cursor
    /// is where the window stands.
    Reset {
        /// The header and the most recent entries.
        view_window: Box<ViewWindow>,
    },
}

/// The text an `AppendText` extends. JSON: `"agent_text"` or `{"user_block": 1}`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum AppendTarget {
    /// The `text` of the `AgentText` entry `message_id` names.
    AgentText,
    /// The `Text` block at this index of the `content` of the `UserMessage` entry
    /// `message_id` names.
    UserBlock(u32),
}

/// A window of a stream's view, as a `Reset` carries it: the header and about 200 recent
/// entries. It is neither stored nor the whole view; older entries page in with `PageEntries`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ViewWindow {
    /// The stream's header, kept even when it is older than `entries`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub header: Option<StreamHeader>,
    /// The most recent other entries, sorted by `order`, oldest first.
    pub entries: Vec<ViewEntry>,
    /// Whether entries older than the first of `entries` exist.
    pub has_older: bool,
}

/// A stream's header entry, as a `ViewWindow` carries it: only the two header kinds decode
/// here. JSON as the entry's: `{"header": {...}}` or `{"matter_header": {...}}`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum StreamHeader {
    /// A thread's header.
    #[serde(rename = "header")]
    Thread(Box<HeaderEntry>),
    /// A matter's header.
    #[serde(rename = "matter_header")]
    Matter(MatterHeaderEntry),
}

/// Patches of one stream, sent together. The stream and the epoch come once per batch.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PatchBatch {
    /// The stream.
    pub stream: StreamId,
    /// The epoch the cursors belong to.
    pub epoch: ViewEpoch,
    /// The patches, cursors consecutive.
    pub patches: Vec<ViewPatch>,
}

/// What a subscriber receives. Never logged (the log holds only `DomainEvent`s).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum HostEvent {
    /// View patches, for a view subscription.
    Patches(PatchBatch),
    /// Envelopes in `seq` order with no gap or duplicate, for an event subscription.
    Events(Vec<Envelope>),
    /// Once per event subscription, between the replayed envelopes and the live ones.
    CaughtUp {
        /// The stream.
        stream: StreamId,
        /// The stream's head when the replay ended. Every stream the host knows holds its
        /// creation event, so it is at least 1.
        last_seq: Seq,
    },
    /// An account's limits changed (not part of any stream).
    AccountLimitsChanged(AccountLimits),
    /// The whole limits view after a change. Never logged and in no stream: it reaches
    /// `subscribe_limits` subscribers only (R16).
    LimitsViewChanged(LimitsView),
    /// The display settings changed: the whole view after the change. App-wide, never part of
    /// a stream: it reaches app subscribers only.
    SettingsChanged(SettingsView),
    /// Where the Chrome for Testing download that `HostCommand::InstallBrowser` started stands.
    /// App-wide, never logged and in no stream: it reaches app subscribers only, as each state
    /// happens. Every app catch-up (a new, lagged or resubscribed subscriber) carries the latest
    /// one: the running download's last step, or the last download's end until the next starts.
    BrowserInstall {
        /// Where it stands.
        state: BrowserInstallState,
    },
    /// What the re-read of the firm's browser policy that `HostCommand::RecheckBrowserPolicy`
    /// asked for found: `Checking` as it starts, then its end. App-wide, never logged and in no
    /// stream: it reaches app subscribers only. Every app catch-up carries the latest one; once
    /// there is one, a session launch's read of the policy keeps it current.
    BrowserPolicy {
        /// What the read found.
        state: BrowserPolicyState,
    },
    /// Why the browser is not ready for the next conversation, as the host last found it, for
    /// the one place the app says so (Settings › Privacy's Browser row, run 2): a session
    /// launch's browser entry, the firm's policy re-read (`RecheckBrowserPolicy`), or on a Mac
    /// the check before the browser's download. Only the machine's reasons count:
    /// `BrowserNotInstalled`, `BrowserBlockedByPolicy`, `BrowserPolicyUnreadable`,
    /// `BrowserBlockedEdge`, `BrowserBlockedChrome`, `BrowserPerUserChromeOnly`; a launch that
    /// got the browser clears it (`None`), and a launch left out for another reason (the switch,
    /// a full machine) changes nothing. App-wide, never logged and in no stream: it reaches app
    /// subscribers only, as it changes, and every app catch-up carries the latest once there is
    /// one.
    BrowserAvailability {
        /// Why not; left out when nothing the host knows of keeps the browser off.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<ToolsUnavailableReason>,
    },
    /// Rows of the matter list changed, came or went; or, with `all`, the whole list. App-wide:
    /// it reaches app subscribers only.
    MattersChanged(MattersChanged),
    /// Rows of one matter's thread list changed or came; or, with `all`, the matter's whole
    /// list. App-wide: it reaches app subscribers only, each of which drops the rows of threads
    /// it has open.
    ThreadsChanged(ThreadsChanged),
    /// How far a folder scan has got (`HostCommand::ScanFolder`). App-wide, never part of a
    /// stream: it reaches app subscribers only.
    FolderScanned(FolderScanned),
    /// The updater's state changed: the whole view after the change (decision record 0037).
    /// App-wide, never part of a stream: it reaches app subscribers only.
    UpdateChanged(UpdateView),
    /// The connectors' state changed: the whole state after the change (R24). App-wide, never
    /// logged and in no stream: it reaches app subscribers only, and every app catch-up carries
    /// the latest one, as for `SettingsChanged`.
    ConnectorsChanged(ConnectorsState),
    /// The lawyer's MCP servers, or who decides them, changed: the whole view after the change
    /// (Settings › Tools). App-wide, never logged and in no stream: it reaches app subscribers
    /// only, and every app catch-up carries the latest one, as for `SettingsChanged`. It names
    /// variables and headers, never a value.
    McpToolsChanged(McpToolsView),
    /// A skill or tool came, went or changed (`HostQuery::ListAddons`): the app reads the list
    /// again. App-wide and never logged; a catch-up carries none. JSON: `{"addons_changed": {}}`.
    AddonsChanged {},
    /// A turn's web searches looked like Indian case law and the case-law connector is live but
    /// not added (R24): the app offers it under the answer. Once per matter, never after the
    /// lawyer dismissed it. App-wide and never logged: an offer, not part of the record, so a
    /// reopened thread does not show it again.
    CaseLawHint {
        /// The matter.
        matter: MatterId,
        /// The thread.
        thread: ThreadId,
        /// The turn whose searches fired it.
        turn: TurnId,
    },
    /// A matter's protection changed (decision record 0051): the sandbox came or went, or why it
    /// is off changed. App-wide, never logged and in no stream: it reaches app subscribers
    /// only, and a catch-up carries none, since `ListMatters` gives each matter's current one
    /// (`MatterSummary::protection`).
    ProtectionChanged {
        /// The matter.
        matter: MatterId,
        /// Its protection now.
        protection: Protection,
    },
    /// What a matter's papers hold changed since `HostQuery::ListPapers` last answered: the
    /// background scan found tracked changes in a `.docx` the listing showed without them, or
    /// the files changed. The app lists the papers again. App-wide, never logged and in no
    /// stream: it reaches app subscribers only, carries no list, and a catch-up carries none.
    PapersChanged {
        /// The matter.
        matter: MatterId,
    },
    /// This computer's protection view changed (decision record 0051): the sandbox's detection,
    /// the set-up work in progress, `retry_asks_admin`, or either protection setting. The whole
    /// view after the change, as `HostQuery::Protection` answers it. App-wide, never logged,
    /// in no stream and never folded: it reaches app subscribers only, and, as for
    /// `ProtectionChanged`, a catch-up carries none (`HostQuery::Protection` gives it).
    ProtectionViewChanged {
        /// The view now.
        view: ProtectionView,
    },
    /// The egress proxy refused a site the block list names (decision record 0053): the app
    /// tells the lawyer. App-wide, never logged and in no stream: it reaches app subscribers
    /// only, and a catch-up carries none. Once per site per turn: the same site refused again
    /// in that turn re-sends the event with the same `block_id` and a higher `count`.
    SiteBlocked {
        /// This site in this turn: a re-sent event keeps it, so the app updates one notice.
        block_id: BlockedSiteId,
        /// The matter whose agent asked for the site.
        matter: MatterId,
        /// The thread, when the request could be traced to one; left out when not.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thread: Option<ThreadId>,
        /// The turn that was running, if any; left out when none was.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        turn: Option<TurnId>,
        /// The host name or IP address the agent asked for, as it asked.
        host: String,
        /// Why the list names it.
        tag: SiteTag,
        /// When the list in use was made.
        list_generated: Timestamp,
        /// `network.allow_unsafe_site_override`: the lawyer may allow the site anyway.
        override_allowed: bool,
        /// How many times the site was refused in this turn, at least 1.
        count: u32,
    },
}

/// Where a view subscriber stands: an epoch and the last cursor it applied.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ViewPosition {
    /// The epoch of the cursor.
    pub epoch: ViewEpoch,
    /// The last cursor applied.
    pub cursor: Cursor,
}

/// The parameters of `subscribe`: the tail after `after`, or a `Reset` when `after` is `None`,
/// names another epoch, or fell out of the host's patch window.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Subscribe {
    /// The stream.
    pub stream: StreamId,
    /// Where the subscriber stands; `None` for a first subscription.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub after: Option<ViewPosition>,
}

/// The parameters of `subscribe_events`: envelopes after `after_seq` (from the first when
/// `None`), then `CaughtUp`, then live envelopes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct SubscribeEvents {
    /// The stream.
    pub stream: StreamId,
    /// The last `seq` the subscriber has.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub after_seq: Option<Seq>,
}

/// The parameters of `ack`: the cursor a view subscriber has applied. The host records it;
/// backpressure is the desktop bridge's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Ack {
    /// The stream.
    pub stream: StreamId,
    /// The epoch of the cursor.
    pub epoch: ViewEpoch,
    /// The last cursor applied.
    pub cursor: Cursor,
}
