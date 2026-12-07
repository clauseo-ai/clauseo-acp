//! Golden snapshots of `HostCommand`: one per variant, and the `RefreshLimits` extras. A child
//! of `snapshots.rs`, so its snapshots keep their names and their place in `snapshots/`.

use super::*;

golden! { HostCommand::name_of {
    CreateMatter => create_matter: HostCommand::CreateMatter {
        name: title("Smith v Jones"),
        source: MatterSource::NewFolder { folder: folder_ref_id(1) },
        client: Some(ClientName::new("Rathi Steels").unwrap()),
        next_date: Some("2026-11-20".parse::<Date>().unwrap()),
    };
    RelocateMatter => relocate_matter: HostCommand::RelocateMatter {
        matter: matter_id(1),
        folder: folder_ref_id(2),
    };
    UpdateMatter => update_matter: HostCommand::UpdateMatter {
        matter: matter_id(1),
        client: FieldChange::Set(ClientName::new("Rathi Steels").unwrap()),
        next_date: FieldChange::Clear,
        skill_packs: FieldChange::Set(pack_list(&["nda-kit", "a1"])),
        pinned: Some(true),
        agent_prefs: FieldChange::Set(agent_prefs()),
    };
    OpenMatter => open_matter: HostCommand::OpenMatter { matter: matter_id(1) };
    ForgetMatter => forget_matter: HostCommand::ForgetMatter { matter: matter_id(1) };
    MarkSeen => mark_seen: HostCommand::MarkSeen { thread: thread_id(2) };
    SnoozeThread => snooze_thread: HostCommand::SnoozeThread {
        thread: thread_id(2),
        until: Some(Timestamp::new(1_760_086_400_000).unwrap()),
    };
    MarkThreadDone => mark_thread_done: HostCommand::MarkThreadDone {
        thread: thread_id(2),
        done: true,
    };
    SweepDone => sweep_done: HostCommand::SweepDone {
        day_start: Timestamp::new(1_759_968_000_000).unwrap(),
    };
    CreateThread => create_thread: HostCommand::CreateThread {
        matter: matter_id(1),
        agent: agent("claude-acp"),
        config: Some(picks(&[("model", "opus"), ("effort", "high")])),
    };
    SendPrompt => send_prompt: HostCommand::SendPrompt {
        thread: thread_id(2),
        content: vec![
            PromptBlock::Text { text: "Summarise".to_owned() },
            PromptBlock::File { file: file_ref_id(3) },
        ],
        delivery: DeliveryRequest::SendNow,
        config: None,
        agent: None,
    };
    EditQueuedPrompt => edit_queued_prompt: HostCommand::EditQueuedPrompt {
        thread: thread_id(2),
        turn: turn_id(3),
        text: "Shorter".to_owned(),
    };
    RemoveQueuedPrompt => remove_queued_prompt: HostCommand::RemoveQueuedPrompt {
        thread: thread_id(2),
        turn: turn_id(3),
    };
    SendQueuedNow => send_queued_now: HostCommand::SendQueuedNow {
        thread: thread_id(2),
        turn: turn_id(3),
    };
    ResumeQueue => resume_queue: HostCommand::ResumeQueue { thread: thread_id(2) };
    Cancel => cancel: HostCommand::Cancel { thread: thread_id(2) };
    RestartAgent => restart_agent: HostCommand::RestartAgent { thread: thread_id(2) };
    AnswerPermission => answer_permission: HostCommand::AnswerPermission {
        thread: thread_id(2),
        request: permission_request_id(10),
        option_id: choice("allow"),
    };
    AnswerElicitation => answer_elicitation: HostCommand::AnswerElicitation {
        thread: thread_id(2),
        elicitation: elicitation_id(12),
        response: ElicitationResponse::Accept { values: raw(r#"{"party":"Jones"}"#) },
    };
    SetConfigOption => set_config_option: HostCommand::SetConfigOption {
        thread: thread_id(2),
        option_id: choice("model"),
        value: ConfigValue::Select(choice("opus")),
    };
    SetMode => set_mode: HostCommand::SetMode {
        thread: thread_id(2),
        mode_id: choice("plan"),
    };
    RenameThread => rename_thread: HostCommand::RenameThread {
        thread: thread_id(2),
        title: title("Draft SPA v2"),
        placeholder: false,
    };
    ArchiveThread => archive_thread: HostCommand::ArchiveThread { thread: thread_id(2) };
    UndoStep => undo_step: HostCommand::UndoStep {
        thread: thread_id(2),
        turn: turn_id(3),
        files: vec![FileDecision { path: path("a.docx"), choice: FileChoice::Undo }],
    };
    RestoreVersion => restore_version: HostCommand::RestoreVersion {
        thread: None,
        undoes: None,
        matter: matter_id(1),
        checkpoint: checkpoint_id(17),
        scope: RestoreRequest::Files { paths: vec![path("a.docx")] },
    };
    SetUiSettings => set_ui_settings: HostCommand::SetUiSettings {
        patch: UiPatch {
            theme: Some(Theme::Dark),
            font_size: Some(18),
            lite: Some(Lite::On),
            ..UiPatch::default()
        },
    };
    SetToolSettings => set_tool_settings: HostCommand::SetToolSettings {
        patch: ToolsPatch {
            web_search: Some(false),
            browser: Some(true),
            connectors: Some(false),
            views: Some(true),
        },
    };
    SetSkillPack => set_skill_pack: HostCommand::SetSkillPack {
        id: PackId::new("nda-kit").unwrap(),
        on: true,
    };
    AddSkill => add_skill: HostCommand::AddSkill {
        path: "/Users/lawyer/Skills/nda-review".to_owned(),
    };
    BringIn => bring_in: HostCommand::BringIn {
        matter: matter_id(1),
        token: "t1".to_owned(),
    };
    AddSkills => add_skills: HostCommand::AddSkills {
        token: "t1".to_owned(),
        pick: vec!["pdf".to_owned()],
        scope: clauseo_protocol::AddonScope::All,
    };
    SaveSkill => save_skill: HostCommand::SaveSkill {
        skill: clauseo_protocol::WrittenSkill {
            name: "Reply to a cheque-bounce notice".to_owned(),
            when: "When the client has received a notice under section 138.".to_owned(),
            steps: "1. List the dates.\n2. Draft the reply.".to_owned(),
        },
        scope: clauseo_protocol::AddonScope::All,
        replaces: None,
    };
    RemoveSkill => remove_skill: HostCommand::RemoveSkill {
        id: PackId::new("nda-review").unwrap(),
    };
    SetPrivacySettings => set_privacy_settings: HostCommand::SetPrivacySettings {
        patch: privacy::privacy_patch(),
    };
    FirstAct => first_act: HostCommand::FirstAct { counts: true };
    SetDefaultLocation => set_default_location: HostCommand::SetDefaultLocation {
        folder: folder_ref_id(2),
    };
    RefreshLimits => refresh_limits: HostCommand::RefreshLimits {
        agent: Some(AgentKind::Claude),
        why: RefreshWhy::Shown,
    };
    ScanFolder => scan_folder: HostCommand::ScanFolder { folder: folder_ref_id(2) };
    CancelScan => cancel_scan: HostCommand::CancelScan { folder: folder_ref_id(2) };
    InstallBrowser => install_browser: HostCommand::InstallBrowser {};
    CancelBrowserInstall => cancel_browser_install: HostCommand::CancelBrowserInstall {};
    RecheckBrowserPolicy => recheck_browser_policy: HostCommand::RecheckBrowserPolicy {};
    CheckForUpdate => check_for_update: HostCommand::CheckForUpdate {};
    InstallUpdate => install_update: HostCommand::InstallUpdate { when: InstallWhen::AfterTurn };
    CancelScheduledUpdate => cancel_scheduled_update: HostCommand::CancelScheduledUpdate {};
    SetUpdateMode => set_update_mode: HostCommand::SetUpdateMode { mode: UpdateMode::Notify };
    RetryProtection => retry_protection: HostCommand::RetryProtection {};
    RemoveSandboxSetup => remove_sandbox_setup: HostCommand::RemoveSandboxSetup {};
    KeychainReadAgain => keychain_read_again: HostCommand::KeychainReadAgain {};
    OpenKnownPage => open_known_page: HostCommand::OpenKnownPage {
        page: clauseo_protocol::KnownPage::ChatgptDataControls,
    };
    AllowBlockedSite => allow_blocked_site: HostCommand::AllowBlockedSite {
        block_id: blocked_site_id(3),
        scope: AllowScope::Matter,
    };
    RevokeAllowedSite => revoke_allowed_site: HostCommand::RevokeAllowedSite {
        host: "evil.example".to_owned(),
        scope: AllowScope::Matter,
        matter: Some(matter_id(1)),
    };
    DecideRevisions => decide_revisions: HostCommand::DecideRevisions(DecideRevisions {
        matter: matter_id(1),
        path: path("Lease.docx"),
        version: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
            .parse()
            .unwrap(),
        shown: vec![clauseo_protocol::ShownChange {
            ids: vec![2, 3],
            kind: clauseo_protocol::RevisionKind::Delete,
            author: "Asha Rao".to_owned(),
            place: None,
            text: "Old clause.".to_owned(),
        }],
        whole: None,
        decision: RevisionDecision::Reject,
    });
    WriteComment => write_comment: HostCommand::WriteComment(clauseo_protocol::WriteComment {
        matter: matter_id(1),
        path: path("Lease.docx"),
        version: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
            .parse()
            .unwrap(),
        comment: 7,
        act: clauseo_protocol::CommentAct::Reply {
            text: "Agreed: two months.".to_owned(),
        },
        shown: clauseo_protocol::ShownThread {
            author: "Asha Rao".to_owned(),
            at: Some("2026-12-05T20:39:00Z".to_owned()),
            words: "Check the notice period.".to_owned(),
            anchor: "Lease".to_owned(),
        },
    });
    UndoWordEdit => undo_word_edit: HostCommand::UndoWordEdit(clauseo_protocol::UndoWordEdit {
        matter: matter_id(1),
        path: path("Lease.docx"),
        before: checkpoint_id(3),
        left: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
            .parse()
            .unwrap(),
    });
    SetNetwork => set_network: HostCommand::SetNetwork { online: false };
    // Each `ConnectorCommand` has its own golden in `snapshots/connectors.rs`.
    Connector => connector: HostCommand::Connector(super::connectors::add_credits());
    // Each `McpCommand` has its own golden in `snapshots/mcp.rs`.
    Mcp => mcp: HostCommand::Mcp(clauseo_protocol::McpCommand::RemoveServer {
        name: "github".to_owned(),
    });
    // Each `SuggestedToolCommand` has its own golden in `snapshots/mcp.rs`.
    SuggestedTool => suggested_tool: HostCommand::SuggestedTool(
        clauseo_protocol::SuggestedToolCommand::Add {
            id: clauseo_protocol::McpSuggestionId::LexUk,
        },
    );
    SetAddonScope => set_addon_scope: HostCommand::SetAddonScope(clauseo_protocol::SetAddonScope {
        kind: clauseo_protocol::AddonKind::Skill,
        id: "pdf".to_owned(),
        scope: clauseo_protocol::AddonScope::Matter(matter_id(1)),
    });
    SetAddonOn => set_addon_on: HostCommand::SetAddonOn(clauseo_protocol::SetAddonOn {
        kind: clauseo_protocol::AddonKind::Tool,
        id: "linear".to_owned(),
        matter: Some(matter_id(1)),
        on: false,
    });
    RemoveAddon => remove_addon: HostCommand::RemoveAddon(clauseo_protocol::RemoveAddon {
        kind: clauseo_protocol::AddonKind::Skill,
        id: "pdf".to_owned(),
    });
    // Its other picks are in `snapshots/bring_over.rs`.
    ImportChats => import_chats: HostCommand::ImportChats(clauseo_protocol::ImportChats {
        token: "the-preview".to_owned(),
        pick: clauseo_protocol::ChatPick::All,
        matter: matter_id(1),
    });
} }

/// `RefreshLimits` for every agent (no `agent` field), from a "Try again".
#[test]
fn refresh_limits_every_agent() {
    let command = HostCommand::RefreshLimits {
        agent: None,
        why: RefreshWhy::TryAgain,
    };
    snapshot!("refresh_limits_every_agent", command);
    round_trips(&command);
}

/// Each `RefreshWhy` value, in order.
#[test]
fn refresh_why() {
    let whys = [RefreshWhy::Shown, RefreshWhy::TryAgain];
    snapshot!("refresh_why", whys);
    round_trips(&whys);
}
