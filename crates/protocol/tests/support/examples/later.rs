//! `TurnFailed` examples for codes added after the 0048 install and sign-in set, which
//! `later_variants` in the parent module chains on before them, R24's case-law records, and the
//! host notices with a kind, which it chains on next, the skill pack notices among them, and the
//! later stop reasons (`NotAllowed`'s moved here from it), which it chains on next, the later
//! steer outcomes, which it chains on next, a turn queued behind each matter hold, which it
//! chains on next, an unstarted turn's end for each unsent cause, which it chains on next, and
//! the agent switch's later values, which it chains on last.

use clauseo_protocol::{
    AgentId, AgentSessionDetached, DetachReason, DomainEvent, ErrorCode, HandoffSettled,
    HandoffStatus, MatterHold, MatterPath, Notice, NoticeKind, NoticeLevel, PackId, PackSkipReason,
    PageVia, PageVisited, SearchSource, SteerOutcome, SteerResolved, StopReason, TurnEnded,
    TurnFailed, TurnQueued, UnsentCause, WebResult, WebSearchRecorded,
};

use crate::fixtures::{checkpoint_id, handoff_id, message_id, thread_id, tool_call_id, turn_id};

/// One `TurnFailed` of turn 3 for each later code, in the order the corpus first saw them.
pub(super) fn failures() -> Vec<DomainEvent> {
    vec![
        failed(
            ErrorCode::SettingsRefused,
            "plans.claude-acp.endpoint: not an https address",
        ),
        failed(
            ErrorCode::SettingsKeyStored,
            "a key is already stored for claude-acp",
        ),
        failed(
            ErrorCode::SigninLoginShared,
            "the Codex home shares the ChatGPT login file",
        ),
        failed(
            ErrorCode::SigninFirmManaged,
            "claude-acp's sign-in is refused: a firm endpoint is set by policy",
        ),
        failed(
            ErrorCode::SigninKeyInUse,
            "claude-acp's sign-in is refused: an API key is stored",
        ),
        failed(
            ErrorCode::SigninEndpointInUse,
            "claude-acp's sign-in is refused: an endpoint is set in Settings",
        ),
        failed(
            ErrorCode::MatterFolderTooDeep,
            "too deep for Windows to start programs in",
        ),
        failed(
            ErrorCode::SigninAgentsStillRunning,
            "an agent was still running after the stop wait",
        ),
        failed(
            ErrorCode::AgentKeysLoading,
            "the stored API keys have not loaded yet",
        ),
        failed(
            ErrorCode::AgentKeyUnreadable,
            "a stored API key could not be read",
        ),
        failed(
            ErrorCode::MatterDocumentPathTooLong,
            "the document's path is too long for Word",
        ),
        failed(
            ErrorCode::MatterProtectedLink,
            "sub\\AGENTS.md is a shortcut, and Clauseo can't protect a shortcut",
        ),
        failed(
            ErrorCode::SandboxSetupRefused,
            "the administrator prompt was declined",
        ),
        failed(ErrorCode::SandboxSetupFailed, "the sandbox check failed"),
        failed(
            ErrorCode::SandboxSetupRequired,
            "the sandbox set-up is not done",
        ),
        failed(
            ErrorCode::SandboxRequired,
            "the firm requires the sandbox; this computer is at tier C",
        ),
        failed(
            ErrorCode::MatterFolderNotAMatter,
            "the matter folder has no .clauseo/matter.json",
        ),
        failed(
            ErrorCode::SandboxBlocked,
            "the sandbox can't run: clauseo-sandbox-setup.exe is missing or was blocked",
        ),
        failed(
            ErrorCode::BlocklistOverrideOff,
            "allowing a site on the unsafe-site list is turned off",
        ),
        failed(
            ErrorCode::BlocklistNoticeExpired,
            "the blocked-site notice is no longer kept",
        ),
        failed(
            ErrorCode::BlocklistAllowNotSaved,
            "the allow is kept until Clauseo closes",
        ),
        failed(
            ErrorCode::BlocklistRevokeNotSaved,
            "the data folder is read-only",
        ),
        failed(
            ErrorCode::SandboxCleaningUp,
            "the sandbox's clean-up after an earlier session isn't finished",
        ),
        failed(ErrorCode::BlacklineNoWordTool, "stetdoc is not configured"),
        failed(ErrorCode::BlacklineNotWord, "the path is not a .docx"),
        failed(ErrorCode::BlacklineFailed, "stetdoc compare exited 1"),
        // Never a turn's failure in practice (tracked-change codes); here for the corpus.
        failed(ErrorCode::WordStetdocMissing, "no stetdoc program"),
        failed(
            ErrorCode::WordRevisionsStale,
            "the file changed since the list",
        ),
        failed(ErrorCode::WordNotDocx, "not a Word document"),
        failed(ErrorCode::SkillNoSkillMd, "the path holds no SKILL.md"),
        failed(ErrorCode::SkillInvalid, "the skill cannot be added (skill)"),
        failed(ErrorCode::AddonUnknown, "no skill pdf"),
        failed(ErrorCode::AddonBuiltIn, "legal-drafting is built in"),
        failed(ErrorCode::WordTooLarge, "stetdoc refused: limit_exceeded"),
        failed(ErrorCode::WordEditFailed, "stetdoc timed out"),
        failed(
            ErrorCode::MatterFolderPermission,
            "the privacy settings keep Clauseo from opening the matter folder",
        ),
        // Never a turn's failure in practice (a restore's, an undo's or a decision's answer);
        // here for the corpus.
        failed(ErrorCode::MatterFileRefused, "matter: 1 of 3 files refused"),
        failed(
            ErrorCode::MatterFileWriteFailed,
            "matter: a write in place failed; the file was put back",
        ),
    ]
    .into_iter()
    .chain(agent_failures())
    .chain(mcp_failures())
    .collect()
}

