//! The npm packages: which ship (offline, from `ui/pnpm-lock.yaml`), and each one's licence and
//! texts (from its folder in pnpm's store, `ui/node_modules/.pnpm`).

use super::render::Entry;
use super::{
    Failure, NPM_BUNDLED, NPM_PROJECTS, Tree, licence_files, read, read_path, standard_texts,
};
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
    shipped_from(&lock, &NPM_PROJECTS, &NPM_BUNDLED).map_err(|why| lock_failure(&why))
}

fn lock_failure(why: &str) -> Failure {
    Failure::new(
        format!("{LOCK}: {why}"),
        "run `pnpm -C ui install --frozen-lockfile` to see whether the lock is current",
    )
}

/// The lock's main document: its importers and its snapshots by key.
struct Lock {
    importers: Rc<Node>,
    snapshots: BTreeMap<String, Rc<Node>>,
}

fn parse(lock: &str, projects: &[&str]) -> Result<Lock, String> {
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
    let snapshots = get(main, "snapshots")
        .ok_or("no snapshots")?
        .entries()
        .into_iter()
        .filter_map(|(key, value)| key.scalar().map(|key| (key.to_owned(), value)))
        .collect();
    Ok(Lock {
        importers,
        snapshots,
    })
}

/// Each project's dependencies (and optional ones), by name and the version the lock gives.
fn direct(lock: &Lock, projects: &[&str]) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for project in projects {
        let node = get(&lock.importers, project).ok_or_else(|| format!("no importer {project}"))?;
        for (name, version) in dependencies(&node) {
            let version = get(&version, "version")
                .and_then(|version| version.scalar().map(str::to_owned))
                .ok_or_else(|| format!("{project}: {name} has no version"))?;
            out.push((name, version));
        }
    }
    Ok(out)
}

/// The packages reachable from the dependencies (and optional dependencies) of `projects` in the
/// lock `lock`, through each snapshot's dependencies, plus `bundled`: each dev dependency the
/// build carries, with its tree or alone. A workspace link is followed by its own project, so it
/// is not a package.
pub(crate) fn shipped_from(
    lock: &str,
    projects: &[&str],
    bundled: &[(&str, Tree)],
) -> Result<Vec<String>, String> {
    let lock = parse(lock, projects)?;
    let mut stack: Vec<String> = direct(&lock, projects)?
        .into_iter()
        .filter(|(_, version)| !version.starts_with("link:"))
        .map(|(name, version)| format!("{name}@{version}"))
        .collect();
    let mut keys = BTreeSet::new();
    for (name, tree) in bundled {
        let found: Vec<&String> = lock
            .snapshots
            .keys()
            .filter(|key| base(key).split_once(' ').is_some_and(|(n, _)| n == *name))
            .collect();
        let versions: BTreeSet<String> = found.iter().map(|key| base(key)).collect();
        if versions.len() != 1 {
            return Err(format!(
                "{name} has {} versions in the lock, and NPM_BUNDLED cannot tell which the build \
                 carries",
                versions.len()
            ));
        }
        match tree {
            Tree::Whole => stack.extend(found.into_iter().cloned()),
            Tree::Alone => keys.extend(versions),
        }
    }
    let mut seen = BTreeSet::new();
    while let Some(key) = stack.pop() {
        if !seen.insert(key.clone()) {
            continue;
        }
        let snapshot = lock
            .snapshots
            .get(&key)
            .ok_or_else(|| format!("no snapshot {key}"))?;
        for (name, version) in dependencies(snapshot) {
            let version = version
                .scalar()
                .ok_or_else(|| format!("{key}: {name}'s version is not text"))?;
            stack.push(format!("{name}@{version}"));
        }
    }
    keys.extend(seen.iter().map(|key| base(key)));
    Ok(keys.into_iter().collect())
}

/// The folders whose files the build carries, repo-relative.
const SOURCES: [&str; 2] = ["ui/app/src", "ui/components/src"];

/// Files the shipped pages never import, by a part of their path: tests and their rigs, the
/// review and gallery pages and the dev probe (`vite.config.ts` builds only index.html and
/// settings.html), and type declarations.
const DEV_ONLY: [&str; 11] = [
    ".test.",
    ".check.",
    "-rig.",
    "/rig.",
    "/testing/",
    "/review/",
    "/gallery/",
    "fixture",
    "dev-hooks.",
    "probe-",
    ".d.ts",
];

/// Each package a shipped source file imports for its value (not `import type`) that is neither
/// a dependency of `NPM_PROJECTS` nor in `NPM_BUNDLED`, with the first file that imports it: a
/// dev dependency the build would carry without the notices listing it.
pub(crate) fn unlisted_imports(root: &Path) -> Result<Vec<String>, Failure> {
    let lock = parse(&read(root, LOCK)?, &NPM_PROJECTS).map_err(|why| lock_failure(&why))?;
    let mut allowed: BTreeSet<String> = direct(&lock, &NPM_PROJECTS)
        .map_err(|why| lock_failure(&why))?
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    allowed.extend(NPM_BUNDLED.iter().map(|(name, _)| (*name).to_owned()));
    let mut files = Vec::new();
    for folder in SOURCES {
        walk(&root.join(folder), folder, &mut files)?;
    }
    files.sort();
    let mut found: BTreeMap<String, String> = BTreeMap::new();
    for (path, shown) in files {
        if DEV_ONLY.iter().any(|part| shown.contains(part)) {
            continue;
        }
        let text = read_path(&path, &shown)?;
        let css = Path::new(&shown)
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("css"));
        let names = if css {
            css_imports(&text)
        } else {
            imports(&text)
        };
        for name in names {
            if !allowed.contains(&name) {
                found.entry(name).or_insert_with(|| shown.clone());
            }
        }
    }
    Ok(found
        .into_iter()
        .map(|(name, file)| format!("{file} imports {name}"))
        .collect())
}

