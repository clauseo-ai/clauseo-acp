use super::render::{Contents, Entry, Group, Text, differences, index, normalize, render};
use super::render::{REPO_URL, text_problems};
use super::{ROOTS, Tree, cargo, check, compare, is_licence_name, npm, sidecars, standard};
use crate::scratch::Scratch;
use crate::workspace::workspace_root;
use std::collections::{BTreeMap, BTreeSet};

/// The offline check of `cargo xtask notices check`, on the repo's own lock files and notices:
/// the way it runs inside `cargo xtask check` (nextest), since xtask takes no new static check.
#[test]
fn real_notices_pass() {
    if let Err(failure) = check(&workspace_root()) {
        panic!("{}\n    fix: {}", failure.message, failure.fix);
    }
}

/// Every root names a workspace crate of the real lock.
#[test]
fn every_root_is_a_workspace_crate() {
    let lock = std::fs::read_to_string(workspace_root().join("Cargo.lock")).expect("the lock");
    for root in ROOTS {
        assert!(lock.contains(&format!("name = \"{root}\"")), "{root}");
    }
}

const LOCK: &str = r#"
version = 4

[[package]]
name = "app"
version = "0.1.0"
dependencies = ["serde", "insta", "syn 2.0.1", "util"]

[[package]]
name = "util"
version = "0.1.0"
dependencies = ["tempfile"]

[[package]]
name = "serde"
version = "1.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
dependencies = ["serde_derive"]

[[package]]
name = "serde_derive"
version = "1.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
dependencies = ["syn 1.0.9"]

[[package]]
name = "syn"
version = "1.0.9"
source = "registry+https://github.com/rust-lang/crates.io-index"

[[package]]
name = "syn"
version = "2.0.1"
source = "registry+https://github.com/rust-lang/crates.io-index"

[[package]]
name = "insta"
version = "1.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"

[[package]]
name = "tempfile"
version = "3.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
"#;

fn normal(pairs: &[(&str, &[&str])]) -> BTreeMap<String, BTreeSet<String>> {
    pairs
        .iter()
        .map(|(name, deps)| {
            (
                (*name).to_owned(),
                deps.iter().map(|dep| (*dep).to_owned()).collect(),
            )
        })
        .collect()
}

/// A workspace crate's dev dependency stays out (insta, and tempfile through util's), a registry
/// crate's dependencies are followed, and two versions of one crate are told apart.
#[test]
fn the_crates_follow_normal_dependencies_of_workspace_crates_only() {
    let deps = normal(&[("app", &["serde", "syn", "util"]), ("util", &[])]);
    let keys = cargo::shipped_from(LOCK, &deps, &["app"]).expect("resolves");
    assert_eq!(
        keys,
        [
            "serde 1.0.0",
            "serde_derive 1.0.0",
            "syn 1.0.9",
            "syn 2.0.1"
        ]
    );
}

/// A root missing from the lock, or a workspace crate with no manifest, fails.
#[test]
fn an_unknown_root_or_a_crate_without_a_manifest_fails() {
    let deps = normal(&[("app", &["serde", "util"])]);
    let missing = cargo::shipped_from(LOCK, &deps, &["nope"]).expect_err("no root");
    assert!(missing.contains("`nope` is not a package"), "{missing}");
    let unread = cargo::shipped_from(LOCK, &deps, &["app"]).expect_err("util unread");
    assert!(unread.contains("util has no manifest"), "{unread}");
}

/// A manifest's normal dependencies: plain, renamed and per target; never dev or build ones.
#[test]
fn normal_dependencies_take_renames_and_targets_and_leave_dev_and_build_out() {
    let manifest: toml::Table = r#"
[dependencies]
serde = "1"
json = { package = "serde_json", version = "1" }

[target.'cfg(windows)'.dependencies]
windows = "0.61"

[dev-dependencies]
insta = "1"

[build-dependencies]
cc = "1"
"#
    .parse()
    .expect("toml");
    let names: Vec<String> = cargo::normal_dependencies(&manifest).into_iter().collect();
    assert_eq!(names, ["serde", "serde_json", "windows"]);
}

const PNPM_LOCK: &str = "---
lockfileVersion: '9.0'