/// The later agent codes of a turn's end (D-050's offline and quiet, the too-long prompt, the
/// service's own failure, a folder the agent can't start in, its own folder not prepared), in the
/// order the corpus first saw them.
fn agent_failures() -> Vec<DomainEvent> {
    vec![
        failed(
            ErrorCode::AgentOffline,
            "the window said the computer is offline",
        ),
        failed(
            ErrorCode::PromptTooLong,
            "SendPrompt: prompt text in JSON-escaped bytes is 6291457, over the limit of 6291456",
        ),
        failed(
            ErrorCode::AgentServiceError,
            "the agent gave up on the turn (sessionFailure service)",
        ),
        failed(
            ErrorCode::AgentQuiet,
            "the agent sent nothing for 300 s with no tool running and no question waiting",
        ),
        failed(
            ErrorCode::MatterFolderBackslash,
            "the matter folder's path has a backslash, where Claude Code cannot start",
        ),
        failed(
            ErrorCode::AgentFolderInaccessible,
            "the agent could not open the matter folder as its working folder",
        ),
        failed(
            ErrorCode::AgentStartOffline,
            "a start request failed on its connection; the probe did not get through",
        ),
        failed(
            ErrorCode::AgentUnreachable,
            "the agent could not reach its service; probe class=refused via=direct status=0",
        ),
        failed(
            ErrorCode::AgentAnswerFailed,
            "acp: the agent answered session/prompt with error -32603: Internal error",
        ),
        failed(
            ErrorCode::AgentModeMissing,
            "Claude Code reported no modes, so Clauseo cannot run it in its \"default\" mode",
        ),
        failed(
            ErrorCode::AgentSettingRefused,
            "the agent answered session/set_mode with error -32603",
        ),
        failed(
            ErrorCode::AgentProgramBlocked,
            "could not start node: Permission denied (os error 13)",
        ),
        failed(
            ErrorCode::AgentProgramMissing,
            "could not start node: No such file or directory (os error 2)",
        ),
        failed(
            ErrorCode::AgentHomeFailed,
            "Clauseo couldn't prepare Codex's folder.",
        ),
        failed(
            ErrorCode::AgentKeyDenied,
            "a stored API key could not be read: the key store refused the read",
        ),
        failed(
            ErrorCode::AgentStartUnreachable,
            "a start request failed on its connection; online, the probe did not get through",
        ),
        failed(
            ErrorCode::ConnectorKeychainRefused,
            "the saved sign-in could not be read from the keychain",
        ),
        failed(ErrorCode::SkillDownloadFailed, "a skill download failed"),
        failed(ErrorCode::SkillNotFound, "the source holds no skill"),
        failed(ErrorCode::SkillTooBig, "the skill source is over its cap"),
        failed(ErrorCode::SkillPreviewExpired, "the preview expired"),
    ]
}

