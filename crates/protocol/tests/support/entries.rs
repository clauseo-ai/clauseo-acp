//! One example of every view entry kind, built from the fixtures' ids and the event examples.
//!
//! A test file that uses it includes it next to `fixtures` and `examples`:
//!
//! ```text
//! #[cfg(test)]
//! #[path = "support/entries.rs"]
//! pub mod entries;
//! ```

use clauseo_protocol::{
    AgentContentEntry, AgentTextEntry, BackgroundMark, CheckpointKind, ContentBlock, ContextUsage,
    Deliverable, Delivery, ElicitationEntry, ElicitationRequest, ElicitationState, Endpoint,
    ExpiryReason, HandoffEntry, HandoffEntryStatus, HeaderEntry, HelperEntry, HelperOutcome,
    HelperTextEntry, ImportSummary, InteractiveViewEntry, LimitStopEntry, LimitStopReason,
    MarkerEntry, MarkerKind, MatterHeaderEntry, MatterKind, MatterPath, NamedChoice, NoticeEntry,
    NoticeKind, NoticeLevel, PageVia, PermissionAbout, PermissionChoice, PermissionEntry,
    PermissionKind, PermissionOption, PermissionState, Principal, QueueHoldReason, StepEntry,
    StopReason, TextKind, TextOrBlob, ThreadStatus, Timestamp, ToolCallEntry, ToolCallPage,
    ToolCallSearch, ToolCallWeb, UserMessageEntry, UserMessageStatus, VersionEntry, ViewChecked,
    ViewEntry, WebResult, WordDid, WordEdit,
};

use crate::examples::helpers::helper_started;
use crate::examples::{file_changes, tool_call_started};
use crate::fixtures::{
    agent, blob, checkpoint_id, count, elicitation_id, event_id, handoff_id, helper_id,
    interactive_view_id, matter_id, message_id, path, permission_request_id, raw, seq, short,
    thread_id, turn_id,
};

/// One example of every `ViewEntry` kind, in declaration order.
pub fn every_entry() -> Vec<ViewEntry> {
    [
        thread_entries(),
        helper_entries(),
        approval_entries(),
        turn_entries(),
        matter_entries(),
    ]
    .concat()
}

/// A thread's header, with its usage: the one `HeaderEntry` the tests build.
pub fn header_entry() -> HeaderEntry {
    HeaderEntry {
        model: None,
        effort: None,
        code_mode: false,
        order: seq(1),
        thread: thread_id(2),
        matter: matter_id(1),
        title: Some(short("Draft SPA")),
        agent: agent("claude-acp"),
        agent_name: None,
        status: ThreadStatus::Idle,
        resuming_since: None,
        retrying: None,
        queue_held: true,
        queue_held_reason: Some(QueueHoldReason::Paused),
        hold: None,
        steer_joins_turn: true,
        tools: vec![],
        snoozed_until: None,
        done: false,
        mode_id: Some(short("plan")),
        config_options: vec![],
        commands: vec![],
        plan: vec![],
        usage: Some(ContextUsage {
            context_used: Some(count(1200)),
            context_size: Some(count(200_000)),
            cost: None,
        }),
    }
}

/// An answer's text: the one `AgentTextEntry` the tests build.
pub fn agent_text_entry() -> AgentTextEntry {
    AgentTextEntry {
        order: seq(3),
        message: message_id(9),
        turn: turn_id(3),
        kind: TextKind::Answer,
        text: "The lease ends in 2030.".to_owned(),
    }
}

