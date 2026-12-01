//! The programs the app bundles beside itself, agent-browser and stetdoc, and the Rust crates
//! inside them. `write` fetches each one's pinned source, resolves its own `Cargo.lock` for the
//! targets its pin file lists (`cargo metadata --locked --filter-platform`), and follows the
//! program's normal dependencies, as for Clauseo's crates. `check`, offline, cannot resolve
//! again: it compares the `Pinned:` lines the file records with the pin files (`pins`), so a new
//! version, commit, source, patch or archive fails until the file is written again.

use super::metadata;
use super::render::{Entry, Text};
use super::{Failure, licence_files, read};
use crate::process::{Cmd, Program};
use crate::python_runtime::net;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// tar unpacks a source archive of a few MB, and git applies a patch: seconds.
const TOOL_TIMEOUT: Duration = Duration::from_secs(120);

/// Where a program's source comes from.
enum Source {
    /// The upstream repository's archive of the pin's `upstream_commit`, checked against its
    /// `upstream_tarball_sha256`, with Clauseo's patches from this folder applied in name order.
    Upstream {
        repo: &'static str,
        patches: &'static str,
    },
    /// The repository's archive of the commit its tag `v<version>` named when the notices were
    /// written. The pin file holds the release binaries' hashes only (its format and its two
    /// readers, `crates/desktop/sidecars/stetdoc.mjs` and the `stetdoc_pin` test, take no other
    /// key), so the source's own pin is here: `write` checks the tag still names `commit` and the
    /// archive's sha256 is `sha256`, and the recorded pin carries both, so `check` fails when the
    /// pin file's version is no longer `version`.
    Tag {
        repo: &'static str,
        version: &'static str,
        commit: &'static str,
        sha256: &'static str,
    },
}

/// One bundled program.
struct Sidecar {
    /// Its name in the notices.
    name: &'static str,
    /// Its pin file, repo-relative: `version`, and one table per target.
    pin: &'static str,
    /// The cargo package of the program, within its source.
    package: &'static str,
    /// Its manifest, within the unpacked source.
    manifest: &'static str,
    source: Source,
    note: &'static str,
}

const SIDECARS: [Sidecar; 2] = [
    Sidecar {
        name: "agent-browser",
        pin: "crates/desktop/agent-browser.toml",
        package: "agent-browser",
        manifest: "cli/Cargo.toml",
        source: Source::Upstream {
            repo: "https://github.com/vercel-labs/agent-browser",
            patches: "crates/desktop/agent-browser/patches",
        },
        note: "The browser program Clauseo bundles: https://github.com/vercel-labs/agent-browser at \
               the pinned commit with Clauseo's patches; on Linux, upstream's own build of that \
               release.",
    },
    Sidecar {
        name: "stetdoc",
        pin: "crates/desktop/stetdoc.toml",
        package: "stetdoc",
        manifest: "Cargo.toml",
        source: Source::Tag {
            repo: "https://github.com/clauseo-ai/stetdoc",
            version: "0.9.6",
            commit: "07bf29b72c80cff1a4fcd035deddef6d4257cd20",
            sha256: "438831988c93f4a58aff8c122c56de4c8d62ce06af69c3e4e4b412137097a055",
        },
        note: "The Word program Clauseo bundles, from https://github.com/clauseo-ai/stetdoc at its \
               version's tag.",
    },
];

/// A pin file read: its version, each target, and the fields a source needs.
struct Pin {
    version: String,
    targets: Vec<String>,
    table: toml::Table,
}

fn pin(root: &Path, sidecar: &Sidecar) -> Result<Pin, Failure> {
    let table: toml::Table = read(root, sidecar.pin)?
        .parse()
        .map_err(|error| Failure::new(format!("{}: {error}", sidecar.pin), "fix the pin's TOML"))?;
    let version = text(&table, "version", sidecar.pin)?;
    let targets = table
        .iter()
        .filter(|(_, value)| value.is_table())
        .map(|(key, _)| key.clone())
        .collect();
    Ok(Pin {
        version,
        targets,
        table,
    })
}

fn text(table: &toml::Table, key: &str, pin: &str) -> Result<String, Failure> {
    table
        .get(key)
        .and_then(toml::Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| {
            Failure::new(
                format!("{pin}: no `{key}`"),
                format!("give {pin} its `{key}`"),
            )
        })
}

fn sha256(bytes: &[u8]) -> String {
    net::hex(&Sha256::digest(bytes))
}