/// The Settings › Tools codes (`mcp.*`): never a turn's failure in practice; here for the corpus.
fn mcp_failures() -> Vec<DomainEvent> {
    vec![
        failed(ErrorCode::McpNameEmpty, "the server has no name"),
        failed(ErrorCode::McpNameTaken, "another server has this name"),
        failed(
            ErrorCode::McpNameReserved,
            "the name is kept for Clauseo's own tool",
        ),
        failed(
            ErrorCode::McpNameInvalid,
            "the name holds a character it may not",
        ),
        failed(
            ErrorCode::McpCommandInvalid,
            "the program is a relative path",
        ),
        failed(
            ErrorCode::McpCommandNotFound,
            "the program is not on this computer",
        ),
        failed(ErrorCode::McpUrlInvalid, "the URL is not https"),
        failed(
            ErrorCode::McpHeaderNameInvalid,
            "a header name is not a token",
        ),
        failed(
            ErrorCode::McpEnvNameInvalid,
            "a variable name is not an identifier",
        ),
        failed(
            ErrorCode::McpSecretStoreFailed,
            "the keychain refused the write",
        ),
        failed(ErrorCode::McpServerUnknown, "no server of that name"),
        failed(
            ErrorCode::McpSaveDeclined,
            "the lawyer did not allow the program",
        ),
        failed(
            ErrorCode::McpImportTooLarge,
            "the import is too long to show in one confirm",
        ),
        failed(
            ErrorCode::McpSignInFailed,
            "the tool's sign-in service could not be reached",
        ),
        failed(
            ErrorCode::McpSignInUnsupported,
            "the tool's sign-in service lets no new app register",
        ),
        failed(
            ErrorCode::McpInstallFailed,
            "pip install exited with code 1",
        ),
        failed(
            ErrorCode::McpRuntimeMissing,
            "Clauseo's Python is not installed on this computer",
        ),
        failed(
            ErrorCode::BlacklineNestedTable,
            "stetdoc refused the compare over a table inside a table",
        ),
        failed(
            ErrorCode::BlacklineCannotCompare,
            "stetdoc refused the compare",
        ),
        failed(
            ErrorCode::BlacklineNotReadable,
            "stetdoc could not read a version",
        ),
        failed(
            ErrorCode::BlacklineTooLarge,
            "a version is past stetdoc's limit",
        ),
        failed(
            ErrorCode::BlacklineFormatUnknown,
            "the view is not in the stet 1 format",
        ),
        failed(
            ErrorCode::MatterFileFolderClash,
            "a chosen file's name is now a folder",
        ),
    ]
}

/// A `TurnFailed` of turn 3 with `code` and `detail`.
/// Folder PR 2's refusal codes, never a turn's failure in practice; here for the corpus.
fn folder_failures() -> Vec<DomainEvent> {
    vec![
        failed(
            ErrorCode::MatterFolderInClauseoData,
            "inside Clauseo's data folder",
        ),
        failed(
            ErrorCode::MatterFolderInsideMatter,
            "inside another matter's folder",
        ),
        failed(
            ErrorCode::MatterFolderHoldsMatter,
            "holds another matter's folder",
        ),
    ]
}

