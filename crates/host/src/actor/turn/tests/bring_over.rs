//! "Bring over from other apps" through the actor (`actor/bring_over.rs`, `chats.rs`,
//! `add_skills/from_app.rs`), over a scratch home (never the real `~/.claude` or `~/.codex`):
//! `OtherApps` counts each app's chats and skills, and reads none with no folders wired;
//! `PreviewChats` lists an app's chats and an export's, and refuses a damaged or unsafe zip;
//! `ImportChats` writes each picked chat once as a document in a folder named for its app, a
//! second import skipping it, and refuses a token the host never gave; `PreviewSkill` of an app
//! lists the skills it keeps, less Codex's own.

use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use clauseo_protocol::{
    ChatApp, ChatPick, ChatPreview, ChatsFrom, ChatsImported, ChatsRefusal, CommandOutcome,
    ErrorCode, HostCommand, HostQuery, ImportChats, OtherAppsFound, Principal, QueryResult,
    SkillApp, SkillFrom,
};
use futures::channel::oneshot;
use serde_json::json;

use super::rig::Rig;
use crate::actor::input::Request;
use crate::config::other_apps::AppFolders;
use crate::error::Error;

const CODEX_ID: &str = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

fn put(path: &Path, bytes: &[u8]) {
    crate::write::create_dir_all(path.parent().unwrap()).unwrap();
    crate::write::write_file(path, bytes).unwrap();
}

/// A home with one Codex chat, one Claude Code chat, a Claude Code skill, a Codex skill and one
/// of Codex's own; the rig reads it through `with_other_apps`'s wiring.
fn home(rig: &mut Rig) -> PathBuf {
    let home = rig.root().join("home");
    let line = |v: serde_json::Value| format!("{v}\n");
    let codex = [
        line(
            json!({"timestamp": "2025-05-07T17:24:21Z", "type": "session_meta",
            "payload": {"id": CODEX_ID, "timestamp": "2025-05-07T17:24:21Z"}}),
        ),
        line(
            json!({"timestamp": "2025-05-07T17:24:23Z", "type": "event_msg",
            "payload": {"type": "user_message", "message": "Draft a reply to the notice"}}),
        ),
        line(
            json!({"timestamp": "2025-05-07T17:24:30Z", "type": "event_msg",
            "payload": {"type": "agent_message", "message": "Here is a draft."}}),
        ),
    ]
    .concat();
    let rollout =
        format!(".codex/sessions/2025/05/07/rollout-2025-05-07T17-24-21-{CODEX_ID}.jsonl");
    put(&home.join(rollout), codex.as_bytes());
    let claude = line(
        json!({"type": "user", "sessionId": "s1", "timestamp": "2025-06-01T09:00:00Z",
        "message": {"role": "user", "content": "Check the indemnity clause"}}),
    );
    put(
        &home.join(".claude/projects/-m/s1.jsonl"),
        claude.as_bytes(),
    );
    let skill =
        |name: &str| format!("---\nname: {name}\ndescription: Reviews a lease.\n---\n\nRead it.\n");
    put(
        &home.join(".claude/skills/lease-review/SKILL.md"),
        skill("lease-review").as_bytes(),
    );
    put(
        &home.join(".agents/skills/notice-reply/SKILL.md"),
        skill("notice-reply").as_bytes(),
    );
    put(
        &home.join(".codex/skills/.system/plan/SKILL.md"),
        skill("plan").as_bytes(),
    );
    rig.actor.wiring.other_apps = Some(Arc::new(AppFolders::of(&home, &|_| None)));
    home
}

fn ask(rig: &mut Rig, query: HostQuery) -> Result<QueryResult, Error> {
    let (reply, answer) = oneshot::channel();
    let principal = Principal::LocalDesktop;
    rig.actor.on_request(Request::Query {
        principal,
        query,
        reply,
    });
    rig.run_tasks_until("the answer", answer).unwrap()
}

fn chats(rig: &mut Rig, from: ChatsFrom) -> ChatPreview {
    let answer = ask(rig, HostQuery::PreviewChats { from }).unwrap();
    let QueryResult::ChatPreview(preview) = answer else {
        panic!("{answer:?}");
    };
    preview
}

fn import(rig: &mut Rig, n: u128, token: &str, pick: ChatPick) -> Result<CommandOutcome, Error> {
    let command = HostCommand::ImportChats(ImportChats {
        token: token.to_owned(),
        pick,
        matter: rig.matter(),
    });
    rig.dispatch(n, command)
}

