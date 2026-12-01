//! `cargo xtask notices {check,write}`: the app's third-party notices, the licence text of every
//! Rust crate, npm package, bundled program, font, icon set and piece of adapted code that the
//! app carries, in one file the settings window shows under About (`NOTICES`).
//!
//! - `check`: offline. Works out what the app ships from `Cargo.lock`, the workspace manifests
//!   and `ui/pnpm-lock.yaml`, and fails when the file lists a crate or package that is no longer
//!   shipped, lacks one that is, or no longer holds a bundled item's text from `LICENSES/`.
//!   xtask's test `real_notices_pass` runs it, so `cargo xtask check` (nextest) runs it too: it is
//!   not a check of `cargo xtask check`, as `python-runtime`'s is not.
//! - `write`: rewrites the file. Needs `cargo metadata` (which downloads any crate source it
//!   lacks) and `pnpm -C ui install` done, since the texts are read from the packages themselves.
//!
//! What counts as shipped (`cargo::shipped`, `npm::shipped`): every registry crate reachable
//! through `Cargo.lock` from the crates whose programs the app bundles (`ROOTS`), following only a
//! workspace crate's normal dependencies, and every npm package reachable from `ui/app`'s and
//! `ui/components`' dependencies (not their dev dependencies). The lock files do not say which
//! system a crate is for or whether a registry crate needs it only to build, so the list holds
//! more than any one build carries; a notice too many costs nothing.

mod bundled;
mod cargo;
mod npm;
mod render;
mod standard;
#[cfg(test)]
mod tests;

use crate::output::Printer;
use crate::python_runtime::Failure;
use render::{Entry, Group};
use std::io;
use std::path::Path;
use std::process::ExitCode;

/// The notices, repo-relative: the settings window imports it as text (About's notices).
pub(crate) const NOTICES: &str = "ui/app/src/settings/notices/third-party-notices.txt";

/// The workspace crates whose programs the app bundles: the app itself, the `clauseo-mcp`
/// sidecar, the guard (`clauseo-host`'s `clauseo-guard`), the sandbox's set-up and run programs
/// and the PDF tools (`.github/scripts/sidecars.mjs` lists the sidecars).
const ROOTS: [&str; 5] = [
    "clauseo-desktop",
    "clauseo-mcp",
    "clauseo-host",
    "clauseo-sandbox",
    "clauseo-pdf",
];

/// The `ui/` projects the app's frontend is built from; their dev dependencies stay out.
const NPM_PROJECTS: [&str; 2] = ["app", "components"];

/// The fix for a stale file.
const WRITE_FIX: &str = "run `pnpm -C ui install --frozen-lockfile`, then `cargo xtask notices \
                         write`, and commit the file it rewrites";

/// What `cargo xtask notices` does.
#[derive(clap::Subcommand, Clone, Copy)]
pub(crate) enum Action {
    /// Check offline that the notices list exactly what the lock files ship.
    Check,
    /// Rewrite the notices from the crates' and packages' own licence files (needs `cargo
    /// metadata`, which may download crate sources, and `pnpm -C ui install`).
    Write,
}

/// Runs `action` in the repo at `root`.
pub(crate) fn run(root: &Path, action: Action) -> ExitCode {
    let mut out = Printer::stdout();
    let result = match action {
        Action::Check => check(root).map(|counts| {
            out.note(format!("check: {NOTICES} passes ({counts})"));
        }),
        Action::Write => write(root).map(|counts| {
            out.note(format!("write: wrote {NOTICES} ({counts})"));
        }),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            out.failure(&failure.message, &failure.fix);
            ExitCode::FAILURE
        }
    }
}

/// How many entries of each kind the file holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Counts {
    pub bundled: usize,
    pub crates: usize,
    pub packages: usize,
}

impl std::fmt::Display for Counts {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "{} bundled, {} crates, {} npm packages",
            self.bundled, self.crates, self.packages
        )
    }
}

/// The offline check: the file's lists against what the lock files ship, and the bundled items'
/// texts against `LICENSES/`.
pub(crate) fn check(root: &Path) -> Result<Counts, Failure> {
    let text = read(root, NOTICES)?;
    let bundled = bundled::entries(root)?;
    let crates = cargo::shipped(root)?;
    let packages = npm::shipped(root)?;
    compare(&text, &bundled, &crates, &packages)
}

