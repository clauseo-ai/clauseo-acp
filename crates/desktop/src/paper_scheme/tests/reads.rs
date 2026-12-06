//! The paper reads' bounds and queue (`reads.rs`, `answer_since`): a matter forgotten while a
//! request waits, the bound from the request's arrival, the per-folder limit and its queue, a
//! stalled folder or host, and a place held until its read's thread ends.

use std::path::Path;
use std::time::Duration;

use super::super::read::Failed;
use super::super::reads::{READS_MAX, WAITING_MAX};
use super::super::route::Asked;
use super::super::{answer, answer_by, answer_since, respond};
use super::{WAIT, asked, host, matter, own, run};
use crate::open::LocatedFile;
use tauri::http::StatusCode;

/// A request that waits for a read place while its matter is forgotten reads nothing: the owner
/// is asked again once the place is its, and the marker still on disk passes nothing.
#[test]
fn a_matter_forgotten_while_a_request_waits_for_its_place_gives_nothing() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let host = host(&folder, &path, id);
    let mine = own();
    let busy: Vec<_> = std::iter::from_fn(|| mine.take(&folder))
        .take(READS_MAX)
        .collect();
    let asked = asked(&host, None, None);
    let mut waiting = Box::pin(answer(&host, &asked, WAIT, mine));
    let woken = futures::task::noop_waker();
    let mut cx = std::task::Context::from_waker(&woken);
    assert!(waiting.as_mut().poll(&mut cx).is_pending());
    host.forgotten
        .store(true, std::sync::atomic::Ordering::SeqCst);
    drop(busy);
    assert_eq!(run(waiting).unwrap_err(), Failed::Gone);
}

/// The bound runs from the request's arrival, before the host had started: a request whose bound
/// ran out while the host started is late, whatever the host answers then.
#[test]
fn the_bound_runs_from_the_requests_arrival() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let host = host(&folder, &path, id);
    let wait = Duration::from_millis(30);
    // it came twice the bound ago: the host took that long to start
    let arrived = super::super::now().checked_sub(wait * 2).unwrap();
    let late = run(answer_since(
        &host,
        &asked(&host, None, None),
        arrived,
        wait,
        own(),
    ));
    assert_eq!(late.unwrap_err(), Failed::Late);
}

#[test]
fn a_read_past_the_limit_waits_its_turn_and_is_503_only_past_its_bound() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7");
    let host = host(&folder, &path, id);
    let mine = own();
    let busy: Vec<_> = std::iter::from_fn(|| mine.take(&folder))
        .take(READS_MAX + 1)
        .collect();
    assert_eq!(busy.len(), READS_MAX);
    // every place held for longer than the bound: 503
    assert_eq!(
        run(answer(
            &host,
            &asked(&host, None, None),
            Duration::from_millis(50),
            mine
        ))
        .unwrap_err(),
        Failed::Late
    );
    // a place given back while one waits goes to it, and it is served
    let whole = asked(&host, None, None);
    let waiting = answer(&host, &whole, WAIT, mine);
    let freed = async {
        async_io::Timer::after(Duration::from_millis(20)).await;
        drop(busy);
    };
    let (served, ()) = run(futures::future::join(waiting, freed));
    assert!(served.is_ok());
    // and every place is free again: four at once
    assert_eq!(mine.taken(&folder), 0);
}

#[test]
fn a_stalled_folder_holds_up_only_its_own_matter() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 local");
    let host = host(&folder, &path, id);
    let mine = own();
    // a share's four reads hung, and its queue full
    let share = Path::new("/Volumes/Share/Matter");
    let _hung: Vec<_> = std::iter::from_fn(|| mine.take(share))
        .take(READS_MAX)
        .collect();
    // the local matter's read is served at once
    let served = run(answer(
        &host,
        &asked(&host, None, None),
        Duration::from_millis(200),
        mine,
    ));
    assert!(served.is_ok());
}

/// Through the scheme's own answer: a read that stalls past the bound is answered late, and its
/// place stays taken until its thread ends, not when its answer stopped being waited for.
#[test]
fn a_read_that_timed_out_keeps_its_place_until_its_thread_ends() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let slow = host(&folder, &path, id);
    let mine = own();
    let (free, freed) = std::sync::mpsc::channel::<()>();
    let stalled = move |_: &LocatedFile, _: &Asked| {
        // the share answers only when the test says so
        freed.recv().unwrap_or(());
        Err(Failed::Gone)
    };
    let short = Duration::from_millis(50);
    let late = run(answer_by(
        &slow,
        &asked(&slow, None, None),
        super::super::now(),
        short,
        mine,
        stalled,
    ));
    assert_eq!(late.unwrap_err(), Failed::Late);
    // every other place taken: a new request waits on the stalled read's place alone
    let others: Vec<_> = std::iter::from_fn(|| mine.take(&folder))
        .take(READS_MAX - 1)
        .collect();
    assert_eq!(mine.taken(&folder), READS_MAX);
    assert!(
        run(mine.place(&folder, short)).is_err(),
        "the place was given back early"
    );
    free.send(()).unwrap();
    // the thread ends and gives its place back, to this waiter
    assert!(run(mine.place(&folder, WAIT)).is_ok());
    drop(others);
}

/// The owner comes from the host's records within the request's bound: a host that never
/// answers makes the request late, and it takes no read place in any folder.
#[test]
fn a_host_that_does_not_answer_holds_its_request_to_the_bound_and_takes_no_place() {
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let mut stalled = host(&folder, &path, id);
    stalled.stalled = true;
    let mine = own();
    let asked = asked(&stalled, None, None);
    let late = run(answer(&stalled, &asked, Duration::from_millis(50), mine));
    assert_eq!(late.unwrap_err(), Failed::Late);
    assert_eq!(mine.taken(&folder), 0);
}

#[test]
fn a_place_handed_to_a_turn_no_one_waits_on_is_given_back() {
    let mine = own();
    let folder = Path::new("/Volumes/Share/Matter");
    let busy: Vec<_> = std::iter::from_fn(|| mine.take(folder))
        .take(READS_MAX)
        .collect();
    // a turn taken, then dropped as its request goes away, after its place was handed over
    let mut waiting = Box::pin(mine.place(folder, WAIT));
    let woken = futures::task::noop_waker();
    let mut cx = std::task::Context::from_waker(&woken);
    assert!(waiting.as_mut().poll(&mut cx).is_pending());
    drop(busy);
    drop(waiting);
    assert_eq!(mine.taken(folder), 0);
}

#[test]
fn past_the_queue_a_request_is_busy_at_once_and_429() {
    let mine = own();
    let folder = Path::new("/Volumes/Share/Matter");
    let _busy: Vec<_> = std::iter::from_fn(|| mine.take(folder))
        .take(READS_MAX)
        .collect();
    let woken = futures::task::noop_waker();
    let mut cx = std::task::Context::from_waker(&woken);
    let mut queued: Vec<_> = (0..WAITING_MAX)
        .map(|_| Box::pin(mine.place(folder, WAIT)))
        .collect();
    for turn in &mut queued {
        assert!(turn.as_mut().poll(&mut cx).is_pending());
    }
    let mut over = Box::pin(mine.place(folder, WAIT));
    assert!(matches!(
        over.as_mut().poll(&mut cx),
        std::task::Poll::Ready(Err(super::super::reads::Refusal::Busy))
    ));
    assert_eq!(
        respond(Err(Failed::Busy), "tauri://localhost").status(),
        StatusCode::TOO_MANY_REQUESTS
    );
}