fn failed(code: ErrorCode, detail: &str) -> DomainEvent {
    TurnFailed {
        turn: turn_id(3),
        code,
        detail: Some(detail.to_owned()),
    }
    .into()
}

/// One host `Notice` for each `NoticeKind`, with its fallback text, and a skill pack notice for
/// each `PackSkipReason`, so the corpus holds every reason.
/// The notice a thread gets when a Case Law call of its agent met an out-of-credit refusal.
fn case_law_out_of_credit() -> Notice {
    Notice {
        level: NoticeLevel::Warning,
        text: "Case Law is out of credits, so it couldn't search. Once credits are added, ask \
               again to search case law."
            .to_owned(),
        kind: Some(NoticeKind::CaseLawOutOfCredit),
    }
}

pub(super) fn notices() -> Vec<DomainEvent> {
    let mut notices = vec![
        Notice {
            level: NoticeLevel::Info,
            text: "Clauseo doesn't remember the earlier questions and answers.".to_owned(),
            kind: Some(NoticeKind::ContextNotRestored),
        },
        Notice {
            level: NoticeLevel::Info,
            text: "2 papers came back after the undo. Clauseo didn't remove them again.".to_owned(),
            kind: Some(NoticeKind::FilesCameBack {
                files: vec![
                    MatterPath::new("Drafts/memo.docx").unwrap(),
                    MatterPath::new("notes.txt").unwrap(),
                ],
                more: 0,
            }),
        },
        Notice {
            level: NoticeLevel::Info,
            text: "Claude's automatic mode isn't available for this account, so Claude asks \
                   before running commands."
                .to_owned(),
            kind: Some(NoticeKind::AutoModeUnavailable),
        },
        auto_model_notice(),
        pick_notice(),
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo blocked a request: it reaches outside this matter.".to_owned(),
            kind: Some(NoticeKind::OutsideMatterBlocked),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped a step: ChatGPT tried to go online by running a command. \
                   ChatGPT can use web search instead."
                .to_owned(),
            kind: Some(NoticeKind::ShellNetworkBlocked),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped a step: ChatGPT tried to go online by running a command."
                .to_owned(),
            kind: Some(NoticeKind::ShellNetworkBlockedNoWebSearch),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped a step: the AI tried to change Drafts/Lease.docx, which is \
                   open in Word. Close it in Word, then ask again."
                .to_owned(),
            kind: Some(NoticeKind::HeldOpenBlocked {
                file: MatterPath::new("Drafts/Lease.docx").unwrap(),
            }),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped a step: the AI tried to change its own settings in this \
                   matter's folder."
                .to_owned(),
            kind: Some(NoticeKind::CodexFolderBlocked),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped a step.".to_owned(),
            kind: Some(NoticeKind::GuardStepBlocked),
        },
        Notice {
            level: NoticeLevel::Warning,
            text: "Clauseo stopped 3 more steps.".to_owned(),
            kind: Some(NoticeKind::GuardStepsMore { more: 3 }),
        },
        Notice {
            level: NoticeLevel::Info,
            text: "The browser saved judgment.pdf in Clauseo's folder for this matter, not in the \
                   matter folder."
                .to_owned(),
            kind: Some(NoticeKind::DownloadOutsideMatter {
                name: "judgment.pdf".to_owned(),
            }),
        },
        Notice {
            level: NoticeLevel::Info,
            text: "Clauseo couldn't start Claude's safeguards for this matter, so Claude asks \
                   before running commands and has no browser in this conversation."
                .to_owned(),
            kind: Some(NoticeKind::SandboxOff),
        },
        case_law_out_of_credit(),
    ];
    notices.extend([script_failed_notice(), tool_not_started_notice()]);
    notices.extend(
        [
            (
                PackSkipReason::NotTurnedOn,
                "This matter is set to use it, but it isn't turned on.",
            ),
            (
                PackSkipReason::NotAdmitted,
                "The skill pack settings on this computer don't allow it.",
            ),
            (
                PackSkipReason::Changed,
                "Its files changed after it was turned on. Turn it on again.",
            ),
            (
                PackSkipReason::Missing,
                "Clauseo couldn't find it on this computer.",
            ),
            (
                PackSkipReason::Invalid,
                "Its files aren't a valid skill pack.",
            ),
            (
                PackSkipReason::TooMany,
                "Clauseo loads at most 8 skill packs at a time.",
            ),
        ]
        .into_iter()
        .map(|(reason, words)| skill_pack_notice(reason, words)),
    );
    notices.into_iter().map(DomainEvent::from).collect()
}

