//! "Bring over from other apps" (decision record 0066) at the bridge: the settings window reads
//! what other apps keep and lists an app's chats; it lists an export's chats only at a path this
//! run's picker returned to it; it sends `ImportChats`, which `main` may not; and it makes a
//! matter for the chats only in a new folder. The main window reads none of it and opens
//! neither the export picker nor the imported chats' folder picker.

use serde_json::json;

use super::*;
use crate::commands::{PickWhat, admit_pick};

fn read(body: serde_json::Value) -> HostQuery {
    serde_json::from_value(body).unwrap()
}

#[test]
fn an_exports_chats_are_read_only_at_a_path_the_picker_returned() {
    let scratch = Scratch::new("admit-bring-over-export", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let path = scratch.path().join("Downloads").join("export.zip");
    let path = path.to_str().unwrap().to_owned();
    let query = read(json!({"preview_chats": {"from": {"export": path}}}));
    let refused = block_on(bridge.query(SETTINGS, query.clone())).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::CommandInvalid);
    // picked by the main window: not this window's
    bridge
        .exports_picked
        .lock()
        .unwrap()
        .insert((MAIN.to_owned(), path.clone()));
    let refused = block_on(bridge.query(SETTINGS, query.clone())).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::CommandInvalid);
    bridge
        .exports_picked
        .lock()
        .unwrap()
        .insert((SETTINGS.to_owned(), path));
    // admitted: the host answers (no such file: nothing found), not the bridge
    let answer = block_on(bridge.query(SETTINGS, query)).unwrap();
    assert!(matches!(answer, QueryResult::ChatPreview(_)), "{answer:?}");
    for body in [
        json!("other_apps"),
        json!({"preview_chats": {"from": {"app": "codex"}}}),
    ] {
        let answer = block_on(bridge.query(SETTINGS, read(body.clone())));
        assert!(answer.is_ok(), "{body}: {answer:?}");
    }
}

#[test]
fn import_chats_comes_from_settings_only_and_its_matter_only_in_a_new_folder() {
    let scratch = Scratch::new("admit-bring-over-import", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let matter = clauseo_protocol::MatterId::new(Uuid::now_v7()).unwrap();
    let import: HostCommand = serde_json::from_value(
        json!({"import_chats": {"token": "t", "pick": "all", "matter": matter}}),
    )
    .unwrap();
    assert!(bridge.admit(SETTINGS, &import).is_ok());
    let refused = bridge.admit(MAIN, &import).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::CommandInvalid);
    let create = |source: serde_json::Value| -> HostCommand {
        serde_json::from_value(
            json!({"create_matter": {"name": "Imported chats", "source": source}}),
        )
        .unwrap()
    };
    assert!(
        bridge
            .admit(SETTINGS, &create(json!("default_location")))
            .is_ok()
    );
    for source in [
        json!("sample"),
        json!({"existing_folder": {"folder": Uuid::now_v7()}}),
    ] {
        let refused = bridge.admit(SETTINGS, &create(source.clone())).unwrap_err();
        assert_eq!(refused.code(), ErrorCode::CommandInvalid, "{source}");
    }
}

#[test]
fn the_main_window_reads_no_other_apps_chats_or_skills_and_opens_no_export_picker() {
    let scratch = Scratch::new("admit-bring-over-main", &[]);
    let host = scratch.start(Vec::new());
    let bridge = host.bridge();
    let path = scratch.path().join("export.zip");
    let path = path.to_str().unwrap().to_owned();
    // even a path picked for the main window is not read there
    bridge
        .exports_picked
        .lock()
        .unwrap()
        .insert((MAIN.to_owned(), path.clone()));
    for body in [
        json!("other_apps"),
        json!({"preview_chats": {"from": {"app": "codex"}}}),
        json!({"preview_chats": {"from": {"export": path}}}),
        json!({"preview_skill": {"from": {"app": "claude_code"}}}),
    ] {
        let refused = block_on(bridge.query(MAIN, read(body.clone()))).unwrap_err();
        assert_eq!(refused.code(), ErrorCode::CommandInvalid, "{body}");
    }
    for what in [PickWhat::Export, PickWhat::MatterFolder] {
        let refused = admit_pick(MAIN, what).unwrap_err();
        assert_eq!(refused.code(), ErrorCode::CommandInvalid, "{what:?}");
        assert!(admit_pick(SETTINGS, what).is_ok(), "{what:?}");
    }
    assert!(admit_pick(MAIN, PickWhat::Skill).is_ok());
}
