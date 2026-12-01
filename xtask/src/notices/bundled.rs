//! What the app carries that no lock file lists: Clauseo's own licence (the repo's `LICENSE`), the
//! two sidecar programs fetched at release, the fonts and icons, and code adapted from other
//! projects. `LICENSES/README.md` says where each is
//! used; the sidecars' versions come from their pins.

use super::render::{Entry, Text};
use super::{Failure, read};
use std::path::Path;

/// Where an item's version comes from.
enum Version {
    /// The `version` key of this pin file.
    Pin(&'static str),
    /// It has none of its own.
    None,
}

/// One bundled item: its name, version, licence, texts (repo paths, or a standard text by its
/// SPDX id) and the line said under it.
struct Item {
    name: &'static str,
    version: Version,
    licence: &'static str,
    texts: &'static [Source],
    note: &'static str,
}

/// A licence text's home.
enum Source {
    /// A file in the repo.
    File(&'static str),
    /// The standard text of this SPDX id (`standard.rs`).
    Standard(&'static str),
}

const ITEMS: [Item; 8] = [
    Item {
        name: "Clauseo",
        version: Version::None,
        licence: "GPL-3.0-or-later",
        texts: &[Source::File("LICENSE")],
        note: "Clauseo's own licence.",
    },
    Item {
        name: "agent-browser",
        version: Version::Pin("crates/desktop/agent-browser.toml"),
        licence: "Apache-2.0",
        texts: &[Source::File("LICENSES/Apache-2.0-agent-browser.txt")],
        note: "The browser program Clauseo bundles, built from \
               https://github.com/vercel-labs/agent-browser with Clauseo's changes.",
    },
    Item {
        name: "stetdoc",
        version: Version::Pin("crates/desktop/stetdoc.toml"),
        licence: "Apache-2.0",
        texts: &[Source::Standard("Apache-2.0")],
        note: "The Word program Clauseo bundles, from https://github.com/clauseo-ai/stetdoc.",
    },
    Item {
        name: "Anek fonts",
        version: Version::None,
        licence: "OFL-1.1",
        texts: &[Source::File("LICENSES/OFL-1.1-anek.txt")],
        note: "The typeface, from https://github.com/EkType/Anek.",
    },
    Item {
        name: "Lucide icons",
        version: Version::None,
        licence: "ISC",
        texts: &[Source::File("LICENSES/ISC-lucide.txt")],
        note: "Icon shapes, from https://github.com/lucide-icons/lucide.",
    },
    Item {
        name: "micromark-extension-gfm-strikethrough",
        version: Version::None,
        licence: "MIT",
        texts: &[Source::File(
            "LICENSES/MIT-micromark-extension-gfm-strikethrough.txt",
        )],
        note: "Code adapted for highlighted text in answers.",
    },
    Item {
        name: "OpenAI Codex",
        version: Version::None,
        licence: "Apache-2.0",
        texts: &[Source::File("LICENSES/Apache-2.0-codex.txt")],
        note: "Code adapted for the Windows sandbox's folder permissions.",
    },
    Item {
        name: "T3 Code",
        version: Version::None,
        licence: "MIT",
        texts: &[Source::File("LICENSES/MIT-t3code.txt")],
        note: "Rules adapted for handing a conversation to another agent.",
    },
];

/// Every bundled item with its texts, read from the repo.
pub(crate) fn entries(root: &Path) -> Result<Vec<Entry>, Failure> {
    ITEMS.iter().map(|item| entry(root, item)).collect()
}

fn entry(root: &Path, item: &Item) -> Result<Entry, Failure> {
    let version = match item.version {
        Version::Pin(pin) => Some(pin_version(root, pin)?),
        Version::None => None,
    };
    let mut texts = Vec::new();
    for source in item.texts {
        texts.push(match source {
            Source::File(path) => Text {
                source: (*path).to_owned(),
                body: read(root, path)?,
            },
            Source::Standard(id) => super::standard::text(id).ok_or_else(|| {
                Failure::new(
                    format!("no standard text for {id}"),
                    "add it to xtask/src/notices/standard/ and standard.rs",
                )
            })?,
        });
    }
    Ok(Entry {
        name: item.name.to_owned(),
        version,
        licence: item.licence.to_owned(),
        note: Some(item.note.to_owned()),
        texts,
    })
}

/// The `version` of the pin file at `pin`.
fn pin_version(root: &Path, pin: &str) -> Result<String, Failure> {
    let text = read(root, pin)?;
    let table: toml::Table = text
        .parse()
        .map_err(|error| Failure::new(format!("{pin}: {error}"), "fix the pin's TOML"))?;
    table
        .get("version")
        .and_then(toml::Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| Failure::new(format!("{pin}: no `version`"), "give the pin its version"))
}
