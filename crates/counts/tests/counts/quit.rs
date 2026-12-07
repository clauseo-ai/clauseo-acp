//! The send at quit: the open day so far and the closed days waiting, in one POST, on a manual
//! clock and a fake `Upload`.

use clauseo_counts::schema::{Day, DayReport, Time, parse_batch};
use clauseo_counts::{Counts, UploadError, UploadPath, send_at_quit};
use futures::FutureExt as _;

use crate::support::*;

/// The send at quit at `now`, once the last tick has saved, as desktop's exit makes it.
fn quit(counts: &Counts, upload: &FakeUpload, now: Time) {
    counts.tick(now).unwrap();
    futures::executor::block_on(send_at_quit(counts, upload, now));
}

/// The days of the only POST `upload` saw, each with its `app_opened` count.
fn sent_days(upload: &FakeUpload) -> Vec<(Day, u16)> {
    let seen = upload.seen();
    assert_eq!(seen.len(), 1, "{seen:?}");
    batch_of(&seen[0])
        .days
        .iter()
        .map(|day| (day.day, cold(day)))
        .collect()
}

fn cold(report: &DayReport) -> u16 {
    let cells = serde_json::to_value(&report.cells).unwrap();
    let n = &cells["app_opened"][0]["n"];
    u16::try_from(n.as_u64().unwrap()).unwrap()
}

#[test]
fn quit_sends_the_open_day_with_the_closed_days_and_keeps_the_day_open() {
    let scratch = Scratch::new("quit-sends");
    let counts = saving(&scratch);
    fill_days(&counts, 2, 3);
    counts.bump(COLD);
    counts.bump(COLD);
    let upload = FakeUpload::answering(&[Ok(204)]);
    let now = at(4, 10 * HOUR);
    quit(&counts, &upload, now);

    let seen = upload.seen();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].path, UploadPath::Counts);
    // The Worker's own reader takes it, today included.
    parse_batch(&gunzip(&seen[0].body), day(4)).unwrap();
    assert_eq!(
        sent_days(&upload),
        vec![(day(2), 1), (day(3), 1), (day(4), 2)]
    );
    // The closed days are out of the queue; the open day stays open, on disk too.
    assert_eq!(counts.queued_days(), Vec::<Day>::new());
    assert_eq!(files(&counts_dir(&scratch).join("queue")).len(), 0);
    assert!(counts_dir(&scratch).join("today.json").exists());
    assert!(!counts.today().is_empty());
}

#[test]
fn the_same_day_sent_again_carries_the_whole_day_not_what_came_since() {
    let scratch = Scratch::new("quit-again");
    let counts = saving(&scratch);
    counts.tick(at(4, 9 * HOUR)).unwrap();
    counts.bump(COLD);
    let first = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &first, at(4, 10 * HOUR));
    assert_eq!(sent_days(&first), vec![(day(4), 1)]);
    drop(counts);

    // A second run the same day: the day reads back whole, and its next send holds all of it.
    let counts = saving(&scratch);
    counts.tick(at(4, 11 * HOUR)).unwrap();
    counts.bump(COLD);
    let second = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &second, at(4, 12 * HOUR));
    assert_eq!(sent_days(&second), vec![(day(4), 2)]);
    drop(counts);

    // Once the day closes, the daily send carries it once more, whole.
    let counts = saving(&scratch);
    let daily = FakeUpload::answering(&[Ok(204)]);
    let sent = run(&counts, &daily, at(5, 0), at(5, HOUR), 60);
    assert_eq!(sent.len(), 1, "{sent:?}");
    let batch = batch_of(&sent[0].1);
    assert_eq!(batch.days.len(), 1);
    assert_eq!((batch.days[0].day, cold(&batch.days[0])), (day(4), 2));
}

#[test]
fn a_quit_send_that_fails_or_is_refused_keeps_every_day_for_the_daily_send() {
    for answer in [Err(UploadError), Ok(503), Ok(400)] {
        let scratch = Scratch::new("quit-fails");
        let counts = saving(&scratch);
        fill_days(&counts, 2, 3);
        counts.bump(COLD);
        let upload = FakeUpload::answering(&[answer]);
        quit(&counts, &upload, at(4, 10 * HOUR));
        assert_eq!(upload.seen().len(), 1);
        assert_eq!(counts.queued_days(), vec![day(2), day(3)], "{answer:?}");
        assert_eq!(files(&counts_dir(&scratch).join("queue")).len(), 2);
        drop(counts);

        // The next run sends them, and the day the quit carried, at its first tick.
        let counts = saving(&scratch);
        let daily = FakeUpload::answering(&[Ok(204)]);
        let sent = run(&counts, &daily, at(5, 9 * HOUR), at(5, 9 * HOUR), 60);
        let days: Vec<Day> = batch_of(&sent[0].1).days.iter().map(|d| d.day).collect();
        assert_eq!(days, vec![day(2), day(3), day(4)], "{answer:?}");
    }
}

#[test]
fn a_quit_send_with_no_answer_dropped_by_the_exit_changes_nothing() {
    let scratch = Scratch::new("quit-hangs");
    let counts = saving(&scratch);
    fill_days(&counts, 2, 3);
    counts.bump(COLD);
    let now = at(4, 10 * HOUR);
    counts.tick(now).unwrap();
    let before = files(&counts_dir(&scratch));
    let upload = FakeUpload::hanging();
    // The exit's bound runs out: the send is dropped while its POST waits.
    assert!(send_at_quit(&counts, &upload, now).now_or_never().is_none());
    assert_eq!(upload.seen().len(), 1);
    assert_eq!(counts.queued_days(), vec![day(2), day(3)]);
    assert_eq!(files(&counts_dir(&scratch)), before);
}