/// The `Pinned:` line of each program, from its pin file (and its patches): what the file's
/// lists were resolved from.
pub(crate) fn pins(root: &Path) -> Result<Vec<String>, Failure> {
    SIDECARS
        .iter()
        .map(|sidecar| {
            let pin = pin(root, sidecar)?;
            let targets = pin.targets.join(" ");
            Ok(match &sidecar.source {
                Source::Upstream { patches, .. } => format!(
                    "{} {}, commit {}, source sha256 {}, patches sha256 {}, targets {targets}",
                    sidecar.name,
                    pin.version,
                    text(&pin.table, "upstream_commit", sidecar.pin)?,
                    text(&pin.table, "upstream_tarball_sha256", sidecar.pin)?,
                    patches_sha256(root, patches)?,
                ),
                Source::Tag {
                    repo,
                    version,
                    commit,
                    sha256: source,
                } => {
                    if pin.version != *version {
                        return Err(Failure::new(
                            format!(
                                "{} pins {} {}, but its source's pin in \
                                     xtask/src/notices/sidecars.rs is {version}",
                                sidecar.pin, sidecar.name, pin.version
                            ),
                            format!(
                                "set that source's version, commit (the tag v{}'s) and \
                                     sha256 (of {repo}/archive/<commit>.tar.gz), then run \
                                     `cargo xtask notices write`",
                                pin.version
                            ),
                        ));
                    }
                    let archives: Vec<String> = pin
                        .table
                        .iter()
                        .filter_map(|(target, value)| {
                            value
                                .get("sha256")
                                .and_then(toml::Value::as_str)
                                .map(|sha| format!("{target} {sha}\n"))
                        })
                        .collect();
                    format!(
                        "{} {}, tag v{} at commit {commit}, source sha256 {source}, archives \
                         sha256 {}, targets {targets}",
                        sidecar.name,
                        pin.version,
                        pin.version,
                        sha256(archives.concat().as_bytes()),
                    )
                }
            })
        })
        .collect()
}

/// The patches' sha256: each file's name and text (`\r\n` read as `\n`), in name order.
fn patches_sha256(root: &Path, folder: &str) -> Result<String, Failure> {
    let mut names = Vec::new();
    let listing = std::fs::read_dir(root.join(folder))
        .map_err(|error| Failure::io(&format!("listing {folder}"), &error))?;
    for item in listing {
        let item = item.map_err(|error| Failure::io(&format!("listing {folder}"), &error))?;
        if let Some(name) = item.file_name().to_str()
            && is_patch(Path::new(name))
        {
            names.push(name.to_owned());
        }
    }
    names.sort();
    let mut all = String::new();
    for name in names {
        let body = read(root, &format!("{folder}/{name}"))?;
        all.push_str(&name);
        all.push('\n');
        all.push_str(&body);
    }
    Ok(sha256(all.as_bytes()))
}

/// `write`: each program's own entry, then the crates inside them (each listed once, its note
/// naming the programs it is in). Needs the network, curl, tar and git.
pub(crate) fn entries(root: &Path) -> Result<Vec<Entry>, Failure> {
    let name = format!("xtask-notices-{}", std::process::id());
    let base = std::env::temp_dir();
    let work = base.join(&name);
    crate::write::make_dirs(&work).map_err(|error| Failure::io("making a work folder", &error))?;
    let result = resolve_all(root, &work);
    net::remove(&base, &name)?;
    result
}

fn resolve_all(root: &Path, work: &Path) -> Result<Vec<Entry>, Failure> {
    let mut programs = Vec::new();
    let mut crates: std::collections::BTreeMap<String, (Entry, Vec<&str>)> =
        std::collections::BTreeMap::new();
    for sidecar in &SIDECARS {
        let pin = pin(root, sidecar)?;
        let source = unpack(root, work, sidecar, &pin)?;
        let mut targets = Vec::new();
        for target in &pin.targets {
            targets.extend(["--filter-platform".to_owned(), target.clone()]);
        }
        targets.extend([
            "--manifest-path".to_owned(),
            source.join(sidecar.manifest).to_string_lossy().into_owned(),
        ]);
        let json = metadata::run(work, &targets)?;
        let keys = metadata::normal_closure(&json, sidecar.package).map_err(|why| {
            Failure::new(
                format!("{}'s lock: {why}", sidecar.name),
                "check the pin and the program's Cargo.lock",
            )
        })?;
        let metas = metadata::metas(&json);
        for key in keys {
            if let Some((_, used)) = crates.get_mut(&key) {
                used.push(sidecar.name);
                continue;
            }
            let meta = metas.get(&key).ok_or_else(|| {
                Failure::new(
                    format!("cargo metadata of {} does not list {key}", sidecar.name),
                    "run it again",
                )
            })?;
            crates.insert(
                key.clone(),
                (metadata::entry(&key, meta)?, vec![sidecar.name]),
            );
        }
        programs.push(program(&json, sidecar, &pin, &source)?);
    }
    let listed = crates.into_values().map(|(mut entry, used)| {
        entry.note = Some(format!("In {}.", used.join(" and ")));
        entry
    });
    Ok(programs.into_iter().chain(listed).collect())
}

/// The program's own entry: its package's licence, and the licence files at its source's root.
fn program(
    json: &serde_json::Value,
    sidecar: &Sidecar,
    pin: &Pin,
    source: &Path,
) -> Result<Entry, Failure> {
    let licence = json
        .get("packages")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .find(|package| {
            package.get("name").and_then(serde_json::Value::as_str) == Some(sidecar.package)
                && package
                    .get("source")
                    .is_some_and(serde_json::Value::is_null)
        })
        .and_then(|package| package.get("license"))
        .and_then(serde_json::Value::as_str)
        .unwrap_or("see its licence file")
        .to_owned();
    let texts: Vec<Text> = licence_files(source)?;
    if texts.is_empty() {
        return Err(Failure::new(
            format!("{}'s source has no licence file at its root", sidecar.name),
            "check the pinned source",
        ));
    }
    Ok(Entry {
        name: sidecar.name.to_owned(),
        version: Some(pin.version.clone()),
        licence,
        note: Some(sidecar.note.to_owned()),
        texts,
    })
}

