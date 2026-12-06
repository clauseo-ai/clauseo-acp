use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use clauseo_protocol::{ErrorCode, FileRefId, HostError, MatterId};
use tauri::http::{StatusCode, Uri};
use uuid::Uuid;

use super::read::{Failed, RANGE_MAX};
use super::reads::{READS_MAX, Reads, WAITING_MAX};
use super::route::{Asked, Want, route, want};
use super::{Refused, answer, answer_by, answer_since, respond};
use crate::dialogs::BoxFuture;
use crate::open::{Locate, LocatedFile, MarkerCheck};
use crate::test_support::Scratch;

mod links;

const MAC: Option<&str> = Some("tauri://localhost");

fn file_ref() -> FileRefId {
    FileRefId::new(Uuid::now_v7()).unwrap()
}

fn routed(
    method: &str,
    uri: &str,
    origin: Option<&str>,
    webview: &str,
    range: Option<&str>,
) -> Result<Asked, Refused> {
    let uri: Uri = uri.parse().unwrap();
    route(method, &uri, origin, webview, None, range)
}

#[test]
fn the_main_window_at_the_apps_origin_gets_a_paper_by_its_ref() {
    let file = file_ref();
    let mac = format!("clauseo-paper://localhost/file?ref={file}");
    assert_eq!(
        routed("GET", &mac, MAC, "main", None),
        Ok(Asked {
            file,
            want: None,
            tag: None
        })
    );
    let windows = format!("https://clauseo-paper.localhost/file?ref={file}&tag=1f-2a");
    assert_eq!(
        routed(
            "GET",
            &windows,
            Some("https://tauri.localhost"),
            "main",
            Some("bytes=0-65535")
        ),
        Ok(Asked {
            file,
            want: Some(Want::From {
                start: 0,
                end: Some(65_535)
            }),
            tag: Some("1f-2a".to_owned())
        })
    );
}

#[test]
fn another_window_origin_host_path_method_or_query_is_refused() {
    let file = file_ref();
    let uri = format!("clauseo-paper://localhost/file?ref={file}");
    assert_eq!(
        routed("GET", &uri, MAC, "settings", None),
        Err(Refused::NotFound)
    );
    // an interactive view's sealed frame, a page elsewhere, no origin at all
    for origin in [Some("null"), Some("https://example.com"), None] {
        assert_eq!(
            routed("GET", &uri, origin, "main", None),
            Err(Refused::Forbidden),
            "{origin:?}"
        );
    }
    assert_eq!(
        routed("POST", &uri, MAC, "main", None),
        Err(Refused::Method)
    );
    let elsewhere = format!("clauseo-paper://example.com/file?ref={file}");
    assert_eq!(
        routed("GET", &elsewhere, MAC, "main", None),
        Err(Refused::NotFound)
    );
    for bad in [
        "clauseo-paper://localhost/other".to_owned(),
        // a path is never a name for a paper
        "clauseo-paper://localhost/file?ref=/etc/passwd".to_owned(),
        "clauseo-paper://localhost/file?path=Lease.pdf".to_owned(),
        format!("clauseo-paper://localhost/file?ref={file}&tag=a%20b"),
    ] {
        assert_eq!(
            routed("GET", &bad, MAC, "main", None),
            Err(Refused::NotFound),
            "{bad}"
        );
    }
}

#[test]
fn a_range_is_one_range_of_bytes() {
    assert_eq!(
        want("bytes=5-"),
        Some(Want::From {
            start: 5,
            end: None
        })
    );
    assert_eq!(want("bytes=-10"), Some(Want::Last(10)));
    for bad in [
        "bytes=0-1,4-5",
        "items=0-1",
        "bytes=9-3",
        "bytes=-",
        "bytes=a-b",
        "bytes=+1-2",
        "",
    ] {
        assert_eq!(want(bad), None, "{bad}");
    }
    let file = file_ref();
    let uri = format!("clauseo-paper://localhost/file?ref={file}");
    assert_eq!(
        routed("GET", &uri, MAC, "main", Some("bytes=0-1,4-5")),
        Err(Refused::BadRange)
    );
    // held to the file: past its end is nothing, an end past it is its last byte
    let from = |start, end| Want::From { start, end };
    assert_eq!(from(2, Some(100)).resolve(10), Some((2, 9)));
    assert_eq!(from(10, None).resolve(10), None);
    assert_eq!(Want::Last(4).resolve(10), Some((6, 9)));
    assert_eq!(Want::Last(40).resolve(10), Some((0, 9)));
    assert_eq!(Want::Last(0).resolve(10), None);
    assert_eq!(from(0, None).resolve(0), None);
}

