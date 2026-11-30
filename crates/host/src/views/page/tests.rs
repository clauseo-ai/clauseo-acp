//! The page rules, one test per refusal, and the name a page reads as.

use std::path::Path;

#[cfg(unix)]
use super::read_with;
use super::{
    EMPTY, MAX_PATH_BYTES, MISSING, NOT_FILE, NOT_HTML, NOT_RELATIVE, NOT_UTF8, OUTSIDE, PARENT,
    TOO_BIG, TOO_LONG, read,
};
use crate::pipeline::tests::support::TempDir;
use crate::views::MAX_PAGE_BYTES;
use crate::write;

/// A work folder with `views/chronology.html` in it, and a folder beside it.
fn work(test: &str) -> (TempDir, std::path::PathBuf) {
    let dir = TempDir::new(&format!("views-page-{test}"));
    let work = dir.path().join("work");
    write::create_dir_all(&work.join("views")).unwrap();
    write::write_file(&work.join("views/chronology.html"), b"<h1>Dates</h1>").unwrap();
    write::create_dir_all(&dir.path().join("elsewhere")).unwrap();
    (dir, work)
}

fn refusal(work: &Path, path: &str) -> &'static str {
    match read(work, path) {
        Ok(page) => panic!("{path} was read as {}", page.name),
        Err(why) => why,
    }
}

#[test]
fn a_page_in_the_work_folder_is_read_and_named_by_its_path_lower_cased() {
    let (_dir, work) = work("read");
    for path in [
        "views/chronology.html",
        "./views//Chronology.HTML",
        "views\\chronology.html",
    ] {
        let page = read(&work, path).unwrap_or_else(|why| panic!("{path}: {why}"));
        assert_eq!(page.name, "views/chronology.html", "{path}");
        assert_eq!(page.html, "<h1>Dates</h1>");
    }
    write::write_file(&work.join("a.htm"), "é".as_bytes()).unwrap();
    assert_eq!(read(&work, "a.htm").unwrap().name, "a.htm");
}

#[test]
fn an_empty_path_is_refused() {
    let (_dir, work) = work("empty");
    for path in ["", "  ", "./", "."] {
        assert_eq!(refusal(&work, path), EMPTY, "{path:?}");
    }
}

#[test]
fn a_full_path_inside_the_work_folder_is_read_as_the_part_after_it() {
    let (_dir, work) = work("full");
    let canonical = dunce::canonicalize(&work).unwrap();
    for folder in [&work, &canonical] {
        let full = folder.join("views/chronology.html");
        let page = read(folder, full.to_str().unwrap()).unwrap();
        assert_eq!(page.name, "views/chronology.html");
        assert_eq!(page.html, "<h1>Dates</h1>");
        // the folder as given and with its links followed both stand for it
        assert_eq!(read(&work, full.to_str().unwrap()).unwrap().name, page.name);
    }
}

#[test]
fn a_full_path_that_climbs_out_of_the_work_folder_is_refused() {
    let (dir, work) = work("full-parent");
    write::write_file(&dir.path().join("elsewhere/a.html"), b"<p>x</p>").unwrap();
    let escape = format!("{}/../elsewhere/a.html", work.display());
    assert_eq!(refusal(&work, &escape), PARENT);
    let back_in = format!("{}/views/../views/chronology.html", work.display());
    assert_eq!(refusal(&work, &back_in), PARENT);
    let beside = dir.path().join("elsewhere/a.html");
    assert_eq!(refusal(&work, beside.to_str().unwrap()), NOT_RELATIVE);
}

#[test]
fn an_absolute_path_outside_or_a_drive_is_refused() {
    let (_dir, work) = work("absolute");
    for path in [
        "/etc/hosts.html",
        "\\views\\a.html",
        "C:\\views\\a.html",
        "views/a.html:stream",
    ] {
        assert_eq!(refusal(&work, path), NOT_RELATIVE, "{path}");
    }
}

#[test]
fn a_parent_part_is_refused_even_when_it_would_come_back_in() {
    let (_dir, work) = work("parent");
    for path in [
        "../elsewhere/a.html",
        "views/../views/chronology.html",
        "views\\..\\..\\a.html",
    ] {
        assert_eq!(refusal(&work, path), PARENT, "{path}");
    }
}

#[test]
fn a_link_that_leads_out_of_the_work_folder_is_refused() {
    let (dir, work) = work("outside");
    let outside = dir.path().join("elsewhere/secret.html");
    write::write_file(&outside, b"<p>not the agent's</p>").unwrap();
    write::symlink(&outside, &work.join("views/linked.html")).unwrap();
    assert_eq!(refusal(&work, "views/linked.html"), OUTSIDE);
    // A link to a folder outside, with the page under it.
    write::symlink(&dir.path().join("elsewhere"), &work.join("out")).unwrap();
    assert_eq!(refusal(&work, "out/secret.html"), OUTSIDE);
    // A link that stays inside is followed.
    let inside = work.join("views/chronology.html");
    write::symlink(&inside, &work.join("views/again.html")).unwrap();
    assert_eq!(
        read(&work, "views/again.html").unwrap().name,
        "views/again.html"
    );
}