/// The header and the transcript's messages and tool calls.
fn thread_entries() -> Vec<ViewEntry> {
    let tool = tool_call_started();
    vec![
        ViewEntry::Header(Box::new(header_entry())),
        ViewEntry::UserMessage(UserMessageEntry {
            order: seq(2),
            message: message_id(5),
            turn: turn_id(3),
            content: vec![ContentBlock::Text {
                text: "Summarise".to_owned(),
            }],
            delivery: Delivery::Queue,
            status: UserMessageStatus::Queued,
            edited: false,
            steer: None,
            at_head: false,
            ts: Timestamp::new(1_760_000_001_000).unwrap(),
            unsent: None,
            copy_of: None,
        }),
        ViewEntry::AgentText(agent_text_entry()),
        ViewEntry::AgentContent(AgentContentEntry {
            order: seq(4),
            event: event_id(20),
            turn: turn_id(3),
            message: message_id(9),
            kind: TextKind::Thought,
            block: ContentBlock::Image {
                data: TextOrBlob::Inline("iVBORw0KGgo=".to_owned()),
                mime_type: short("image/png"),
                uri: None,
            },
        }),
        ViewEntry::ToolCall(Box::new(ToolCallEntry {
            order: seq(5),
            tool_call: tool.tool_call,
            turn: tool.turn,
            title: tool.title,
            kind: tool.kind,
            tool_name: tool.tool_name,
            status: tool.status,
            locations: tool.locations,
            raw_input: tool.raw_input,
            raw_output: tool.raw_output,
            content: tool.content,
            started_at: Timestamp::new(1_760_000_004_000).unwrap(),
            finished_at: Some(Timestamp::new(1_760_000_005_000).unwrap()),
            helper: Some(helper_id(5)),
            background: Some(Box::new(BackgroundMark {
                steer: message_id(9),
                finished_at: None,
            })),
            web: Some(Box::new(ToolCallWeb {
                search: Some(ToolCallSearch {
                    query: "limitation period contract".to_owned(),
                    results: vec![WebResult::new(
                        "Limitation Act 1980",
                        "https://example.com/a",
                    )],
                }),
                pages: vec![ToolCallPage {
                    url: "https://example.com/a".to_owned(),
                    title: Some("Limitation Act 1980".to_owned()),
                    via: PageVia::Browser,
                }],
            })),
        })),
    ]
}

/// A helper, ended, and a run of its words.
fn helper_entries() -> Vec<ViewEntry> {
    let started = helper_started();
    vec![
        ViewEntry::Helper(Box::new(HelperEntry {
            order: seq(30),
            helper: started.helper,
            turn: started.turn,
            parent: started.parent,
            call: started.call,
            name: started.name,
            label: started.label,
            task: started.task,
            model: started.model,
            outcome: Some(HelperOutcome::Done),
            summary: Some(TextOrBlob::Inline("Two break clauses.".to_owned())),
            started_at: Timestamp::new(1_760_000_004_000).unwrap(),
            finished_at: Some(Timestamp::new(1_760_000_009_000).unwrap()),
        })),
        ViewEntry::HelperText(HelperTextEntry {
            order: seq(31),
            event: event_id(31),
            turn: turn_id(3),
            helper: helper_id(5),
            text: "The lease runs to 2031.".to_owned(),
        }),
    ]
}

