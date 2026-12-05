//! Settling the documents a write left pending (`documents.rs`): each pending key carries the
//! exact identity of the document it was placing (its folder, the name it asked for, its length
//! and the SHA-1 of its bytes, recorded before it was placed). Only a file at that name or one of
//! its numbered names (` (2)` to ` (999)`), a plain file never opened through a link, whose
//! length and bytes are exactly those, is that document: a file that only quotes another chat's
//! words, or names its key, is never taken for it. A candidate that does not open or read for
//! any reason but being gone fails the settle, so a key is never dropped on a read that failed.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read as _};
use std::path::Path;

use clauseo_protocol::MatterPath;

use super::{Ledger, Pending, TRIES, failed, numbered, write_ledger};
use crate::Error;
use crate::write::anchored::Folder;

/// The SHA-1 of `bytes`, in lowercase hex.
pub(super) fn sha1_hex(bytes: &[u8]) -> Result<String, Error> {
    let mut hasher = gix::hash::hasher(gix::hash::Kind::Sha1);
    hasher.update(bytes);
    let id = hasher
        .try_finalize()
        .map_err(|err| Error::history("a document's hash", err))?;
    Ok(id.to_hex().to_string())
}

/// The names a document asked to be `name` may have taken.
fn names_for(name: &str) -> BTreeSet<String> {
    std::iter::once(name.to_owned())
        .chain((2..=TRIES).map(|n| numbered(name, n)))
        .collect()
}

/// Whether the file `name` in `dir` is exactly `pending`'s document. Gone is `false`; any
/// other failure is an error.
fn is_it(dir: &Folder, name: &str, pending: &Pending) -> io::Result<bool> {
    let file = match dir.open_file(name) {
        Ok(file) => file,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(err) => return Err(err),
    };
    if file.metadata()?.len() != pending.bytes {
        return Ok(false);
    }
    let mut bytes = Vec::new();
    file.take(pending.bytes.saturating_add(1))
        .read_to_end(&mut bytes)?;
    let hash = sha1_hex(&bytes).map_err(io::Error::other)?;
    Ok(bytes.len() as u64 == pending.bytes && hash == pending.sha1)
}

/// Finds each pending key's document by its identity and records it; drops the pending keys,
/// found or not, and writes the record. Nothing when none is pending.
pub(super) fn reconcile(
    folder: &Path,
    root: &Folder,
    clauseo: &Folder,
    ledger: &mut Ledger,
) -> Result<(), Error> {
    if ledger.pending.is_empty() {
        return Ok(());
    }
    let mut by_folder: BTreeMap<String, Vec<(String, Pending)>> = BTreeMap::new();
    for (key, pending) in std::mem::take(&mut ledger.pending) {
        by_folder
            .entry(pending.folder.clone())
            .or_default()
            .push((key, pending));
    }
    for (sub, waiting) in by_folder {
        let dir = match root.child(&sub, false) {
            Ok(dir) => dir,
            Err(err) if err.kind() == io::ErrorKind::NotFound => continue,
            Err(err) => return Err(failed("open", &folder.join(&sub), err, Vec::new())),
        };
        let mut listed = dir
            .names()
            .map_err(|err| failed("list", dir.path(), err, Vec::new()))?;
        listed.sort();
        let mut taken: BTreeSet<String> = ledger
            .documents
            .values()
            .filter_map(|rel| rel.strip_prefix(&format!("{sub}/")).map(str::to_owned))
            .collect();
        for (key, pending) in waiting {
            let wanted = names_for(&pending.name);
            for (name, plain) in &listed {
                if !plain || !wanted.contains(name) || taken.contains(name) {
                    continue;
                }
                let found = is_it(&dir, name, &pending)
                    .map_err(|err| failed("read", &dir.path().join(name), err, Vec::new()))?;
                if found {
                    let rel = format!("{sub}/{name}");
                    if MatterPath::new(&rel).is_ok() {
                        taken.insert(name.clone());
                        ledger.documents.insert(key, rel);
                    }
                    break;
                }
            }
        }
    }
    write_ledger(folder, clauseo, ledger, 0)
}
