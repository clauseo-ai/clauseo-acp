//! Golden snapshots of "Bring over from other apps" (decision record 0066): the two queries,
//! their answers (chats found, and a refusal), an import by keys and its outcome, and a skill
//! preview of an app's skills. A child of `snapshots.rs`, so its snapshots sit in `snapshots/`
//! with the rest.

use clauseo_protocol::{
    ChatApp, ChatPick, ChatPreview, ChatRow, ChatsFrom, ChatsImported, ChatsMatter, ChatsRefusal,
    CommandOutcome, HostQuery, ImportChats, OtherAppsFound, QueryResult, SkillApp, SkillFrom,
    Timestamp,
};

use super::*;

#[test]
fn host_query_bring_over() {
    snapshot!("host_query_other_apps", HostQuery::OtherApps);
    snapshot!(
        "host_query_preview_chats_export",
        HostQuery::PreviewChats {
            from: ChatsFrom::Export("/Users/ana/Downloads/chatgpt-export.zip".to_owned()),
        }
    );
    snapshot!(
        "host_query_preview_chats_app",
        HostQuery::PreviewChats {
            from: ChatsFrom::App(ChatApp::Codex),
        }
    );
    snapshot!(
        "host_query_preview_skill_app",
        HostQuery::PreviewSkill {
            from: SkillFrom::App(SkillApp::ClaudeCode),
        }
    );
}

#[test]
fn query_result_bring_over() {
    let found = QueryResult::OtherApps(OtherAppsFound {
        codex_chats: 12,
        claude_code_chats: 0,
        codex_skills: 2,
        claude_code_skills: 5,
        into: Some(ChatsMatter {
            matter: matter_id(1),
            name: "Imported chats".to_owned(),
            folder: "~/Documents/Clauseo/Imported chats".to_owned(),
        }),
        new_matter_place: Some("~/Documents/Clauseo".to_owned()),
    });
    snapshot!("query_result_other_apps", found);
    let preview = QueryResult::ChatPreview(ChatPreview::Found {
        token: "the-preview".to_owned(),
        chats: vec![ChatRow {
            key: "chatgpt:6828a1".to_owned(),
            app: ChatApp::Chatgpt,
            title: "Lease review".to_owned(),
            started: Timestamp::new(1_741_082_523_123).ok(),
            messages: 4,
            imported: false,
        }],
        more: 0,
        left_out: 1,
    });
    snapshot!("query_result_chat_preview_found", preview);
    let refused = QueryResult::ChatPreview(ChatPreview::Refused {
        why: ChatsRefusal::Damaged,
    });
    snapshot!("query_result_chat_preview_refused", refused);
}

#[test]
fn import_chats_by_keys_and_its_outcome() {
    let import = HostCommand::ImportChats(ImportChats {
        token: "the-preview".to_owned(),
        pick: ChatPick::Keys(vec!["claude:u1".to_owned(), "codex:0199".to_owned()]),
        matter: matter_id(1),
    });
    snapshot!("host_command_import_chats_keys", import);
    let outcome = CommandOutcome::ChatsImported(ChatsImported {
        written: 2,
        already: 1,
    });
    snapshot!("command_outcome_chats_imported", outcome);
}
