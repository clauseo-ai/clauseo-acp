//! Links and swaps below a matter's folder, on every OS (a directory junction on Windows, a
//! symbolic link elsewhere; Windows' own symbolic links too, where the account may make them),
//! and the race the scheme's one open closes: the folder renamed away and another put at its
//! path after it was opened.

use std::ffi::OsStr;
use std::io::Read as _;

use clauseo_protocol::MatterId;

use super::super::held::os;
use super::super::read::Failed;
use super::{WAIT, answer, asked, host, matter, own, run};

/// A marker naming `id`, written at `rel`/.clauseo/matter.json.
fn marker(root: &crate::test_support::Scratch, rel: &str, id: MatterId) {
    root.dir(&format!("{rel}/.clauseo"));
    root.file(
        &format!("{rel}/.clauseo/matter.json"),
        format!(r#"{{"version":1,"matter_id":"{id}","created_at":1760000000000}}"#).as_bytes(),
    );
}

#[test]
fn a_junction_or_link_to_a_folder_below_the_matter_is_never_entered() {
    let (root, folder, _path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let outside = root.dir("Elsewhere");
    root.file("Elsewhere/Notice.pdf", b"%PDF-outside the matter");
    root.folder_link(&outside, "Matter/Pleadings");
    let linked = host(&folder, &folder.join("Pleadings").join("Notice.pdf"), id);
    assert_eq!(
        run(answer(&linked, &asked(&linked, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
}

#[test]
fn a_marker_folder_that_is_a_junction_or_link_is_a_refusal() {
    let (root, folder, path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    // a real marker naming the matter, but reached through a link
    marker(&root, "Copy", id);
    root.rename("Matter/.clauseo", "Matter/old-marker");
    root.folder_link(
        &root.path().join("Copy").join(".clauseo"),
        "Matter/.clauseo",
    );
    let linked = host(&folder, &path, id);
    assert_eq!(
        run(answer(&linked, &asked(&linked, None, None), WAIT, own())).unwrap_err(),
        Failed::Gone
    );
}

#[test]
fn a_folder_swapped_after_it_was_opened_is_never_read_through() {
    let (root, folder, _path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    // the folder opened, then renamed away and another matter folder put at its path, its
    // marker naming the same matter and holding other bytes under the same name
    let opened = os::root(&folder).unwrap();
    root.rename("Matter", "Moved");
    marker(&root, "Swapped", id);
    root.file("Swapped/Lease deed.pdf", b"%PDF-1.7 outside the matter");
    root.folder_link(&root.path().join("Swapped"), "Matter");
    let mut file = os::below(opened, &[OsStr::new("Lease deed.pdf")], id).unwrap();
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).unwrap();
    assert_eq!(bytes, b"%PDF-1.7 inside");
}

/// A hard link in the matter's folder is a name of its file there, as the papers list and
/// `open_file` take it: served (decision record 0068), unlike a symbolic link or a junction.
#[test]
fn a_hard_link_in_the_matter_is_a_name_of_the_file_there_and_is_served() {
    let (root, folder, _path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let linked = root.hard_link(&root.path().join("outside.pdf"), "Matter/Linked.pdf");
    let link = host(&folder, &linked, id);
    let served = run(answer(&link, &asked(&link, None, None), WAIT, own())).unwrap();
    assert_eq!(served.bytes, b"%PDF-outside");
}

/// Windows: a symbolic link to a file and one to a folder, which unlike a junction need
/// Developer Mode or an elevated token to make. Without either the test is skipped, named on
/// stderr; with `CI` set it fails instead, so Windows CI always proves it.
#[cfg(windows)]
#[test]
fn a_symbolic_link_below_the_matter_is_never_followed_on_windows() {
    let (root, folder, _path, id) = matter("Lease deed.pdf", b"%PDF-1.7 inside");
    let outside = root.dir("Elsewhere");
    root.file("Elsewhere/Notice.pdf", b"%PDF-outside the matter");
    let links = root
        .symlink(&root.path().join("outside.pdf"), "Matter/Linked.pdf", false)
        .and_then(|file| Ok((file, root.symlink(&outside, "Matter/Pleadings", true)?)));
    let (file, pleadings) = match links {
        Ok(links) => links,
        Err(error) => {
            let ci = std::env::var_os("CI");
            assert!(
                ci.is_none_or(|ci| ci.is_empty() || ci == "false" || ci == "0"),
                "CI must make symbolic links to prove they are refused: {error}"
            );
            eprintln!("skipped: this account cannot make symbolic links ({error})");
            return;
        }
    };
    for linked in [file, pleadings.join("Notice.pdf")] {
        let link = host(&folder, &linked, id);
        assert_eq!(
            run(answer(&link, &asked(&link, None, None), WAIT, own())).unwrap_err(),
            Failed::Gone,
            "{}",
            linked.display()
        );
    }
}
