//! New documents Clauseo writes into a matter's folder on the lawyer's own action (decision
//! record 0066: chats brought over from other apps), each recorded by a key so the same one is
//! never written twice.
//!
//! - Each document goes at `<folder>/<name>` in the matter folder, one level down, or at the
//!   first free `<name> (2)` to `<name> (999)`: it never replaces a file. It is written in
//!   `.clauseo/incoming/` (a folder no checkpoint walks, no papers list shows, the agent may not
//!   write), synced, then given its name by a hard link, which fails if the name is taken, or,
//!   on a drive with no hard links, by a rename once the name is checked free.
//! - `.clauseo/added-documents.json` records each key with the path it took, written whole by
//!   a temp file and a rename after each batch. A key counts as added while its file is still
//!   at that path ([`Matter::added_keys`]), so a document the lawyer deleted can come back,
//!   and one they renamed or moved comes again under its old name.
//! - Nothing here takes a checkpoint: the next one records the documents as the lawyer's
//!   change, as it does a bring-in's copies.
//! - A failure part way is [`Error::BringInFailed`] naming the documents placed before it,
//!   whose keys are recorded.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read as _, Write as _};
use std::path::Path;

use clauseo_protocol::MatterPath;
use serde::{Deserialize, Serialize};

use crate::bring_in::exists;
use crate::matter::json;
use crate::{Error, fsync, write};

/// The ledger's file in `.clauseo`.
const LEDGER: &str = "added-documents.json";

/// Where a document is written before it takes its name.
const INCOMING: &str = "incoming-documents";

/// The most bytes of a ledger read back.
const LEDGER_MAX: u64 = 32 * 1024 * 1024;

/// The most numbered names tried for one document.
const TRIES: u32 = 999;

/// One document to add.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewDocument {
    /// What it is, stable across imports (`chatgpt:<id>`): a key added before is skipped.
    pub key: String,
    /// The folder at the matter folder's top it goes in: one name, made when missing.
    pub folder: String,
    /// Its file name in that folder.
    pub name: String,
    /// Its bytes.
    pub bytes: Vec<u8>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Ledger {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    documents: BTreeMap<String, String>,
}

