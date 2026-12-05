//! Where other apps keep what "Bring over from other apps" reads on this computer (decision
//! record 0066): the folders of Codex and Claude Code, with their environment overrides. The
//! desktop passes this computer's (`HostConfig::with_other_apps`); a host without them reads no
//! app's folder, so a test never reaches the real `~/.claude` or `~/.codex`.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use clauseo_chat_import::App;
use clauseo_chat_import::local::app_folder;

use super::HostConfig;

/// The folders an import reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppFolders {
    /// The lawyer's home folder (`~/.agents/skills` is under it).
    pub home: PathBuf,
    /// Codex's folder: `$CODEX_HOME`, else `~/.codex`.
    pub codex: PathBuf,
    /// Claude Code's folder: `$CLAUDE_CONFIG_DIR`, else `~/.claude`.
    pub claude: PathBuf,
}

impl AppFolders {
    /// The folders for `home`, each app's override read through `env` (an absolute path only).
    pub fn of(home: &Path, env: &dyn Fn(&str) -> Option<OsString>) -> Self {
        Self {
            home: home.to_path_buf(),
            codex: app_folder(App::Codex, home, env),
            claude: app_folder(App::ClaudeCode, home, env),
        }
    }
}

#[expect(
    clippy::multiple_inherent_impl,
    reason = "config.rs is at its size limit; the other apps' folders live in their own file"
)]
impl HostConfig {
    /// The folders "Bring over from other apps" reads: Codex's and Claude Code's chats and
    /// skills. Unset, none is read: `OtherApps` counts nothing, and an app's chats or skills
    /// are not found.
    #[must_use]
    pub fn with_other_apps(mut self, folders: AppFolders) -> Self {
        self.wiring.other_apps = Some(std::sync::Arc::new(folders));
        self
    }
}
