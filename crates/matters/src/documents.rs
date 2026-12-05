//! New documents Clauseo writes into a matter's folder on the lawyer's own action (decision
//! record 0066: chats brought over from other apps), each recorded by a key so the same one is
//! never written twice.
//!
//! - Each document goes at `<folder>/<name>` in the matter folder, one level down, or at the
//!   first free `<name> (2)` to `<name> (999)`: it never replaces a file. Every name is checked
//!   (one plain name, a matter path) before it is tried. It is written in
//!   `.clauseo/incoming-documents/` (a folder no checkpoint walks, no papers list shows, the
//!   agent may not write), synced, then given its name by a hard link or a rename that never
//!   replaces (`write/anchored.rs`). The matter folder, `.clauseo`, the staging folder and the
//!   document's folder are each opened once and used by handle; a link at any of them (an app
//!   folder that is a link to elsewhere) fails the write, and nothing lands outside the matter.
//! - `.clauseo/added-documents.json` records each key with the path it took, written whole by
//!   a temp file and a rename. Before a batch is placed, its keys are recorded as pending, with
//!   the folder each goes in and its marker: a line every document holds in its first
//!   [`MARKER_BYTES`] bytes (`chat: <key>`). After the batch the record is written again with
//!   the paths. A stop or a failed record between the two leaves the keys pending; the next
//!   write finds each pending document by its marker in its folder and records it, so a retry
//!   writes no numbered copy.
//! - A key counts as added while its file is still at its path ([`added_keys`]), so a document
//!   the lawyer deleted can come back, and one they renamed or moved comes again under its old
//!   name.
//! - The record is read only up to [`LEDGER_MAX`] bytes; one that does not read (damaged, too
//!   big, a link) fails the write ([`Error::BringInFailed`], op `read`), never counts as empty.
//!   A record that would pass the limit drops the keys whose files are gone, then fails the
//!   write before anything is placed (op `record`).
//! - Nothing here takes a checkpoint: the next one records the documents as the lawyer's
//!   change, as it does a bring-in's copies.
//! - A failure part way is [`Error::BringInFailed`] naming the documents placed before it.

use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read as _, Write as _};
use std::path::Path;

use clauseo_protocol::MatterPath;
use serde::{Deserialize, Serialize};

use crate::bring_in::exists;
use crate::matter::json;
use crate::write::anchored::Folder;
use crate::{Error, fsync};

/// The ledger's file in `.clauseo`.
const LEDGER: &str = "added-documents.json";

/// The ledger's temp file, renamed over it.
const LEDGER_TEMP: &str = "added-documents.json.tmp";

/// Where a document is written before it takes its name.
const INCOMING: &str = "incoming-documents";

/// The most bytes of a ledger read back, and written.
pub const LEDGER_MAX: u64 = 32 * 1024 * 1024;

/// A document's marker line sits within its first this many bytes.
pub const MARKER_BYTES: usize = 4096;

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
    /// A line of its own in its first [`MARKER_BYTES`] bytes that names it (`chat: <key>`):
    /// how a write cut short finds it again.
    pub marker: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Ledger {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    documents: BTreeMap<String, String>,
    /// Keys a batch began to place and has not recorded yet.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pending: BTreeMap<String, Pending>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Pending {
    folder: String,
    marker: String,
}

/// The most bytes of a ledger; smaller in tests that set it.
fn ledger_max() -> u64 {
    #[cfg(test)]
    if let Some(max) = tests::LEDGER_LIMIT.get() {
        return max;
    }
    LEDGER_MAX
}