/// The ledger of `folder`, empty when there is none or it does not read.
fn read_ledger(folder: &Path) -> Ledger {
    let path = folder.join(json::DIR).join(LEDGER);
    let Ok(file) = write::open_read_nofollow(&path) else {
        return Ledger::default();
    };
    let mut bytes = Vec::new();
    if file.take(LEDGER_MAX).read_to_end(&mut bytes).is_err() {
        return Ledger::default();
    }
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn write_ledger(folder: &Path, ledger: &Ledger) -> Result<(), Error> {
    let path = folder.join(json::DIR).join(LEDGER);
    let bytes = serde_json::to_vec_pretty(ledger).map_err(|error| Error::BringInFailed {
        op: "encode",
        path: path.clone(),
        source: io::Error::other(error),
        placed: Vec::new(),
    })?;
    write::replace(&path, &mut |file| {
        file.write_all(&bytes)
            .map_err(|err| failed("write", &path, err, Vec::new()))
    })
}

/// Whether the matter folder `folder` records documents added here (its ledger is there).
/// One stat; reads nothing.
pub fn has_added(folder: &Path) -> bool {
    exists(&folder.join(json::DIR).join(LEDGER)).unwrap_or(false)
}

/// The keys of the documents added before into the matter folder `folder` whose file is still
/// at the path it took. Reads Clauseo's own record and stats; writes nothing. Safe off the
/// matter's thread: a write racing it only makes a key look missing or present a moment early.
pub fn added_keys(folder: &Path) -> BTreeSet<String> {
    read_ledger(folder)
        .documents
        .into_iter()
        .filter(|(_, path)| exists(&folder.join(path)).unwrap_or(true))
        .map(|(key, _)| key)
        .collect()
}

/// Writes `docs` into `folder` (see the module), skipping each key added before; answers the
/// paths written, in `docs`' order.
pub(crate) fn add(folder: &Path, docs: &[NewDocument]) -> Result<Vec<MatterPath>, Error> {
    let mut ledger = read_ledger(folder);
    ledger.version = 1;
    let mut added = added_keys(folder);
    let staging = folder.join(json::DIR).join(INCOMING);
    match write::remove_dir_all(&staging) {
        Ok(()) => {}
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(failed("remove", &staging, err, Vec::new())),
    }
    write::create_dir_all(&staging).map_err(|err| failed("create", &staging, err, Vec::new()))?;
    let mut placed: Vec<MatterPath> = Vec::new();
    let mut result = Ok(());
    for (n, doc) in docs.iter().enumerate() {
        if !added.insert(doc.key.clone()) {
            continue;
        }
        match add_one(folder, &staging.join(n.to_string()), doc) {
            Ok(path) => {
                ledger
                    .documents
                    .insert(doc.key.clone(), path.as_str().to_owned());
                placed.push(path);
            }
            Err(error) => {
                result = Err(error);
                break;
            }
        }
    }
    let _cleared = write::remove_dir_all(&staging);
    let recorded = if placed.is_empty() {
        Ok(())
    } else {
        write_ledger(folder, &ledger)
    };
    match (result, recorded) {
        (Err(error), _) | (Ok(()), Err(error)) => Err(naming(error, placed)),
        (Ok(()), Ok(())) => Ok(placed),
    }
}

/// Writes one document through `temp` and gives it the first free name.
fn add_one(folder: &Path, temp: &Path, doc: &NewDocument) -> Result<MatterPath, Error> {
    let bad = |why| Error::BringInStale { why };
    if !is_one_name(&doc.folder) || !is_one_name(&doc.name) {
        return Err(bad("a document's folder or name is no plain name"));
    }
    let dir = folder.join(&doc.folder);
    write::create_dir_all(&dir).map_err(|err| failed("create", &dir, err, Vec::new()))?;
    let mut file =
        write::create_new(temp).map_err(|err| failed("create", temp, err, Vec::new()))?;
    file.write_all(&doc.bytes)
        .map_err(|err| failed("write", temp, err, Vec::new()))?;
    fsync::sync_file(&file).map_err(|err| failed("sync", temp, err, Vec::new()))?;
    drop(file);
    for n in 1..=TRIES {
        let name = if n == 1 {
            doc.name.clone()
        } else {
            numbered(&doc.name, n)
        };
        let dest = dir.join(&name);
        if place(temp, &dest)? {
            let _gone = write::remove_file(temp);
            let rel = format!("{}/{name}", doc.folder);
            return MatterPath::new(&rel)
                .map_err(|_bad| bad("a document's path is no matter path"));
        }
    }
    Err(bad("every numbered name for a document is taken"))
}

/// Gives `temp` the name `dest` without replacing anything: `false` when `dest` is taken.
fn place(temp: &Path, dest: &Path) -> Result<bool, Error> {
    match write::hard_link(temp, dest) {
        Ok(()) => return Ok(true),
        Err(err) if err.kind() == io::ErrorKind::AlreadyExists => return Ok(false),
        // No hard links on this drive: a rename, once the name is checked free.
        Err(_) => {}
    }
    if exists(dest).map_err(|err| failed("stat", dest, err, Vec::new()))? {
        return Ok(false);
    }
    write::rename(temp, dest).map_err(|err| failed("rename", dest, err, Vec::new()))?;
    Ok(true)
}

/// `name` with ` (n)` before its extension.
fn numbered(name: &str, n: u32) -> String {
    match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => format!("{stem} ({n}).{ext}"),
        _ => format!("{name} ({n})"),
    }
}

/// Whether `name` is one plain name a matter keeps: not empty, `.` or `..`, no separator or
/// `:`, no control character, not hidden, and no name a checkpoint leaves out.
fn is_one_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains(['/', '\\', ':'])
        && !name.chars().any(char::is_control)
        && !name.ends_with([' ', '.'])
        && MatterPath::new(name).is_ok()
        && !crate::is_excluded_path(name)
}

fn failed(op: &'static str, path: &Path, source: io::Error, placed: Vec<MatterPath>) -> Error {
    Error::BringInFailed {
        op,
        path: path.to_path_buf(),
        source,
        placed,
    }
}

/// `error`, naming the documents placed before it when it is a failed write.
fn naming(error: Error, placed: Vec<MatterPath>) -> Error {
    if let Error::BringInFailed {
        op, path, source, ..
    } = error
    {
        return Error::BringInFailed {
            op,
            path,
            source,
            placed,
        };
    }
    error
}

#[cfg(test)]
#[path = "documents_tests.rs"]
mod tests;
