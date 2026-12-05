//! One example of every event kind and of the larger payloads, built from the fixtures' ids.
//!
//! A test file that uses it includes it next to `fixtures`, which it builds on:
//!
//! ```text
//! #[cfg(test)]
//! #[path = "support/examples.rs"]
//! pub mod examples;
//! ```

use clauseo_protocol::{
    AgentCapabilities, AgentId, AgentNamed, AgentRetryEnded, AgentRetrying, AgentSessionAttached,
    AgentSessionDetached, AgentSwitched, ChangeKind, CheckpointKind, CheckpointRecorded,
    CompactionChanged, CompactionStatus, ContentAppended, ContentBlock, ContentId, ContextHandoff,
    Cost, Delivery, DetachReason, DomainEvent, DoneBy, Endpoint, ErrorCode, FileChange,
    FilesChanged, HandoffSettled, HandoffStatus, HelperOutcome, ImportSummary,
    InteractiveViewShown, LimitStopReason, MatterCreated, MatterKind, MatterPath, MatterRelocated,
    MessageId, NamedChoice, Notice, NoticeLevel, OutsideEdits, PageVia, PageVisited,
    PromptCapabilities, QueuedPromptEdited, RawFrom, RenameSource, RestoreScope,
    SessionCapabilities, SkippedFile, SkippedFileReason, SnoozeBy, SteerOutcome, SteerResolved,
    SteeringCapability, StepUndone, StopReason, TextAppended, TextKind, TextOrBlob, ThreadArchived,
    ThreadCreated, ThreadDone, ThreadRenamed, ThreadSnoozed, Timestamp, ToolCallContent,
    ToolCallPatch, ToolCallStarted, ToolCallStatus, ToolCallUpdated, ToolKind, ToolLocation,
    TurnEnded, TurnFailed, TurnQueued, TurnStarted, TurnStoppedAtLimit, TurnUsage, UsageUpdated,
    UserMessage, VersionRestored, ViewChecked, WebResult, WebSearchRecorded, WordDid, WordEdit,
};

use crate::fixtures::{
    agent, blob, checkpoint_id, count, finite, handoff_id, interactive_view_id, matter_id,
    message_id, path, short, thread_id, tool_call_id, turn_id,
};

#[path = "examples/helpers.rs"]
pub mod helpers;
#[path = "examples/later.rs"]
mod later;
#[path = "examples/session.rs"]
mod session;
#[path = "examples/setup.rs"]
mod setup;

