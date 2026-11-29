//! Opening a page that was checked inside the work folder, so that what is read is what was
//! checked: a link an agent swaps in after the check is never followed.
//!
//! - Unix: the walk from the work folder (its canonical path, opened `O_NOFOLLOW |
//!   O_DIRECTORY`) opens each folder of the page's canonical path with `openat(O_NOFOLLOW |
//!   O_DIRECTORY)` and the page itself with `O_NOFOLLOW | O_NONBLOCK`, so a folder or the page
//!   turned into a link fails the open ([`CHANGED`]) and a pipe never blocks it.
//! - Windows: the page is opened without following a reparse point at its last part
//!   (`write::open_read_nofollow`), and the handle's own final path
//!   (`GetFinalPathNameByHandleW`) must be the checked path, inside the work folder; else
//!   [`CHANGED`].
//!
//! The caller checks the open file: a regular file of one link.

use std::fs::File;
use std::path::Path;

use super::{CHANGED, MISSING, UNREADABLE};

/// The file at `page`, a canonical path under the canonical work folder `root`.
#[cfg(unix)]
pub(super) fn open_inside(root: &Path, page: &Path) -> Result<File, &'static str> {
    use rustix::fs::{CWD, Mode, OFlags, openat};
    use std::path::Component;
    let rest = page.strip_prefix(root).map_err(|_outside| CHANGED)?;
    let base = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW;
    let mut folder = openat(CWD, root, base | OFlags::DIRECTORY, Mode::empty()).map_err(walk)?;
    let parts: Vec<Component<'_>> = rest.components().collect();
    let Some((last, folders)) = parts.split_last() else {
        return Err(CHANGED);
    };
    for part in folders {
        let Component::Normal(name) = part else {
            return Err(CHANGED);
        };
        folder = openat(&folder, *name, base | OFlags::DIRECTORY, Mode::empty()).map_err(walk)?;
    }
    let Component::Normal(name) = last else {
        return Err(CHANGED);
    };
    let file = openat(&folder, *name, base | OFlags::NONBLOCK, Mode::empty()).map_err(walk)?;
    Ok(File::from(file))
}

/// A failed step of the walk: gone is [`MISSING`]; a link where a folder or the page was (or a
/// folder that is no longer one) is [`CHANGED`].
#[cfg(unix)]
fn walk(error: rustix::io::Errno) -> &'static str {
    use rustix::io::Errno;
    if error == Errno::NOENT {
        MISSING
    } else if error == Errno::LOOP || error == Errno::NOTDIR || error == Errno::MLINK {
        CHANGED
    } else {
        UNREADABLE
    }
}

/// The file at `page`, a canonical path under the canonical work folder `root`. Not verified
/// on Windows.
#[cfg(windows)]
pub(super) fn open_inside(root: &Path, page: &Path) -> Result<File, &'static str> {
    let file = crate::write::open_read_nofollow(page).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            MISSING
        } else {
            UNREADABLE
        }
    })?;
    let real = crate::network_paths::final_path(&file).map_err(|_unknown| UNREADABLE)?;
    if real != page || !real.starts_with(root) {
        return Err(CHANGED);
    }
    Ok(file)
}
