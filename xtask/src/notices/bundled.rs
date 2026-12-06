//! What the app carries that no lock file lists: Clauseo's own licence (the repo's `LICENSE`), the
//! fonts and icons, and code adapted from other projects (`LICENSES/README.md` says where each is
//! used). The two programs bundled beside the app are `sidecars.rs`'.

use super::render::{Entry, Text};
use super::{Failure, read};
use std::path::Path;

/// One item: its name, licence, the repo files that hold its texts, and the line said under it.
struct Item {
    name: &'static str,
    licence: &'static str,
    texts: &'static [&'static str],
    note: &'static str,
}

const ITEMS: [Item; 9] = [
    Item {
        name: "Clauseo",
        licence: "GPL-3.0-or-later",
        texts: &["LICENSE"],
        note: "Clauseo's own licence.",
    },
    Item {
        name: "Anek fonts",
        licence: "OFL-1.1",
        texts: &["LICENSES/OFL-1.1-anek.txt"],
        note: "The typeface, from https://github.com/EkType/Anek.",
    },
    Item {
        name: "Carlito font",
        licence: "OFL-1.1",
        texts: &["LICENSES/OFL-1.1-carlito.txt"],
        note: "Word files' Calibri on a Mac, from https://github.com/googlefonts/carlito.",
    },
    Item {
        name: "Caladea font",
        licence: "Apache-2.0",
        texts: &["LICENSES/Apache-2.0-caladea.txt"],
        note: "Word files' Cambria, from the Chrome OS core fonts (crosextrafonts-20130214).",
    },
    Item {
        name: "PT Sans font",
        licence: "OFL-1.1",
        texts: &["LICENSES/OFL-1.1-ptsans.txt"],
        note: "Word files' Aptos, from https://github.com/google/fonts/tree/main/ofl/ptsans.",
    },
    Item {
        name: "Lucide icons",
        licence: "ISC",
        texts: &["LICENSES/ISC-lucide.txt"],
        note: "Icon shapes, from https://github.com/lucide-icons/lucide.",
    },
    Item {
        name: "micromark-extension-gfm-strikethrough",
        licence: "MIT",
        texts: &["LICENSES/MIT-micromark-extension-gfm-strikethrough.txt"],
        note: "Code adapted for highlighted text in answers.",
    },
    Item {
        name: "OpenAI Codex",
        licence: "Apache-2.0",
        texts: &["LICENSES/Apache-2.0-codex.txt"],
        note: "Code adapted for the Windows sandbox's folder permissions.",
    },
    Item {
        name: "T3 Code",
        licence: "MIT",
        texts: &["LICENSES/MIT-t3code.txt"],
        note: "Rules adapted for handing a conversation to another agent.",
    },
];

/// Every item with its texts, read from the repo.
pub(crate) fn entries(root: &Path) -> Result<Vec<Entry>, Failure> {
    ITEMS
        .iter()
        .map(|item| {
            let texts = item
                .texts
                .iter()
                .map(|path| {
                    Ok(Text {
                        source: (*path).to_owned(),
                        body: read(root, path)?,
                    })
                })
                .collect::<Result<Vec<Text>, Failure>>()?;
            Ok(Entry {
                name: item.name.to_owned(),
                version: None,
                licence: item.licence.to_owned(),
                note: Some(item.note.to_owned()),
                texts,
            })
        })
        .collect()
}