/// A tool call with every field filled.
pub fn tool_call_started() -> ToolCallStarted {
    ToolCallStarted {
        turn: turn_id(3),
        tool_call: tool_call_id(4),
        acp_id: short("toolu_01"),
        title: short("Read the lease"),
        kind: ToolKind::Read,
        tool_name: Some(short("Read")),
        status: ToolCallStatus::InProgress,
        locations: vec![
            ToolLocation::Inside {
                path: path("leases/lease.docx"),
                line: Some(3),
            },
            ToolLocation::Outside {
                display: "/etc/hosts".to_owned(),
            },
        ],
        raw_input: Some(TextOrBlob::Inline(r#"{"path":"lease.docx"}"#.to_owned())),
        raw_output: None,
        helper: None,
        content: vec![
            ToolCallContent::Text {
                text: TextOrBlob::Inline("done".to_owned()),
            },
            ToolCallContent::Diff {
                path: ToolLocation::Inside {
                    path: path("a.md"),
                    line: None,
                },
                old: None,
                new: TextOrBlob::Inline("new".to_owned()),
            },
        ],
    }
}

/// One file change of each shape.
pub fn file_changes() -> Vec<FileChange> {
    let id = |text: &str| Some(ContentId::new(text).unwrap());
    vec![
        FileChange::new(
            path("a.docx"),
            ChangeKind::Modified,
            id("ab12"),
            id("cd34"),
            count(2048),
        )
        .unwrap()
        .with_lawyer_edits(),
        FileChange::new(
            path("b/new.docx"),
            ChangeKind::Renamed {
                from: path("b/old.docx"),
            },
            id("ab12"),
            id("ab12"),
            count(10),
        )
        .unwrap(),
    ]
}

/// Events that hold a value added after v1 that no example in [`every_event`] holds, so the
/// corpus writer finds a holder for it: error codes no example turn fails with, the page vias
/// no example opens a page with, the stop reasons no example turn ends with, the steer
/// outcomes no example steer resolves with, the matter holds no example queued turn waits
/// for, the unsent causes no example unstarted turn ends with, and a view shown unchecked.
pub fn later_variants() -> Vec<DomainEvent> {
    vec![
        ThreadRenamed {
            title: short("Read the lease"),
            by: RenameSource::Placeholder,
        }
        .into(),
        ThreadSnoozed {
            until: None,
            by: SnoozeBy::Expired,
        }
        .into(),
        ThreadDone {
            done: false,
            by: DoneBy::Lawyer,
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::SettingsLocked,
            detail: Some("ui.theme is set by policy".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterCodexFolder,
            detail: Some("the matter folder holds a .codex folder".to_owned()),
        }
        .into(),
        PageVisited::new(
            turn_id(3),
            tool_call_id(4),
            "https://example.com/brief",
            None,
            PageVia::WebFetch,
        )
        .into(),
        PageVisited::new(
            turn_id(3),
            tool_call_id(4),
            "https://example.com/codex",
            Some("Codex page".to_owned()),
            PageVia::CodexOpenPage,
        )
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderIsDrive,
            detail: Some("/ is a drive root".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderIsHome,
            detail: Some("the home folder".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderIsSystem,
            detail: Some("/usr is a system folder".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderUnreadable,
            detail: Some("permission denied".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderIsMatter,
            detail: Some("already a matter".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderInMattersRoot,
            detail: Some("inside the data folder".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderNetwork,
            detail: Some("on a network drive".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::MatterFolderNoPermissions,
            detail: Some("no file permissions".to_owned()),
        }
        .into(),
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::AgentGuardMissing,
            detail: Some("the guard hook has no program".to_owned()),
        }
        .into(),
        interactive_view_shown(2, ViewChecked::NotChecked).into(),
        // Never a turn's failure in practice (the updater's code); here for the corpus.
        TurnFailed {
            turn: turn_id(3),
            code: ErrorCode::UpdateFailed,
            detail: Some("the signature did not verify".to_owned()),
        }
        .into(),
    ]
    .into_iter()
    .chain(word_checkpoints())
    .chain(later::failures_then_case_law())
    .chain(setup::turns())
    .chain(later::notices())
    .chain(later::stops())
    .chain(later::steers())
    .chain(later::holds())
    .chain(helpers::other_ends())
    .chain(later::unsent())
    .chain(later::switches().into_iter().chain(later::bring_in()))
    .collect()
}

/// The checkpoints a decision of a Word file's tracked changes and a comment written take: one
/// of each kind as an older Clauseo recorded it, naming no file, then one for each thing done.
fn word_checkpoints() -> Vec<DomainEvent> {
    let bare = [CheckpointKind::Revisions, CheckpointKind::Comments]
        .into_iter()
        .zip(18..)
        .map(|(kind, n)| CheckpointRecorded::new(checkpoint_id(n), kind, None, None).unwrap());
    let named = [
        (CheckpointKind::Revisions, WordDid::Accepted),
        (CheckpointKind::Revisions, WordDid::Rejected),
        (CheckpointKind::Comments, WordDid::Replied),
        (CheckpointKind::Comments, WordDid::Resolved),
        (CheckpointKind::Comments, WordDid::Reopened),
    ]
    .into_iter()
    .zip(40..)
    .map(|((kind, did), n)| {
        CheckpointRecorded::new(checkpoint_id(n), kind, None, None)
            .and_then(|recorded| {
                recorded.with_word(WordEdit {
                    path: MatterPath::new("Reply to the bank.docx").unwrap(),
                    did,
                })
            })
            .unwrap()
    });
    bare.chain(named).map(Into::into).collect()
}

/// One example of every known event kind, in `DomainEvent::KINDS` order.
pub fn every_event() -> Vec<DomainEvent> {
    [
        thread_events(),
        streaming_events(),
        session::session_events(),
        turn_end_events(),
        matter_events(),
    ]
    .concat()
}

/// Thread lifecycle and queue events.
fn thread_events() -> Vec<DomainEvent> {
    let turn = turn_id(3);
    let message = message_id(5);
    let capabilities = AgentCapabilities {
        load_session: true,
        prompt: PromptCapabilities {
            image: true,
            audio: false,
            embedded_context: true,
        },
        session: SessionCapabilities {
            list: true,
            resume: true,
            close: false,
        },
        steering: Some(SteeringCapability {
            native: true,
            idle_fallback_to_host: false,
        }),
    };
    let mut events: Vec<DomainEvent> = vec![
        ThreadCreated {
            matter: matter_id(1),
            agent: AgentId::new("claude-acp").unwrap(),
            title: Some(short("Draft SPA")),
        }
        .into(),
        ThreadRenamed {
            title: short("Draft SPA v2"),
            by: RenameSource::Agent,
        }
        .into(),
        ThreadArchived {}.into(),
        ThreadSnoozed {
            until: Some(Timestamp::new(1_760_086_400_000).unwrap()),
            by: SnoozeBy::Lawyer,
        }
        .into(),
        ThreadDone {
            done: true,
            by: DoneBy::MorningSweep,
        }
        .into(),
        AgentSessionAttached {
            session: "sess-1".parse().unwrap(),
            agent_version: Some("0.9.0".to_owned()),
            capabilities,
        }
        .into(),
        AgentNamed {
            agent_name: short("Gemini CLI"),
        }
        .into(),
        AgentSessionDetached {
            reason: DetachReason::Exited {
                code: None,
                stderr_tail: "killed".to_owned(),
            },
        }
        .into(),
        AgentRetrying {
            turn: turn_id(3),
            title: Some("Retrying Claude, attempt 2 of 10.".to_owned()),
            details: Some("HTTP 529 (overloaded). Next attempt in 8s.".to_owned()),
        }
        .into(),
        AgentRetryEnded { turn: turn_id(3) }.into(),
    ];
    events.extend(switch_events(message));
    events.extend([
        UserMessage {
            turn,
            message,
            acp_message_id: None,
            content: vec![ContentBlock::Text {
                text: "Summarise".to_owned(),
            }],
            delivery: Delivery::Steer,
            config: std::collections::BTreeMap::new(),
            copy_of: None,
            agent: None,
        }
        .into(),
        TurnQueued::new(thread_id(2), turn, thread_id(2), Some(turn_id(6)))
            .unwrap()
            .into(),
        QueuedPromptEdited {
            turn,
            message,
            content: vec![],
        }
        .into(),
        SteerResolved {
            message,
            outcome: SteerOutcome::Injected { turn },
            aside: vec![tool_call_id(4)],
        }
        .into(),
    ]);
    events
}

/// The agent switch's events, in `DomainEvent::KINDS` order, for the lawyer's `message`.
fn switch_events(message: MessageId) -> Vec<DomainEvent> {
    vec![
        AgentSwitched {
            from: agent("claude-acp"),
            to: agent("codex-acp"),
        }
        .into(),
        ContextHandoff {
            handoff: handoff_id(19),
            message,
            from: Endpoint {
                agent: agent("claude-acp"),
                model: Some(NamedChoice {
                    id: "opus".into(),
                    name: "Opus".into(),
                }),
                effort: Some(NamedChoice {
                    id: "high".into(),
                    name: "High".into(),
                }),
            },
            to: Endpoint {
                agent: agent("codex-acp"),
                model: None,
                effort: None,
            },
            answers_covered: count(4),
            items_included: count(9),
            items_left_out: count(2),
            resumed: false,
        }
        .into(),
        HandoffSettled {
            handoff: handoff_id(19),
            status: HandoffStatus::Delivered,
        }
        .into(),
    ]
}

/// Turn start, streamed text and tool calls.
fn streaming_events() -> Vec<DomainEvent> {
    let turn = turn_id(3);
    let image = ContentBlock::Image {
        data: TextOrBlob::Inline("iVBORw0KGgo=".to_owned()),
        mime_type: short("image/png"),
        uri: None,
    };
    vec![
        TurnStarted {
            model: None,
            effort: None,
            turn,
            checkpoint_before: checkpoint_id(8),
        }
        .into(),
        TextAppended {
            turn,
            message: message_id(9),
            acp_message_id: Some(short("msg_01")),
            kind: TextKind::Answer,
            text: "The lease \"ends\"\n".to_owned(),
        }
        .into(),
        Box::new(ContentAppended {
            turn,
            message: message_id(9),
            acp_message_id: None,
            kind: TextKind::Thought,
            block: image,
        })
        .into(),
        Box::new(tool_call_started()).into(),
        Box::new(ToolCallUpdated {
            tool_call: tool_call_id(4),
            patch: ToolCallPatch {
                status: Some(ToolCallStatus::Completed),
                content: Some(vec![]),
                ..ToolCallPatch::default()
            },
        })
        .into(),
        Box::new(helpers::helper_started()).into(),
        helpers::helper_text().into(),
        helpers::helper_ended(HelperOutcome::Done).into(),
        Box::new(WebSearchRecorded::new(
            turn,
            tool_call_id(4),
            AgentId::new("claude-acp").unwrap(),
            "limitation period contract claim",
            vec![WebResult::new(
                "Limitations Act, 2002",
                "https://www.ontario.ca/laws/statute/02l24",
            )],
        ))
        .into(),
        PageVisited::new(
            turn,
            tool_call_id(4),
            "https://www.ontario.ca/laws/statute/02l24",
            Some("Limitations Act, 2002".to_owned()),
            PageVia::Browser,
        )
        .into(),
        interactive_view_shown(1, ViewChecked::Checked).into(),
    ]
}

/// Version `version` of the chronology view, checked as `checked`.
pub fn interactive_view_shown(version: u32, checked: ViewChecked) -> InteractiveViewShown {
    InteractiveViewShown {
        view: interactive_view_id(20 + u64::from(version)),
        turn: turn_id(3),
        name: short("views/chronology.html"),
        version,
        title: short("Chronology of the lease"),
        html: blob(7, 2048),
        checked,
    }
}

/// Usage, notices, files and the end of a turn.
fn turn_end_events() -> Vec<DomainEvent> {
    let turn = turn_id(3);
    vec![
        UsageUpdated {
            context_used: Some(count(1200)),
            context_size: Some(count(200_000)),
            cost: Some(Cost {
                amount: finite(0.42),
                currency: "USD".to_owned(),
            }),
        }
        .into(),
        Notice {
            level: NoticeLevel::Warning,
            text: "Context nearly full".to_owned(),
            kind: None,
        }
        .into(),
        CompactionChanged {
            status: CompactionStatus::Completed,
            summary: Some(TextOrBlob::Inline("So far".to_owned())),
        }
        .into(),
        FilesChanged {
            turn,
            files: file_changes(),
            skipped: vec![SkippedFile {
                path: path("big.zip"),
                reason: SkippedFileReason::OverSizeCap,
            }],
            beside: vec![],
        }
        .into(),
        TurnFailed {
            turn,
            code: ErrorCode::AgentExited,
            detail: None,
        }
        .into(),
        TurnStoppedAtLimit {
            turn,
            window: Some("five_hour".to_owned()),
            resets_at: Some(Timestamp::new(1_760_000_000_000).unwrap()),
            reason: LimitStopReason::PlanWindow,
        }
        .into(),
        TurnEnded {
            turn,
            stop: StopReason::EndTurn,
            usage: Some(TurnUsage {
                total: count(30),
                input: count(20),
                output: count(10),
                thought: None,
                cached_read: Some(count(5)),
                cached_write: None,
            }),
            checkpoint_after: Some(checkpoint_id(14)),
            code_mode: false,
            cause: None,
        }
        .into(),
        StepUndone {
            turn,
            checkpoint: checkpoint_id(15),
            restored: vec![path("a.docx")],
            kept: vec![path("b/new.docx"), path("Sub/c.docx")],
            unversioned: vec![SkippedFile {
                path: path("Sub/c.docx"),
                reason: SkippedFileReason::UnreadFolder,
            }],
        }
        .into(),
    ]
}

/// Matter-level events.
fn matter_events() -> Vec<DomainEvent> {
    let turn = turn_id(3);
    vec![
        MatterCreated::new(
            "Smith v Jones",
            MatterKind::Folder,
            Some(ImportSummary {
                files: 12,
                bytes: count(4_000_000),
                cloud_only: 1,
            }),
        )
        .unwrap()
        .into(),
        CheckpointRecorded::new(
            checkpoint_id(8),
            CheckpointKind::BeforeTurn,
            Some(thread_id(2)),
            Some(turn),
        )
        .unwrap()
        .into(),
        OutsideEdits {
            checkpoint: checkpoint_id(16),
            files: file_changes(),
        }
        .into(),
        VersionRestored {
            undoes: None,
            from: checkpoint_id(8),
            checkpoint: checkpoint_id(17),
            scope: RestoreScope::Files {
                paths: vec![path("a.docx")],
            },
            written: vec![path("a.docx")],
            removed: vec![path("b.docx")],
            deleted: vec![path("b.docx")],
            more: Some(3),
        }
        .into(),
        MatterRelocated {
            folder: "/Users/asha/Documents/Clauseo/Smith v Jones".to_owned(),
        }
        .into(),
    ]
}

/// An unsupported block as `acp` keeps it.
pub fn acp_unsupported_block() -> ContentBlock {
    ContentBlock::Unsupported {
        kind: "hologram".to_owned(),
        raw_from: RawFrom::Acp,
        raw: Some(TextOrBlob::Inline(r#"{"type":"hologram"}"#.to_owned())),
    }
}
