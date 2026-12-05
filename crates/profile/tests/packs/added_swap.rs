//! A skill read from this computer (`packs::added::read_source`) while something changes its
//! folder: a folder or file swapped for a link to elsewhere after the read listed it is never
//! followed, so no byte from outside the skill's folder comes in.

use std::path::Path;

use clauseo_profile::packs::added::read_source;
use clauseo_profile::test_support::{before_skill_open, clear_skill_open};

use super::support;

fn skill(dir: &Path) -> std::io::Result<()> {
    support::write(
        &dir.join("SKILL.md"),
        b"---\nname: lease-review\ndescription: Reviews a lease.\n---\n\nRead it.\n",
    )?;
    support::write(&dir.join("refs/clauses.md"), b"the skill's own")?;
    support::write(&dir.join("notes.md"), b"the skill's notes")
}

#[test]
fn a_folder_or_file_swapped_for_a_link_while_read_brings_in_nothing_from_outside() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join(format!("clauseo-added-swap-{}", std::process::id()));
    support::fresh_dir(&root).unwrap();
    let outside = root.join("outside");
    support::write(&outside.join("secret.md"), b"not the skill's").unwrap();
    let dir = root.join("lease-review");
    skill(&dir).unwrap();
    let (swap_dir, swap_file) = (dir.clone(), dir.clone());
    before_skill_open(move |at| {
        if at == "refs" {
            support::rename(&swap_dir.join("refs"), &swap_dir.join("refs-was")).unwrap();
            support::symlink(&outside, &swap_dir.join("refs")).unwrap();
        }
        if at == "notes.md" {
            support::remove_file(&swap_file.join("notes.md")).unwrap();
            let secret = swap_file.parent().unwrap().join("outside/secret.md");
            support::symlink(&secret, &swap_file.join("notes.md")).unwrap();
        }
    });
    let source = read_source(&dir);
    clear_skill_open();
    let source = source.unwrap();
    let read: Vec<(&str, &[u8])> = source
        .files
        .iter()
        .map(|(path, bytes)| (path.as_str(), bytes.as_slice()))
        .collect();
    assert!(
        read.iter().all(|(_, bytes)| *bytes != b"not the skill's"),
        "{read:?}"
    );
    let paths: Vec<&str> = read.iter().map(|(path, _)| *path).collect();
    assert_eq!(paths, ["SKILL.md"]);
    support::remove_dir_all(&root).unwrap();
}
