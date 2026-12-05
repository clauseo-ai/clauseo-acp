//! The native file picker behind the composer's Attach files (`HostQuery::PickBringIn`): many
//! files at once, over the main window, titled with the matter's name in the app's language
//! (`words.rs`), or with "Quick questions" over the Scratch matter. The host calls it off the
//! actor, on a thread of its own, and blocks there until the lawyer answers; it copies what
//! comes back with no second confirm (decision record 0067).
//! The `e2e` build answers from `E2E_PICK_FILES` instead (`e2e.rs`).

use std::path::PathBuf;
use std::sync::Arc;

use clauseo_host::{BringInPicker, HostConfig};
use clauseo_protocol::Language;
use futures::channel::oneshot;
use tauri::{AppHandle, Manager as _, Runtime};
use tauri_plugin_dialog::DialogExt as _;

use super::words::table;
use crate::MAIN_WINDOW;
use crate::bridge::Bridge;
use crate::dialogs::words::fill;

/// `config` with the native file picker on `app`.
pub(crate) fn with_bring_in_picker<R: Runtime>(
    config: HostConfig,
    app: AppHandle<R>,
) -> HostConfig {
    config.with_bring_in_picker(Arc::new(NativeFilePicker { app }))
}

/// The picker, drawn with the dialog plugin from Rust (the webview has no permission for it).
struct NativeFilePicker<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> BringInPicker for NativeFilePicker<R> {
    fn pick(&self, matter: Option<&str>) -> Option<Vec<PathBuf>> {
        #[cfg(feature = "e2e")]
        match crate::e2e::pick_files() {
            Some(crate::e2e::ScriptedPick::Cancelled) => return None,
            Some(crate::e2e::ScriptedPick::Files(files)) => return Some(files),
            None => {}
        }
        tauri::async_runtime::block_on(async {
            let language = match self.app.try_state::<Bridge>() {
                Some(bridge) => bridge.language().await,
                None => Language::En,
            };
            let words = table(language);
            let title = match matter {
                Some(matter) => fill(words.picker_title, &[("matter", matter)]),
                None => words.picker_title_quick.to_owned(),
            };
            let (tx, rx) = oneshot::channel();
            let mut dialog = self.app.dialog().file().set_title(title);
            if let Some(parent) = self.app.get_webview_window(MAIN_WINDOW) {
                dialog = dialog.set_parent(&parent);
            }
            dialog.pick_files(move |picked| {
                // The query may have gone; then nobody reads the answer.
                let _gone = tx.send(picked.map(|paths| {
                    paths
                        .into_iter()
                        .filter_map(|path| path.into_path().ok())
                        .collect::<Vec<_>>()
                }));
            });
            rx.await.ok().flatten().filter(|paths| !paths.is_empty())
        })
    }
}
