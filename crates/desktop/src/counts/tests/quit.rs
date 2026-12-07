//! The send at quit through the app's own upload, at a server on 127.0.0.1: it posts the open
//! day, it ends at its bound when the server never answers and keeps the day, and off sends
//! nothing.

use std::io::{BufRead as _, BufReader, Read as _, Write as _};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;

use clauseo_counts::schema::{Batch, Event, FeatureUsed, Time};

use super::{Feature, files_under, test_about};
use crate::counts::{Counts, HttpsUpload, quit_send};
use crate::test_support::Scratch;

/// 2026-11-04 at noon UTC.
const NOON: u64 = 1_793_793_600;

/// Saving counts with one count today, ticked (saved) at noon as the exit's save does.
fn counted(data: &Scratch) -> Counts {
    let counts = Counts::open(data.path(), test_about(), true, true, 1);
    counts.tick(Time::from_unix_secs(NOON - 60)).unwrap();
    counts.bump(Event::FeatureUsed(FeatureUsed {
        feature: Feature::Versions,
    }));
    counts.tick(Time::from_unix_secs(NOON)).unwrap();
    counts
}

/// Reads one request off `stream`: its request line and its body, gunzipped.
fn read_request(stream: &TcpStream) -> (String, Vec<u8>) {
    let mut reader = BufReader::new(stream);
    let mut request_line = String::new();
    reader.read_line(&mut request_line).unwrap();
    let mut length = 0;
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        let line = line.trim_end().to_ascii_lowercase();
        if line.is_empty() {
            break;
        }
        if let Some(value) = line.strip_prefix("content-length:") {
            length = value.trim().parse().unwrap();
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).unwrap();
    let mut json = Vec::new();
    flate2::read::GzDecoder::new(&body[..])
        .read_to_end(&mut json)
        .unwrap();
    (request_line.trim_end().to_owned(), json)
}

#[test]
fn the_send_at_quit_posts_the_open_day() {
    let data = Scratch::folder("quit-send-posts", &[]);
    let counts = counted(&data);
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let upload = HttpsUpload::plain_http(listener.local_addr().unwrap().port());
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let request = read_request(&stream);
        stream
            .write_all(b"HTTP/1.1 204 No Content\r\nconnection: close\r\n\r\n")
            .unwrap();
        request
    });
    let now = Time::from_unix_secs(NOON);
    let ended =
        tauri::async_runtime::block_on(quit_send(&counts, &upload, now, Duration::from_secs(20)));
    assert!(ended);
    let (request_line, json) = server.join().unwrap();
    assert_eq!(request_line, "POST /v1/counts HTTP/1.1");
    let batch: Batch = serde_json::from_slice(&json).unwrap();
    assert_eq!(batch.days.len(), 1);
    assert_eq!(Some(batch.days[0].day), now.day());
    assert!(!counts.today().is_empty(), "the day stays open");
}

#[test]
fn a_send_at_quit_with_no_answer_ends_at_its_bound_and_keeps_the_day() {
    let data = Scratch::folder("quit-send-hangs", &[]);
    let counts = counted(&data);
    let before = files_under(&data.path().join("counts"));
    // A server that takes the connection and the request, and never answers.
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let upload = HttpsUpload::plain_http(listener.local_addr().unwrap().port());
    let (held_tx, held_rx) = std::sync::mpsc::channel::<TcpStream>();
    let server = std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        drop(read_request(&stream));
        drop(held_tx.send(stream));
    });
    // The send comes back unfinished at its bound: the quit goes on without the answer.
    let ended = tauri::async_runtime::block_on(quit_send(
        &counts,
        &upload,
        Time::from_unix_secs(NOON),
        Duration::from_millis(500),
    ));
    assert!(!ended, "the send ended though the server never answered");
    server.join().unwrap();
    drop(held_rx);
    assert_eq!(files_under(&data.path().join("counts")), before);
}

#[test]
fn off_at_quit_sends_nothing() {
    let data = Scratch::folder("quit-send-off", &[]);
    let counts = counted(&data);
    counts.set_enabled(false).unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let upload = HttpsUpload::plain_http(listener.local_addr().unwrap().port());
    let ended = tauri::async_runtime::block_on(quit_send(
        &counts,
        &upload,
        Time::from_unix_secs(NOON),
        Duration::from_secs(20),
    ));
    assert!(ended);
    let accepted = listener.accept();
    assert!(
        accepted
            .as_ref()
            .is_err_and(|err| err.kind() == std::io::ErrorKind::WouldBlock),
        "a connection came: {accepted:?}"
    );
    assert!(!data.path().join("counts").exists());
}
