//! `clauseo-chat-import`'s zip end records at its interface (`read_zip`): the one layout an
//! export has reads; bytes prepended to the archive, a ZIP64 record with extensible data, or a
//! second end signature in the comment are refused before the zip reader indexes anything, so
//! it can never pick a record the check did not. Every zip is built here.

#![cfg(test)]

use std::io::{Cursor, Write as _};

use clauseo_chat_import::export::read_zip;
use clauseo_chat_import::{Flow, ReadError, Report};
use serde_json::json;
use zip::write::SimpleFileOptions;

fn zip_of(comment: Option<&[u8]>) -> Vec<u8> {
    let list = json!([{"uuid": "u1", "name": "Hello",
        "chat_messages": [{"sender": "human", "text": "Hello"}]}])
    .to_string();
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file("conversations.json", SimpleFileOptions::default())
        .unwrap();
    zip.write_all(list.as_bytes()).unwrap();
    if let Some(comment) = comment {
        zip.set_raw_comment(comment.to_vec().into_boxed_slice())
            .unwrap();
    }
    zip.finish().unwrap().into_inner()
}

fn read(bytes: Vec<u8>) -> Result<Report, ReadError> {
    read_zip(Cursor::new(bytes), &mut |_chat| Flow::Go)
}

/// `bytes` (a zip with no comment) with its end record replaced by a ZIP64 record holding
/// `extensible` bytes of extensible data, its locator, and an end record pointing at them.
fn as_zip64(bytes: &[u8], extensible: usize) -> Vec<u8> {
    let eocd = bytes.len() - 22;
    assert_eq!(&bytes[eocd..eocd + 4], [0x50, 0x4b, 0x05, 0x06]);
    let u16_at = |at: usize| u64::from(u16::from_le_bytes([bytes[at], bytes[at + 1]]));
    let u32_at = |at: usize| u64::from(u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()));
    let (entries, size, offset) = (u16_at(eocd + 10), u32_at(eocd + 12), u32_at(eocd + 16));
    let mut out = bytes[..eocd].to_vec();
    let record_at = out.len() as u64;
    out.extend([0x50, 0x4b, 0x06, 0x06]);
    out.extend((44 + extensible as u64).to_le_bytes());
    out.extend([45, 0, 45, 0]);
    out.extend([0u8; 8]);
    for value in [entries, entries, size, offset] {
        out.extend(value.to_le_bytes());
    }
    out.extend(vec![0u8; extensible]);
    out.extend([0x50, 0x4b, 0x06, 0x07, 0, 0, 0, 0]);
    out.extend(record_at.to_le_bytes());
    out.extend(1u32.to_le_bytes());
    out.extend([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff]);
    out.extend([0xff; 8]);
    out.extend([0, 0]);
    out
}

#[test]
fn the_exports_own_layout_reads_and_a_zip64_one_with_no_extensible_data_too() {
    assert_eq!(read(zip_of(None)).map(|r| r.chats), Ok(1));
    assert_eq!(
        read(zip_of(Some(b"made by ChatGPT"))).map(|r| r.chats),
        Ok(1)
    );
    assert_eq!(read(as_zip64(&zip_of(None), 0)).map(|r| r.chats), Ok(1));
}

#[test]
fn bytes_prepended_to_the_archive_are_refused() {
    let mut prepended = b"#!/bin/sh\nexit 0\n".to_vec();
    prepended.extend(zip_of(None));
    assert_eq!(read(prepended), Err(ReadError::Damaged));
}

#[test]
fn a_zip64_record_with_extensible_data_is_refused_before_it_is_read() {
    assert_eq!(
        read(as_zip64(&zip_of(None), 1024 * 1024)),
        Err(ReadError::Damaged)
    );
}

#[test]
fn a_second_end_signature_in_the_comment_is_refused() {
    let comment = [b"note ".as_slice(), &[0x50, 0x4b, 0x05, 0x06], &[0u8; 18]].concat();
    assert_eq!(read(zip_of(Some(&comment))), Err(ReadError::Damaged));
}

#[test]
fn a_second_end_signature_just_outside_the_readers_window_is_refused_too() {
    // The comment at its longest puts the end record 65,557 bytes from the end; a name ending
    // the central directory holds a second signature 13 bytes before it, 65,570 from the end:
    // inside the window the zip reader searches, past the 65,562 a check sized from the format
    // alone would look at.
    let list = json!([{"uuid": "u1", "name": "Hello",
        "chat_messages": [{"sender": "human", "text": "Hello"}]}])
    .to_string();
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file("conversations.json", SimpleFileOptions::default())
        .unwrap();
    zip.write_all(list.as_bytes()).unwrap();
    zip.start_file("aPK\u{5}\u{6}bcdefghij", SimpleFileOptions::default())
        .unwrap();
    zip.set_raw_comment(vec![b'x'; 65_535].into_boxed_slice())
        .unwrap();
    let bytes = zip.finish().unwrap().into_inner();
    let second = bytes.len() - 65_570;
    assert_eq!(&bytes[second..second + 4], [0x50, 0x4b, 0x05, 0x06]);
    assert_eq!(read(bytes), Err(ReadError::Damaged));
}