/// A permission request and an elicitation.
fn approval_entries() -> Vec<ViewEntry> {
    vec![
        ViewEntry::Permission(PermissionEntry {
            order: seq(6),
            request: permission_request_id(10),
            tool_call: None,
            options: vec![PermissionOption {
                option_id: short("allow"),
                kind: PermissionKind::AllowOnce,
                agent_label: "Yes".to_owned(),
            }],
            deliverable: Deliverable::Live,
            state: PermissionState::Resolved {
                choice: PermissionChoice::Cancelled,
                by: Principal::LocalDesktop,
                held_open: Some(Box::new(path("Brief.docx"))),
            },
            about: Some(PermissionAbout::AgentPlan),
            helper: Some(helper_id(5)),
            answered_at: Some(Timestamp::new(1_760_000_002_000).unwrap()),
        }),
        ViewEntry::Elicitation(ElicitationEntry {
            order: seq(7),
            elicitation: elicitation_id(12),
            request: ElicitationRequest::Form {
                message: "Which party?".to_owned(),
                schema: raw(r#"{"type":"object"}"#),
            },
            state: ElicitationState::Expired {
                reason: ExpiryReason::TurnEnded,
            },
            helper: Some(helper_id(5)),
            answered_at: None,
        }),
    ]
}

/// The step card, the at-limit card, a notice and a marker.
fn turn_entries() -> Vec<ViewEntry> {
    vec![
        ViewEntry::Step(StepEntry {
            order: seq(8),
            turn: turn_id(3),
            stop: StopReason::EndTurn,
            failure: None,
            files: file_changes(),
            skipped: vec![],
            checkpoint_before: Some(checkpoint_id(13)),
            checkpoint_after: Some(checkpoint_id(14)),
            undone: false,
            usage: None,
            ts: Timestamp::new(1_760_000_003_000).unwrap(),
            code_mode: false,
            model: None,
            effort: None,
            agent: None,
        }),
        ViewEntry::LimitStop(LimitStopEntry {
            order: seq(9),
            turn: turn_id(6),
            window: Some("five_hour".to_owned()),
            resets_at: Some(Timestamp::new(1_760_000_000_000).unwrap()),
            reason: LimitStopReason::PlanWindow,
            ts: Timestamp::new(1_760_000_004_000).unwrap(),
        }),
        ViewEntry::Notice(NoticeEntry {
            order: seq(10),
            event: event_id(21),
            level: NoticeLevel::Info,
            text: "Clauseo doesn't remember the earlier questions and answers.".to_owned(),
            kind: Some(NoticeKind::ContextNotRestored),
            ts: Timestamp::new(1_760_000_005_000).unwrap(),
        }),
        ViewEntry::Marker(MarkerEntry {
            order: seq(11),
            event: event_id(22),
            kind: MarkerKind::StepUndone {
                turn: turn_id(3),
                checkpoint: checkpoint_id(15),
                restored: vec![path("a.docx")],
                kept: vec![],
                unversioned: Vec::new(),
            },
            ts: Timestamp::new(1_760_000_006_000).unwrap(),
        }),
    ]
}

/// A matter's header and one version, then a handover (declared last, so listed here).
fn matter_entries() -> Vec<ViewEntry> {
    vec![
        ViewEntry::MatterHeader(MatterHeaderEntry {
            order: seq(1),
            matter: matter_id(1),
            name: "Smith v Jones".to_owned(),
            kind: MatterKind::Folder,
            import: Some(ImportSummary {
                files: 12,
                bytes: count(4_000_000),
                cloud_only: 1,
            }),
        }),
        ViewEntry::Version(VersionEntry {
            order: seq(2),
            checkpoint: checkpoint_id(16),
            kind: CheckpointKind::OutsideEdits,
            thread: None,
            turn: None,
            ts: Timestamp::new(1_760_000_000_000).unwrap(),
            files: file_changes(),
            word: None,
        }),
        ViewEntry::Version(VersionEntry {
            order: seq(4),
            checkpoint: checkpoint_id(17),
            kind: CheckpointKind::Comments,
            thread: None,
            turn: None,
            ts: Timestamp::new(1_760_000_000_000).unwrap(),
            files: Vec::new(),
            word: Some(WordEdit {
                path: MatterPath::new("Reply to the bank.docx").unwrap(),
                did: WordDid::Replied,
            }),
        }),
        ViewEntry::Handoff(HandoffEntry {
            order: seq(3),
            handoff: handoff_id(19),
            message: message_id(5),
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
            status: HandoffEntryStatus::Delivered,
            ts: Timestamp::new(1_760_000_000_000).unwrap(),
        }),
        ViewEntry::InteractiveView(Box::new(InteractiveViewEntry {
            order: seq(4),
            view: interactive_view_id(21),
            turn: turn_id(3),
            name: short("views/chronology.html"),
            version: 2,
            title: short("Chronology of the lease"),
            html: blob(7, 2048),
            checked: ViewChecked::Checked,
            shown_at: Timestamp::new(1_760_000_000_000).unwrap(),
        })),
    ]
}
