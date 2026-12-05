//! `PickBringIn`: the native file picker (`HostConfig::with_bring_in_picker`), opened on a
//! thread of its own so the actor never waits on the lawyer, then the files chosen previewed as
//! `PreviewBringIn` previews named paths. The preview keeps its items as the picker's, so
//! `BringIn` copies them with no second confirm: the page can't fill the picker, and a token
//! names only what the host kept under it. One picker at a time; a path that is not UTF-8 is
//! left out (the wire carries text).

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use clauseo_matters::{BringInPlace, plan_bring_in};
use clauseo_protocol::{
    BRING_IN_SOURCES_MAX, BringInPicked, ErrorCode, MatterId, MatterKind, QueryResult,
};

use super::super::Actor;
use super::super::input::Reply;
use super::{answer, fences};
use crate::error::Error;

/// `matter.bring_in_declined`, for a pick that never opened.
fn declined(why: &str) -> Error {
    Error::refused(ErrorCode::MatterBringInDeclined, why.to_owned())
}

/// Clears the open flag when the picker's thread ends, or unwinds.
struct Open(Arc<AtomicBool>);

impl Drop for Open {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// `PickBringIn`: opens the picker for `matter` and answers `QueryResult::BringInPicked`.
pub(in crate::actor) fn pick(actor: &mut Actor, matter: MatterId, reply: Reply<QueryResult>) {
    let started = (|| {
        let row = &actor.check_matter(matter)?.row;
        let name = (row.kind != MatterKind::Scratch).then(|| row.name.clone());
        let picker = actor
            .wiring
            .bring_in_picker
            .clone()
            .ok_or_else(|| declined("no file picker is wired"))?;
        let fences = fences(actor, matter)?;
        let token: uuid::Uuid = actor.ids.mint(actor.now().wall)?;
        Ok((name, picker, fences, token.to_string()))
    })();
    let (name, picker, fences, token) = match started {
        Ok(started) => started,
        Err(error) => {
            let _gone = reply.send(Err(error));
            return;
        }
    };
    let kept = actor.bring_ins.clone();
    if kept.1.swap(true, Ordering::AcqRel) {
        let _gone = reply.send(Err(declined("a file picker is open already")));
        return;
    }
    let open = Open(Arc::clone(&kept.1));
    let clock = Arc::clone(&actor.clock);
    let spawned = std::thread::Builder::new()
        .name("clauseo-bring-in-pick".to_owned())
        .spawn(move || {
            let _open = open;
            let picked = match picker.pick(name.as_deref()) {
                None => BringInPicked::Cancelled,
                Some(paths) => {
                    let from: Vec<String> = paths
                        .iter()
                        .filter_map(|path| path.to_str().map(str::to_owned))
                        .collect();
                    if from.len() < paths.len() {
                        tracing::warn!(
                            left_out = paths.len() - from.len(),
                            "a picked path is not UTF-8"
                        );
                    }
                    if from.is_empty() {
                        BringInPicked::Cancelled
                    } else if from.len() > BRING_IN_SOURCES_MAX {
                        BringInPicked::TooMany {
                            picked: u32::try_from(from.len()).unwrap_or(u32::MAX),
                        }
                    } else {
                        let place = BringInPlace {
                            settings: &fences.settings,
                            folder: &fences.folder,
                            refused: &fences.refused,
                            others: &fences.others,
                            home: fences.home.as_deref(),
                        };
                        let planned = plan_bring_in(&place, &from);
                        let at = clock.now().wall.as_millis();
                        BringInPicked::Picked(answer(&kept, matter, token, at, planned, true))
                    }
                }
            };
            let _gone = reply.send(Ok(QueryResult::BringInPicked(picked)));
        });
    // The closure, the reply and the flag's guard with it, dropped unrun: the query hears the
    // reply gone, and the flag is clear again.
    if let Err(error) = spawned {
        tracing::error!(%error, "the file picker's thread did not start");
    }
}