/// A host notice of kind `PickNotUsed`: the answer ran on Opus 5.5 at High effort.
fn pick_notice() -> Notice {
    Notice {
        level: NoticeLevel::Info,
        text: "Clauseo couldn't switch to the model or effort you picked for this answer, so it \
               used Opus 5.5 at High effort."
            .to_owned(),
        kind: Some(NoticeKind::PickNotUsed {
            model: Some("Opus 5.5".to_owned()),
            effort: Some("High".to_owned()),
        }),
    }
}

/// The host notice that a Code Mode script of Claude's failed.
fn script_failed_notice() -> Notice {
    Notice {
        level: NoticeLevel::Info,
        text: "A script didn't run; Claude tried another way.".to_owned(),
        kind: Some(NoticeKind::ScriptFailed),
    }
}

/// The host notice that a tool the lawyer added, "Firm DMS", did not start.
fn tool_not_started_notice() -> Notice {
    Notice {
        level: NoticeLevel::Warning,
        text: "\"Firm DMS\" didn't start, so this answer runs without it. Ask again to try once \
               more."
            .to_owned(),
        kind: Some(NoticeKind::ToolNotStarted),
    }
}

/// The host notice that the session's model, Haiku 4.5, has no auto mode.
fn auto_model_notice() -> Notice {
    Notice {
        level: NoticeLevel::Info,
        text: "Claude's automatic mode isn't available for Haiku 4.5, so Claude asks before \
               running commands."
            .to_owned(),
        kind: Some(NoticeKind::AutoModeUnavailableForModel {
            model: "Haiku 4.5".to_owned(),
        }),
    }
}

/// A host notice of kind `SkillPackNotLoaded` for the pack `nda-kit`, left out for `reason`.
fn skill_pack_notice(reason: PackSkipReason, words: &str) -> Notice {
    Notice {
        level: NoticeLevel::Warning,
        text: format!("Clauseo didn't load the skill pack \"nda-kit\". {words}"),
        kind: Some(NoticeKind::SkillPackNotLoaded {
            pack: PackId::new("nda-kit").unwrap(),
            reason,
        }),
    }
}

/// [`failures`], then [`folder_failures`], then [`case_law`], as the corpus first saw them.
pub(super) fn failures_then_case_law() -> Vec<DomainEvent> {
    failures()
        .into_iter()
        .chain(folder_failures())
        .chain(case_law())
        .collect()
}

/// R24: a document read through the case-law connector, and the connector's search.
fn case_law() -> Vec<DomainEvent> {
    let link = "https://indiankanoon.org/doc/1234567/";
    vec![
        PageVisited::new(
            turn_id(3),
            tool_call_id(4),
            link,
            Some("A v. B".to_owned()),
            PageVia::CaseLaw,
        )
        .into(),
        Box::new(
            WebSearchRecorded::new(
                turn_id(3),
                tool_call_id(4),
                AgentId::new("claude-acp").unwrap(),
                "section 138 NI Act; dishonour of cheque",
                vec![WebResult::new("A v. B", link)],
            )
            .with_source(SearchSource::CaseLaw, Some("search_law")),
        )
        .into(),
    ]
}

