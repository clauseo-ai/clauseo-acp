//! `PreviewBringIn` and `BringIn` through the actor (`actor/bring_in.rs`): a preview plans a
//! file from outside the matter, `BringIn` asks the confirm, then copies it into the matter's
//! folder on the matter's thread, and its token works once; a Cancel (or no confirm wired)
//! copies nothing; it is refused while a turn runs, also one that started while the confirm was
//! open, and for a token the host never gave; a preview naming no path is refused as it
//! arrives; a copy that fails after some items came in names them on the wire; the instruction
//! files refused are the sandbox's.

use clauseo_protocol::{
    BringInPlan, BringInPreview, CommandOutcome, ErrorCode, HostCommand, HostQuery, Principal,
    QueryResult,
};
use std::sync::{Arc, Mutex, mpsc};

use futures::channel::oneshot;

use super::rig::Rig;
use crate::actor::input::Request;
use crate::error::Error;
use crate::{BringInAsk, BringInConfirm};

/// A confirm that answers `allow`, after `wait` sends when given, and keeps what it was asked.
pub(super) struct Answers {
    allow: bool,
    wait: Option<Mutex<mpsc::Receiver<()>>>,
    pub(super) asked: Mutex<Vec<BringInAsk>>,
}

impl BringInConfirm for Answers {
    fn confirm(&self, ask: &BringInAsk) -> bool {
        self.asked.lock().unwrap().push(ask.clone());
        if let Some(wait) = &self.wait {
            let _sent = wait.lock().unwrap().recv();
        }
        self.allow
    }
}

pub(super) fn answers(allow: bool) -> Arc<Answers> {
    Arc::new(Answers {
        allow,
        wait: None,
        asked: Mutex::new(Vec::new()),
    })
}

/// A folder outside the rig's data folder and every matter, holding `Lease.pdf`. Named, since
/// `tempdir`'s own `.tmp` names are hidden, which a bring-in refuses.
pub(super) fn desktop() -> tempfile::TempDir {
    let dir = tempfile::Builder::new().prefix("desk").tempdir().unwrap();
    crate::write::write_file(&dir.path().join("Lease.pdf"), b"the lease").unwrap();
    dir
}

fn preview(rig: &mut Rig, from: Vec<String>) -> Result<QueryResult, Error> {
    let (reply, answer) = oneshot::channel();
    let query = HostQuery::PreviewBringIn {
        matter: rig.matter(),
        from,
    };
    let principal = Principal::LocalDesktop;
    rig.actor.on_request(Request::Query {
        principal,
        query,
        reply,
    });
    // answered from a task of the pool, off the actor: no input comes
    rig.run_tasks_until("the preview", answer).unwrap()
}

/// The rig, with a home folder of its own: the real one is never read, and on Windows the temp
/// folder sits in the real home's `AppData`, which a bring-in refuses.
pub(super) fn rig(test: &str, confirm: Option<Arc<Answers>>) -> Rig {
    let mut rig = Rig::start(test, "");
    rig.actor.home = Some(rig.root().join("home"));
    rig.actor.wiring.bring_in_confirm = confirm.map(|c| c as Arc<dyn BringInConfirm>);
    rig
}

fn ready(rig: &mut Rig, path: &std::path::Path) -> BringInPreview {
    let from = vec![path.to_str().unwrap().to_owned()];
    let answer = preview(rig, from).unwrap();
    let QueryResult::BringInPreview(preview) = answer else {
        panic!("{answer:?}");
    };
    preview
}

pub(super) fn bring_in(rig: &mut Rig, n: u128, token: &str) -> Result<CommandOutcome, Error> {
    let command = HostCommand::BringIn {
        matter: rig.matter(),
        token: token.to_owned(),
    };
    rig.dispatch(n, command)
}

#[test]
fn a_previewed_file_comes_into_the_matter_once_and_the_original_stays() {
    let confirm = answers(true);
    let mut rig = rig("bring-in-copies", Some(Arc::clone(&confirm)));
    let desk = desktop();
    let preview = ready(&mut rig, &desk.path().join("Lease.pdf"));
    assert_eq!(preview.items.len(), 1);
    assert_eq!(preview.items[0].name, "Lease.pdf");
    let BringInPlan::Ready { to, files, .. } = &preview.items[0].plan else {
        panic!("{preview:?}");
    };
    assert_eq!((to.as_str(), *files), ("Lease.pdf", 1));
    assert!(
        !rig.scratch_file("Lease.pdf").exists(),
        "nothing copied by a preview"
    );

    assert_eq!(
        bring_in(&mut rig, 900, preview.token.as_deref().unwrap()).unwrap(),
        CommandOutcome::Done
    );
    let asked = confirm.asked.lock().unwrap().clone();
    assert_eq!(asked.len(), 1);
    let item = &asked[0].items[0];
    assert_eq!(
        (item.to.as_str(), item.files, item.folder),
        ("Lease.pdf", 1, false)
    );
    assert_eq!(
        std::fs::read(rig.scratch_file("Lease.pdf")).unwrap(),
        b"the lease"
    );
    assert!(desk.path().join("Lease.pdf").exists());

    let again = bring_in(&mut rig, 901, preview.token.as_deref().unwrap()).unwrap_err();
    assert_eq!(again.code(), ErrorCode::MatterBringInStale);
    rig.finish();
}

