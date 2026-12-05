//! A session file's lines, one at a time, each at most [`LINE_MAX`] bytes: a longer line (a
//! tool's huge output, say) is read past without being kept, and counted.

use std::io::BufRead;

use crate::LINE_MAX;
use crate::array::io_error;

/// Calls `each` with every line of `read` (without its line end) at most [`LINE_MAX`] bytes;
/// answers how many longer lines were skipped.
pub(crate) fn each_line(
    read: &mut dyn BufRead,
    each: &mut dyn FnMut(&[u8]),
) -> Result<u64, crate::ReadError> {
    let mut line: Vec<u8> = Vec::new();
    let mut over = false;
    let mut skipped = 0u64;
    loop {
        let (done, used) = {
            let buf = match read.fill_buf() {
                Ok(buf) => buf,
                Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(error) => return Err(io_error(&error)),
            };
            if buf.is_empty() {
                (true, 0)
            } else if let Some(end) = buf.iter().position(|&b| b == b'\n') {
                add(&mut line, &mut over, buf.get(..end).unwrap_or_default());
                finish(&mut line, &mut over, &mut skipped, each);
                (false, end + 1)
            } else {
                add(&mut line, &mut over, buf);
                (false, buf.len())
            }
        };
        if done {
            finish(&mut line, &mut over, &mut skipped, each);
            return Ok(skipped);
        }
        read.consume(used);
    }
}

fn add(line: &mut Vec<u8>, over: &mut bool, part: &[u8]) {
    if *over {
        return;
    }
    if line.len().saturating_add(part.len()) > LINE_MAX {
        *over = true;
        *line = Vec::new();
    } else {
        line.extend_from_slice(part);
    }
}

fn finish(line: &mut Vec<u8>, over: &mut bool, skipped: &mut u64, each: &mut dyn FnMut(&[u8])) {
    if *over {
        *skipped += 1;
    } else {
        let text = line.strip_suffix(b"\r").unwrap_or(line);
        if !text.iter().all(u8::is_ascii_whitespace) {
            each(text);
        }
    }
    line.clear();
    *over = false;
}