importers:
  .:
    configDependencies: {}

---
lockfileVersion: '9.0'

importers:

  app:
    dependencies:
      '@clauseo/components':
        specifier: workspace:*
        version: link:../components
      react-dom:
        specifier: 19.2.8
        version: 19.2.8(react@19.2.8)
    devDependencies:
      vitest:
        specifier: 4.0.0
        version: 4.0.0

  components:
    dependencies:
      marked:
        specifier: 18.1.1
        version: 18.1.1(patch_hash=abc)

packages:

  marked@18.1.1:
    resolution: {integrity: sha512-x}

snapshots:

  '@types/scheduler@1.0.0': {}

  marked@18.1.1(patch_hash=abc): {}

  react-dom@19.2.8(react@19.2.8):
    dependencies:
      react: 19.2.8
      '@types/scheduler': 1.0.0

  react@19.2.8: {}

  vitest@4.0.0:
    dependencies:
      tinyspy: 1.0.0

  tinyspy@1.0.0: {}
";

/// The projects' dependencies and theirs ship, peers and patches stripped from the version; a
/// dev dependency and a workspace link do not.
#[test]
fn the_packages_are_the_projects_dependencies_and_theirs() {
    let keys = npm::shipped_from(PNPM_LOCK, &["app", "components"], &[]).expect("resolves");
    assert_eq!(
        keys,
        [
            "@types/scheduler 1.0.0",
            "marked 18.1.1",
            "react 19.2.8",
            "react-dom 19.2.8"
        ]
    );
}

/// A dev dependency the build carries ships too: with its tree, or alone.
#[test]
fn a_bundled_dev_dependency_ships_with_its_tree_or_alone() {
    let whole = npm::shipped_from(PNPM_LOCK, &["app"], &[("vitest", Tree::Whole)]).expect("whole");
    assert!(whole.contains(&"vitest 4.0.0".to_owned()), "{whole:?}");
    assert!(whole.contains(&"tinyspy 1.0.0".to_owned()), "{whole:?}");
    let alone = npm::shipped_from(PNPM_LOCK, &["app"], &[("vitest", Tree::Alone)]).expect("alone");
    assert!(alone.contains(&"vitest 4.0.0".to_owned()), "{alone:?}");
    assert!(!alone.contains(&"tinyspy 1.0.0".to_owned()), "{alone:?}");
    let missing = npm::shipped_from(PNPM_LOCK, &["app"], &[("nope", Tree::Alone)])
        .expect_err("not in the lock");
    assert!(missing.contains("nope has 0 versions"), "{missing}");
}

/// The scan finds a value import, a side-effect import, a re-export and a dynamic import, by
/// package; it skips type imports, relative paths, node: modules, the workspace's own package and
/// words in comments or strings.
#[test]
fn the_import_scan_finds_value_imports_only() {
    let code = r#"import { a } from "alpha/sub";
import type { B } from "beta";
import {
  type C,
  d,
} from "@scope/gamma/deep";
import "delta";
export { e } from "epsilon";
export type { F } from "zeta";
import { g } from "./local.ts";
import { h } from "node:fs";
import { i } from "@clauseo/components/x.tsx";
// import { j } from "eta";
const text = "you can import it from somewhere";
const late = () => import("theta?raw");
"#;
    assert_eq!(
        npm::imports(code),
        ["alpha", "@scope/gamma", "delta", "epsilon", "theta"]
    );
    let css = "/* @import \"not-this\"; */\n@import \"tailwindcss\";\n@import \"./local.css\";\n@plugin \"tw-plugin\";";
    assert_eq!(npm::css_imports(css), ["tailwindcss", "tw-plugin"]);
}

/// The real sources import nothing that is neither a dependency nor bundled.
#[test]
fn the_shipped_sources_import_only_listed_packages() {
    let unlisted = npm::unlisted_imports(&workspace_root()).expect("scans");
    assert!(unlisted.is_empty(), "{unlisted:?}");
}

/// A dependency with no snapshot fails, naming it.
#[test]
fn a_dependency_without_a_snapshot_fails() {
    let broken = PNPM_LOCK.replace("  react@19.2.8: {}\n", "");
    let why = npm::shipped_from(&broken, &["app"], &[]).expect_err("no snapshot");
    assert!(why.contains("no snapshot react@19.2.8"), "{why}");
}

