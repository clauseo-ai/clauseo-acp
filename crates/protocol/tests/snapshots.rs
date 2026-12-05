//! Golden snapshots: the JSON form of every wire type, one canonical example per variant.
//!
//! The `golden!` macro writes one test per variant, named after it in `snake_case` (its snapshot
//! has the same name), and the match that names each variant's test. That match has no wildcard
//! arm, so a new variant fails to compile until it has a row, and that row carries its example.
//! Each example also decodes back to itself, in JSON and `MessagePack`.

#![forbid(clippy::disallowed_methods, clippy::disallowed_types)]
#![deny(clippy::wildcard_enum_match_arm)]

#[cfg(test)]
#[path = "support/fixtures.rs"]
pub mod fixtures;

#[cfg(test)]
#[path = "support/examples.rs"]
pub mod examples;

#[cfg(test)]
#[path = "support/entries.rs"]
pub mod entries;

#[cfg(test)]
#[path = "support/limits.rs"]
pub mod limits;

#[cfg(test)]
#[path = "snapshots/privacy.rs"]
mod privacy;

use clauseo_protocol::{
    // The display settings.,
    AgentKind,
    AgentPrefs,
    AgentRetry,
    AllowScope,
    AppendTarget,
    BrowserInstallFailure,
    BrowserInstallState,
    BrowserPolicyState,
    ClientName,
    ConfigPicks,
    ConfigValue,
    ContentBlock,
    Count,
    Cursor,
    Date,
    DecideRevisions,
    DeliveryRequest,
    DomainEvent,
    ElicitationResponse,
    EntryId,
    Envelope,
    ErrorCode,
    FieldChange,
    FileChoice,
    FileDecision,
    FolderPlace,
    FolderScanned,
    FolderState,
    FolderSupportKind,
    HeaderEntry,
    HostCommand,
    HostError,
    HostEvent,
    InstallWhen,
    LastStop,
    Lite,
    MatterKind,
    MatterSource,
    MatterStatus,
    MatterSummary,
    MattersChanged,
    NotProtectedCause,
    PackId,
    PackList,
    PatchBatch,
    PromptBlock,
    Protection,
    ProtectionTier,
    ProtectionView,
    ProtectionWork,
    RefreshWhy,
    RestoreRequest,
    RevisionDecision,
    SiteTag,
    StopReason,
    StreamHeader,
    StreamId,
    SyncService,
    TextOrBlob,
    Theme,
    ThreadStatus,
    ThreadSummary,
    ThreadsChanged,
    Timestamp,
    ToolCallContent,
    ToolLocation,
    ToolsPatch,
    ToolsUnavailableReason,
    UiPatch,
    UpdateMode,
    ViewEntry,
    ViewEpoch,
    ViewPatch,
    ViewPatchBody,
    ViewWindow,
};
use entries::{agent_text_entry, every_entry, header_entry};
use examples::{acp_unsupported_block, every_event};
use fixtures::{
    agent, blocked_site_id, checkpoint_id, choice, count, elicitation_id, event_id, file_ref_id,
    folder_ref_id, matter_id, message_id, path, permission_request_id, raw, round_trips, seq,
    short, thread_id, title, turn_id, unknown_event, unknown_of, v7,
};
use fixtures::{blob as sample_blob, envelope as sample_envelope};
use limits::{account_limits, limits_view};

/// The skill packs `ids`, in order.
#[cfg(test)]
fn pack_list(ids: &[&str]) -> PackList {
    PackList::new(ids.iter().map(|id| PackId::new(id).unwrap()).collect()).unwrap()
}

/// Picks of each `(option, value)` pair.
#[cfg(test)]
fn picks(pairs: &[(&str, &str)]) -> ConfigPicks {
    let pick = |(option, value): &(&str, &str)| (choice(option), choice(value));
    ConfigPicks::new(pairs.iter().map(pick).collect()).unwrap()
}