/// The ledger in `clauseo` (the open `.clauseo`): empty when there is none.
fn read_ledger(clauseo: &Folder) -> Result<Ledger, Error> {
    let path = clauseo.path().join(LEDGER);
    let file = match clauseo.open_file(LEDGER) {
        Ok(file) => file,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(Ledger::default()),
        Err(err) => return Err(failed("read", &path, err, Vec::new())),
    };
    let max = ledger_max();
    let mut bytes = Vec::new();
    file.take(max.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(|err| failed("read", &path, err, Vec::new()))?;
    if bytes.len() as u64 > max {
        let err = io::Error::new(io::ErrorKind::FileTooLarge, "the record is too big to read");
        return Err(failed("read", &path, err, Vec::new()));
    }
    serde_json::from_slice(&bytes)
        .map_err(|err| failed("read", &path, io::Error::other(err), Vec::new()))
}

/// Writes `ledger` whole, by a temp file and a rename, within [`LEDGER_MAX`]: past it, the keys
/// whose files are gone are dropped first, then it fails (`record`).
fn write_ledger(
    root: &Path,
    clauseo: &Folder,
    ledger: &mut Ledger,
    room: u64,
) -> Result<(), Error> {
    let path = clauseo.path().join(LEDGER);
    let too_big = || {
        let err = io::Error::new(io::ErrorKind::FileTooLarge, "the record would be too big");
        failed("record", &path, err, Vec::new())
    };
    let mut bytes = encode(ledger, &path)?;
    if bytes.len() as u64 + room > ledger_max() {
        ledger
            .documents
            .retain(|_, rel| exists(&root.join(rel.as_str())).unwrap_or(true));
        bytes = encode(ledger, &path)?;
        if bytes.len() as u64 + room > ledger_max() {
            return Err(too_big());
        }
    }
    #[cfg(test)]
    if tests::FAIL_RECORD.get() && ledger.pending.is_empty() {
        return Err(failed(
            "record",
            &path,
            io::Error::other("injected"),
            Vec::new(),
        ));
    }
    let write = |op, err| failed(op, &path, err, Vec::new());
    match clauseo.remove_file(LEDGER_TEMP) {
        Ok(()) => {}
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(write("remove", err)),
    }
    let mut file = clauseo
        .create_file(LEDGER_TEMP)
        .map_err(|err| write("create", err))?;
    file.write_all(&bytes).map_err(|err| write("write", err))?;
    fsync::sync_file(&file).map_err(|err| write("sync", err))?;
    drop(file);
    clauseo
        .replace(LEDGER_TEMP, LEDGER)
        .map_err(|err| write("rename", err))?;
    clauseo.sync().map_err(|err| write("sync", err))
}

fn encode(ledger: &Ledger, path: &Path) -> Result<Vec<u8>, Error> {
    serde_json::to_vec_pretty(ledger)
        .map_err(|err| failed("encode", path, io::Error::other(err), Vec::new()))
}

/// Whether the matter folder `folder` records documents added here (its ledger is there).
/// One stat; reads nothing.
pub fn has_added(folder: &Path) -> bool {
    exists(&folder.join(json::DIR).join(LEDGER)).unwrap_or(false)
}

/// The keys of the documents added before into the matter folder `folder` whose file is still
/// at the path it took; keys a write left pending are not among them. Reads Clauseo's own
/// record and stats; writes nothing. Safe off the matter's thread: a write racing it only makes
/// a key look missing or present a moment early. A record that does not read is an error.
pub fn added_keys(folder: &Path) -> Result<BTreeSet<String>, Error> {
    let Some(ledger) = open_ledger(folder)?.map(|(_, _, ledger)| ledger) else {
        return Ok(BTreeSet::new());
    };
    Ok(present(folder, &ledger))
}

/// The keys of `ledger` whose file is still at its path.
fn present(folder: &Path, ledger: &Ledger) -> BTreeSet<String> {
    ledger
        .documents
        .iter()
        .filter(|(_, path)| exists(&folder.join(path.as_str())).unwrap_or(true))
        .map(|(key, _)| key.clone())
        .collect()
}

/// The matter folder and its `.clauseo`, opened, and the ledger; `None` with no `.clauseo`.
fn open_ledger(folder: &Path) -> Result<Option<(Folder, Folder, Ledger)>, Error> {
    let root = Folder::open(folder).map_err(|err| failed("open", folder, err, Vec::new()))?;
    let clauseo = match root.child(json::DIR, false) {
        Ok(dir) => dir,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(failed("open", &folder.join(json::DIR), err, Vec::new())),
    };
    let ledger = read_ledger(&clauseo)?;
    Ok(Some((root, clauseo, ledger)))
}

/// Records the documents a write left pending (found by their markers), then answers the keys
/// added (see [`added_keys`]). Writes the record only when something was pending.
pub(crate) fn settle(folder: &Path) -> Result<BTreeSet<String>, Error> {
    let Some((root, clauseo, mut ledger)) = open_ledger(folder)? else {
        return Ok(BTreeSet::new());
    };
    reconcile(folder, &root, &clauseo, &mut ledger)?;
    Ok(present(folder, &ledger))
}

/// Finds each pending key's document in its folder by its marker and records it; drops the
/// pending keys, found or not, and writes the record. Nothing when none is pending.
fn reconcile(
    folder: &Path,
    root: &Folder,
    clauseo: &Folder,
    ledger: &mut Ledger,
) -> Result<(), Error> {
    if ledger.pending.is_empty() {
        return Ok(());
    }
    let mut by_folder: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    for (key, pending) in std::mem::take(&mut ledger.pending) {
        by_folder
            .entry(pending.folder)
            .or_default()
            .insert(pending.marker, key);
    }
    for (sub, mut markers) in by_folder {
        let dir = match root.child(&sub, false) {
            Ok(dir) => dir,
            Err(err) if err.kind() == io::ErrorKind::NotFound => continue,
            Err(err) => return Err(failed("open", &folder.join(&sub), err, Vec::new())),
        };
        let mut names = dir
            .names()
            .map_err(|err| failed("list", dir.path(), err, Vec::new()))?;
        names.sort();
        for (name, file) in names {
            if !file || markers.is_empty() {
                continue;
            }
            let Ok(head) = head_of(&dir, &name) else {
                continue;
            };
            let found = markers.keys().find(|m| holds_marker(&head, m)).cloned();
            if let Some(key) = found.and_then(|marker| markers.remove(&marker)) {
                let rel = format!("{sub}/{name}");
                if MatterPath::new(&rel).is_ok() {
                    ledger.documents.insert(key, rel);
                }
            }
        }
    }
    write_ledger(folder, clauseo, ledger, 0)
}

/// The first [`MARKER_BYTES`] bytes of the file `name` in `dir`, never through a link.
fn head_of(dir: &Folder, name: &str) -> io::Result<Vec<u8>> {
    let file = dir.open_file(name)?;
    if !file.metadata()?.is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let mut head = Vec::with_capacity(MARKER_BYTES);
    file.take(MARKER_BYTES as u64).read_to_end(&mut head)?;
    Ok(head)
}

/// Whether `marker` is a whole line of `head` (a cut last line does not count).
fn holds_marker(head: &[u8], marker: &str) -> bool {
    let mut lines: Vec<&[u8]> = head.split(|&b| b == b'\n').collect();
    if head.len() >= MARKER_BYTES {
        lines.pop();
    }
    lines
        .into_iter()
        .any(|line| line.strip_suffix(b"\r").unwrap_or(line) == marker.as_bytes())
}

/// Writes `docs` into `folder` (see the module), skipping each key added before; answers the
/// paths written, in `docs`' order.
pub(crate) fn add(folder: &Path, docs: &[NewDocument]) -> Result<Vec<MatterPath>, Error> {
    for doc in docs {
        check(doc)?;
    }
    let root = Folder::open(folder).map_err(|err| failed("open", folder, err, Vec::new()))?;
    let clauseo = root
        .child(json::DIR, false)
        .map_err(|err| failed("open", &folder.join(json::DIR), err, Vec::new()))?;
    let mut ledger = read_ledger(&clauseo)?;
    ledger.version = 1;
    reconcile(folder, &root, &clauseo, &mut ledger)?;
    let mut added = present(folder, &ledger);
    let todo: Vec<&NewDocument> = docs
        .iter()
        .filter(|d| added.insert(d.key.clone()))
        .collect();
    if todo.is_empty() {
        return Ok(Vec::new());
    }
    for doc in &todo {
        let pending = Pending {
            folder: doc.folder.clone(),
            marker: doc.marker.clone(),
        };
        ledger.pending.insert(doc.key.clone(), pending);
    }
    // Room for every path the batch may record, at its longest numbered name.
    let room: u64 = todo
        .iter()
        .map(|d| (d.key.len() + d.folder.len() + d.name.len() + 32) as u64)
        .sum();
    write_ledger(folder, &clauseo, &mut ledger, room)?;
    let staging = staging(&clauseo)?;
    let mut placed: Vec<MatterPath> = Vec::new();
    let mut result = Ok(());
    for (n, doc) in todo.iter().enumerate() {
        match add_one(&root, &staging, &n.to_string(), doc) {
            Ok(path) => {
                ledger.pending.remove(&doc.key);
                ledger
                    .documents
                    .insert(doc.key.clone(), path.as_str().to_owned());
                placed.push(path);
            }
            Err(error) => {
                // The keys after it were never tried; its own stays pending, for the next
                // write to look for.
                for later in todo.iter().skip(n + 1) {
                    ledger.pending.remove(&later.key);
                }
                result = Err(error);
                break;
            }
        }
    }
    let _cleared = clear(&clauseo, &staging);
    let recorded = write_ledger(folder, &clauseo, &mut ledger, 0);
    match (result, recorded) {
        (Err(error), _) | (Ok(()), Err(error)) => Err(naming(error, placed)),
        (Ok(()), Ok(())) => Ok(placed),
    }
}

/// A document's folder, name and marker, checked before anything is written.
fn check(doc: &NewDocument) -> Result<(), Error> {
    let bad = |why| Err(Error::BringInStale { why });
    if !is_one_name(&doc.folder) || !is_one_name(&doc.name) {
        return bad("a document's folder or name is no plain name");
    }
    let head = doc.bytes.get(..MARKER_BYTES).unwrap_or(&doc.bytes);
    if doc.marker.is_empty() || doc.marker.contains('\n') || !holds_marker(head, &doc.marker) {
        return bad("a document holds no marker line near its start");
    }
    Ok(())
}

/// The staging folder in `.clauseo`, emptied of what a stopped write left.
fn staging(clauseo: &Folder) -> Result<Folder, Error> {
    let path = clauseo.path().join(INCOMING);
    match clauseo.child(INCOMING, false) {
        Ok(old) => {
            clear(clauseo, &old).map_err(|err| failed("remove", &path, err, Vec::new()))?;
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        // A link or a file there: removed as one name, never followed.
        Err(err) if err.kind() == io::ErrorKind::NotADirectory => clauseo
            .remove_file(INCOMING)
            .map_err(|err| failed("remove", &path, err, Vec::new()))?,
        Err(err) => return Err(failed("open", &path, err, Vec::new())),
    }
    clauseo
        .child(INCOMING, true)
        .map_err(|err| failed("create", &path, err, Vec::new()))
}

/// Removes the files in the staging folder, then the folder.
fn clear(clauseo: &Folder, staging: &Folder) -> io::Result<()> {
    for (name, _) in staging.names()? {
        staging.remove_file(&name)?;
    }
    clauseo.remove_dir(INCOMING)
}

/// Writes one document as `temp` in `staging` and gives it the first free name.
fn add_one(
    root: &Folder,
    staging: &Folder,
    temp: &str,
    doc: &NewDocument,
) -> Result<MatterPath, Error> {
    let bad = |why| Error::BringInStale { why };
    let at = staging.path().join(temp);
    let dir = root
        .child(&doc.folder, true)
        .map_err(|err| failed("open", &root.path().join(&doc.folder), err, Vec::new()))?;
    let mut file = staging
        .create_file(temp)
        .map_err(|err| failed("create", &at, err, Vec::new()))?;
    file.write_all(&doc.bytes)
        .map_err(|err| failed("write", &at, err, Vec::new()))?;
    fsync::sync_file(&file).map_err(|err| failed("sync", &at, err, Vec::new()))?;
    drop(file);
    for n in 1..=TRIES {
        let name = if n == 1 {
            doc.name.clone()
        } else {
            numbered(&doc.name, n)
        };
        let rel = format!("{}/{name}", doc.folder);
        let path = MatterPath::new(&rel)
            .ok()
            .filter(|_| is_one_name(&name))
            .ok_or_else(|| bad("a document's numbered name is no matter path"))?;
        #[cfg(test)]
        tests::before_place(&dir, &name);
        let placed = staging
            .place(temp, &dir, &name)
            .map_err(|err| failed("rename", &dir.path().join(&name), err, Vec::new()))?;
        if placed {
            dir.sync()
                .map_err(|err| failed("sync", dir.path(), err, Vec::new()))?;
            return Ok(path);
        }
    }
    Err(bad("every numbered name for a document is taken"))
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
