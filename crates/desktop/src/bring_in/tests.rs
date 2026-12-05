use std::path::PathBuf;

use clauseo_host::{BringInAsk, BringInAskItem, BringInConfirm};
use clauseo_protocol::Language;
use tauri::{DragDropEvent, PhysicalPosition};

use super::words::{EN, HI};
use super::{BringInWords, Drawer, NativeConfirm, script};
use crate::dialogs::BoxFuture;

fn ask() -> BringInAsk {
    BringInAsk {
        matter: "Sharma v. State".to_owned(),
        items: vec![
            BringInAskItem {
                // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
                from: "/Users/mehra/Desktop/Lease.pdf".to_owned(),
                to: "Lease.pdf".to_owned(),
                folder: false,
                files: 1,
            },
            BringInAskItem {
                // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
                from: "/Users/mehra/Desktop/Exhibits".to_owned(),
                to: "Exhibits".to_owned(),
                folder: true,
                files: 12,
            },
            BringInAskItem {
                // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
                from: "/Users/mehra/Desktop/Bank".to_owned(),
                to: "Bank".to_owned(),
                folder: true,
                files: 1,
            },
        ],
    }
}

#[test]
fn the_words_name_the_matter_and_each_item_by_its_full_path() {
    let words = BringInWords::new(&ask(), Language::En);
    assert_eq!(words.title, "Bring a copy into “Sharma v. State”?");
    assert_eq!(
        words.message,
        format!(
            "{}\n\n“/Users/mehra/Desktop/Lease.pdf”\n“/Users/mehra/Desktop/Exhibits”, a folder \
             with 12 files\n“/Users/mehra/Desktop/Bank”, a folder with 1 file",
            EN.message
        )
    );
    assert_eq!(
        (words.ok.as_str(), words.cancel.as_str()),
        ("Bring in", "Cancel")
    );
    let hindi = BringInWords::new(&ask(), Language::Hi);
    assert_eq!(hindi.title, "“Sharma v. State” में एक कॉपी लाएँ?");
    assert!(
        hindi
            .message
            .contains("“/Users/mehra/Desktop/Exhibits”, 12 फ़ाइलों वाला फ़ोल्डर")
    );
    assert_eq!(hindi.ok, "ले आएँ");
}

/// Every word here, in both languages, appears verbatim in its review home, under its id
/// (BRING-30 on, in the table's order), so what the reviewers read is what Rust draws.
#[test]
fn the_words_are_the_reviewed_copy() {
    let registry = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../ui/app/src/review/auto/registry-uc-bring-in-confirm.tsx");
    let registry = std::fs::read_to_string(&registry).unwrap();
    let column = |table: &super::words::Table| {
        [
            table.title,
            table.message,
            table.file,
            table.folder_one,
            table.folder_many,
            table.ok,
            table.cancel,
            table.picker_title,
            table.picker_title_quick,
        ]
    };
    for (n, (en, hi)) in (30..).zip(column(&EN).into_iter().zip(column(&HI))) {
        let id = format!("\"BRING-{n}\"");
        assert!(registry.contains(&id), "no {id}");
        for words in [en, hi] {
            let quoted = format!("\"{words}\"");
            assert!(registry.contains(&quoted), "{id} lacks {quoted}");
        }
    }
}

/// A drawer that answers `allow` and counts its dialogs.
struct Fake {
    allow: bool,
    drawn: std::sync::Mutex<Vec<BringInWords>>,
}

impl Drawer for Fake {
    fn language(&self) -> BoxFuture<'_, Language> {
        Box::pin(async { Language::En })
    }

    fn draw(&self, words: BringInWords) -> BoxFuture<'_, bool> {
        self.drawn.lock().unwrap().push(words);
        let allow = self.allow;
        Box::pin(async move { allow })
    }
}

#[test]
fn the_confirm_answers_what_the_lawyer_chose_and_draws_each_ask() {
    for allow in [true, false] {
        let confirm = NativeConfirm::new(Fake {
            allow,
            drawn: std::sync::Mutex::new(Vec::new()),
        });
        assert_eq!(confirm.confirm(&ask()), allow);
        assert_eq!(
            confirm.confirm(&ask()),
            allow,
            "the dialog closed: a second ask is drawn"
        );
        assert_eq!(confirm.drawer.drawn.lock().unwrap().len(), 2);
    }
}

#[test]
fn an_ask_while_a_dialog_is_open_is_declined_without_one() {
    let confirm = NativeConfirm::new(Fake {
        allow: true,
        drawn: std::sync::Mutex::new(Vec::new()),
    });
    *crate::bridge::lock(&confirm.open) = true;
    assert!(!confirm.confirm(&ask()));
    assert!(confirm.drawer.drawn.lock().unwrap().is_empty());
}

fn detail(js: &str) -> serde_json::Value {
    let start = js.find("{detail: ").unwrap() + "{detail: ".len();
    let end = js.rfind("}))").unwrap();
    serde_json::from_str(&js[start..end]).unwrap()
}

#[test]
fn a_drop_hands_the_page_its_paths_as_json_never_as_code() {
    // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
    let hostile = "/Users/m/x\"));alert(1);//\u{2028}</script>.pdf";
    let drop = DragDropEvent::Drop {
        // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
        paths: vec![PathBuf::from("/Users/m/Lease.pdf"), PathBuf::from(hostile)],
        position: PhysicalPosition::new(0.0, 0.0),
    };
    let js = script(&drop).unwrap();
    assert!(
        js.starts_with("window.dispatchEvent(new CustomEvent(\"clauseo-drop\""),
        "{js}"
    );
    assert_eq!(
        detail(&js),
        // unix-paths-ok: a path the dialog or the page shows as text; no path API reads it
        serde_json::json!({"paths": ["/Users/m/Lease.pdf", hostile]})
    );
    // the quote in the path is escaped inside the literal, so it can't end it
    assert!(!js.contains("x\"));alert"), "{js}");
}

#[test]
fn a_drag_says_when_files_are_over_the_window_and_a_move_says_nothing() {
    let enter = DragDropEvent::Enter {
        paths: vec![PathBuf::from("/a")],
        position: PhysicalPosition::new(0.0, 0.0),
    };
    let js = script(&enter).unwrap();
    assert!(js.contains("\"clauseo-drag\""));
    assert_eq!(detail(&js), serde_json::json!({"over": true}));
    assert_eq!(
        detail(&script(&DragDropEvent::Leave).unwrap()),
        serde_json::json!({"over": false})
    );
    let over = DragDropEvent::Over {
        position: PhysicalPosition::new(1.0, 1.0),
    };
    assert_eq!(script(&over), None);
}

#[test]
fn a_drop_of_many_hands_the_page_one_past_the_preview_limit() {
    let drop = DragDropEvent::Drop {
        paths: (0..40)
            .map(|n| PathBuf::from(format!("/p/{n}.pdf")))
            .collect(),
        position: PhysicalPosition::new(0.0, 0.0),
    };
    let paths = detail(&script(&drop).unwrap())["paths"]
        .as_array()
        .unwrap()
        .len();
    assert_eq!(paths, clauseo_protocol::BRING_IN_SOURCES_MAX + 1);
}
