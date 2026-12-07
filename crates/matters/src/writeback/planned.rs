//! The content checks of a write-back's replacement of a lawyer's file ([`write::Contents`]):
//! what the file the replacement displaced holds, against the blob the write was planned
//! against, and what the file at the name holds, against the new blob. Bytes hashed as git
//! hashes a blob, never a stat.

use std::io::{self, Read};
use std::path::Path;

use crate::history::Oid;
use crate::write;

/// The two blobs one replacement compares with.
pub(super) struct Hashed {
    /// The blob the write was planned against, from the stat cache of the checkpoint just
    /// committed; `None`: nothing at the name passes.
    pub(super) planned: Option<Oid>,
    /// The new content's blob.
    pub(super) written: Oid,
}

impl write::Contents for Hashed {
    fn planned(&mut self, path: &Path) -> bool {
        self.planned
            .is_some_and(|planned| blob_of(path).ok() == Some(planned))
    }

    fn written(&mut self, path: &Path) -> bool {
        blob_of(path).ok() == Some(self.written)
    }
}

/// The git blob id of the regular file at `path`, opened without following a link at its name
/// (`write::open_to_copy`). Anything else is an error.
fn blob_of(path: &Path) -> io::Result<Oid> {
    let (mut file, _, regular) = write::open_to_copy(path)?;
    if !regular {
        return Err(io::Error::other("not a regular file"));
    }
    let len = file.metadata()?.len();
    blob_id(&mut file, len)
}

/// The git blob id of `bytes`; `None` only if the hasher fails.
pub(crate) fn blob_of_bytes(mut bytes: &[u8]) -> Option<Oid> {
    let len = u64::try_from(bytes.len()).ok()?;
    blob_id(&mut bytes, len).ok()
}

/// The git blob id of the `len` bytes `file` reads from its position (an open file's start).
pub(super) fn blob_id(file: &mut dyn Read, len: u64) -> io::Result<Oid> {
    let mut hasher = gix::hash::hasher(gix::hash::Kind::Sha1);
    hasher.update(format!("blob {len}\0").as_bytes());
    let mut buffer = vec![0_u8; 64 * 1024];
    let mut read_total = 0_u64;
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(buffer.get(..read).unwrap_or_default());
        read_total += u64::try_from(read).unwrap_or(u64::MAX);
    }
    if read_total != len {
        return Err(io::Error::other("the file changed while it was read"));
    }
    let id = hasher.try_finalize().map_err(io::Error::other)?;
    <[u8; 20]>::try_from(id.as_bytes())
        .map(Oid)
        .map_err(io::Error::other)
}