/// Every `.ts`, `.tsx` and `.css` file under `dir`, with its repo-relative path.
fn walk(
    dir: &Path,
    shown: &str,
    out: &mut Vec<(std::path::PathBuf, String)>,
) -> Result<(), Failure> {
    let listing =
        std::fs::read_dir(dir).map_err(|error| Failure::io(&format!("listing {shown}"), &error))?;
    for item in listing {
        let item = item.map_err(|error| Failure::io(&format!("listing {shown}"), &error))?;
        let Some(name) = item.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        let path = item.path();
        let inner = format!("{shown}/{name}");
        if item.file_type().is_ok_and(|kind| kind.is_dir()) {
            walk(&path, &inner, out)?;
        } else if [".ts", ".tsx", ".css"]
            .iter()
            .any(|ext| name.ends_with(ext))
        {
            out.push((path, inner));
        }
    }
    Ok(())
}

/// The packages a TypeScript file imports for their value: a statement starting a line with
/// `import` or `export` that names a module (`... from "x"`, `import "x"`), not `import type` or
/// `export type`, and every `import("x")`. Comments are left out first.
pub(crate) fn imports(text: &str) -> Vec<String> {
    let code = strip_comments(text);
    let mut out = Vec::new();
    let mut offset: usize = 0;
    for line in code.split_inclusive('\n') {
        let at = offset;
        offset = offset.saturating_add(line.len());
        let trimmed = line.trim_start();
        let Some(rest) = trimmed
            .strip_prefix("import")
            .or_else(|| trimmed.strip_prefix("export"))
        else {
            continue;
        };
        let next = rest.trim_start();
        if !rest.starts_with([' ', '\t', '{', '*', '"', '\''])
            || next.starts_with("type ")
            || next.starts_with("type{")
        {
            continue;
        }
        let from = at.saturating_add(line.len().saturating_sub(rest.len()));
        let statement = code
            .get(from..)
            .and_then(|tail| tail.split(';').next())
            .unwrap_or_default();
        let spec = if next.starts_with(['"', '\'']) {
            quoted(next)
        } else {
            statement
                .rfind("from ")
                .and_then(|from| statement.get(from.saturating_add(5)..))
                .and_then(|tail| quoted(tail.trim_start()))
        };
        out.extend(spec.and_then(|spec| package(&spec)));
    }
    let mut at: usize = 0;
    while let Some(found) = code.get(at..).and_then(|rest| rest.find("import(")) {
        let start = at.saturating_add(found);
        at = start.saturating_add("import(".len());
        let before = code.get(..start).and_then(|b| b.chars().next_back());
        if before.is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '.' || c == '$') {
            continue;
        }
        let spec = code.get(at..).and_then(|rest| quoted(rest.trim_start()));
        out.extend(spec.and_then(|spec| package(&spec)));
    }
    out
}

/// The packages a CSS file names in `@import "x"` or `@plugin "x"`.
pub(crate) fn css_imports(text: &str) -> Vec<String> {
    let code = strip_comments(text);
    ["@import", "@plugin"]
        .iter()
        .flat_map(|rule| code.split(rule).skip(1))
        .filter_map(|rest| quoted(rest.trim_start()))
        .filter_map(|spec| package(&spec))
        .collect()
}

/// The string a quote at the start of `text` opens, if any.
fn quoted(text: &str) -> Option<String> {
    let quote = text.chars().next().filter(|c| *c == '"' || *c == '\'')?;
    let body = text.get(1..)?;
    body.find(quote)
        .and_then(|end| body.get(..end))
        .map(str::to_owned)
}

/// The package an import specifier names: `@scope/name` or `name`, without a subpath or query;
/// None for a relative path, a `node:` or `virtual:` module, or the workspace's own `@clauseo/`.
fn package(spec: &str) -> Option<String> {
    let spec = spec.split('?').next().unwrap_or_default();
    let plain = |c: char| c.is_ascii_alphanumeric() || "@._/-".contains(c);
    if spec.is_empty()
        || !spec.chars().all(plain)
        || spec.starts_with('.')
        || spec.starts_with('/')
        || spec.contains(':')
        || spec.starts_with("@clauseo/")
    {
        return None;
    }
    let mut parts = spec.split('/');
    let first = parts.next()?;
    if first.starts_with('@') {
        parts.next().map(|second| format!("{first}/{second}"))
    } else {
        Some(first.to_owned())
    }
}

/// `text` with its `/* */` and `//` comments taken out (a `//` after a `:` is kept, as in a URL).
fn strip_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix("/*") {
            rest = after
                .find("*/")
                .and_then(|end| after.get(end.saturating_add(2)..))
                .unwrap_or_default();
        } else if rest.starts_with("//") && !out.ends_with(':') {
            rest = rest
                .find('\n')
                .and_then(|end| rest.get(end..))
                .unwrap_or_default();
        } else {
            let mut chars = rest.chars();
            if let Some(c) = chars.next() {
                out.push(c);
            }
            rest = chars.as_str();
        }
    }
    out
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
            texts = standard_texts(key, &licence, author_of(&json).as_deref())?;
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

/// A package.json's `author`, as text or as `{name}`, with any `<email>` and `(url)` left out.
fn author_of(json: &serde_json::Value) -> Option<String> {
    let author = json.get("author")?;
    let text = author
        .as_str()
        .or_else(|| author.get("name").and_then(serde_json::Value::as_str))?;
    let name = text.split(['<', '(']).next().unwrap_or_default().trim();
    (!name.is_empty()).then(|| name.to_owned())
}