/// One `TurnEnded` of turn 3 for each stop reason added after v1: `NotAllowed`, `OutsideMatter`,
/// `TooLong`.
pub(super) fn stops() -> Vec<DomainEvent> {
    vec![
        TurnEnded {
            turn: turn_id(3),
            stop: StopReason::NotAllowed,
            usage: None,
            checkpoint_after: Some(checkpoint_id(14)),
            code_mode: false,
            cause: None,
        }
        .into(),
        TurnEnded {
            turn: turn_id(3),
            stop: StopReason::OutsideMatter,
            usage: None,
            checkpoint_after: Some(checkpoint_id(14)),
            code_mode: false,
            cause: None,
        }
        .into(),
        TurnEnded {
            turn: turn_id(3),
            stop: StopReason::TooLong,
            usage: None,
            checkpoint_after: Some(checkpoint_id(14)),
            code_mode: false,
            cause: None,
        }
        .into(),
    ]
}

/// One `SteerResolved` for each steer outcome added after v1: `NotSent`.
pub(super) fn steers() -> Vec<DomainEvent> {
    vec![
        SteerResolved {
            message: message_id(5),
            outcome: SteerOutcome::NotSent { turn: turn_id(3) },
            aside: Vec::new(),
        }
        .into(),
    ]
}

/// Turn 3 of thread 2, queued behind thread 1 while each matter hold (#1286) holds the matter.
pub(super) fn holds() -> Vec<DomainEvent> {
    [MatterHold::Undo, MatterHold::Restore, MatterHold::Relocate]
        .into_iter()
        .map(|hold| {
            TurnQueued::new(thread_id(2), turn_id(3), thread_id(1), None)
                .unwrap()
                .held_by(hold)
                .into()
        })
        .collect()
}

/// One `TurnEnded { Cancelled }` of turn 3, a turn that never started, for each unsent cause
/// (#1314): `Stopped`, `Removed`, `SentNow`, `SignIn`, `Update`, `NotSent`.
pub(super) fn unsent() -> Vec<DomainEvent> {
    [
        UnsentCause::Stopped,
        UnsentCause::Removed,
        UnsentCause::SentNow,
        UnsentCause::SignIn,
        UnsentCause::Update,
        UnsentCause::NotSent,
    ]
    .into_iter()
    .map(|cause| {
        TurnEnded {
            turn: turn_id(3),
            stop: StopReason::Cancelled,
            usage: None,
            checkpoint_after: None,
            code_mode: false,
            cause: Some(cause),
        }
        .into()
    })
    .collect()
}

/// The agent switch's values no example in `every_event` holds: its two error codes, the
/// `switched` detach, and a failed and an unconfirmed handover.
pub(super) fn switches() -> Vec<DomainEvent> {
    vec![
        failed(
            ErrorCode::ThreadBackgroundWork,
            "claude-acp may still be running a command",
        ),
        failed(
            ErrorCode::PromptHandoffTooLong,
            "codex-acp's context holds no room for the earlier conversation",
        ),
        AgentSessionDetached {
            reason: DetachReason::Switched,
        }
        .into(),
        HandoffSettled {
            handoff: handoff_id(19),
            status: HandoffStatus::Failed,
        }
        .into(),
        HandoffSettled {
            handoff: handoff_id(19),
            status: HandoffStatus::Unconfirmed,
        }
        .into(),
    ]
}

/// Bringing a file in (`bring_in.rs`): its one error code, which no stored event carries yet; a
/// failed turn holds it here only so the corpus pins the code's spelling.
pub(super) fn bring_in() -> Vec<DomainEvent> {
    vec![
        failed(ErrorCode::MatterBringInStale, "the preview's token is used"),
        failed(
            ErrorCode::MatterBringInFailed,
            "no space left on the matter's drive",
        ),
        failed(ErrorCode::MatterBringInDeclined, "the lawyer chose Cancel"),
        // Bringing old chats over (decision record 0066), the same way.
        failed(
            ErrorCode::ChatsPreviewExpired,
            "the chats' preview is over 30 minutes old",
        ),
        // A tracked change whose id another change in the file shares, the same way.
        failed(
            ErrorCode::WordChangeIdShared,
            "two changes in the file share the id 3",
        ),
    ]
}