fn entry(name: &str, version: Option<&str>, body: &str) -> Entry {
    Entry {
        name: name.to_owned(),
        version: version.map(str::to_owned),
        licence: "MIT".to_owned(),
        note: None,
        texts: vec![Text {
            source: "LICENSE".to_owned(),
            body: body.to_owned(),
        }],
    }
}

/// The pins a sample file records.
fn pinned() -> Vec<String> {
    vec!["stetdoc 0.9.6, tag v0.9.6, archives sha256 abc, targets x".to_owned()]
}

/// The sample's file: its three lists, and one bundled program with its pin.
fn written(bundled: &[Entry], crates: &[Entry], packages: &[Entry]) -> String {
    render(&Contents {
        bundled,
        crates,
        packages,
        programs: &[entry("stetdoc", Some("0.9.6"), "stetdoc's licence")],
        pinned: &pinned(),
    })
}

fn sample() -> (Vec<Entry>, Vec<Entry>, Vec<Entry>) {
    (
        vec![entry("Anek fonts", None, "OFL text\r\n")],
        vec![
            entry("serde", Some("1.0.0"), "MIT text  \n"),
            entry("syn", Some("2.0.1"), "MIT text"),
        ],
        vec![entry("react", Some("19.2.8"), "React's licence")],
    )
}

fn keys(entries: &[Entry]) -> Vec<String> {
    entries.iter().map(Entry::key).collect()
}

/// A file written from the entries passes, and one text that two entries share is written once.
#[test]
fn a_written_file_passes_and_holds_a_shared_text_once() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    assert_eq!(text.matches("MIT text\n").count(), 1, "{text}");
    assert!(text.contains("- serde 1.0.0 (MIT): text 2\n"), "{text}");
    assert!(text.contains("- syn 2.0.1 (MIT): text 2\n"), "{text}");
    let counts =
        compare(&text, &bundled, &keys(&crates), &keys(&packages), &pinned()).expect("passes");
    assert_eq!((counts.bundled, counts.crates, counts.packages), (1, 2, 1));
}

/// A crate shipped but not listed, and one listed at a version no longer shipped, both fail with
/// the fix that rewrites the file.
#[test]
fn a_new_crate_or_a_stale_version_fails() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    let now = ["serde 1.0.0".to_owned(), "syn 2.0.2".to_owned()];
    let failure = compare(&text, &bundled, &now, &keys(&packages), &pinned()).expect_err("stale");
    assert!(
        failure
            .message
            .contains("Rust crates: syn 2.0.2 is shipped but not listed"),
        "{}",
        failure.message
    );
    assert!(
        failure
            .message
            .contains("Rust crates: syn 2.0.1 is listed but no longer shipped"),
        "{}",
        failure.message
    );
    assert!(
        failure.fix.contains("cargo xtask notices write"),
        "{}",
        failure.fix
    );
}

/// A package no longer shipped fails, and so does a bundled item whose text changed in LICENSES/.
#[test]
fn a_dropped_package_or_a_changed_bundled_text_fails() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    let failure = compare(&text, &bundled, &keys(&crates), &[], &pinned()).expect_err("dropped");
    assert!(
        failure
            .message
            .contains("npm packages: react 19.2.8 is listed but no longer shipped"),
        "{}",
        failure.message
    );
    let mut changed = bundled;
    if let Some(text_of) = changed.first_mut().and_then(|e| e.texts.first_mut()) {
        text_of.body = "a newer OFL text".to_owned();
    }
    let failure =
        compare(&text, &changed, &keys(&crates), &keys(&packages), &pinned()).expect_err("text");
    assert!(
        failure
            .message
            .contains("Anek fonts: its text from LICENSE"),
        "{}",
        failure.message
    );
}