#[test]
fn a_bring_in_is_refused_while_a_turn_runs_and_copies_nothing() {
    let mut rig = rig("bring-in-turn", Some(answers(true)));
    let desk = desktop();
    let preview = ready(&mut rig, &desk.path().join("Lease.pdf"));
    let thread = rig.thread();
    rig.running_turn(thread);
    let refused = bring_in(&mut rig, 900, preview.token.as_deref().unwrap()).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::MatterTurnRunning);
    assert!(!rig.scratch_file("Lease.pdf").exists());
    rig.finish();
}

#[test]
fn a_token_the_host_never_gave_is_stale_and_a_preview_of_nothing_is_invalid() {
    let mut rig = rig("bring-in-refused", Some(answers(true)));
    let unknown = bring_in(&mut rig, 900, "0190aaaa-0000-7000-8000-000000000000").unwrap_err();
    assert_eq!(unknown.code(), ErrorCode::MatterBringInStale);
    let nothing = preview(&mut rig, Vec::new()).unwrap_err();
    assert_eq!(nothing.code(), ErrorCode::CommandInvalid);
    // a path inside the matter itself plans as refused and gives no token
    rig.write_file("Notes.txt", "notes");
    let notes = rig.scratch_file("Notes.txt");
    let inside = ready(&mut rig, &notes);
    assert_eq!(inside.token, None);
    assert!(
        matches!(inside.items[0].plan, BringInPlan::Refused { .. }),
        "{inside:?}"
    );
    rig.finish();
}

#[test]
fn a_cancel_or_no_confirm_at_all_copies_nothing() {
    for (test, confirm) in [
        ("bring-in-cancel", Some(answers(false))),
        ("bring-in-unwired", None),
    ] {
        let mut rig = rig(test, confirm);
        let desk = desktop();
        let preview = ready(&mut rig, &desk.path().join("Lease.pdf"));
        let declined = bring_in(&mut rig, 900, preview.token.as_deref().unwrap()).unwrap_err();
        assert_eq!(declined.code(), ErrorCode::MatterBringInDeclined, "{test}");
        assert!(!rig.scratch_file("Lease.pdf").exists(), "{test}");
        rig.finish();
    }
}

#[test]
fn a_turn_that_starts_while_the_confirm_is_open_refuses_the_copy() {
    let (release, wait) = mpsc::channel();
    let confirm = Arc::new(Answers {
        allow: true,
        wait: Some(Mutex::new(wait)),
        asked: Mutex::new(Vec::new()),
    });
    let mut rig = rig("bring-in-turn-meanwhile", Some(confirm));
    let desk = desktop();
    let preview = ready(&mut rig, &desk.path().join("Lease.pdf"));
    let thread = rig.thread();
    let (reply, mut answer) = oneshot::channel();
    let command = clauseo_protocol::CommandEnvelope {
        command_id: super::rig::command_id(900),
        command: HostCommand::BringIn {
            matter: rig.matter(),
            token: preview.token.unwrap(),
        },
    };
    rig.actor.on_request(Request::Dispatch { command, reply });
    // the dialog is open: a turn starts, then the lawyer allows
    rig.running_turn(thread);
    release.send(()).unwrap();
    let mut got = None;
    rig.run_until("the bring-in's answer", |_| {
        if let Ok(Some(result)) = answer.try_recv() {
            got = Some(result);
        }
        got.is_some()
    });
    let refused = got.unwrap().unwrap_err();
    assert_eq!(refused.code(), ErrorCode::MatterTurnRunning);
    assert!(!rig.scratch_file("Lease.pdf").exists());
    rig.finish();
}

#[test]
fn a_copy_failed_after_some_came_in_names_them_on_the_wire() {
    let mut rig = rig("bring-in-partly", Some(answers(true)));
    let desk = desktop();
    crate::write::write_file(&desk.path().join("Will.pdf"), b"the will").unwrap();
    let from = ["Lease.pdf", "Will.pdf"].map(|name| desk.path().join(name).display().to_string());
    let answer = preview(&mut rig, from.to_vec()).unwrap();
    let QueryResult::BringInPreview(preview) = answer else {
        panic!("{answer:?}");
    };
    // the second copy's name is taken after the check, before the copies move into place
    let in_way = rig.scratch_file("Will.pdf");
    clauseo_matters::test_support::before_bring_in_copy(move || {
        crate::write::write_file(&in_way, b"the lawyer's own").unwrap();
    });
    let failed = bring_in(&mut rig, 900, preview.token.as_deref().unwrap()).unwrap_err();
    let wire = failed.to_wire();
    assert_eq!(wire.code(), ErrorCode::MatterBringInFailed, "{failed}");
    let placed: Vec<&str> = wire
        .files()
        .iter()
        .map(clauseo_protocol::MatterPath::as_str)
        .collect();
    assert_eq!(placed, ["Lease.pdf"]);
    assert_eq!(
        std::fs::read(rig.scratch_file("Lease.pdf")).unwrap(),
        b"the lease"
    );
    assert_eq!(
        std::fs::read(rig.scratch_file("Will.pdf")).unwrap(),
        b"the lawyer's own"
    );
    rig.finish();
}

/// The instruction files a bring-in refuses are the sandbox's protected names that are no
/// hidden name, and Codex's `AGENTS.override.md`, which the sandbox does not protect yet.
#[test]
fn a_bring_in_refuses_every_instruction_file_the_sandbox_protects() {
    let mut protected: Vec<&str> = clauseo_sandbox::PROTECTED_NAMES
        .into_iter()
        .filter(|name| !name.starts_with('.'))
        .chain(["AGENTS.override.md"])
        .collect();
    let mut refused = clauseo_matters::BRING_IN_INSTRUCTION_FILES.to_vec();
    protected.sort_unstable();
    refused.sort_unstable();
    assert_eq!(refused, protected);
}
