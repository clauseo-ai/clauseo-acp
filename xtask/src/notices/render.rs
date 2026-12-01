//! The notices file's text: a contents list per group, then each licence text once, headed by
//! everything that carries it. `index` reads the contents back for `check`.

use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// One thing the app carries and its licence texts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Entry {
    pub name: String,
    /// None for an item with no version of its own (a font family, copied code).
    pub version: Option<String>,
    /// The licence as its package declares it (an SPDX expression for most).
    pub licence: String,
    /// One line said under it in the contents, or none.
    pub note: Option<String>,
    pub texts: Vec<Text>,
}

impl Entry {
    /// `name version`, or the name alone: how the contents list it and `check` matches it.
    pub(crate) fn key(&self) -> String {
        match &self.version {
            Some(version) => format!("{} {version}", self.name),
            None => self.name.clone(),
        }
    }
}

/// A licence text and where it was read from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Text {
    /// The file within its package (`LICENSE-MIT`), a repo path (`LICENSES/...`), or what stands
    /// in for a missing file.
    pub source: String,
    pub body: String,
}

/// The contents' four lists, in file order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Group {
    Bundled,
    Crates,
    Packages,
    Programs,
}

impl Group {
    const ALL: [Group; 4] = [
        Group::Bundled,
        Group::Crates,
        Group::Packages,
        Group::Programs,
    ];

    /// The group's heading in the file.
    fn heading(self) -> &'static str {
        match self {
            Group::Bundled => "Clauseo, and the fonts, icons and code it carries",
            Group::Crates => "Rust crates",
            Group::Packages => "npm packages",
            Group::Programs => "The programs Clauseo bundles, and the Rust crates inside them",
        }
    }
}

/// What the file lists: the four groups' entries, and the pins the programs' group was resolved
/// from (`sidecars::pins`).
pub(crate) struct Contents<'a> {
    pub bundled: &'a [Entry],
    pub crates: &'a [Entry],
    pub packages: &'a [Entry],
    pub programs: &'a [Entry],
    pub pinned: &'a [String],
}

/// The start of a pin's line under the programs' heading.
const PINNED: &str = "Pinned: ";

/// The heading of the texts, after the contents.
const TEXTS: &str = "Licence texts";

/// The line between a text's header and its body.
const RULE: &str =
    "--------------------------------------------------------------------------------";

/// Clauseo's repository: the intro names it, and desktop's source page
/// (`crates/desktop/src/open/known_page.rs`, `KnownPage::SourceCode`) opens it; a test checks
/// the two agree.
pub(crate) const REPO_URL: &str = "https://github.com/clauseo-ai/clauseo-acp";

/// The file's opening; `{repo}` stands for `REPO_URL`.
const INTRO: &str = "\
Third-party notices for Clauseo
===============================

Written by `cargo xtask notices write` from Cargo.lock, ui/pnpm-lock.yaml and LICENSES/; do not
edit. `cargo xtask notices check` fails when it no longer matches them.

Clauseo is free software under the GNU General Public License, version 3 or later, whose text is
the first below. Its source is at {repo}.

It is built with the work of the people and projects below, each under its own licence, whose text
follows the lists. The Rust crates and npm packages are everything Clauseo's lock files hold for
the programs it ships, so some are used only on another kind of computer than yours, or only
while Clauseo is built. The Rust crates inside the two programs Clauseo bundles, agent-browser
and stetdoc, are those their own lock files hold for the computers Clauseo ships on.

Not listed yet: the npm packages of agent-browser's web dashboard, which upstream's Linux build
of agent-browser carries.
";

/// The sha256 of `body`, in lowercase hex.
fn sha256(body: &str) -> String {
    Sha256::digest(body.as_bytes())
        .iter()
        .flat_map(|byte| [byte >> 4, byte & 0x0f])
        .filter_map(|nibble| char::from_digit(u32::from(nibble), 16))
        .collect()
}

/// A text, `\r\n` read as `\n`, each line's trailing spaces and the blank lines around it
/// removed: so a text read twice, or from two copies that differ only in that, is one text.
pub(crate) fn normalize(body: &str) -> String {
    let unix = body.replace("\r\n", "\n");
    let lines: Vec<&str> = unix.lines().map(str::trim_end).collect();
    lines.join("\n").trim_matches('\n').to_owned()
}

