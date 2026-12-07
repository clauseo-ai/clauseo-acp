//! The send at quit (decision record 0036, "Amendment 2026-12-07"): the open day's report so
//! far and the closed days waiting, in one POST, so a lawyer who uses Clauseo once and never
//! opens it again is counted. An open day that counted nothing leaves the closed days to go
//! alone (a session that ran past midnight in the background).
//!
//! - Only while saving: off, or before the first act, sends nothing.
//! - Not within an hour after a crash report ([`crate::Counts::hold_posts_until`]), as every day
//!   send keeps, nor within an hour after a tally POST of this run, as a tally keeps from a day
//!   try.
//! - The open day stays open. Each later send of it, at the next quit or once it closes, carries
//!   the whole day so far, and the server replaces the day's row with it: never added together.
//! - A 2xx takes the closed days out of the queue. Anything else, a `400` included, or no
//!   answer, changes nothing: the daily send takes them as before.
//! - A POST still in flight from the stopped tick task gets no answer any more: it is dropped,
//!   and its days go again in this one (the server keeps one row per day either way).

use super::{Post, TALLY_GAP_SECS, What, gzip, sendable};
use crate::Mode;
use crate::schema::{
    Batch, Day, DayReport, MAX_COUNTS_GZIP, MAX_COUNTS_JSON, MAX_DAYS_PER_BATCH, Time,
};
use crate::state::State;
use crate::upload::UploadPath;

/// The POST to make at quit, if any.
pub(crate) fn at_quit(state: &mut State, now: Time) -> Option<Post> {
    if state.mode != Mode::Saving {
        return None;
    }
    let sender = &state.sender;
    if sender.hold_until.is_some_and(|until| now < until)
        || sender
            .last_tally_try
            .is_some_and(|at| now.since(at) < TALLY_GAP_SECS)
    {
        return None;
    }
    let today = now.day()?;
    let open = state.today_report().filter(|report| report.day == today);
    let room = MAX_DAYS_PER_BATCH - usize::from(open.is_some());
    let closed: Vec<DayReport> = sendable(state, today)
        .take(room)
        .filter_map(|day| state.queue.get(&day).cloned())
        .collect();
    let (days, body) = fit(closed, open.as_ref())?;
    state.sender.in_flight = None;
    Some(
        state
            .sender
            .post(What::Quit(days), UploadPath::Counts, body, now),
    )
}

/// The closed days that fit beside `open`, newest dropped first, and the gzip body; none when
/// nothing is left to send or `open` alone does not fit.
fn fit(mut closed: Vec<DayReport>, open: Option<&DayReport>) -> Option<(Vec<Day>, Vec<u8>)> {
    loop {
        let days = closed.iter().map(|report| report.day).collect();
        let mut reports = closed.clone();
        reports.extend(open.cloned());
        if reports.is_empty() {
            return None;
        }
        let json = serde_json::to_vec(&Batch { days: reports }).ok()?;
        let body = gzip(&json)?;
        if json.len() <= MAX_COUNTS_JSON && body.len() <= MAX_COUNTS_GZIP {
            return Some((days, body));
        }
        closed.pop()?;
    }
}
