//! `cargo metadata` for `notices write`: each registry crate's licence, authors and folder, the
//! crates a package's normal dependencies reach for given targets, and an entry with each
//! crate's texts.

use super::render::{Entry, Text};
use super::{Failure, licence_files, read_path, standard_texts};
use crate::process::{Cmd, Program, run_quiet};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// `cargo metadata` resolves from a lock and may download every crate's source once.
const TIMEOUT: Duration = Duration::from_secs(600);

/// What `cargo metadata` says of one registry crate.
pub(crate) struct Meta {
    licence: Option<String>,
    licence_file: Option<String>,
    /// Its `authors`, without their email addresses, joined; None when it names none.
    authors: Option<String>,
    dir: PathBuf,
}

/// `cargo metadata --format-version 1 --locked`, run in `dir` with `extra` arguments after.
pub(crate) fn run(dir: &Path, extra: &[String]) -> Result<serde_json::Value, Failure> {
    let mut args: Vec<String> = ["metadata", "--format-version", "1", "--locked"]
        .map(str::to_owned)
        .to_vec();
    args.extend(extra.iter().cloned());
    let cmd = Cmd::new(Program::Cargo, args, TIMEOUT);
    let ran =
        run_quiet(&cmd, dir).map_err(|error| Failure::io("running cargo metadata", &error))?;
    if !ran.success() {
        return Err(Failure::new(
            format!("`{cmd}` failed: {}", ran.stderr.trim()),
            "fix what cargo says, then run it again",
        ));
    }
    serde_json::from_str(&ran.stdout)
        .map_err(|error| Failure::new(format!("cargo metadata: {error}"), "run it again"))
}

fn packages(json: &serde_json::Value) -> impl Iterator<Item = &serde_json::Value> {
    json.get("packages")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
}

fn field<'v>(package: &'v serde_json::Value, key: &str) -> Option<&'v str> {
    package.get(key).and_then(serde_json::Value::as_str)
}

/// The registry crates of a `cargo metadata` output by `name version`.
pub(crate) fn metas(json: &serde_json::Value) -> BTreeMap<String, Meta> {
    let mut out = BTreeMap::new();
    for package in packages(json) {
        let registry =
            field(package, "source").is_some_and(|source| source.starts_with("registry+"));
        let (Some(name), Some(version), Some(manifest)) = (
            field(package, "name"),
            field(package, "version"),
            field(package, "manifest_path"),
        ) else {
            continue;
        };
        let Some(dir) = Path::new(manifest).parent() else {
            continue;
        };
        if registry {
            out.insert(
                format!("{name} {version}"),
                Meta {
                    licence: field(package, "license").map(str::to_owned),
                    licence_file: field(package, "license_file").map(str::to_owned),
                    authors: authors(package),
                    dir: dir.to_path_buf(),
                },
            );
        }
    }
    out
}

/// The registry crates (`name version`, sorted) the workspace package `root` reaches through
/// normal dependencies (not dev or build ones) in a `cargo metadata` output, whose
/// `--filter-platform` arguments chose the targets.
pub(crate) fn normal_closure(json: &serde_json::Value, root: &str) -> Result<Vec<String>, String> {
    let mut ids: BTreeMap<&str, &serde_json::Value> = BTreeMap::new();
    for package in packages(json) {
        if let Some(id) = field(package, "id") {
            ids.insert(id, package);
        }
    }
    let start = ids
        .iter()
        .find(|(_, package)| {
            field(package, "name") == Some(root)
                && package
                    .get("source")
                    .is_some_and(serde_json::Value::is_null)
        })
        .map(|(id, _)| (*id).to_owned())
        .ok_or_else(|| format!("no workspace package {root}"))?;
    let nodes: BTreeMap<&str, &serde_json::Value> = json
        .get("resolve")
        .and_then(|resolve| resolve.get("nodes"))
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|node| field(node, "id").map(|id| (id, node)))
        .collect();
    let mut seen = BTreeSet::new();
    let mut stack = vec![start];
    while let Some(id) = stack.pop() {
        if !seen.insert(id.clone()) {
            continue;
        }
        let node = nodes
            .get(id.as_str())
            .ok_or_else(|| format!("no resolve node {id}"))?;
        for dep in node
            .get("deps")
            .and_then(serde_json::Value::as_array)
            .into_iter()
            .flatten()
        {
            let normal = dep
                .get("dep_kinds")
                .and_then(serde_json::Value::as_array)
                .into_iter()
                .flatten()
                .any(|kind| kind.get("kind").is_some_and(serde_json::Value::is_null));
            if let (true, Some(pkg)) = (normal, field(dep, "pkg")) {
                stack.push(pkg.to_owned());
            }
        }
    }
    let mut keys: Vec<String> = seen
        .iter()
        .filter_map(|id| ids.get(id.as_str()))
        .filter(|package| field(package, "source").is_some())
        .filter_map(|package| {
            Some(format!(
                "{} {}",
                field(package, "name")?,
                field(package, "version")?
            ))
        })
        .collect();
    keys.sort();
    Ok(keys)
}

/// The entry of the crate `key`, with the licence files in its folder (and its manifest's
/// `license-file`), or the standard texts of its licence when it carries none.
pub(crate) fn entry(key: &str, meta: &Meta) -> Result<Entry, Failure> {
    let mut texts = licence_files(&meta.dir)?;
    if let Some(file) = &meta.licence_file
        && !texts.iter().any(|text| &text.source == file)
    {
        let body = read_path(&meta.dir.join(file), &format!("{key} {file}"))?;
        texts.push(Text {
            source: file.clone(),
            body,
        });
    }
    let licence = meta
        .licence
        .clone()
        .unwrap_or_else(|| "see its licence file".to_owned());
    if texts.is_empty() {
        texts = standard_texts(key, &licence, meta.authors.as_deref())?;
    }
    let (name, version) = key.split_once(' ').unwrap_or((key, ""));
    Ok(Entry {
        name: name.to_owned(),
        version: Some(version.to_owned()),
        licence,
        note: None,
        texts,
    })
}

/// A package's `authors` from `cargo metadata`, each without its `<email>`, joined by commas.
fn authors(package: &serde_json::Value) -> Option<String> {
    let names: Vec<&str> = package
        .get("authors")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(serde_json::Value::as_str)
        .map(|author| author.split('<').next().unwrap_or_default().trim())
        .filter(|name| !name.is_empty())
        .collect();
    (!names.is_empty()).then(|| names.join(", "))
}