/// The whole file: the introduction, the four lists (the programs' after their pins), then each
/// distinct text once, numbered in the order the lists first name it.
pub(crate) fn render(contents: &Contents<'_>) -> String {
    let groups = [
        (Group::Bundled, contents.bundled),
        (Group::Crates, contents.crates),
        (Group::Packages, contents.packages),
        (Group::Programs, contents.programs),
    ];
    let mut numbers: BTreeMap<String, usize> = BTreeMap::new();
    let mut order: Vec<String> = Vec::new();
    let mut users: BTreeMap<usize, Vec<String>> = BTreeMap::new();
    let mut out = INTRO.replace("{repo}", REPO_URL);
    for (group, entries) in groups {
        let heading = group.heading();
        let underline = "-".repeat(heading.chars().count());
        push(&mut out, &["\n", heading, "\n", &underline, "\n"]);
        if group == Group::Programs {
            for pin in contents.pinned {
                push(&mut out, &[PINNED, pin, "\n"]);
            }
        }
        for entry in entries {
            let mut used = BTreeSet::new();
            for text in &entry.texts {
                let body = normalize(&text.body);
                let number = *numbers.entry(body.clone()).or_insert_with(|| {
                    order.push(body);
                    order.len()
                });
                used.insert(number);
                users
                    .entry(number)
                    .or_default()
                    .push(format!("{}: {}", entry.key(), text.source));
            }
            let list: Vec<String> = used.iter().map(usize::to_string).collect();
            let which = match list.len() {
                0 => String::new(),
                1 => format!(": text {}", list.join(", ")),
                _ => format!(": texts {}", list.join(", ")),
            };
            push(
                &mut out,
                &["- ", &entry.key(), " (", &entry.licence, ")", &which, "\n"],
            );
            if let Some(note) = &entry.note {
                push(&mut out, &["  ", note, "\n"]);
            }
        }
    }
    push(
        &mut out,
        &["\n", TEXTS, "\n", &"=".repeat(TEXTS.len()), "\n"],
    );
    for (index, body) in order.iter().enumerate() {
        let number = index.saturating_add(1);
        push(
            &mut out,
            &[
                "\n[",
                &number.to_string(),
                "] sha256 ",
                &sha256(body),
                ", used by:\n",
            ],
        );
        for user in users.get(&number).into_iter().flatten() {
            push(&mut out, &["    ", user, "\n"]);
        }
        push(&mut out, &[RULE, "\n", body, "\n", RULE, "\n"]);
    }
    out
}

/// Appends each of `parts` to `out`.
fn push(out: &mut String, parts: &[&str]) {
    for part in parts {
        out.push_str(part);
    }
}

/// The contents as the file lists them: each group's keys, in order.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Listed {
    bundled: Vec<String>,
    crates: Vec<String>,
    packages: Vec<String>,
    programs: Vec<String>,
    /// The programs' `Pinned:` lines, without that start.
    pinned: Vec<String>,
}

impl Listed {
    /// The programs' `Pinned:` lines, without that start.
    pub(crate) fn pinned(&self) -> &[String] {
        &self.pinned
    }

    pub(crate) fn of(&self, group: Group) -> &[String] {
        match group {
            Group::Bundled => &self.bundled,
            Group::Crates => &self.crates,
            Group::Packages => &self.packages,
            Group::Programs => &self.programs,
        }
    }

    fn of_mut(&mut self, group: Group) -> &mut Vec<String> {
        match group {
            Group::Bundled => &mut self.bundled,
            Group::Crates => &mut self.crates,
            Group::Packages => &mut self.packages,
            Group::Programs => &mut self.programs,
        }
    }
}

