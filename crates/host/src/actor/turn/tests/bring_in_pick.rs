//! `PickBringIn` through the actor (`actor/bring_in/pick.rs`): the files the picker returns are
//! previewed, and their token copies with no second confirm, while a token from
//! `PreviewBringIn` still asks it; a closed picker is `Cancelled`; more than 20 files is
//! `TooMany`; no picker wired is `matter.bring_in_declined`. The Scratch matter's picker gets no
//! row name: lawyers know it as Quick questions.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use clauseo_protocol::{
    BringInPicked, BringInPlan, CommandOutcome, ErrorCode, HostQuery, Principal, QueryResult,
};
use futures::channel::oneshot;

use super::bring_in::{answers, bring_in, desktop, rig};
use super::rig::Rig;
use crate::BringInPicker;
use crate::actor::input::Request;
use crate::error::Error;

/// A picker that returns `files`, or `None` for a closed picker, and keeps the names it showed.
struct Picks {
    files: Option<Vec<PathBuf>>,
    shown: Mutex<Vec<String>>,
}

impl BringInPicker for Picks {
    fn pick(&self, matter: Option<&str>) -> Option<Vec<PathBuf>> {
        self.shown
            .lock()
            .unwrap()
            .push(matter.unwrap_or("<quick questions>").to_owned());
        self.files.clone()
    }
}

fn picks(files: Option<Vec<PathBuf>>) -> Arc<Picks> {
    Arc::new(Picks {
        files,
        shown: Mutex::new(Vec::new()),
    })
}

fn pick(rig: &mut Rig) -> Result<QueryResult, Error> {
    let (reply, answer) = oneshot::channel();
    let query = HostQuery::PickBringIn {
        matter: rig.matter(),
    };
    rig.actor.on_request(Request::Query {
        principal: Principal::LocalDesktop,
        query,
        reply,
    });
    // answered from the picker's own thread: no input comes
    rig.run_tasks_until("the pick", answer).unwrap()
}

#[test]
fn picked_files_come_in_with_no_second_confirm_and_a_preview_still_asks_it() {
    // the confirm declines: only a token that asks it is stopped by it
    let confirm = answers(false);
    let mut rig = rig("bring-in-picked", Some(Arc::clone(&confirm)));
    let desk = desktop();
    let picker = picks(Some(vec![desk.path().join("Lease.pdf")]));
    rig.actor.wiring.bring_in_picker = Some(Arc::clone(&picker) as Arc<dyn BringInPicker>);

    let answer = pick(&mut rig).unwrap();
    let QueryResult::BringInPicked(BringInPicked::Picked(preview)) = answer else {
        panic!("{answer:?}");
    };
    assert!(
        matches!(&preview.items[0].plan, BringInPlan::Ready { to, .. } if to.as_str() == "Lease.pdf")
    );
    // the rig's matter is the Scratch matter: the picker gets no row name to show for it
    assert_eq!(
        *picker.shown.lock().unwrap(),
        ["<quick questions>"],
        "the picker opened once, over Quick questions"
    );
    let token = preview.token.unwrap();
    assert_eq!(
        bring_in(&mut rig, 900, &token).unwrap(),
        CommandOutcome::Done
    );
    assert!(
        confirm.asked.lock().unwrap().is_empty(),
        "no second confirm"
    );
    assert_eq!(
        std::fs::read(rig.scratch_file("Lease.pdf")).unwrap(),
        b"the lease"
    );

    // a typed or dropped path's preview still waits for the confirm, which declines it
    let from = vec![desk.path().join("Lease.pdf").to_str().unwrap().to_owned()];
    let (reply, answer) = oneshot::channel();
    rig.actor.on_request(Request::Query {
        principal: Principal::LocalDesktop,
        query: HostQuery::PreviewBringIn {
            matter: rig.matter(),
            from,
        },
        reply,
    });
    let QueryResult::BringInPreview(previewed) =
        rig.run_tasks_until("the preview", answer).unwrap().unwrap()
    else {
        panic!("not a preview");
    };
    let refused = bring_in(&mut rig, 901, previewed.token.as_deref().unwrap()).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::MatterBringInDeclined);
    assert_eq!(confirm.asked.lock().unwrap().len(), 1);
    rig.finish();
}

#[test]
fn a_closed_picker_is_cancelled_and_too_many_files_are_not_previewed() {
    let mut rig = rig("bring-in-pick-cancel", Some(answers(true)));
    rig.actor.wiring.bring_in_picker = Some(picks(None) as Arc<dyn BringInPicker>);
    assert_eq!(
        pick(&mut rig).unwrap(),
        QueryResult::BringInPicked(BringInPicked::Cancelled)
    );
    let desk = desktop();
    let many = (0..21)
        .map(|n| desk.path().join(format!("{n}.pdf")))
        .collect();
    rig.actor.wiring.bring_in_picker = Some(picks(Some(many)) as Arc<dyn BringInPicker>);
    assert_eq!(
        pick(&mut rig).unwrap(),
        QueryResult::BringInPicked(BringInPicked::TooMany { picked: 21 })
    );
    rig.finish();
}

#[test]
fn no_picker_wired_declines() {
    let mut rig = rig("bring-in-pick-none", Some(answers(true)));
    let refused = pick(&mut rig).unwrap_err();
    assert_eq!(refused.code(), ErrorCode::MatterBringInDeclined);
    rig.finish();
}
