//! The browser panel's wire between the guard and the host's panel relay (decision record 0065),
//! both ways over one loopback TCP connection: each message is one kind byte, a 4-byte
//! big-endian length and that many bytes.
//!
//! - [`JSON`]: one JSON object.
//! - [`FRAME`] (guard to host only): a 4-byte big-endian length, that much JSON (the frame's
//!   metadata), then the JPEG to the end.
//!
//! The guard's copy is `crates/mcp/src/browser_guard/panel/wire.rs`; both crates' tests encode
//! the same message to the same bytes ([`tests`]). A message over its kind's cap ends the
//! connection.

use std::io::{self, Read, Write};

use serde_json::Value;

/// A JSON message.
pub(crate) const JSON: u8 = 1;
/// A screencast frame.
pub(crate) const FRAME: u8 = 2;
/// The most bytes of a JSON message.
pub(crate) const MAX_JSON: usize = 256 * 1024;
/// The most bytes of a frame message.
pub(crate) const MAX_FRAME: usize = 8 * 1024 * 1024;

/// One message read.
#[derive(Debug, PartialEq)]
pub(crate) enum Message {
    Json(Value),
    Frame(Value, Vec<u8>),
}

/// The bytes of a JSON message.
pub(crate) fn json(value: &Value) -> Vec<u8> {
    let body = value.to_string().into_bytes();
    let mut out = Vec::with_capacity(body.len() + 5);
    out.push(JSON);
    out.extend_from_slice(&len32(body.len()));
    out.extend_from_slice(&body);
    out
}

/// The bytes of a frame message (the guard sends them; the host's tests too).
#[cfg(test)]
pub(crate) fn frame(meta: &Value, jpeg: &[u8]) -> Vec<u8> {
    let meta = meta.to_string().into_bytes();
    let total = 4 + meta.len() + jpeg.len();
    let mut out = Vec::with_capacity(total + 5);
    out.push(FRAME);
    out.extend_from_slice(&len32(total));
    out.extend_from_slice(&len32(meta.len()));
    out.extend_from_slice(&meta);
    out.extend_from_slice(jpeg);
    out
}

/// Writes `bytes`, one whole message, to `to`.
pub(crate) fn send(to: &mut impl Write, bytes: &[u8]) -> io::Result<()> {
    to.write_all(bytes)?;
    to.flush()
}

/// Reads one message from `from`; an unknown kind, a message over its cap or JSON that is not
/// an object is an error.
pub(crate) fn read(from: &mut impl Read) -> io::Result<Message> {
    let mut head = [0_u8; 5];
    from.read_exact(&mut head)?;
    let [kind, a, b, c, d] = head;
    let len = usize::try_from(u32::from_be_bytes([a, b, c, d])).map_err(io::Error::other)?;
    let cap = match kind {
        JSON => MAX_JSON,
        FRAME => MAX_FRAME,
        _ => return Err(io::Error::other("unknown message kind")),
    };
    if len > cap {
        return Err(io::Error::other("message over its cap"));
    }
    let mut body = vec![0_u8; len];
    from.read_exact(&mut body)?;
    if kind == JSON {
        return object(&body).map(Message::Json);
    }
    let meta_len = body
        .get(..4)
        .and_then(|bytes| <[u8; 4]>::try_from(bytes).ok())
        .map(u32::from_be_bytes)
        .and_then(|len| usize::try_from(len).ok())
        .ok_or_else(|| io::Error::other("frame without metadata"))?;
    let meta = body
        .get(4..4 + meta_len)
        .ok_or_else(|| io::Error::other("frame metadata past its end"))?;
    let meta = object(meta)?;
    let jpeg = body.split_off(4 + meta_len);
    Ok(Message::Frame(meta, jpeg))
}

/// Reads one JSON message of at most `max` bytes from `from` (a hello): any other kind, or a
/// longer one, is an error before its body is read.
pub(crate) fn read_json(from: &mut impl Read, max: usize) -> io::Result<Value> {
    let mut head = [0_u8; 5];
    from.read_exact(&mut head)?;
    let [kind, a, b, c, d] = head;
    let len = usize::try_from(u32::from_be_bytes([a, b, c, d])).map_err(io::Error::other)?;
    if kind != JSON || len > max {
        return Err(io::Error::other("not a hello"));
    }
    let mut body = vec![0_u8; len];
    from.read_exact(&mut body)?;
    object(&body)
}

/// `bytes` as a JSON object.
fn object(bytes: &[u8]) -> io::Result<Value> {
    match serde_json::from_slice::<Value>(bytes) {
        Ok(value @ Value::Object(_)) => Ok(value),
        _ => Err(io::Error::other("not a JSON object")),
    }
}

/// `len` as 4 big-endian bytes (every message is far below 4 GiB).
fn len32(len: usize) -> [u8; 4] {
    u32::try_from(len).unwrap_or(u32::MAX).to_be_bytes()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{Message, frame, json, read};

    /// The bytes both crates' tests expect for `{"a":1}` and for a frame of metadata `{"s":2}`
    /// and the JPEG bytes `ff d8`; the guard's test has the same literals.
    const JSON_BYTES: &[u8] = b"\x01\x00\x00\x00\x07{\"a\":1}";
    const FRAME_BYTES: &[u8] = b"\x02\x00\x00\x00\x0d\x00\x00\x00\x07{\"s\":2}\xff\xd8";

    #[test]
    fn both_kinds_encode_to_the_bytes_the_host_expects_and_read_back() {
        assert_eq!(json(&json!({"a": 1})), JSON_BYTES);
        assert_eq!(frame(&json!({"s": 2}), &[0xff, 0xd8]), FRAME_BYTES);
        let mut both = [JSON_BYTES, FRAME_BYTES].concat();
        let mut reader = both.as_slice();
        assert_eq!(read(&mut reader).unwrap(), Message::Json(json!({"a": 1})));
        assert_eq!(
            read(&mut reader).unwrap(),
            Message::Frame(json!({"s": 2}), vec![0xff, 0xd8])
        );
        // A kind it does not know, or a length over the cap, ends the read.
        both[0] = 9;
        assert!(read(&mut both.as_slice()).is_err());
        let over = [&[1_u8, 0x7f, 0xff, 0xff, 0xff][..], b"{}"].concat();
        assert!(read(&mut over.as_slice()).is_err());
        let array = b"\x01\x00\x00\x00\x02[]";
        assert!(read(&mut array.as_slice()).is_err());
    }
}