/// The contents read back as written; a file missing a heading fails.
#[test]
fn the_index_reads_the_contents_back_and_needs_every_heading() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    let listed = index(&text).expect("reads");
    assert_eq!(listed.of(Group::Bundled), ["Anek fonts"]);
    assert_eq!(listed.of(Group::Crates), ["serde 1.0.0", "syn 2.0.1"]);
    assert_eq!(listed.of(Group::Packages), ["react 19.2.8"]);
    assert_eq!(listed.of(Group::Programs), ["stetdoc 0.9.6"]);
    assert_eq!(listed.pinned(), pinned());
    let why = index(&text.replace("npm packages\n", "")).expect_err("no heading");
    assert!(why.contains("npm packages"), "{why}");
}

#[test]
fn differences_name_a_twice_listed_entry() {
    let want = ["a 1".to_owned()];
    let have = ["a 1".to_owned(), "a 1".to_owned()];
    assert_eq!(
        differences(Group::Crates, &want, &have),
        ["Rust crates: an entry is listed twice"]
    );
}

#[test]
fn normalize_drops_trailing_spaces_carriage_returns_and_blank_ends() {
    assert_eq!(normalize("\n\nA  \r\nB\t\n\n"), "A\nB");
}

/// A package with no licence file gets the standard text of the first choice there is one for,
/// per AND term; a term with none fails.
#[test]
fn standard_choices_take_the_first_choice_with_a_text() {
    assert_eq!(standard::choices("MIT OR Apache-2.0"), Some(vec!["MIT"]));
    assert_eq!(
        standard::choices("Apache-2.0/MIT"),
        Some(vec!["Apache-2.0"])
    );
    assert_eq!(
        standard::choices("Zlib OR Apache-2.0 OR MIT"),
        Some(vec!["Zlib"])
    );
    assert_eq!(
        standard::choices("BSD-2-Clause"),
        Some(vec!["BSD-2-Clause"])
    );
    assert_eq!(
        standard::choices("(MIT OR Apache-2.0) AND Unicode-3.0"),
        Some(vec!["MIT", "Unicode-3.0"])
    );
    assert_eq!(standard::choices("MIT AND Commons-Clause"), None);
    assert!(standard::text("MIT").is_some_and(|text| text.body.contains("MIT License")));
}

#[test]
fn licence_files_are_known_by_their_name_and_never_code() {
    for name in [
        "LICENSE",
        "LICENSE-MIT",
        "licence.txt",
        "COPYING",
        "NOTICE",
        "UNLICENSE",
        "COPYRIGHT",
        "AUTHORS",
    ] {
        assert!(is_licence_name(name), "{name}");
    }
    for name in ["README.md", "license.rs", "licenses.json", "src"] {
        assert!(!is_licence_name(name), "{name}");
    }
}

/// A text changed by hand, and an entry naming a text the file lacks, both fail.
#[test]
fn a_changed_text_or_a_dangling_text_number_fails() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    assert_eq!(text_problems(&text), Vec::<String>::new());
    let changed = text.replace("\nMIT text\n", "\nMIT text, changed\n");
    assert_eq!(
        text_problems(&changed),
        ["text 2 is not the text its sha256 names"]
    );
    let dangling = text.replace(
        "- react 19.2.8 (MIT): text 3",
        "- react 19.2.8 (MIT): text 9",
    );
    let problems = text_problems(&dangling);
    assert_eq!(
        problems,
        ["react 19.2.8 (MIT) names text 9, which the file lacks"]
    );
    let failure = compare(
        &changed,
        &bundled,
        &keys(&crates),
        &keys(&packages),
        &pinned(),
    )
    .expect_err("hash");
    assert!(
        failure.message.contains("text 2 is not"),
        "{}",
        failure.message
    );
}

/// A standard text's copyright line names the package's authors, or "the authors of" it.
#[test]
fn a_standard_text_names_its_holder() {
    let mit = standard::text("MIT").expect("MIT").body;
    let filled = standard::with_holder(&mit, "Ada Lovelace");
    assert!(filled.contains("Copyright (c) Ada Lovelace\n"), "{filled}");
    assert!(!filled.contains("<year>"), "{filled}");
    let bsd = standard::text("BSD-3-Clause").expect("BSD").body;
    assert!(
        standard::with_holder(&bsd, "the authors of x").contains("Copyright (c) the authors of x")
    );
}

