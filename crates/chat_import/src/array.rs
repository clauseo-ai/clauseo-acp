//! A JSON array's elements, one at a time, from a reader, without parsing the whole file: a byte
//! scanner tracks strings, escapes and nesting, gathers one element's bytes, and hands them over
//! when its closing bracket comes. So the memory held is one element (at most the cap given),
//! however long the array. An element past the cap is skipped as it streams by, never kept.
//!
//! The scanner checks only what it needs to split: the top is an array (after whitespace and a
//! byte-order mark), and every bracket closes. The element's own JSON is the parser's to check.

use std::io::Read;

use crate::{Flow, ReadError};

/// The bytes read at a time.
const CHUNK: usize = 64 * 1024;

/// How the split went.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Split {
    /// Elements handed over.
    pub elements: u64,
    /// Elements past the cap, skipped.
    pub too_big: u64,
    /// Elements that are no object or array (a bare number, say), skipped.
    pub scalars: u64,
}

/// Where the scanner is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum At {
    /// Before the array's `[`.
    Start,
    /// Between elements: whitespace, `,` or the closing `]`.
    Between,
    /// Inside an element.
    In,
    /// Inside a scalar element (skipped up to the next `,` or `]`).
    Scalar,
    /// After the closing `]`.
    Done,
}

/// Hands each element of the array `read` holds to `each`, as its bytes, until the array ends
/// or `each` says [`Flow::Stop`]. An element over `max` bytes is skipped. A top that is no
/// array is [`ReadError::UnknownShape`]; an array cut short, [`ReadError::Damaged`].
pub fn each_element(
    read: &mut dyn Read,
    max: usize,
    each: &mut dyn FnMut(&[u8]) -> Flow,
) -> Result<Split, ReadError> {
    let mut split = Split::default();
    let mut at = At::Start;
    let mut element: Vec<u8> = Vec::new();
    let mut over = false;
    let mut depth = 0usize;
    let mut in_string = false;
    let mut escaped = false;
    let mut chunk = vec![0u8; CHUNK];
    let mut first = true;
    loop {
        let n = match read.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => n,
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(io_error(&error)),
        };
        let mut bytes = chunk.get(..n).unwrap_or_default();
        if first {
            first = false;
            bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
        }
        let mut start = 0usize;
        for (i, &byte) in bytes.iter().enumerate() {
            match at {
                At::Start => match byte {
                    b'[' => at = At::Between,
                    b' ' | b'\t' | b'\r' | b'\n' => {}
                    _ => return Err(ReadError::UnknownShape),
                },
                At::Between => match byte {
                    b' ' | b'\t' | b'\r' | b'\n' | b',' => {}
                    b']' => at = At::Done,
                    b'{' | b'[' => {
                        at = At::In;
                        depth = 1;
                        start = i;
                        element.clear();
                        over = false;
                    }
                    _ => at = At::Scalar,
                },
                At::Scalar => match byte {
                    b',' => {
                        split.scalars += 1;
                        at = At::Between;
                    }
                    b']' => {
                        split.scalars += 1;
                        at = At::Done;
                    }
                    _ => {}
                },
                At::In => {
                    if in_string {
                        if escaped {
                            escaped = false;
                        } else if byte == b'\\' {
                            escaped = true;
                        } else if byte == b'"' {
                            in_string = false;
                        }
                        continue;
                    }
                    match byte {
                        b'"' => in_string = true,
                        b'{' | b'[' => depth += 1,
                        b'}' | b']' => {
                            depth -= 1;
                            if depth == 0 {
                                keep(&mut element, &mut over, bytes.get(start..=i), max);
                                at = At::Between;
                                if over {
                                    split.too_big += 1;
                                } else {
                                    split.elements += 1;
                                    if each(&element) == Flow::Stop {
                                        return Ok(split);
                                    }
                                }
                                element.clear();
                            }
                        }
                        _ => {}
                    }
                }
                At::Done => match byte {
                    b' ' | b'\t' | b'\r' | b'\n' => {}
                    _ => return Err(ReadError::Damaged),
                },
            }
        }
        if at == At::In {
            keep(&mut element, &mut over, bytes.get(start..), max);
        }
    }
    match at {
        At::Done => Ok(split),
        At::Start => Err(ReadError::UnknownShape),
        At::Between | At::In | At::Scalar => Err(ReadError::Damaged),
    }
}

/// Adds `part` to the element, unless that takes it past `max`: then the element is marked
/// over and dropped.
fn keep(element: &mut Vec<u8>, over: &mut bool, part: Option<&[u8]>, max: usize) {
    let Some(part) = part else {
        return;
    };
    if *over {
        return;
    }
    if element.len().saturating_add(part.len()) > max {
        *over = true;
        *element = Vec::new();
        return;
    }
    element.extend_from_slice(part);
}

/// A read error as [`ReadError`]: a zip's own failure mid-stream (a bad checksum, a cut) is
/// [`ReadError::Damaged`], a cap the reader enforces [`ReadError::TooBig`].
pub(crate) fn io_error(error: &std::io::Error) -> ReadError {
    match error.kind() {
        std::io::ErrorKind::InvalidData | std::io::ErrorKind::UnexpectedEof => ReadError::Damaged,
        std::io::ErrorKind::FileTooLarge => ReadError::TooBig,
        _ => ReadError::Io,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(text: &str, max: usize) -> (Result<Split, ReadError>, Vec<String>) {
        let mut seen = Vec::new();
        let mut each = |bytes: &[u8]| {
            seen.push(String::from_utf8_lossy(bytes).into_owned());
            Flow::Go
        };
        let result = each_element(&mut text.as_bytes(), max, &mut each);
        (result, seen)
    }

    #[test]
    fn splits_objects_with_brackets_and_escapes_inside_strings() {
        let text = "\u{feff} [ {\"a\":\"}]\\\"[\"}, {\"b\":[1,{\"c\":2}]} ]";
        let (result, seen) = split(text, 1024);
        assert_eq!(result.map(|s| s.elements), Ok(2));
        assert_eq!(seen, ["{\"a\":\"}]\\\"[\"}", "{\"b\":[1,{\"c\":2}]}"]);
    }

    #[test]
    fn an_element_past_the_cap_is_skipped_and_counted() {
        let (result, seen) = split("[{\"a\":\"0123456789\"},{\"b\":1}]", 10);
        let split = result.expect("split");
        assert_eq!((split.elements, split.too_big), (1, 1));
        assert_eq!(seen, ["{\"b\":1}"]);
    }

    #[test]
    fn a_cut_array_is_damaged_and_a_non_array_unknown() {
        assert_eq!(split("[{\"a\":1},{\"b\":", 1024).0, Err(ReadError::Damaged));
        assert_eq!(split("{\"a\":1}", 1024).0, Err(ReadError::UnknownShape));
        assert_eq!(split("", 1024).0, Err(ReadError::UnknownShape));
        assert_eq!(split("[1, 2, {\"a\":1}]", 1024).0.map(|s| s.scalars), Ok(2));
    }

    #[test]
    fn elements_cross_chunk_edges() {
        let long = "x".repeat(CHUNK * 2 + 7);
        let text = format!("[{{\"t\":\"{long}\"}},{{\"u\":1}}]");
        let (result, seen) = split(&text, CHUNK * 4);
        assert_eq!(result.map(|s| s.elements), Ok(2));
        assert_eq!(seen.first().map(String::len), Some(long.len() + 8));
    }
}