/// A matter's prefs: Claude's model and effort.
#[cfg(test)]
fn agent_prefs() -> AgentPrefs {
    let claude = picks(&[("model", "opus"), ("effort", "high")]);
    AgentPrefs(std::collections::BTreeMap::from([(
        AgentKind::Claude,
        claude,
    )]))
}

/// The example of the known kind `kind`, from `examples::every_event`.
#[cfg(test)]
fn event(kind: &str) -> DomainEvent {
    every_event()
        .into_iter()
        .find(|event| event.kind() == kind)
        .unwrap_or_else(|| panic!("no example of the kind {kind}"))
}

/// `insta::assert_json_snapshot!` into this target's `snapshots/`, whichever file asserts it, so
/// a child module's snapshots sit beside the rest.
macro_rules! snapshot {
    ($name:expr, $value:expr) => {
        insta::with_settings!(
            { snapshot_path => concat!(env!("CARGO_MANIFEST_DIR"), "/tests/snapshots") },
            { insta::assert_json_snapshot!($name, $value) }
        )
    };
}

/// Writes one golden test per row, named after the variant's `snake_case` name, and the function
/// `$names` that names each variant's test. The match in `$names` lists every variant with no
/// wildcard arm, so a variant without a row does not compile.
macro_rules! golden {
    ($ty:ident :: $names:ident { $( $variant:ident => $test:ident : $example:expr ; )+ }) => {
        /// The name of the golden test of each variant.
        fn $names(value: &$ty) -> &'static str {
            match value {
                $( $ty::$variant { .. } => stringify!($test), )+
            }
        }

        $(
            #[test]
            fn $test() {
                snapshot!(stringify!($test), $example);
                round_trips(&$example);
            }
        )+

        /// Each row's example is a value of the variant the row names.
        #[test]
        fn each_example_is_its_variant() {
            $( assert_eq!($names(&$example), stringify!($test)); )+
        }
    };
}

/// A view epoch from `v7(n)`.
#[cfg(test)]
fn view_epoch(n: u64) -> ViewEpoch {
    ViewEpoch::new(v7(n)).unwrap()
}

/// A window with a header and one entry, as a `Reset` carries it.
#[cfg(test)]
fn view_window() -> ViewWindow {
    ViewWindow {
        header: Some(StreamHeader::Thread(Box::new(header_entry()))),
        entries: vec![ViewEntry::AgentText(agent_text_entry())],
        has_older: true,
    }
}

/// A `FilesChanged`-free patch batch with one `AppendText` patch.
#[cfg(test)]
fn patch_batch() -> PatchBatch {
    PatchBatch {
        stream: StreamId::Thread(thread_id(2)),
        epoch: view_epoch(50),
        patches: vec![ViewPatch {
            cursor: Cursor::new(1).unwrap(),
            body: ViewPatchBody::AppendText {
                message_id: message_id(9),
                target: AppendTarget::AgentText,
                from_len: 9,
                text: " ends".to_owned(),
            },
        }],
    }
}

mod domain_event {
    use super::*;

