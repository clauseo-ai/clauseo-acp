//! The Rust crates: which registry crates ship (offline, from `Cargo.lock` and the workspace
//! manifests), and each one's licence and texts (from `cargo metadata` and the crate's folder).

use super::render::{Entry, Text};
use super::{Failure, ROOTS, licence_files, read, read_path, standard_texts};
use crate::process::{Cmd, Program, run_quiet};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::time::Duration;

/// `cargo metadata` resolves from the lock and may download every crate's source once.
const METADATA_TIMEOUT: Duration = Duration::from_secs(600);

/// One `[[package]]` of `Cargo.lock`.
struct Locked {
    name: String,
    version: String,
    /// None for a workspace crate.
    source: Option<String>,
    /// As the lock writes them: `name`, `name version` or `name version (source)`.
    dependencies: Vec<String>,
}

/// The shipped registry crates as `name version`, sorted.
pub(crate) fn shipped(root: &Path) -> Result<Vec<String>, Failure> {
    let lock = read(root, "Cargo.lock")?;
    let normal = workspace_normal_dependencies(root)?;
    shipped_from(&lock, &normal, &ROOTS).map_err(|why| {
        Failure::new(
            format!("Cargo.lock: {why}"),
            "run `cargo metadata --locked` to see whether the lock is current",
        )
    })
}

/// The registry crates reachable from `roots` in the lock `lock`, following only the normal
/// dependencies `normal` names for a workspace crate and every dependency of a registry crate.
pub(crate) fn shipped_from(
    lock: &str,
    normal: &BTreeMap<String, BTreeSet<String>>,
    roots: &[&str],
) -> Result<Vec<String>, String> {
    let packages = parse_lock(lock)?;
    let mut by_name: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
    for (index, package) in packages.iter().enumerate() {
        by_name.entry(&package.name).or_default().push(index);
    }
    let find = |edge: &str| -> Result<usize, String> {
        let mut words = edge.split(' ');
        let name = words.next().unwrap_or_default();
        let version = words.next();
        let found: Vec<usize> = by_name
            .get(name)
            .into_iter()
            .flatten()
            .copied()
            .filter(|&index| {
                version
                    .is_none_or(|version| packages.get(index).is_some_and(|p| p.version == version))
            })
            .collect();
        match found.as_slice() {
            [one] => Ok(*one),
            [] => Err(format!("`{edge}` is not a package of the lock")),
            _ => Err(format!("`{edge}` names more than one package of the lock")),
        }
    };
    let mut stack = Vec::new();
    for root in roots {
        stack.push(find(root)?);
    }
    let mut seen = BTreeSet::new();
    while let Some(index) = stack.pop() {
        if !seen.insert(index) {
            continue;
        }
        let Some(package) = packages.get(index) else {
            continue;
        };
        let kept = match &package.source {
            Some(_) => None,
            None => Some(normal.get(&package.name).ok_or_else(|| {
                format!(
                    "workspace crate {} has no manifest under crates/",
                    package.name
                )
            })?),
        };
        for edge in &package.dependencies {
            let name = edge.split(' ').next().unwrap_or_default();
            if kept.is_none_or(|names| names.contains(name)) {
                stack.push(find(edge)?);
            }
        }
    }
    let mut keys: Vec<String> = seen
        .iter()
        .filter_map(|&index| packages.get(index))
        .filter(|package| package.source.is_some())
        .map(|package| format!("{} {}", package.name, package.version))
        .collect();
    keys.sort();
    Ok(keys)
}