/// A host that knows one ref, naming `path` in the matter whose folder is `folder`; with
/// `stalled`, one whose answer never comes. The scheme asks it only for the ref's owner, from
/// the host's records: its probing `locate_file` is an error, so a test fails if the scheme
/// probes the folder ahead of its read queue.
struct OneRef {
    file: FileRefId,
    located: LocatedFile,
    check: MarkerCheck,
    stalled: bool,
    /// The matter forgotten: the host no longer knows the ref's owner.
    forgotten: std::sync::atomic::AtomicBool,
}

impl Locate for OneRef {
    fn locate_file(&self, _file: FileRefId) -> BoxFuture<'_, Result<LocatedFile, HostError>> {
        Box::pin(async {
            Err(HostError::new(
                ErrorCode::Internal,
                "the scheme asked for a folder probe",
            ))
        })
    }
    fn file_owner(&self, file: FileRefId) -> BoxFuture<'_, Result<LocatedFile, HostError>> {
        if self.stalled {
            return Box::pin(futures::future::pending());
        }
        let forgotten = self.forgotten.load(std::sync::atomic::Ordering::SeqCst);
        let answer = if file == self.file && !forgotten {
            Ok(self.located.clone())
        } else {
            Err(HostError::new(ErrorCode::CommandInvalid, "not issued"))
        };
        Box::pin(async move { answer })
    }
    fn matter_folder(&self, _matter: MatterId) -> BoxFuture<'_, Result<PathBuf, HostError>> {
        let folder = self.located.folder.clone();
        Box::pin(async move { Ok(folder) })
    }
    fn marker_check(&self) -> MarkerCheck {
        Arc::clone(&self.check)
    }
}

fn host(folder: &Path, path: &Path, matter: MatterId) -> OneRef {
    // the opener's check, which the paper scheme does not use: it reads the marker itself
    let check: MarkerCheck = Arc::new(|_: &Path, _| {
        Err(HostError::new(
            ErrorCode::Internal,
            "the scheme asked the opener's check",
        ))
    });
    OneRef {
        file: file_ref(),
        located: LocatedFile {
            matter,
            folder: folder.to_owned(),
            path: path.to_owned(),
        },
        check,
        stalled: false,
        forgotten: std::sync::atomic::AtomicBool::new(false),
    }
}

/// The request the window would make, routed as the scheme routes it: a tag the scheme gave
/// must come back through `route`'s check of a tag.
fn asked(host: &OneRef, want: Option<Want>, tag: Option<&str>) -> Asked {
    let mut uri = format!("clauseo-paper://localhost/file?ref={}", host.file);
    if let Some(tag) = tag {
        uri.push_str("&tag=");
        uri.push_str(tag);
    }
    let routed = routed("GET", &uri, MAC, "main", None).unwrap();
    assert_eq!(routed.tag.as_deref(), tag, "route refused the tag {tag:?}");
    Asked { want, ..routed }
}

fn run<T>(future: impl Future<Output = T>) -> T {
    futures::executor::block_on(future)
}

const WAIT: Duration = Duration::from_secs(10);

/// A count of reads of its own: the tests run at once, and the app's count is the app's.
fn own() -> &'static Reads {
    Box::leak(Box::new(Reads::new()))
}