/// The check on given inputs: each group's names, then each bundled text.
pub(crate) fn compare(
    text: &str,
    bundled: &[Entry],
    crates: &[String],
    packages: &[String],
) -> Result<Counts, Failure> {
    let listed =
        render::index(text).map_err(|why| Failure::new(format!("{NOTICES}: {why}"), WRITE_FIX))?;
    let bundled_names: Vec<String> = bundled.iter().map(Entry::key).collect();
    let mut problems = Vec::new();
    for (group, want) in [
        (Group::Bundled, &bundled_names[..]),
        (Group::Crates, crates),
        (Group::Packages, packages),
    ] {
        problems.extend(render::differences(group, want, listed.of(group)));
    }
    for entry in bundled {
        for text_of in &entry.texts {
            if !text.contains(&render::normalize(&text_of.body)) {
                problems.push(format!(
                    "{}: its text from {} is not in the file",
                    entry.key(),
                    text_of.source
                ));
            }
        }
    }
    if problems.is_empty() {
        return Ok(Counts {
            bundled: bundled.len(),
            crates: crates.len(),
            packages: packages.len(),
        });
    }
    let shown: Vec<&str> = problems.iter().take(12).map(String::as_str).collect();
    let more = problems.len().saturating_sub(shown.len());
    let tail = if more == 0 {
        String::new()
    } else {
        format!("; and {more} more")
    };
    Err(Failure::new(
        format!("{NOTICES} is stale: {}{tail}", shown.join("; ")),
        WRITE_FIX,
    ))
}

/// `write`: every entry with its texts, rendered into the file.
fn write(root: &Path) -> Result<Counts, Failure> {
    let bundled = bundled::entries(root)?;
    let crates = cargo::entries(root, &cargo::shipped(root)?)?;
    let packages = npm::entries(root, &npm::shipped(root)?)?;
    let text = render::render(&bundled, &crates, &packages);
    let path = root.join(NOTICES);
    let (dir, name) = match (path.parent(), path.file_name().and_then(|n| n.to_str())) {
        (Some(dir), Some(name)) => (dir.to_path_buf(), name.to_owned()),
        _ => {
            return Err(Failure::new(
                format!("{NOTICES}: no folder"),
                "check NOTICES",
            ));
        }
    };
    crate::write::make_dirs(&dir).map_err(|error| Failure::io(NOTICES, &error))?;
    crate::write::write_file_in(&dir, &name, text.as_bytes())
        .map_err(|error| Failure::io(NOTICES, &error))?;
    Ok(Counts {
        bundled: bundled.len(),
        crates: crates.len(),
        packages: packages.len(),
    })
}

/// A repo file's text, `\r\n` read as `\n`.
fn read(root: &Path, relative: &str) -> Result<String, Failure> {
    read_path(&root.join(relative), relative)
}

/// The text at `path`, named `shown` in a failure, `\r\n` read as `\n`.
fn read_path(path: &Path, shown: &str) -> Result<String, Failure> {
    std::fs::read(path)
        .map(|bytes| String::from_utf8_lossy(&bytes).replace("\r\n", "\n"))
        .map_err(|error: io::Error| Failure::io(&format!("reading {shown}"), &error))
}

/// The extensions a file named like a licence may not have: code and data, not a licence text.
const NOT_TEXT: [&str; 13] = [
    "rs", "js", "mjs", "cjs", "ts", "json", "html", "htm", "py", "toml", "yml", "yaml", "sh",
];

/// The licence texts at the top of a package's folder, by name, in name order: files whose name
/// starts with `licence`, `license`, `copying`, `notice` or `unlicense` (any case), except code.
fn licence_files(dir: &Path) -> Result<Vec<render::Text>, Failure> {
    let shown = dir.display().to_string();
    let listing =
        std::fs::read_dir(dir).map_err(|error| Failure::io(&format!("listing {shown}"), &error))?;
    let mut names = Vec::new();
    for item in listing {
        let item = item.map_err(|error| Failure::io(&format!("listing {shown}"), &error))?;
        let is_file = item.file_type().is_ok_and(|kind| kind.is_file());
        let Some(name) = item.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if is_file && is_licence_name(&name) {
            names.push(name);
        }
    }
    names.sort();
    let mut texts = Vec::new();
    for name in names {
        let body = read_path(&dir.join(&name), &format!("{shown}/{name}"))?;
        if !render::normalize(&body).is_empty() {
            texts.push(render::Text { source: name, body });
        }
    }
    Ok(texts)
}

/// Whether a file called `name` is a licence text by its name.
fn is_licence_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let named = ["licence", "license", "copying", "notice", "unlicense"]
        .iter()
        .any(|prefix| lower.starts_with(prefix));
    let code = lower
        .rsplit_once('.')
        .is_some_and(|(_, extension)| NOT_TEXT.contains(&extension));
    named && !code
}

/// The texts of a package that carries no licence file: the standard text of each licence its
/// `licence` expression needs, or a failure naming `key`.
fn standard_texts(key: &str, licence: &str) -> Result<Vec<render::Text>, Failure> {
    standard::choices(licence)
        .map(|ids| {
            ids.iter()
                .filter_map(|id| standard::text(id))
                .map(|text| render::Text {
                    source: format!("{} (the package carries no licence file)", text.source),
                    body: text.body,
                })
                .collect()
        })
        .ok_or_else(|| {
            Failure::new(
                format!("{key} ({licence}) carries no licence file, and no standard text fits"),
                "add the licence's text from SPDX's license-list-data to \
                 xtask/src/notices/standard/ and standard.rs, then run it again",
            )
        })
}
