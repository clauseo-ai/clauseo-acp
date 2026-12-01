//! The standard texts of the licences a package names without carrying a licence file, from
//! SPDX's license-list-data (`text/<id>.txt`), word for word: the permissive licences
//! `deny.toml` allows, so a new crate that carries no file rarely needs one added here.

use super::render::Text;

/// Each SPDX id with a standard text here, and the text.
const TEXTS: [(&str, &str); 13] = [
    ("MIT", include_str!("standard/MIT.txt")),
    ("Apache-2.0", include_str!("standard/Apache-2.0.txt")),
    ("BSD-2-Clause", include_str!("standard/BSD-2-Clause.txt")),
    ("BSD-3-Clause", include_str!("standard/BSD-3-Clause.txt")),
    ("ISC", include_str!("standard/ISC.txt")),
    ("Zlib", include_str!("standard/Zlib.txt")),
    ("MPL-2.0", include_str!("standard/MPL-2.0.txt")),
    ("Unicode-3.0", include_str!("standard/Unicode-3.0.txt")),
    ("0BSD", include_str!("standard/0BSD.txt")),
    ("MIT-0", include_str!("standard/MIT-0.txt")),
    ("Unlicense", include_str!("standard/Unlicense.txt")),
    ("CC0-1.0", include_str!("standard/CC0-1.0.txt")),
    ("BSL-1.0", include_str!("standard/BSL-1.0.txt")),
];

/// The standard text of `id`, or None when there is none here.
pub(crate) fn text(id: &str) -> Option<Text> {
    TEXTS
        .iter()
        .find(|(known, _)| *known == id)
        .map(|(_, body)| Text {
            source: format!("the standard {id} text"),
            body: (*body).to_owned(),
        })
}

/// The ids a package with no licence file needs texts for: for each `AND` term of `licence`, the
/// first of its `OR` choices with a standard text here, or None when a term has none. Accepts
/// the old `/` for `OR`, and parentheses around a term.
pub(crate) fn choices(licence: &str) -> Option<Vec<&'static str>> {
    licence
        .split(" AND ")
        .map(|term| {
            term.trim_matches(|c: char| c == '(' || c == ')' || c.is_whitespace())
                .split(['/', ' '])
                .filter(|word| !word.is_empty() && *word != "OR")
                .find_map(|word| TEXTS.iter().find(|(id, _)| *id == word).map(|(id, _)| *id))
        })
        .collect()
}

/// The placeholders of a standard text's copyright line, which `with_holder` fills.
const HOLDER_PLACEHOLDERS: [&str; 2] = ["<year> <copyright holders>", "<year> <owner>"];

/// `body` with its copyright line's placeholder (`<year> <copyright holders>`, `<year> <owner>`)
/// naming `holder`; the year is left out, as the package does not give it.
pub(crate) fn with_holder(body: &str, holder: &str) -> String {
    HOLDER_PLACEHOLDERS
        .iter()
        .fold(body.to_owned(), |text, placeholder| {
            text.replace(placeholder, holder)
        })
}