#[test]
fn other_apps_counts_each_apps_chats_and_skills_and_nothing_unwired() {
    let mut rig = Rig::start("bring-over-counts", "");
    let QueryResult::OtherApps(found) = ask(&mut rig, HostQuery::OtherApps).unwrap() else {
        panic!("not other apps");
    };
    assert_eq!(
        (found.codex_chats, found.claude_code_skills, found.into),
        (0, 0, None)
    );
    home(&mut rig);
    let QueryResult::OtherApps(found) = ask(&mut rig, HostQuery::OtherApps).unwrap() else {
        panic!("not other apps");
    };
    let OtherAppsFound {
        codex_chats,
        claude_code_chats,
        codex_skills,
        claude_code_skills,
        ..
    } = found;
    assert_eq!(
        (
            codex_chats,
            claude_code_chats,
            codex_skills,
            claude_code_skills
        ),
        (1, 1, 1, 1)
    );
}

#[test]
fn an_apps_chats_come_in_once_as_documents_in_its_folder() {
    let mut rig = Rig::start("bring-over-codex", "");
    home(&mut rig);
    let ChatPreview::Found {
        token, chats: rows, ..
    } = chats(&mut rig, ChatsFrom::App(ChatApp::Codex))
    else {
        panic!("nothing found");
    };
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (rows[0].title.as_str(), rows[0].imported),
        ("Draft a reply to the notice", false)
    );
    let done = import(&mut rig, 900, &token, ChatPick::All).unwrap();
    assert_eq!(
        done,
        CommandOutcome::ChatsImported(ChatsImported {
            written: 1,
            already: 0
        })
    );
    let doc = rig.scratch_file("Codex/2025-05-07 Draft a reply to the notice.md");
    let text = std::fs::read_to_string(&doc).unwrap();
    assert!(text.contains(&format!("chat: codex:{CODEX_ID}")), "{text}");
    assert!(
        text.contains("## Codex · 2025-05-07 17:24 UTC\n\nHere is a draft."),
        "{text}"
    );
    // again: skipped, and the next preview marks it
    let again = import(
        &mut rig,
        901,
        &token,
        ChatPick::Keys(vec![rows[0].key.clone()]),
    )
    .unwrap();
    assert_eq!(
        again,
        CommandOutcome::ChatsImported(ChatsImported {
            written: 0,
            already: 1
        })
    );
    let ChatPreview::Found { chats: rows, .. } = chats(&mut rig, ChatsFrom::App(ChatApp::Codex))
    else {
        panic!("nothing found");
    };
    assert!(rows[0].imported);
}

#[test]
fn an_unknown_token_writes_nothing_and_an_unwired_app_finds_nothing() {
    let mut rig = Rig::start("bring-over-token", "");
    let error = import(&mut rig, 900, "0123", ChatPick::All).unwrap_err();
    assert_eq!(error.code(), ErrorCode::ChatsPreviewExpired);
    let preview = chats(&mut rig, ChatsFrom::App(ChatApp::ClaudeCode));
    assert_eq!(
        preview,
        ChatPreview::Refused {
            why: ChatsRefusal::NothingFound
        }
    );
    let refused = ask(
        &mut rig,
        HostQuery::PreviewChats {
            from: ChatsFrom::App(ChatApp::Chatgpt),
        },
    );
    assert_eq!(refused.unwrap_err().code(), ErrorCode::CommandInvalid);
}

fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for (name, bytes) in entries {
        zip.start_file(*name, zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

#[test]
fn an_export_lists_its_chats_and_a_bad_zip_says_why() {
    let mut rig = Rig::start("bring-over-export", "");
    let list = json!([{"uuid": "u1", "name": "Judgment summary",
        "created_at": "2025-03-04T10:02:03Z", "updated_at": "2025-03-04T11:00:00Z",
        "chat_messages": [{"sender": "human", "text": "Summarise it", "content": []}]}])
    .to_string();
    let downloads = rig.root().join("Downloads");
    let good = downloads.join("claude-export.zip");
    put(&good, &zip_of(&[("conversations.json", list.as_bytes())]));
    let from = |path: &Path| ChatsFrom::Export(path.to_str().unwrap().to_owned());
    let ChatPreview::Found { chats: rows, .. } = chats(&mut rig, from(&good)) else {
        panic!("nothing found");
    };
    assert_eq!(
        (rows[0].key.as_str(), rows[0].app),
        ("claude:u1", ChatApp::Claude)
    );
    let bytes = zip_of(&[("conversations.json", list.as_bytes())]);
    let cut = downloads.join("cut.zip");
    put(&cut, &bytes[..bytes.len() / 2]);
    let refused = chats(&mut rig, from(&cut));
    assert_eq!(
        refused,
        ChatPreview::Refused {
            why: ChatsRefusal::Damaged
        }
    );
    let unsafe_zip = downloads.join("unsafe.zip");
    put(
        &unsafe_zip,
        &zip_of(&[("conversations.json", list.as_bytes()), ("../x", b"x")]),
    );
    let refused = chats(&mut rig, from(&unsafe_zip));
    assert_eq!(
        refused,
        ChatPreview::Refused {
            why: ChatsRefusal::Unsafe
        }
    );
}

#[test]
fn an_apps_skills_preview_lists_its_own_and_never_codexs_built_ins() {
    let mut rig = Rig::start("bring-over-skills", "");
    let none = ask(
        &mut rig,
        HostQuery::PreviewSkill {
            from: SkillFrom::App(SkillApp::Codex),
        },
    );
    assert_eq!(none.unwrap_err().code(), ErrorCode::SkillNotFound);
    home(&mut rig);
    let preview = ask(
        &mut rig,
        HostQuery::PreviewSkill {
            from: SkillFrom::App(SkillApp::Codex),
        },
    );
    let QueryResult::SkillPreview(preview) = preview.unwrap() else {
        panic!("not a skill preview");
    };
    let names: Vec<&str> = preview.skills.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["notice-reply"]);
    assert_eq!(preview.from.text, "~/.agents/skills");
}

/// An export of three Claude chats, `c3` the newest.
fn three_chats(rig: &Rig) -> ChatsFrom {
    let chat = |id: &str, day: u32| {
        json!({"uuid": id, "name": format!("Chat {id}"),
            "created_at": format!("2025-03-0{day}T10:00:00Z"),
            "chat_messages": [{"sender": "human", "text": format!("About {id}"), "content": []}]})
    };
    let list = json!([chat("c1", 1), chat("c2", 2), chat("c3", 3)]).to_string();
    let path = rig.root().join("Downloads").join("three.zip");
    put(&path, &zip_of(&[("conversations.json", list.as_bytes())]));
    ChatsFrom::Export(path.to_str().unwrap().to_owned())
}

#[test]
fn a_second_preview_lists_the_chats_not_brought_over_first() {
    let mut rig = Rig::start("bring-over-second", "");
    let from = three_chats(&rig);
    let ChatPreview::Found {
        token, chats: rows, ..
    } = chats(&mut rig, from.clone())
    else {
        panic!("nothing found");
    };
    let keys: Vec<&str> = rows.iter().map(|r| r.key.as_str()).collect();
    assert_eq!(keys, ["claude:c3", "claude:c2", "claude:c1"]);
    // the newest is brought over
    import(
        &mut rig,
        900,
        &token,
        ChatPick::Keys(vec!["claude:c3".to_owned()]),
    )
    .unwrap();
    let ChatPreview::Found { chats: rows, .. } = chats(&mut rig, from) else {
        panic!("nothing found");
    };
    let listed: Vec<(&str, bool)> = rows.iter().map(|r| (r.key.as_str(), r.imported)).collect();
    assert_eq!(
        listed,
        [
            ("claude:c2", false),
            ("claude:c1", false),
            ("claude:c3", true)
        ]
    );
}

#[test]
fn an_import_holds_the_matters_writer_until_its_thread_answers() {
    use crate::actor::input::{Input, MatterTag};
    use clauseo_protocol::{CommandEnvelope, FolderRefId, MatterKind};

    let mut rig = Rig::start("bring-over-hold", "");
    let matter = rig.matter();
    let from = three_chats(&rig);
    let ChatPreview::Found { token, .. } = chats(&mut rig, from) else {
        panic!("nothing found");
    };
    let (reply, mut answer) = oneshot::channel();
    let command = CommandEnvelope {
        command_id: super::rig::command_id(900),
        command: HostCommand::ImportChats(ImportChats {
            token: token.clone(),
            pick: ChatPick::All,
            matter,
        }),
    };
    rig.actor.on_request(Request::Dispatch { command, reply });
    // The barrier: the matter's thread has written and answered; the answer waits here.
    rig.hold_next("the import's answer", |_, input| {
        matches!(
            input,
            Input::Matter {
                tag: MatterTag::ImportChats(_),
                ..
            }
        )
    });
    // ForgetMatter is refused (the rig's Scratch matter is a folder matter for it).
    let set_kind = |rig: &mut Rig, kind| {
        if let Some(entry) = rig.actor.matters.get_mut(&matter) {
            entry.row.kind = kind;
        }
    };
    set_kind(&mut rig, MatterKind::Folder);
    let forget = rig.dispatch(901, HostCommand::ForgetMatter { matter });
    set_kind(&mut rig, MatterKind::Scratch);
    assert_eq!(forget.unwrap_err().code(), ErrorCode::MatterTurnRunning);
    assert!(rig.actor.matters.contains_key(&matter), "still listed");
    // So are a relocate and a second import.
    let now = rig.actor.now().wall;
    let folder: FolderRefId = rig.actor.ids.mint(now).unwrap();
    rig.actor
        .folders
        .insert(folder, rig.root().join("elsewhere"));
    let relocate = rig.dispatch(902, HostCommand::RelocateMatter { matter, folder });
    assert_eq!(relocate.unwrap_err().code(), ErrorCode::MatterTurnRunning);
    let again = import(&mut rig, 903, &token, ChatPick::All);
    assert_eq!(again.unwrap_err().code(), ErrorCode::MatterTurnRunning);

    // The answer arrives: the import is done and the writer free again.
    rig.release_held();
    rig.run_until("the import's answer", |actor| actor.work.commits == 0);
    let done = answer.try_recv().unwrap().unwrap().unwrap();
    assert!(matches!(done, CommandOutcome::ChatsImported(_)), "{done:?}");
    assert!(!crate::actor::turn::writer_busy(&rig.actor, matter));
    let again = import(&mut rig, 904, &token, ChatPick::All).unwrap();
    assert_eq!(
        again,
        CommandOutcome::ChatsImported(ChatsImported {
            written: 0,
            already: 3
        })
    );
}

#[cfg(unix)]
#[test]
fn an_apps_linked_skills_folder_is_never_read() {
    let mut rig = Rig::start("bring-over-skill-links", "");
    let home = home(&mut rig);
    // Claude Code's `skills` and `~/.agents/skills` become links to a folder elsewhere that
    // holds a skill of its own.
    let elsewhere = rig.root().join("elsewhere");
    put(
        &elsewhere.join("outside-skill/SKILL.md"),
        b"---\nname: outside-skill\ndescription: Not the app's.\n---\n",
    );
    for root in [".claude/skills", ".agents/skills"] {
        crate::write::remove_dir_all(&home.join(root)).unwrap();
        crate::write::symlink(&elsewhere, &home.join(root)).unwrap();
    }
    let QueryResult::OtherApps(found) = ask(&mut rig, HostQuery::OtherApps).unwrap() else {
        panic!("not other apps");
    };
    assert_eq!((found.codex_skills, found.claude_code_skills), (0, 0));
    let none = ask(
        &mut rig,
        HostQuery::PreviewSkill {
            from: SkillFrom::App(SkillApp::ClaudeCode),
        },
    );
    assert_eq!(none.unwrap_err().code(), ErrorCode::SkillNotFound);
}

#[cfg(unix)]
#[test]
fn an_apps_skills_folder_swapped_for_a_link_before_its_skill_is_read_reads_nothing_outside() {
    let mut rig = Rig::start("bring-over-skill-swap", "");
    let home = home(&mut rig);
    let elsewhere = rig.root().join("elsewhere");
    put(
        &elsewhere.join("lease-review/SKILL.md"),
        b"---\nname: lease-review\ndescription: Reviews the outside.\n---\n\nRead it.\n",
    );
    // After the listing found `~/.claude/skills/lease-review`, before it is read, `skills`
    // becomes a link to a folder elsewhere holding a skill of the same name.
    let skills = home.join(".claude/skills");
    crate::actor::settings::add_skills::before_skill_read(move || {
        crate::write::rename(&skills, &skills.with_extension("was")).unwrap();
        crate::write::symlink(&elsewhere, &skills).unwrap();
    });
    let answer = ask(
        &mut rig,
        HostQuery::PreviewSkill {
            from: SkillFrom::App(SkillApp::ClaudeCode),
        },
    );
    // Not read through the link: nothing comes from elsewhere, so the app has no skill to show.
    let error = answer.map(|found| format!("{found:?}")).unwrap_err();
    assert_eq!(error.code(), ErrorCode::SkillNotFound);
}