/// Reads the contents back: under each group's heading, the key of each `- key (licence)` line,
/// up to the texts' heading. Fails when a heading is missing or out of order.
pub(crate) fn index(text: &str) -> Result<Listed, String> {
    let mut listed = Listed::default();
    let mut current: Option<Group> = None;
    let mut next = 0;
    for line in text.lines() {
        if line == TEXTS {
            if next == Group::ALL.len() {
                return Ok(listed);
            }
            break;
        }
        if let Some(&group) = Group::ALL.get(next)
            && line == group.heading()
        {
            current = Some(group);
            next = next.saturating_add(1);
            continue;
        }
        if let (Some(Group::Programs), Some(pin)) = (current, line.strip_prefix(PINNED)) {
            listed.pinned.push(pin.to_owned());
            continue;
        }
        let (Some(group), Some(item)) = (current, line.strip_prefix("- ")) else {
            continue;
        };
        let key = item.split_once(" (").map_or(item, |(key, _)| key);
        listed.of_mut(group).push(key.to_owned());
    }
    let missing: Vec<&str> = Group::ALL
        .iter()
        .skip(next)
        .map(|group| group.heading())
        .chain(std::iter::once(TEXTS))
        .collect();
    Err(format!("no heading {}", missing.join(", then ")))
}

/// What differs between the keys `want` (what is shipped) and `have` (what the file lists).
pub(crate) fn differences(group: Group, want: &[String], have: &[String]) -> Vec<String> {
    let want_set: BTreeSet<&String> = want.iter().collect();
    let have_set: BTreeSet<&String> = have.iter().collect();
    let heading = group.heading();
    let mut out: Vec<String> = want_set
        .difference(&have_set)
        .map(|key| format!("{heading}: {key} is shipped but not listed"))
        .collect();
    out.extend(
        have_set
            .difference(&want_set)
            .map(|key| format!("{heading}: {key} is listed but no longer shipped")),
    );
    if out.is_empty() && have.len() != have_set.len() {
        out.push(format!("{heading}: an entry is listed twice"));
    }
    out
}

/// A text's header: `[n] sha256 <hex>, used by:`, read as its number and hash.
fn text_header(line: &str) -> Option<(usize, &str)> {
    let rest = line.strip_prefix('[')?;
    let (number, rest) = rest.split_once("] sha256 ")?;
    let hash = rest.strip_suffix(", used by:")?;
    Some((number.parse().ok()?, hash))
}

/// What is wrong with the texts: a header out of order, a body whose sha256 is not its header's,
/// or an entry of the contents naming a text the file lacks.
pub(crate) fn text_problems(text: &str) -> Vec<String> {
    let mut problems = Vec::new();
    let lines: Vec<&str> = text.lines().collect();
    let start = lines
        .iter()
        .position(|line| *line == TEXTS)
        .unwrap_or(lines.len());
    let mut blocks: Vec<(usize, &str, Vec<&str>)> = Vec::new();
    for line in lines.iter().skip(start) {
        if let Some((number, hash)) = text_header(line) {
            if number != blocks.len().saturating_add(1) {
                problems.push(format!("text {number} is out of order"));
            }
            blocks.push((number, hash, Vec::new()));
        } else if let Some((_, _, body)) = blocks.last_mut() {
            body.push(line);
        }
    }
    for (number, hash, block) in &blocks {
        let first = block.iter().position(|line| *line == RULE);
        let last = block.iter().rposition(|line| *line == RULE);
        let body = match (first, last) {
            (Some(first), Some(last)) if last > first => block
                .get(first.saturating_add(1)..last)
                .unwrap_or_default()
                .join("\n"),
            _ => {
                problems.push(format!("text {number} has no body between its rules"));
                continue;
            }
        };
        if sha256(&body) != *hash {
            problems.push(format!("text {number} is not the text its sha256 names"));
        }
    }
    for line in lines.iter().take(start) {
        let Some(item) = line.strip_prefix("- ") else {
            continue;
        };
        let Some((key, numbers)) = item
            .rsplit_once(": texts ")
            .or_else(|| item.rsplit_once(": text "))
        else {
            continue;
        };
        for number in numbers.split(", ") {
            let known = number
                .parse::<usize>()
                .is_ok_and(|n| n >= 1 && n <= blocks.len());
            if !known {
                problems.push(format!("{key} names text {number}, which the file lacks"));
            }
        }
    }
    problems
}
