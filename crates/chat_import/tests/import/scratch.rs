//! A scratch folder for one test (a fake home holding `.codex` and `.claude`, or an unzipped
//! export), removed when the test ends: the std calls `clippy.toml` bans, here alone. Never
//! the real home: every path is under cargo's `CARGO_TARGET_TMPDIR`.

#![expect(
    clippy::disallowed_methods,
    reason = "the chat import tests' fixtures call std's writes here alone; clippy.toml bans them elsewhere"
)]

use std::fs;
use std::path::{Path, PathBuf};

/// A fresh folder, removed on drop.
pub(crate) struct Scratch(PathBuf);

impl Scratch {
    pub(crate) fn new(name: &str) -> Self {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("clauseo-chat-import-{name}-{}", std::process::id()));
        let _gone = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    pub(crate) fn path(&self) -> &Path {
        &self.0
    }

    /// Writes `bytes` at `rel`, making its folders.
    pub(crate) fn put(&self, rel: &str, bytes: &[u8]) -> PathBuf {
        let path = self.0.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, bytes).unwrap();
        path
    }

    /// A link at `rel` to `to`.
    #[cfg(unix)]
    pub(crate) fn link(&self, rel: &str, to: &Path) {
        let path = self.0.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::os::unix::fs::symlink(to, path).unwrap();
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _gone = fs::remove_dir_all(&self.0);
    }
}
