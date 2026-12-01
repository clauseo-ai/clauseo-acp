//! The npm packages: which ship (offline, from `ui/pnpm-lock.yaml`), and each one's licence and
//! texts (from its folder in pnpm's store, `ui/node_modules/.pnpm`).

use super::render::Entry;
use super::{Failure, NPM_PROJECTS, licence_files, read, read_path, standard_texts};
use crate::checks::pins::yaml::{self, Node};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::rc::Rc;

/// The lock, repo-relative.
const LOCK: &str = "ui/pnpm-lock.yaml";

/// pnpm's store of the installed packages, repo-relative.
const STORE: &str = "ui/node_modules/.pnpm";

/// The shipped packages as `name version`, sorted.
pub(crate) fn shipped(root: &Path) -> Result<Vec<String>, Failure> {
    let lock = read(root, LOCK)?;
    shipped_from(&lock, &NPM_PROJECTS).map_err(|why| {
        Failure::new(
            format!("{LOCK}: {why}"),
            "run `pnpm -C ui install --frozen-lockfile` to see whether the lock is current",
        )
    })
}

/// The packages reachable from the dependencies (and optional dependencies) of `projects` in the
/// lock `lock`, through each snapshot's dependencies; a workspace link is followed by its own
/// project, so it is not a package.
pub(crate) fn shipped_from(lock: &str, projects: &[&str]) -> Result<Vec<String>, String> {
    let doc = yaml::parse(lock).map_err(|error| format!("line {}: {}", error.line, error.info))?;
    // pnpm writes its own install's lock as a first document; the projects are in a later one
    let main = doc
        .roots()
        .iter()
        .find(|root| {
            get(root, "importers").is_some_and(|importers| {
                projects
                    .iter()
                    .all(|project| get(&importers, project).is_some())
            })
        })
        .ok_or_else(|| format!("no document whose importers are {}", projects.join(" and ")))?;
    let importers = get(main, "importers").ok_or("no importers")?;
    let snapshots: BTreeMap<String, Rc<Node>> = get(main, "snapshots")
        .ok_or("no snapshots")?
        .entries()
        .into_iter()
        .filter_map(|(key, value)| key.scalar().map(|key| (key.to_owned(), value)))
        .collect();
    let mut stack = Vec::new();
    for project in projects {
        let node = get(&importers, project).ok_or_else(|| format!("no importer {project}"))?;
        for (name, version) in dependencies(&node) {
            let version = match get(&version, "version") {
                Some(version) => version.scalar().map(str::to_owned),
                None => None,
            }
            .ok_or_else(|| format!("{project}: {name} has no version"))?;
            if !version.starts_with("link:") {
                stack.push(format!("{name}@{version}"));
            }
        }
    }
    let mut seen = BTreeSet::new();
    while let Some(key) = stack.pop() {
        if !seen.insert(key.clone()) {
            continue;
        }
        let snapshot = snapshots
            .get(&key)
            .ok_or_else(|| format!("no snapshot {key}"))?;
        for (name, version) in dependencies(snapshot) {
            let version = version
                .scalar()
                .ok_or_else(|| format!("{key}: {name}'s version is not text"))?;
            stack.push(format!("{name}@{version}"));
        }
    }
    let keys: BTreeSet<String> = seen.iter().map(|key| base(key)).collect();
    Ok(keys.into_iter().collect())
}

/// A snapshot key without its peers and patch, as `name version`: `react-dom@19.2.8(react@...)`
/// is `react-dom 19.2.8`.
fn base(key: &str) -> String {
    let plain = key.split_once('(').map_or(key, |(plain, _)| plain);
    match plain.rsplit_once('@') {
        Some((name, version)) if !name.is_empty() => format!("{name} {version}"),
        _ => plain.to_owned(),
    }
}

/// The value under `key` in the mapping `node`.
fn get(node: &Node, key: &str) -> Option<Rc<Node>> {
    node.entries()
        .into_iter()
        .find(|(name, _)| name.scalar() == Some(key))
        .map(|(_, value)| value)
}

/// The entries of `node`'s `dependencies` and `optionalDependencies`: each name and its value.
fn dependencies(node: &Node) -> Vec<(String, Rc<Node>)> {
    ["dependencies", "optionalDependencies"]
        .iter()
        .filter_map(|table| get(node, table))
        .flat_map(|table| table.entries())
        .filter_map(|(name, value)| name.scalar().map(|name| (name.to_owned(), value)))
        .collect()
}

/// Each shipped package with its licence and texts, read from pnpm's store.
pub(crate) fn entries(root: &Path, shipped: &[String]) -> Result<Vec<Entry>, Failure> {
    let store = root.join(STORE);
    let install = "run `pnpm -C ui install --frozen-lockfile`, then run it again";
    let listing = std::fs::read_dir(&store)
        .map_err(|error| Failure::new(format!("listing {STORE}: {error}"), install))?;
    let mut folders = Vec::new();
    for item in listing {
        let item = item.map_err(|error| Failure::io(&format!("listing {STORE}"), &error))?;
        if let Some(name) = item.file_name().to_str() {
            folders.push(name.to_owned());
        }
    }
    folders.sort();
    let mut out = Vec::new();
    for key in shipped {
        let (name, version) = key.split_once(' ').unwrap_or((key, ""));
        let prefix = format!("{}@{version}", name.replace('/', "+"));
        let folder = folders
            .iter()
            .find(|folder| folder.as_str() == prefix || folder.starts_with(&format!("{prefix}_")))
            .ok_or_else(|| Failure::new(format!("{key} is not in {STORE}"), install))?;
        let dir = store.join(folder).join("node_modules").join(name);
        let manifest = read_path(&dir.join("package.json"), &format!("{key} package.json"))?;
        let json: serde_json::Value = serde_json::from_str(&manifest)
            .map_err(|error| Failure::new(format!("{key} package.json: {error}"), install))?;
        let licence = licence_of(&json).unwrap_or_else(|| "see its licence file".to_owned());
        let mut texts = licence_files(&dir)?;
        if texts.is_empty() {
            texts = standard_texts(key, &licence)?;
        }
        out.push(Entry {
            name: name.to_owned(),
            version: Some(version.to_owned()),
            licence,
            note: None,
            texts,
        });
    }
    Ok(out)
}

/// A package.json's licence: `license` as text or as `{type}`, or the old `licenses` list.
fn licence_of(json: &serde_json::Value) -> Option<String> {
    let of = |value: &serde_json::Value| {
        value
            .as_str()
            .or_else(|| value.get("type").and_then(serde_json::Value::as_str))
            .map(str::to_owned)
    };
    if let Some(licence) = json.get("license").and_then(of) {
        return Some(licence);
    }
    let list: Vec<String> = json
        .get("licenses")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(of)
        .collect();
    (!list.is_empty()).then(|| list.join(" OR "))
}