#[test]
fn a_page_that_is_not_html_is_refused() {
    let (_dir, work) = work("not-html");
    write::write_file(&work.join("views/notes.txt"), b"plain").unwrap();
    for path in [
        "views/notes.txt",
        "views/.html",
        "views/page.html.txt",
        "views",
    ] {
        assert_eq!(refusal(&work, path), NOT_HTML, "{path}");
    }
    // A link inside named .html to a file that is not a page.
    write::symlink(
        &work.join("views/notes.txt"),
        &work.join("views/notes.html"),
    )
    .unwrap();
    assert_eq!(refusal(&work, "views/notes.html"), NOT_HTML);
}

#[test]
fn a_page_that_is_not_there_is_refused() {
    let (_dir, work) = work("missing");
    assert_eq!(refusal(&work, "views/gone.html"), MISSING);
    assert_eq!(refusal(&work, "nowhere/gone.html"), MISSING);
    write::symlink(
        &work.join("views/gone.html"),
        &work.join("views/dangling.html"),
    )
    .unwrap();
    assert_eq!(refusal(&work, "views/dangling.html"), MISSING);
}

#[test]
fn a_folder_named_like_a_page_is_refused() {
    let (_dir, work) = work("folder");
    write::create_dir_all(&work.join("views/folder.html")).unwrap();
    assert_eq!(refusal(&work, "views/folder.html"), NOT_FILE);
}

#[test]
fn a_page_over_the_cap_is_refused_and_one_at_it_is_read() {
    let (_dir, work) = work("big");
    let at = usize::try_from(MAX_PAGE_BYTES).unwrap();
    write::write_file(&work.join("views/at.html"), &vec![b'a'; at]).unwrap();
    assert_eq!(read(&work, "views/at.html").unwrap().html.len(), at);
    write::write_file(&work.join("views/over.html"), &vec![b'a'; at + 1]).unwrap();
    assert_eq!(refusal(&work, "views/over.html"), TOO_BIG);
}

#[test]
fn a_page_that_is_not_utf8_is_refused() {
    let (_dir, work) = work("utf8");
    write::write_file(&work.join("views/latin.html"), b"<p>\xe9t\xe9</p>").unwrap();
    assert_eq!(refusal(&work, "views/latin.html"), NOT_UTF8);
}

#[test]
fn a_path_over_the_cap_is_refused() {
    let (_dir, work) = work("long");
    let long = format!("{}.html", "a".repeat(MAX_PATH_BYTES));
    assert_eq!(refusal(&work, &long), TOO_LONG);
}

#[test]
fn every_refusal_is_its_own_text() {
    let all = [
        EMPTY,
        NOT_RELATIVE,
        PARENT,
        TOO_LONG,
        NOT_HTML,
        MISSING,
        OUTSIDE,
        NOT_FILE,
        TOO_BIG,
        NOT_UTF8,
        super::UNREADABLE,
        super::CHANGED,
        super::LINKED,
    ];
    let distinct: std::collections::BTreeSet<_> = all.iter().collect();
    assert_eq!(distinct.len(), all.len());
    for text in all {
        assert!(text.ends_with('.') && !text.contains("  "), "{text}");
    }
}

/// The work folder, and a folder outside it holding `views/a.html` with a secret.
#[cfg(unix)]
fn swap_rig(test: &str) -> (TempDir, std::path::PathBuf, std::path::PathBuf) {
    let (dir, work) = work(test);
    write::write_file(&work.join("views/a.html"), b"<p>the agent's</p>").unwrap();
    let outside = dir.path().join("elsewhere");
    write::create_dir_all(&outside.join("views")).unwrap();
    write::write_file(&outside.join("views/a.html"), b"<p>secret</p>").unwrap();
    (dir, work, outside)
}

#[cfg(unix)]
#[test]
fn a_folder_swapped_for_a_link_after_the_check_is_refused() {
    let (_dir, work, outside) = swap_rig("swap-folder");
    let swapped = read_with(&work, "views/a.html", || {
        write::rename(&work.join("views"), &work.join("views-old")).unwrap();
        write::symlink(&outside.join("views"), &work.join("views")).unwrap();
    });
    assert_eq!(swapped.map(|page| page.html), Err(super::CHANGED));
}

#[cfg(unix)]
#[test]
fn a_page_swapped_for_a_link_after_the_check_is_refused() {
    let (_dir, work, outside) = swap_rig("swap-page");
    let swapped = read_with(&work, "views/a.html", || {
        write::remove_file(&work.join("views/a.html")).unwrap();
        write::symlink(&outside.join("views/a.html"), &work.join("views/a.html")).unwrap();
    });
    assert_eq!(swapped.map(|page| page.html), Err(super::CHANGED));
}

#[cfg(unix)]
#[test]
fn a_pipe_named_like_a_page_is_refused_without_waiting() {
    let (_dir, work) = work("fifo");
    write::make_fifo(&work.join("views/pipe.html")).unwrap();
    assert_eq!(refusal(&work, "views/pipe.html"), NOT_FILE);
}

#[test]
fn a_second_name_of_a_file_outside_is_refused() {
    let (dir, work) = work("hard-link");
    let outside = dir.path().join("elsewhere/secret.html");
    write::write_file(&outside, b"<p>secret</p>").unwrap();
    write::hard_link(&outside, &work.join("views/second.html")).unwrap();
    assert_eq!(refusal(&work, "views/second.html"), super::LINKED);
}