fn parse_lock(lock: &str) -> Result<Vec<Locked>, String> {
    let table: toml::Table = lock.parse().map_err(|error| format!("{error}"))?;
    let Some(toml::Value::Array(packages)) = table.get("package") else {
        return Err("no [[package]]".to_owned());
    };
    let text = |package: &toml::Value, key: &str| {
        package
            .get(key)
            .and_then(toml::Value::as_str)
            .map(str::to_owned)
    };
    packages
        .iter()
        .map(|package| {
            let (Some(name), Some(version)) = (text(package, "name"), text(package, "version"))
            else {
                return Err("a [[package]] without its name or version".to_owned());
            };
            let dependencies = package
                .get("dependencies")
                .and_then(toml::Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(toml::Value::as_str)
                .map(str::to_owned)
                .collect();
            Ok(Locked {
                name,
                version,
                source: text(package, "source"),
                dependencies,
            })
        })
        .collect()
}

/// Each workspace crate's name and the package names of its normal dependencies (its
/// `[dependencies]` and every `[target.*.dependencies]`; not dev or build ones).
fn workspace_normal_dependencies(
    root: &Path,
) -> Result<BTreeMap<String, BTreeSet<String>>, Failure> {
    let mut manifests = vec![root.join("xtask").join("Cargo.toml")];
    let crates = root.join("crates");
    let listing =
        std::fs::read_dir(&crates).map_err(|error| Failure::io("listing crates/", &error))?;
    for item in listing {
        let item = item.map_err(|error| Failure::io("listing crates/", &error))?;
        let manifest = item.path().join("Cargo.toml");
        if manifest.is_file() {
            manifests.push(manifest);
        }
    }
    let mut out = BTreeMap::new();
    for manifest in manifests {
        let shown = manifest.display().to_string();
        let table: toml::Table = read_path(&manifest, &shown)?
            .parse()
            .map_err(|error| Failure::new(format!("{shown}: {error}"), "fix its TOML"))?;
        let Some(name) = table
            .get("package")
            .and_then(|package| package.get("name"))
            .and_then(toml::Value::as_str)
        else {
            continue;
        };
        out.insert(name.to_owned(), normal_dependencies(&table));
    }
    Ok(out)
}

/// The package names a manifest's normal dependencies resolve to: a renamed one's `package`.
pub(crate) fn normal_dependencies(manifest: &toml::Table) -> BTreeSet<String> {
    let mut tables = vec![manifest.get("dependencies")];
    if let Some(targets) = manifest.get("target").and_then(toml::Value::as_table) {
        tables.extend(targets.values().map(|target| target.get("dependencies")));
    }
    tables
        .into_iter()
        .flatten()
        .filter_map(toml::Value::as_table)
        .flat_map(|table| table.iter())
        .map(|(key, value)| {
            value
                .get("package")
                .and_then(toml::Value::as_str)
                .unwrap_or(key)
                .to_owned()
        })
        .collect()
}

/// What `cargo metadata` says of one registry crate.
struct Meta {
    licence: Option<String>,
    licence_file: Option<String>,
    /// Its `authors`, without their email addresses, joined; None when it names none.
    authors: Option<String>,
    dir: std::path::PathBuf,
}

/// Each shipped crate with its licence and texts.
pub(crate) fn entries(root: &Path, shipped: &[String]) -> Result<Vec<Entry>, Failure> {
    let metas = metadata(root)?;
    let mut out = Vec::new();
    for key in shipped {
        let meta = metas.get(key).ok_or_else(|| {
            Failure::new(
                format!("cargo metadata does not list {key}"),
                "run `cargo metadata --format-version 1 --locked` and check the lock",
            )
        })?;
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

/// `cargo metadata`'s registry crates by `name version`.
fn metadata(root: &Path) -> Result<BTreeMap<String, Meta>, Failure> {
    let cmd = Cmd::new(
        Program::Cargo,
        ["metadata", "--format-version", "1", "--locked"],
        METADATA_TIMEOUT,
    );
    let ran =
        run_quiet(&cmd, root).map_err(|error| Failure::io("running cargo metadata", &error))?;
    if !ran.success() {
        return Err(Failure::new(
            format!("`{cmd}` failed: {}", ran.stderr.trim()),
            "fix what cargo says, then run it again",
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&ran.stdout)
        .map_err(|error| Failure::new(format!("cargo metadata: {error}"), "run it again"))?;
    let mut out = BTreeMap::new();
    for package in json
        .get("packages")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
    {
        let field = |key: &str| package.get(key).and_then(serde_json::Value::as_str);
        let registry = field("source").is_some_and(|source| source.starts_with("registry+"));
        let (Some(name), Some(version), Some(manifest)) =
            (field("name"), field("version"), field("manifest_path"))
        else {
            continue;
        };
        let Some(dir) = Path::new(manifest).parent() else {
            continue;
        };
        if registry {
            out.insert(
                format!("{name} {version}"),
                Meta {
                    licence: field("license").map(str::to_owned),
                    licence_file: field("license_file").map(str::to_owned),
                    authors: authors(package),
                    dir: dir.to_path_buf(),
                },
            );
        }
    }
    Ok(out)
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
