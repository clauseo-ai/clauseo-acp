//! The snapshot tool: a folder tree as one text, for `insta` snapshots of what a render wrote.
//! R22's render snapshots use it too. And [`before_skill_open`], a hook into a skill's read.

use std::path::Path;

/// Every file under `root`, sorted by its `/`-separated path, as `== <path> ==` then its
/// content (lossy UTF-8) and a newline. Folders show only through their files. An unreadable
/// entry shows as `<unreadable>`.
pub fn tree_text(root: &Path) -> String {
    let mut files = Vec::new();
    collect(root, root, &mut files);
    files.sort();
    let mut out = String::new();
    for (path, content) in files {
        out.push_str("== ");
        out.push_str(&path);
        out.push_str(" ==\n");
        out.push_str(&content);
        if !content.ends_with('\n') {
            out.push('\n');
        }
    }
    out
}

fn collect(root: &Path, dir: &Path, files: &mut Vec<(String, String)>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect(root, &path, files);
            continue;
        }
        let name = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .components()
            .map(|part| part.as_os_str().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join("/");
        let content = std::fs::read(&path).map_or_else(
            |_| "<unreadable>".to_owned(),
            |bytes| String::from_utf8_lossy(&bytes).into_owned(),
        );
        files.push((name, content));
    }
}

/// A hook given an entry's path inside a skill.
type Hook = Box<dyn FnMut(&str)>;

thread_local! {
    /// What runs on this thread just before a skill's read opens a folder or file inside it.
    static BEFORE_OPEN: std::cell::RefCell<Option<Hook>> = const { std::cell::RefCell::new(None) };
}

/// Tests: runs `hook` on this thread, with the entry's path inside the skill, each time
/// `packs::added::read_source` is about to open a folder or file it listed: where a test swaps
/// one for a link, as a program changing the folder meanwhile would.
pub fn before_skill_open(hook: impl FnMut(&str) + 'static) {
    BEFORE_OPEN.set(Some(Box::new(hook)));
}

/// Tests: clears [`before_skill_open`]'s hook.
pub fn clear_skill_open() {
    BEFORE_OPEN.set(None);
}

/// Runs the hook [`before_skill_open`] set, if any, for `at`.
pub(crate) fn skill_open(at: &str) {
    BEFORE_OPEN.with_borrow_mut(|hook| {
        if let Some(hook) = hook.as_mut() {
            hook(at);
        }
    });
}