/// A matter folder, with its marker, holding `name` with `bytes`, and a file beside the folder;
/// the matter its marker names.
fn matter(name: &str, bytes: &[u8]) -> (Scratch, PathBuf, PathBuf, MatterId) {
    let root = Scratch::folder(
        &format!("paper-{}", Uuid::now_v7()),
        &["Matter", "Matter/.clauseo"],
    );
    let id = MatterId::new(Uuid::now_v7()).unwrap();
    root.file(
        "Matter/.clauseo/matter.json",
        format!(r#"{{"version":1,"matter_id":"{id}","created_at":1760000000000}}"#).as_bytes(),
    );
    let folder = root.path().join("Matter");
    let path = root.file(&format!("Matter/{name}"), bytes);
    root.file("outside.pdf", b"%PDF-outside");
    (root, folder, path, id)
}

#[test]
fn a_range_reads_only_its_bytes_and_carries_the_files_tag() {
    let body: Vec<u8> = (0..=255u8).cycle().take(4096).collect();
    let (_root, folder, path, id) = matter("Lease deed.pdf", &body);
    let host = host(&folder, &path, id);
    let range = Some(Want::From {
        start: 100,
        end: Some(199),
    });
    let served = run(answer(&host, &asked(&host, range, None), WAIT, own())).unwrap();
    assert_eq!(served.bytes, body[100..200]);
    assert_eq!(served.len, 4096);
    assert_eq!(served.range, Some((100, 199)));
    let response = respond(Ok(served), "tauri://localhost");
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    let headers = response.headers();
    assert_eq!(headers["content-range"], "bytes 100-199/4096");
    assert_eq!(headers["content-type"], "application/pdf");
    assert_eq!(headers["accept-ranges"], "bytes");
    assert_eq!(headers["access-control-allow-origin"], "tauri://localhost");
    assert_eq!(headers["cache-control"], "no-store");
    assert!(headers["etag"].to_str().unwrap().starts_with("\"1000-"));
    // the whole file, with no range
    let whole = run(answer(&host, &asked(&host, None, None), WAIT, own())).unwrap();
    assert_eq!(whole.bytes, body);
    assert_eq!(
        respond(Ok(whole), "tauri://localhost").status(),
        StatusCode::OK
    );
}

#[test]
fn a_file_changed_since_its_tag_was_taken_is_412() {
    let (root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 first");
    let host = host(&folder, &path, id);
    let first = run(answer(&host, &asked(&host, None, None), WAIT, own())).unwrap();
    let same = run(answer(
        &host,
        &asked(&host, None, Some(&first.tag)),
        WAIT,
        own(),
    ));
    assert!(same.is_ok());
    root.file("Matter/Lease deed.pdf", b"%PDF-1.7 second, longer");
    let after = run(answer(
        &host,
        &asked(&host, None, Some(&first.tag)),
        WAIT,
        own(),
    ));
    assert_eq!(after.unwrap_err(), Failed::Changed);
    assert_eq!(
        respond(Err(Failed::Changed), "tauri://localhost").status(),
        StatusCode::PRECONDITION_FAILED
    );
}

#[test]
fn a_ref_not_issued_a_path_outside_the_matter_or_a_lost_marker_is_404() {
    let (root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7");
    let issued = host(&folder, &path, id);
    let other = Asked {
        file: file_ref(),
        want: None,
        tag: None,
    };
    assert_eq!(
        run(answer(&issued, &other, WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    // the host's ref names a file beside the matter's folder, and one through `..`
    let outside = host(&folder, &root.path().join("outside.pdf"), id);
    assert_eq!(
        run(answer(&outside, &asked(&outside, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    let climbed = host(&folder, &folder.join("..").join("outside.pdf"), id);
    assert_eq!(
        run(answer(&climbed, &asked(&climbed, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    // a marker naming another matter
    let unmarked = host(&folder, &path, MatterId::new(Uuid::now_v7()).unwrap());
    assert_eq!(
        run(answer(
            &unmarked,
            &asked(&unmarked, None, None),
            WAIT,
            own()
        ))
        .unwrap_err(),
        Failed::Gone
    );
    let gone = host(&folder, &folder.join("Deleted.pdf"), id);
    assert_eq!(
        run(answer(&gone, &asked(&gone, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    let response = respond(Err(Failed::Gone), "tauri://localhost");
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert!(response.body().is_empty());
}

#[test]
fn a_type_no_preview_reads_is_415_and_a_bad_range_416() {
    let (_root, folder, path, id) = matter("Costs.xlsx", b"PK");
    let sheet = host(&folder, &path, id);
    assert_eq!(
        run(answer(&sheet, &asked(&sheet, None, None), WAIT, own())).unwrap_err(),
        Failed::NotPreviewed
    );
    let (_root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7");
    let pdf = host(&folder, &path, id);
    let past = Some(Want::From {
        start: 50,
        end: None,
    });
    assert_eq!(
        run(answer(&pdf, &asked(&pdf, past, None), WAIT, own())).unwrap_err(),
        Failed::BadRange(8)
    );
    let response = respond(Err(Failed::BadRange(8)), "tauri://localhost");
    assert_eq!(response.status(), StatusCode::RANGE_NOT_SATISFIABLE);
    assert_eq!(response.headers()["content-range"], "bytes */8");
    // a range longer than one answer serves
    let (_root, folder, path, id) = matter("Big.pdf", &[0; 16]);
    let big = host(&folder, &path, id);
    let long = Some(Want::From {
        start: 0,
        end: Some(RANGE_MAX),
    });
    // the file is shorter than the range, so it is held to the file and served
    assert!(run(answer(&big, &asked(&big, long, None), WAIT, own())).is_ok());
}

#[test]
fn a_refusal_names_no_origin_back() {
    for refused in [Refused::NotFound, Refused::Forbidden, Refused::Method] {
        let response = super::refusal(refused, "https://example.com");
        assert!(
            !response
                .headers()
                .contains_key("access-control-allow-origin")
        );
        assert!(response.body().is_empty());
    }
}

#[test]
fn a_preflight_from_the_app_is_answered_with_get_and_range_only_and_from_elsewhere_refused() {
    let uri = format!("https://clauseo-paper.localhost/file?ref={}", file_ref());
    let app = Some("https://tauri.localhost");
    assert_eq!(
        routed("OPTIONS", &uri, app, "main", None),
        Err(Refused::Preflight)
    );
    assert_eq!(
        routed("OPTIONS", &uri, Some("https://example.com"), "main", None),
        Err(Refused::Forbidden)
    );
    let answer = super::refusal(Refused::Preflight, "https://tauri.localhost");
    let header = |name: &str| answer.headers().get(name).and_then(|v| v.to_str().ok());
    assert_eq!(answer.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        header("access-control-allow-origin"),
        Some("https://tauri.localhost")
    );
    assert_eq!(header("access-control-allow-methods"), Some("GET"));
    assert_eq!(header("access-control-allow-headers"), Some("range"));
    assert!(answer.body().is_empty());
}

#[test]
fn every_preview_type_is_a_document_type_open_file_opens() {
    for (kind, _) in super::read::PREVIEW_TYPES {
        assert!(crate::open::DOCUMENT_TYPES.contains(&kind), "{kind}");
    }
}

#[cfg(unix)]
#[test]
fn a_symlink_below_the_folder_is_never_followed_out_of_the_matter() {
    let (root, folder, _path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    // the file itself a link to a file beside the matter
    let linked = root.link(&root.path().join("outside.pdf"), "Matter/Linked.pdf");
    let link = host(&folder, &linked, id);
    assert_eq!(
        run(answer(&link, &asked(&link, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    // a folder of the matter swapped for a link to a folder outside it, after the host located
    // the file below it: the bytes beside the matter never come back
    let outside = root.dir("Elsewhere");
    root.file("Elsewhere/Notice.pdf", b"%PDF-outside the matter");
    root.link(&outside, "Matter/Pleadings");
    let swapped = host(&folder, &folder.join("Pleadings").join("Notice.pdf"), id);
    assert_eq!(
        run(answer(&swapped, &asked(&swapped, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
}

#[cfg(unix)]
#[test]
fn a_marker_that_is_a_link_or_cannot_be_read_is_a_refusal_not_a_pass() {
    let id = MatterId::new(Uuid::now_v7()).unwrap();
    let root = Scratch::folder(
        &format!("paper-{}", Uuid::now_v7()),
        &[
            "Other",
            "Other/.clauseo",
            "Linked",
            "Linked/.clauseo",
            "Dir",
            "Dir/.clauseo",
        ],
    );
    let marker = format!(r#"{{"version":1,"matter_id":"{id}","created_at":1760000000000}}"#);
    let other = root.file("Other/.clauseo/matter.json", marker.as_bytes());
    // the marker a link to another folder's marker that names the matter
    root.link(&other, "Linked/.clauseo/matter.json");
    let paper = root.file("Linked/Lease deed.pdf", b"%PDF-1.7");
    let linked = host(&root.path().join("Linked"), &paper, id);
    assert_eq!(
        run(answer(&linked, &asked(&linked, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    // a marker that is there but does not read (here a folder in its place): the opener lets
    // that through, the scheme does not
    root.dir("Dir/.clauseo/matter.json");
    let paper = root.file("Dir/Lease deed.pdf", b"%PDF-1.7");
    let unread = host(&root.path().join("Dir"), &paper, id);
    assert_eq!(
        run(answer(&unread, &asked(&unread, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
    // and one that does not read as a marker
    root.file("Other/Lease deed.pdf", b"%PDF-1.7");
    root.file("Other/.clauseo/matter.json", b"not json");
    let other = host(
        &root.path().join("Other"),
        &root.path().join("Other/Lease deed.pdf"),
        id,
    );
    assert_eq!(
        run(answer(&other, &asked(&other, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
}

#[test]
fn other_bytes_of_the_same_length_and_time_are_another_version() {
    let (root, _folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 first!");
    let folder = path.parent().unwrap().to_owned();
    let host = host(&folder, &path, id);
    let first = run(answer(&host, &asked(&host, None, None), WAIT, own())).unwrap();
    let modified = std::fs::metadata(&path).unwrap().modified().unwrap();
    // a sync client writes other bytes of the same length in place and keeps the time
    root.file("Matter/Lease deed.pdf", b"%PDF-1.7 other!");
    root.set_modified("Matter/Lease deed.pdf", modified);
    let range = Some(Want::From {
        start: 9,
        end: Some(14),
    });
    let after = run(answer(
        &host,
        &asked(&host, range, Some(&first.tag)),
        WAIT,
        own(),
    ));
    assert_eq!(after.unwrap_err(), Failed::Changed);
}

/// The tag's second sample, after the bytes: other bytes of the same length written in place
/// while a range is read, with the old modification time put back, are `Changed`, never served
/// under the tag the read began with. The request names no tag, so only the second sample can
/// see it.
#[test]
fn a_rewrite_in_place_while_a_range_is_read_is_changed() {
    let (root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 first!");
    let host = host(&folder, &path, id);
    let modified = std::fs::metadata(&path).unwrap().modified().unwrap();
    let range = Some(Want::From {
        start: 9,
        end: Some(14),
    });
    let read = super::read::read_with(&host.located, &asked(&host, range, None), || {
        root.file("Matter/Lease deed.pdf", b"%PDF-1.7 other!");
        root.set_modified("Matter/Lease deed.pdf", modified);
    });
    assert_eq!(read.unwrap_err(), Failed::Changed);
}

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
    let arrived = super::now().checked_sub(wait * 2).unwrap();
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
        super::now(),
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
        std::task::Poll::Ready(Err(super::reads::Refusal::Busy))
    ));
    assert_eq!(
        respond(Err(Failed::Busy), "tauri://localhost").status(),
        StatusCode::TOO_MANY_REQUESTS
    );
}