    golden! { DomainEvent::name_of {
        ThreadCreated => thread_created: event("thread_created");
        ThreadRenamed => thread_renamed: event("thread_renamed");
        ThreadArchived => thread_archived: event("thread_archived");
        ThreadSnoozed => thread_snoozed: event("thread_snoozed");
        ThreadDone => thread_done: event("thread_done");
        AgentSessionAttached => agent_session_attached: event("agent_session_attached");
        AgentNamed => agent_named: event("agent_named");
        AgentRetrying => agent_retrying: event("agent_retrying");
        AgentRetryEnded => agent_retry_ended: event("agent_retry_ended");
        AgentSessionDetached => agent_session_detached: event("agent_session_detached");
        AgentSwitched => agent_switched: event("agent_switched");
        ContextHandoff => context_handoff: event("context_handoff");
        HandoffSettled => handoff_settled: event("handoff_settled");
        UserMessage => user_message: event("user_message");
        TurnQueued => turn_queued: event("turn_queued");
        QueuedPromptEdited => queued_prompt_edited: event("queued_prompt_edited");
        SteerResolved => steer_resolved: event("steer_resolved");
        TurnStarted => turn_started: event("turn_started");
        TextAppended => text_appended: event("text_appended");
        ContentAppended => content_appended: event("content_appended");
        ToolCallStarted => tool_call_started: event("tool_call_started");
        ToolCallUpdated => tool_call_updated: event("tool_call_updated");
        HelperStarted => helper_started: event("helper_started");
        HelperText => helper_text: event("helper_text");
        HelperEnded => helper_ended: event("helper_ended");
        WebSearchRecorded => web_search_recorded: event("web_search_recorded");
        PageVisited => page_visited: event("page_visited");
        InteractiveViewShown => interactive_view_shown: event("interactive_view_shown");
        PermissionRequested => permission_requested: event("permission_requested");
        PermissionResolved => permission_resolved: event("permission_resolved");
        PermissionExpired => permission_expired: event("permission_expired");
        ElicitationRequested => elicitation_requested: event("elicitation_requested");
        ElicitationResolved => elicitation_resolved: event("elicitation_resolved");
        ElicitationExpired => elicitation_expired: event("elicitation_expired");
        PlanReplaced => plan_replaced: event("plan_replaced");
        ModeChanged => mode_changed: event("mode_changed");
        ConfigOptionsReplaced => config_options_replaced: event("config_options_replaced");
        CommandsAvailable => commands_available: event("commands_available");
        UsageUpdated => usage_updated: event("usage_updated");
        Notice => notice: event("notice");
        CompactionChanged => compaction_changed: event("compaction_changed");
        FilesChanged => files_changed: event("files_changed");
        TurnFailed => turn_failed: event("turn_failed");
        TurnStoppedAtLimit => turn_stopped_at_limit: event("turn_stopped_at_limit");
        TurnEnded => turn_ended: event("turn_ended");
        StepUndone => step_undone: event("step_undone");
        MatterCreated => matter_created: event("matter_created");
        CheckpointRecorded => checkpoint_recorded: event("checkpoint_recorded");
        OutsideEdits => outside_edits: event("outside_edits");
        VersionRestored => version_restored: event("version_restored");
        MatterRelocated => matter_relocated: event("matter_relocated");
        Unknown => unknown: unknown_event("later_kind", raw(r#"{"z":1,"a":[true]}"#));
    } }

    /// The examples of known kinds are exactly `DomainEvent::KINDS`, in order.
    #[test]
    fn kinds_equal_known_kinds() {
        let events = every_event();
        let kinds: Vec<&str> = events.iter().map(DomainEvent::kind).collect();
        assert_eq!(
            kinds,
            DomainEvent::KINDS,
            "the examples' kinds (left) and DomainEvent::KINDS (right): add an example of each new \
             kind to every_event in tests/support/examples.rs, in KINDS order (see the checklist \
             at the end of Freeze rules in docs/decisions/0002-event-schema.md)"
        );
    }
}

#[path = "snapshots/host_command.rs"]
mod host_command;

#[path = "snapshots/update.rs"]
mod update;

#[path = "snapshots/blackline.rs"]
mod blackline;

#[cfg(test)]
#[path = "snapshots/connectors.rs"]
mod connectors;

#[cfg(test)]
#[path = "snapshots/mcp.rs"]
mod mcp;

#[cfg(test)]
#[path = "snapshots/addons.rs"]
mod addons;

#[cfg(test)]
#[path = "snapshots/skill_add.rs"]
mod skill_add;

#[cfg(test)]
#[path = "snapshots/bring_over.rs"]
mod bring_over;

mod view_patch {
    use super::*;

    golden! { ViewPatchBody::name_of {
        Upsert => upsert: ViewPatchBody::Upsert {
            entry: Box::new(ViewEntry::AgentText(agent_text_entry())),
        };
        Remove => remove: ViewPatchBody::Remove { entry_id: EntryId::Notice(event_id(40)) };
        AppendText => append_text: ViewPatchBody::AppendText {
            message_id: message_id(9),
            target: AppendTarget::AgentText,
            from_len: 9,
            text: " ends".to_owned(),
        };
        Reset => reset: ViewPatchBody::Reset { view_window: Box::new(view_window()) };
    } }

    /// `AppendText` into the second block of a user message.
    #[test]
    fn append_text_to_block() {
        let patch = ViewPatchBody::AppendText {
            message_id: message_id(5),
            target: AppendTarget::UserBlock(1),
            from_len: 4096,
            text: "the rest of the clause".to_owned(),
        };
        insta::assert_json_snapshot!("append_text_to_block", patch);
        round_trips(&patch);
    }
}

mod view_entry {
    use super::*;

    /// The example of the entry whose serde key is `key`, from `entries::every_entry`.
    #[cfg(test)]
    fn entry(key: &str) -> ViewEntry {
        every_entry()
            .into_iter()
            .find(|entry| serde_key(entry) == key)
            .unwrap_or_else(|| panic!("no example of the entry {key}"))
    }

    /// The key of the entry's one-key JSON object.
    #[cfg(test)]
    fn serde_key(entry: &ViewEntry) -> String {
        let json = serde_json::to_value(entry).unwrap();
        let object = json.as_object().unwrap();
        assert_eq!(object.len(), 1, "{json}");
        object.keys().next().unwrap().clone()
    }

    golden! { ViewEntry::name_of {
        Header => header: entry("header");
        UserMessage => user_message: entry("user_message");
        AgentText => agent_text: entry("agent_text");
        AgentContent => agent_content: entry("agent_content");
        ToolCall => tool_call: entry("tool_call");
        Helper => helper: entry("helper");
        HelperText => helper_text: entry("helper_text");
        Permission => permission: entry("permission");
        Elicitation => elicitation: entry("elicitation");
        Step => step: entry("step");
        LimitStop => limit_stop: entry("limit_stop");
        Notice => notice: entry("notice");
        Marker => marker: entry("marker");
        MatterHeader => matter_header: entry("matter_header");
        Version => version: entry("version");
        Handoff => handoff: entry("handoff");
        InteractiveView => interactive_view: entry("interactive_view");
    } }

    /// A header whose agent has named itself, as `AgentNamed` sets it. Its own snapshot, so the
    /// `header` golden above stays as it was.
    #[test]
    fn header_with_agent_name() {
        let header = HeaderEntry {
            agent_name: Some(short("Gemini CLI")),
            ..entries::header_entry()
        };
        let entry = ViewEntry::Header(Box::new(header));
        insta::assert_json_snapshot!("header_with_agent_name", entry);
        round_trips(&entry);
    }

    /// A header whose agent waits to retry its service, as `AgentRetrying` sets it. Its own
    /// snapshot.
    #[test]
    fn header_retrying() {
        let header = HeaderEntry {
            status: ThreadStatus::Running,
            retrying: Some(AgentRetry {
                since: Timestamp::new(1_760_000_000_000).unwrap(),
                title: Some("Reconnecting... 1/5".to_owned()),
                details: Some("Selected model is at capacity.".to_owned()),
            }),
            ..entries::header_entry()
        };
        let entry = ViewEntry::Header(Box::new(header));
        insta::assert_json_snapshot!("header_retrying", entry);
        round_trips(&entry);
    }

    /// A header whose thread is resuming after an idle stop: the field set, as the reducer sets
    /// it from the `UserMessage` that moved the status to `Starting`. Its own snapshot.
    #[test]
    fn header_resuming() {
        let header = HeaderEntry {
            status: ThreadStatus::Starting,
            resuming_since: Some(Timestamp::new(1_760_000_000_000).unwrap()),
            ..entries::header_entry()
        };
        let entry = ViewEntry::Header(Box::new(header));
        insta::assert_json_snapshot!("header_resuming", entry);
        round_trips(&entry);
    }
}

mod host_event {
    use super::*;

    golden! { HostEvent::name_of {
        Patches => patches: HostEvent::Patches(patch_batch());
        Events => events: HostEvent::Events(vec![sample_envelope(event("turn_started"))]);
        CaughtUp => caught_up: HostEvent::CaughtUp {
            stream: StreamId::Thread(thread_id(2)),
            last_seq: seq(7),
        };
        AccountLimitsChanged => account_limits_changed: HostEvent::AccountLimitsChanged(
            account_limits(),
        );
        LimitsViewChanged => limits_view_changed: HostEvent::LimitsViewChanged(limits_view());
        SettingsChanged => settings_changed: HostEvent::SettingsChanged(privacy::settings_view());
        MattersChanged => matters_changed: HostEvent::MattersChanged(MattersChanged {
            matters: vec![MatterSummary {
                matter: matter_id(1),
                name: "Smith v Jones".to_owned(),
                kind: MatterKind::Folder,
                last_activity: Some(Timestamp::new(1_760_000_009_000).unwrap()),
                client: Some(ClientName::new("Rathi Steels").unwrap()),
                next_date: None,
                skill_packs: Some(pack_list(&["nda-kit"])),
                agent_prefs: Some(agent_prefs()),
                pinned: true,
                last_opened: None,
                status: MatterStatus::Stopped { at: Timestamp::new(1_760_000_008_000).unwrap() },
                folder_display: "Documents/Clauseo/Smith v Jones".to_owned(),
                folder_state: FolderState::Missing,
                folder_support: Some(FolderSupportKind::CantChangePermissions),
                protection: Some(Protection::NotProtected {
                    cause: NotProtectedCause::SwitchedOff {
                        at: Timestamp::new(1_760_000_007_000).unwrap(),
                    },
                }),
            }],
            removed: vec![matter_id(3)],
            all: false,
        });
        ThreadsChanged => threads_changed: HostEvent::ThreadsChanged(ThreadsChanged {
            matter: matter_id(1),
            threads: vec![ThreadSummary {
                model: None,
                effort: None,
                code_mode: false,
                thread: thread_id(2),
                matter: matter_id(1),
                title: Some("Draft the reply".into()),
                agent: agent("claude-acp"),
                status: ThreadStatus::Idle,
                queue_held: false,
                queue_held_reason: None,
                seen: false,
                snoozed_until: Some(Timestamp::new(1_760_086_400_000).unwrap()),
                done: false,
                last_stop: Some(LastStop { reason: StopReason::Cancelled, at: Timestamp::new(1_760_000_008_000).unwrap() }),
                last_activity: Some(Timestamp::new(1_760_000_009_000).unwrap()),
            }],
            removed: Vec::new(),
            all: true,
        });
        FolderScanned => folder_scanned: HostEvent::FolderScanned(FolderScanned {
            folder: folder_ref_id(2),
            files: 12,
            bytes: Count::new(40_960).unwrap(),
            now_reading: Some(path("Leases/a.docx")),
            place: FolderPlace::Synced { service: SyncService::OneDrive },
            cloud_only: 3,
            done: false,
            cancelled: false,
        });
        BrowserInstall => browser_install: HostEvent::BrowserInstall {
            state: BrowserInstallState::Failed {
                code: BrowserInstallFailure::SizeMismatch,
                message: "the zip is 10 bytes, its Content-Length 12".to_owned(),
            },
        };
        BrowserPolicy => browser_policy: HostEvent::BrowserPolicy {
            state: BrowserPolicyState::Unreadable,
        };
        BrowserAvailability => browser_availability: HostEvent::BrowserAvailability {
            reason: Some(ToolsUnavailableReason::BrowserBlockedEdge),
        };
        UpdateChanged => update_changed: HostEvent::UpdateChanged(super::update::update_view());
        ConnectorsChanged => connectors_changed: HostEvent::ConnectorsChanged(
            super::connectors::connectors_state(),
        );
        McpToolsChanged => mcp_tools_changed: HostEvent::McpToolsChanged(super::mcp::tools_view());
        AddonsChanged => addons_changed: HostEvent::AddonsChanged {};
        CaseLawHint => case_law_hint: HostEvent::CaseLawHint {
            matter: matter_id(1),
            thread: thread_id(2),
            turn: turn_id(3),
        };
        ProtectionChanged => protection_changed: HostEvent::ProtectionChanged {
            matter: matter_id(1),
            protection: Protection::Protected { tier: ProtectionTier::B },
        };
        PapersChanged => papers_changed: HostEvent::PapersChanged { matter: matter_id(1) };
        ProtectionViewChanged => protection_view_changed: HostEvent::ProtectionViewChanged {
            view: ProtectionView {
                in_progress: Some(ProtectionWork::SetUp),
                retry_asks_admin: true,
                ..ProtectionView::new(
                    Protection::NotProtected { cause: NotProtectedCause::NeedsSetUp },
                    true,
                    false,
                )
            },
        };
        SiteBlocked => site_blocked: HostEvent::SiteBlocked {
            block_id: blocked_site_id(4),
            matter: matter_id(1),
            thread: Some(thread_id(2)),
            turn: Some(turn_id(3)),
            host: "login.bank-secure.test".to_owned(),
            tag: SiteTag::Phishing,
            list_generated: Timestamp::new(1_794_031_200_000).unwrap(),
            override_allowed: true,
            count: 2,
        };
    } }
}

mod text_or_blob {
    use super::*;

    golden! { TextOrBlob::name_of {
        Inline => inline: TextOrBlob::Inline("The lease \"ends\"\n".to_owned());
        Blob => blob: TextOrBlob::Blob(sample_blob(7, 5000));
    } }
}

mod tool_call_content {
    use super::*;

    golden! { ToolCallContent::name_of {
        Text => text: ToolCallContent::Text { text: TextOrBlob::Inline("done".to_owned()) };
        Content => content: ToolCallContent::Content {
            content: ContentBlock::Text { text: "Clause 4 applies.".to_owned() },
        };
        Diff => diff: ToolCallContent::Diff {
            path: ToolLocation::Inside { path: path("a.md"), line: None },
            old: Some(TextOrBlob::Inline("old\n".to_owned())),
            new: TextOrBlob::Blob(sample_blob(8, 9000)),
        };
        Unknown => unknown: unknown_of::<ToolCallContent>("terminal");
    } }
}

mod content_block {
    use super::*;

    golden! { ContentBlock::name_of {
        Text => text: ContentBlock::Text { text: "Summarise".to_owned() };
        Image => image: ContentBlock::Image {
            data: TextOrBlob::Inline("iVBORw0KGgo=".to_owned()),
            mime_type: short("image/png"),
            uri: None,
        };
        Audio => audio: ContentBlock::Audio {
            data: TextOrBlob::Blob(sample_blob(9, 4_000_000)),
            mime_type: short("audio/mpeg"),
        };
        ResourceLink => resource_link: ContentBlock::ResourceLink {
            uri: "file:///matter/a.pdf".to_owned(),
            name: "a.pdf".to_owned(),
            mime_type: Some(short("application/pdf")),
            title: None,
            description: Some("The lease".to_owned()),
            size: Some(count(2048)),
        };
        Resource => resource: ContentBlock::Resource {
            uri: "file:///matter/b.md".to_owned(),
            mime_type: Some(short("text/markdown")),
            text: Some(TextOrBlob::Inline("# Notes".to_owned())),
            blob: None,
        };
        Unsupported => unsupported: acp_unsupported_block();
    } }
}

mod host_error {
    use super::*;

    #[test]
    fn host_error() {
        let error = HostError::new(ErrorCode::ThreadQueueFull, "10 turns are already queued");
        insta::assert_json_snapshot!("host_error", error);
    }
}

#[test]
fn envelope() {
    let value: Envelope = sample_envelope(event("turn_started"));
    insta::assert_json_snapshot!("envelope", value);
}