#[test]
fn off_or_before_the_first_act_quit_sends_nothing() {
    let scratch = Scratch::new("quit-off");
    let counts = saving(&scratch);
    fill_days(&counts, 2, 3);
    counts.bump(COLD);
    counts.set_enabled(false).unwrap();
    let upload = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &upload, at(4, 10 * HOUR));
    assert_eq!(upload.seen().len(), 0);
    assert!(!counts_dir(&scratch).exists());

    // The welcome only: counts in memory, nothing sent at quit.
    let scratch = Scratch::new("quit-welcome");
    let counts = Counts::open(scratch.path(), about(), true, false, SEED);
    counts.tick(at(4, 9 * HOUR)).unwrap();
    counts.bump(COLD);
    quit(&counts, &upload, at(4, 10 * HOUR));
    assert_eq!(upload.seen().len(), 0);
    assert!(!counts_dir(&scratch).exists());
}

#[test]
fn quit_sends_nothing_within_an_hour_after_a_crash_report() {
    let scratch = Scratch::new("quit-held");
    let counts = saving(&scratch);
    counts.tick(at(4, 9 * HOUR)).unwrap();
    counts.bump(COLD);
    let now = at(4, 10 * HOUR);
    counts.hold_posts_until(now.plus(60));
    let upload = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &upload, now);
    assert_eq!(upload.seen().len(), 0);
    quit(&counts, &upload, now.plus(60));
    assert_eq!(upload.seen().len(), 1);
}

#[test]
fn days_closed_before_the_start_go_at_the_first_tick() {
    let scratch = Scratch::new("quit-start");
    let counts = saving(&scratch);
    counts.tick(at(4, 9 * HOUR)).unwrap();
    counts.bump(COLD);
    counts.tick(at(4, 10 * HOUR)).unwrap();
    drop(counts);
    // The next start, a day later: day 4 closes at its first tick, and goes then.
    let counts = saving(&scratch);
    let upload = FakeUpload::answering(&[Ok(204)]);
    let start = at(5, 9 * HOUR);
    let sent = run(&counts, &upload, start, start, 60);
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert_eq!(sent[0].0, start);
}

#[test]
fn an_open_day_that_counted_nothing_leaves_the_closed_days_to_go_alone() {
    let scratch = Scratch::new("quit-empty-today");
    let counts = saving(&scratch);
    // Day 3 counted; the app ran past midnight in the background and counted nothing on day 4.
    fill_days(&counts, 3, 3);
    assert!(counts.today().is_empty());
    let upload = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &upload, at(4, 60));
    assert_eq!(sent_days(&upload), vec![(day(3), 1)]);
    assert_eq!(counts.queued_days(), Vec::<Day>::new());
}

#[test]
fn quit_sends_nothing_within_an_hour_after_a_tally() {
    let scratch = Scratch::new("quit-tally");
    let counts = saving(&scratch);
    counts.tick(at(3, 0)).unwrap();
    counts.bump(COLD);
    let upload = FakeUpload::answering(&[Ok(204)]);
    // Week 45's tally goes at its moment in week 46 (Nov 9 to 15); the clock stops there.
    let mut now = at(3, 60);
    let tally_at = loop {
        let sent = run(&counts, &upload, now, now, 300);
        if sent.iter().any(|(_, seen)| seen.path == UploadPath::Tally) {
            break now;
        }
        assert!(now < at(16, 0), "no tally");
        now = now.plus(300);
    };
    counts.bump(COLD);
    let quits = FakeUpload::answering(&[Ok(204)]);
    let soon = tally_at.plus(HOUR - 60);
    counts.tick(soon).unwrap();
    futures::executor::block_on(send_at_quit(&counts, &quits, soon));
    assert_eq!(
        quits.seen().len(),
        0,
        "a quit within the hour after the tally"
    );
    let later = tally_at.plus(HOUR);
    counts.tick(later).unwrap();
    futures::executor::block_on(send_at_quit(&counts, &quits, later));
    assert_eq!(quits.seen().len(), 1);
}

#[test]
fn a_tick_post_still_in_flight_at_quit_is_dropped_and_its_days_go_in_the_quit() {
    let scratch = Scratch::new("quit-in-flight");
    let counts = saving(&scratch);
    fill_days(&counts, 2, 3);
    counts.bump(COLD);
    // The tick task's daily send went at the first tick and the exit aborted it unanswered.
    let start = at(4, 9 * HOUR);
    counts.tick(start).unwrap();
    let aborted = counts.due(start).pop().unwrap();
    let upload = FakeUpload::answering(&[Ok(204)]);
    quit(&counts, &upload, start.plus(30));
    assert_eq!(
        sent_days(&upload),
        vec![(day(2), 1), (day(3), 1), (day(4), 1)]
    );
    assert_eq!(counts.queued_days(), Vec::<Day>::new());
    // A late answer to the aborted POST changes nothing.
    counts.sent(aborted.id(), clauseo_counts::Outcome::Status(503));
    assert_eq!(counts.queued_days(), Vec::<Day>::new());
}
