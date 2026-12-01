//! The bundled programs' part of the notices: their recorded pins against the pin files and
//! stetdoc's source pin, and the programs' list.

use super::super::render::{Contents, render};
use super::super::{compare, sidecars};
use super::{keys, pinned, sample, written};
use crate::scratch::Scratch;
use crate::workspace::workspace_root;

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
        "version = \"0.9.6\"\n[aarch64-apple-darwin]\nsha256 = \"a\"\n",
    );
    let first = sidecars::pins(&root).expect("pins");
    assert!(
        first.first().is_some_and(|pin| pin
            .starts_with("agent-browser 1.0.0, commit c1, source sha256 s1, patches sha256 ")
            && pin.ends_with(", targets x86_64-unknown-linux-gnu")),
        "{first:?}"
    );
    assert!(
        first.get(1).is_some_and(|pin| pin.starts_with(
            "stetdoc 0.9.6, tag v0.9.6 at commit 07bf29b72c80cff1a4fcd035deddef6d4257cd20, \
                 source sha256 438831988c93f4a58aff8c122c56de4c8d62ce06af69c3e4e4b412137097a055, \
                 archives sha256 "
        ) && pin.ends_with(", targets aarch64-apple-darwin")),
        "{first:?}"
    );
    write("crates/desktop/agent-browser/patches/0001-a.patch", "two");
    write(
        "crates/desktop/stetdoc.toml",
        "version = \"0.9.6\"\n[aarch64-apple-darwin]\nsha256 = \"z\"\n",
    );
    let second = sidecars::pins(&root).expect("pins");
    assert_ne!(first.first(), second.first(), "a patch changed");
    assert_ne!(first.get(1), second.get(1), "an archive changed");
}

/// stetdoc's pin file moving to a version its source pin does not name fails, with the fix that
/// says what to set.
#[test]
fn a_stetdoc_version_its_source_pin_does_not_name_fails() {
    let root = Scratch::new("notices-pins-version");
    let write = |path: &str, text: &str| {
        let file = root.join(path);
        Scratch::create_dir_all(file.parent().expect("a folder")).expect("folder");
        Scratch::write(file, text).expect("write");
    };
    write(
        "crates/desktop/agent-browser.toml",
        "version = \"1.0.0\"\nupstream_commit = \"c\"\nupstream_tarball_sha256 = \"s\"\n",
    );
    write("crates/desktop/agent-browser/patches/0001-a.patch", "one");
    write(
        "crates/desktop/stetdoc.toml",
        "version = \"0.9.7\"\n[aarch64-apple-darwin]\nsha256 = \"a\"\n",
    );
    let failure = sidecars::pins(&root).expect_err("moved");
    assert!(
        failure
            .message
            .contains("crates/desktop/stetdoc.toml pins stetdoc 0.9.7"),
        "{}",
        failure.message
    );
    assert!(failure.fix.contains("the tag v0.9.7's"), "{}", failure.fix);
}