/// The intro's repository is the one desktop's source page opens.
#[test]
fn the_repository_url_is_the_source_pages() {
    let page =
        std::fs::read_to_string(workspace_root().join("crates/desktop/src/open/known_page.rs"))
            .expect("known_page.rs");
    let home = page
        .split_once("macro_rules! repo {")
        .and_then(|(_, rest)| rest.split_once("};"))
        .map(|(body, _)| body)
        .expect("known_page.rs's repo! macro");
    assert!(
        home.contains(&format!("\"{REPO_URL}\"")),
        "crates/desktop/src/open/known_page.rs's repo! names another repository than {REPO_URL}"
    );
}

/// A pin that moved since the file was written fails, as the programs' crates may have; so does a
/// file whose programs' list is empty.
#[test]
fn a_moved_pin_or_an_empty_programs_list_fails() {
    let (bundled, crates, packages) = sample();
    let text = written(&bundled, &crates, &packages);
    let moved = ["stetdoc 0.9.7, tag v0.9.7, archives sha256 def, targets x".to_owned()];
    let failure =
        compare(&text, &bundled, &keys(&crates), &keys(&packages), &moved).expect_err("moved");
    assert!(
        failure.message.contains("no longer the pin files'"),
        "{}",
        failure.message
    );
    assert!(
        failure.fix.contains("cargo xtask notices write"),
        "{}",
        failure.fix
    );
    let empty = render(&Contents {
        bundled: &bundled,
        crates: &crates,
        packages: &packages,
        programs: &[],
        pinned: &pinned(),
    });
    let failure = compare(
        &empty,
        &bundled,
        &keys(&crates),
        &keys(&packages),
        &pinned(),
    )
    .expect_err("empty");
    assert!(
        failure.message.contains("programs' list is empty"),
        "{}",
        failure.message
    );
}

/// The pins name each program's version, source and targets, and change when its pin file or
/// a patch changes.
#[test]
fn the_pins_follow_the_pin_files_and_the_patches() {
    let real = sidecars::pins(&workspace_root()).expect("pins");
    assert_eq!(real.len(), 2);
    assert!(
        real.first()
            .is_some_and(|pin| pin.starts_with("agent-browser ")),
        "{real:?}"
    );
    assert!(
        real.get(1).is_some_and(|pin| pin.starts_with("stetdoc ")),
        "{real:?}"
    );

    let root = Scratch::new("notices-pins");
    let write = |path: &str, text: &str| {
        let file = root.join(path);
        Scratch::create_dir_all(file.parent().expect("a folder")).expect("folder");
        Scratch::write(file, text).expect("write");
    };
    let browser = "version = \"1.0.0\"\nupstream_commit = \"c1\"\n\
                   upstream_tarball_sha256 = \"s1\"\n[x86_64-unknown-linux-gnu]\nsha256 = \"b\"\n";
    write("crates/desktop/agent-browser.toml", browser);
    write("crates/desktop/agent-browser/patches/0001-a.patch", "one");
    write(
        "crates/desktop/stetdoc.toml",
        "version = \"2.0.0\"\n[aarch64-apple-darwin]\nsha256 = \"a\"\n",
    );
    let first = sidecars::pins(&root).expect("pins");
    assert!(
        first.first().is_some_and(|pin| pin
            .starts_with("agent-browser 1.0.0, commit c1, source sha256 s1, patches sha256 ")
            && pin.ends_with(", targets x86_64-unknown-linux-gnu")),
        "{first:?}"
    );
    assert!(
        first.get(1).is_some_and(|pin| pin
            .starts_with("stetdoc 2.0.0, tag v2.0.0, archives sha256 ")
            && pin.ends_with(", targets aarch64-apple-darwin")),
        "{first:?}"
    );
    write("crates/desktop/agent-browser/patches/0001-a.patch", "two");
    write(
        "crates/desktop/stetdoc.toml",
        "version = \"2.0.0\"\n[aarch64-apple-darwin]\nsha256 = \"z\"\n",
    );
    let second = sidecars::pins(&root).expect("pins");
    assert_ne!(first.first(), second.first(), "a patch changed");
    assert_ne!(first.get(1), second.get(1), "an archive changed");
}
