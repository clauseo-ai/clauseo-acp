use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use clauseo_protocol::{ErrorCode, FileRefId, HostError, MatterId};
use tauri::http::{StatusCode, Uri};
use uuid::Uuid;

use super::read::{Failed, RANGE_MAX};
use super::route::{Asked, Want, route, want};
use super::{Refused, answer, respond};
use crate::dialogs::BoxFuture;
use crate::open::{Locate, LocatedFile, MarkerCheck};
use crate::test_support::Scratch;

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

/// A host that knows one ref, naming `path` in the matter whose folder is `folder`.
struct OneRef {
    file: FileRefId,
    located: LocatedFile,
    check: MarkerCheck,
}

impl Locate for OneRef {
    fn locate_file(&self, file: FileRefId) -> BoxFuture<'_, Result<LocatedFile, HostError>> {
        let answer = if file == self.file {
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

fn host(folder: &Path, path: &Path, marker: bool) -> OneRef {
    let check: MarkerCheck = Arc::new(move |_: &Path, _| {
        if marker {
            Ok(())
        } else {
            Err(HostError::new(
                ErrorCode::MatterFolderNotAMatter,
                "no marker",
            ))
        }
    });
    OneRef {
        file: file_ref(),
        located: LocatedFile {
            matter: MatterId::new(Uuid::now_v7()).unwrap(),
            folder: folder.to_owned(),
            path: path.to_owned(),
        },
        check,
    }
}

fn asked(host: &OneRef, want: Option<Want>, tag: Option<&str>) -> Asked {
    Asked {
        file: host.file,
        want,
        tag: tag.map(str::to_owned),
    }
}

fn run<T>(future: impl Future<Output = T>) -> T {
    futures::executor::block_on(future)
}

const WAIT: Duration = Duration::from_secs(10);

/// A matter folder holding `name` with `bytes`, and a file beside the folder.
fn matter(name: &str, bytes: &[u8]) -> (Scratch, PathBuf, PathBuf) {
    let root = Scratch::folder(&format!("paper-{}", Uuid::now_v7()), &["Matter"]);
    let folder = root.path().join("Matter");
    let path = root.file(&format!("Matter/{name}"), bytes);
    root.file("outside.pdf", b"%PDF-outside");
    (root, folder, path)
}

#[test]
fn a_range_reads_only_its_bytes_and_carries_the_files_tag() {
    let body: Vec<u8> = (0..=255u8).cycle().take(4096).collect();
    let (_root, folder, path) = matter("Lease deed.pdf", &body);
    let host = host(&folder, &path, true);
    let range = Some(Want::From {
        start: 100,
        end: Some(199),
    });
    let served = run(answer(&host, &asked(&host, range, None), WAIT)).unwrap();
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
    let whole = run(answer(&host, &asked(&host, None, None), WAIT)).unwrap();
    assert_eq!(whole.bytes, body);
    assert_eq!(
        respond(Ok(whole), "tauri://localhost").status(),
        StatusCode::OK
    );
}

#[test]
fn a_file_changed_since_its_tag_was_taken_is_412() {
    let (root, folder, path) = matter("Lease deed.pdf", b"%PDF-1.7 first");
    let host = host(&folder, &path, true);
    let first = run(answer(&host, &asked(&host, None, None), WAIT)).unwrap();
    let same = run(answer(&host, &asked(&host, None, Some(&first.tag)), WAIT));
    assert!(same.is_ok());
    root.file("Matter/Lease deed.pdf", b"%PDF-1.7 second, longer");
    let after = run(answer(&host, &asked(&host, None, Some(&first.tag)), WAIT));
    assert_eq!(after.unwrap_err(), Failed::Changed);
    assert_eq!(
        respond(Err(Failed::Changed), "tauri://localhost").status(),
        StatusCode::PRECONDITION_FAILED
    );
}

#[test]
fn a_ref_not_issued_a_path_outside_the_matter_or_a_lost_marker_is_404() {
    let (root, folder, path) = matter("Lease deed.pdf", b"%PDF-1.7");
    let issued = host(&folder, &path, true);
    let other = Asked {
        file: file_ref(),
        want: None,
        tag: None,
    };
    assert_eq!(
        run(answer(&issued, &other, WAIT)).unwrap_err(),
        Failed::Gone
    );
    // the host's ref names a file beside the matter's folder, and one through `..`
    let outside = host(&folder, &root.path().join("outside.pdf"), true);
    assert_eq!(
        run(answer(&outside, &asked(&outside, None, None), WAIT)).unwrap_err(),
        Failed::Gone
    );
    let climbed = host(&folder, &folder.join("..").join("outside.pdf"), true);
    assert_eq!(
        run(answer(&climbed, &asked(&climbed, None, None), WAIT)).unwrap_err(),
        Failed::Gone
    );
    let unmarked = host(&folder, &path, false);
    assert_eq!(
        run(answer(&unmarked, &asked(&unmarked, None, None), WAIT)).unwrap_err(),
        Failed::Gone
    );
    let gone = host(&folder, &folder.join("Deleted.pdf"), true);
    assert_eq!(
        run(answer(&gone, &asked(&gone, None, None), WAIT)).unwrap_err(),
        Failed::Gone
    );
    let response = respond(Err(Failed::Gone), "tauri://localhost");
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert!(response.body().is_empty());
}

#[test]
fn a_type_no_preview_reads_is_415_and_a_bad_range_416() {
    let (_root, folder, path) = matter("Costs.xlsx", b"PK");
    let sheet = host(&folder, &path, true);
    assert_eq!(
        run(answer(&sheet, &asked(&sheet, None, None), WAIT)).unwrap_err(),
        Failed::NotPreviewed
    );
    let (_root, folder, path) = matter("Lease deed.pdf", b"%PDF-1.7");
    let pdf = host(&folder, &path, true);
    let past = Some(Want::From {
        start: 50,
        end: None,
    });
    assert_eq!(
        run(answer(&pdf, &asked(&pdf, past, None), WAIT)).unwrap_err(),
        Failed::BadRange(8)
    );
    let response = respond(Err(Failed::BadRange(8)), "tauri://localhost");
    assert_eq!(response.status(), StatusCode::RANGE_NOT_SATISFIABLE);
    assert_eq!(response.headers()["content-range"], "bytes */8");
    // a range longer than one answer serves
    let (_root, folder, path) = matter("Big.pdf", &[0; 16]);
    let big = host(&folder, &path, true);
    let long = Some(Want::From {
        start: 0,
        end: Some(RANGE_MAX),
    });
    // the file is shorter than the range, so it is held to the file and served
    assert!(run(answer(&big, &asked(&big, long, None), WAIT)).is_ok());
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
fn every_preview_type_is_a_document_type_open_file_opens() {
    for (kind, _) in super::read::PREVIEW_TYPES {
        assert!(crate::open::DOCUMENT_TYPES.contains(&kind), "{kind}");
    }
}