/// Downloads and unpacks the program's source into `work`, applies its patches, and gives the
/// source's root.
fn unpack(root: &Path, work: &Path, sidecar: &Sidecar, pin: &Pin) -> Result<PathBuf, Failure> {
    let (url, want) = match &sidecar.source {
        Source::Upstream { repo, .. } => {
            let commit = text(&pin.table, "upstream_commit", sidecar.pin)?;
            (
                format!("{repo}/archive/{commit}.tar.gz"),
                Some(text(&pin.table, "upstream_tarball_sha256", sidecar.pin)?),
            )
        }
        Source::Tag {
            repo,
            version,
            commit,
            sha256,
        } => {
            tag_names(work, repo, version, commit)?;
            (
                format!("{repo}/archive/{commit}.tar.gz"),
                Some((*sha256).to_owned()),
            )
        }
    };
    let archive = net::fetch(work, &format!("{}.tar.gz", sidecar.name), &url)?;
    if let Some(want) = want {
        let got = net::sha256_file(&archive)
            .map_err(|error| Failure::io(&format!("reading {}", archive.display()), &error))?;
        if got != want {
            return Err(Failure::new(
                format!("{url} has sha256 {got}; its pin is {want}"),
                "check the pin",
            ));
        }
    }
    let dest = work.join(sidecar.name);
    crate::write::make_dirs(&dest).map_err(|error| Failure::io("making a folder", &error))?;
    let tar = Cmd::new(
        Program::Named("tar"),
        [
            "-xzf".to_owned(),
            archive.to_string_lossy().into_owned(),
            "-C".to_owned(),
            dest.to_string_lossy().into_owned(),
        ],
        TOOL_TIMEOUT,
    );
    net::run(
        &tar,
        &dest,
        &format!("unpacking {url}"),
        "check that tar is on PATH",
    )?;
    // GitHub's archive holds one folder, `<repo>-<commit or version>`
    let mut folders = std::fs::read_dir(&dest)
        .map_err(|error| Failure::io("listing the unpacked source", &error))?
        .filter_map(Result::ok)
        .map(|item| item.path())
        .filter(|path| path.is_dir());
    let (Some(source), None) = (folders.next(), folders.next()) else {
        return Err(Failure::new(
            format!("{url} does not unpack to one folder"),
            "check the pinned source",
        ));
    };
    if let Source::Upstream { patches, .. } = &sidecar.source {
        apply_patches(root, patches, &source)?;
    }
    Ok(source)
}

/// Applies each patch in `folder`, in name order, to the source at `source`, with `git apply`.
fn apply_patches(root: &Path, folder: &str, source: &Path) -> Result<(), Failure> {
    let mut patches: Vec<PathBuf> = std::fs::read_dir(root.join(folder))
        .map_err(|error| Failure::io(&format!("listing {folder}"), &error))?
        .filter_map(Result::ok)
        .map(|item| item.path())
        .filter(|path| is_patch(path))
        .collect();
    patches.sort();
    for patch in patches {
        let cmd = Cmd::new(
            Program::Git,
            ["apply".to_owned(), patch.to_string_lossy().into_owned()],
            TOOL_TIMEOUT,
        );
        net::run(
            &cmd,
            source,
            &format!("applying {}", patch.display()),
            "check that the patch still applies to the pinned commit",
        )?;
    }
    Ok(())
}

/// Whether `path` names a patch: its extension is `.patch`, in any case.
fn is_patch(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("patch"))
}

/// Checks that `repo`'s tag `v<version>` still names `commit` (`git ls-remote`; an annotated
/// tag's peeled commit counts), so a moved tag fails `write`.
fn tag_names(work: &Path, repo: &str, version: &str, commit: &str) -> Result<(), Failure> {
    let tag = format!("refs/tags/v{version}");
    let cmd = Cmd::new(
        Program::Git,
        ["ls-remote".to_owned(), repo.to_owned(), tag.clone()],
        TOOL_TIMEOUT,
    );
    let listed = net::run(
        &cmd,
        work,
        &format!("reading {repo}'s {tag}"),
        "check the network",
    )?;
    let named = listed.lines().any(|line| {
        line.split_once('\t').is_some_and(|(sha, name)| {
            sha == commit && (name == tag || name == format!("{tag}^{{}}"))
        })
    });
    if named {
        return Ok(());
    }
    Err(Failure::new(
        format!("{repo}'s {tag} no longer names {commit}: {}", listed.trim()),
        "check why the tag moved; if the new commit is right, set it and its archive's sha256 in \
         xtask/src/notices/sidecars.rs",
    ))
}
