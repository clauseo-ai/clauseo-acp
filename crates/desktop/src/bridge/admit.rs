//! What a window may send to the host, by its label (`Bridge::admit`). `main` gets the
//! allow-list of decision record 0019 (`admit_main`: one arm per host command and no catch-all),
//! and the settings window its own settings commands only (0028, U12): `SetUiSettings`,
//! `SetToolSettings`, `SetPrivacySettings` and `RefreshLimits`, the last throttled in
//! `dispatch_at`. Any other window sends nothing. Of the usage counts' two commands (0036), each
//! window gets the one its screen sends: `main` the welcome's `FirstAct`, the settings window
//! the privacy switches. Of the updater's four (0037), `main` sends `InstallUpdate`,
//! `CancelScheduledUpdate` and `CheckForUpdate` (its "Restart to update" row), and the settings
//! window `SetUpdateMode` and `CheckForUpdate`: settings never installs, main never changes the
//! mode. Of the connector commands (R24, `connector_main` and `connector_settings`), `main`
//! sends only `DismissCaseLawHint` and `RefreshBalance`: it shows agent output, so it never adds
//! a connector or a key, spends credits, opens a pay link, signs out or removes; its hint and
//! banner open Settings at the connector (`open_settings` with `section: "connectors"`), whose
//! window sends the rest. The sandbox's two commands (0051, R17 PR-B1), `RetryProtection` and
//! `RemoveSandboxSetup`, come from both: the settings window's protection section and the
//! main window's protection notice. Neither carries a field, and the host holds each answer
//! until the set-up (with its administrator prompt) ends.
//! The browser's `InstallBrowser` and `CancelBrowserInstall` (0029) are `main`'s alone; since
//! run 2 nothing in the app sends them (the Mac's host downloads by itself). Its
//! `RecheckBrowserPolicy` is the settings window's alone: the "Try again" of Privacy's Browser
//! row, the one place the browser's state shows (run 2).
//! Of the unsafe-site override's two (0053, PR 2), `main` sends
//! `AllowBlockedSite` from a block's notice and `RevokeAllowedSite`, and the settings window
//! only `RevokeAllowedSite` (its list of allowed sites): no other window, and so nothing an
//! agent shows or runs, may lift a block.
//! The network signal `SetNetwork` (D-050) is `main`'s alone: its webview hears `online` and
//! `offline`.
//! The default location (`SetDefaultLocation`) is `main`'s alone, with a folder ref its own
//! `pick_folder` issued in this run, as `CreateMatter` takes one. The lawyer's MCP server commands
//! (Settings › Tools) are the settings window's alone: each server is a program that runs with
//! the lawyer's access. `OpenKnownPage` comes from both: a page of a closed list by name
//! (`open/known_page.rs`), which desktop opens itself and never forwards to the host, so the
//! settings window opens its training and prices pages, and a suggested tool's key page by the
//! tool's id, with no `open_external`. `SuggestedTool`
//! (0063) comes from both: it names an entry of the host's built-in list by id and nothing else,
//! so first start's step adds one from `main`.

use clauseo_protocol::{
    ConfigValue, ConnectorCommand, FolderRefId, HostCommand, HostError, MatterSource,
};

use super::{Bridge, SETTINGS_WINDOW, invalid, lock};

/// Whether the window `label` may send `command`: `main` what `admit_main` admits, the
/// `settings` window `SetUiSettings`, `SetToolSettings`, `SetPrivacySettings`, for its Skills
/// pane `SetSkillPack` (0040), for skills and tools `SetAddonScope`, `SetAddonOn` and
/// `RemoveAddon` (also from `main`), for its
/// Plan and usage `RefreshLimits` (0028, U12; `dispatch_at` throttles it), for its
/// updates row `SetUpdateMode` and `CheckForUpdate` (0037), and for its Connectors section
/// the connector commands but the hint's (R24), for its protection section `RetryProtection`
/// and `RemoveSandboxSetup` (0051), for Privacy, Plans and Tools' key pages `OpenKnownPage`,
/// any other window nothing.
pub(super) fn admit(bridge: &Bridge, label: &str, command: &HostCommand) -> Result<(), HostError> {
    match label {
        crate::MAIN_WINDOW => admit_main(bridge, command),
        SETTINGS_WINDOW => match command {
            // Plan and usage sends `Shown` as it opens and `TryAgain` from its button.
            // Privacy (UF): the switches, which before the first act are the first act too.
            HostCommand::SetUiSettings { .. }
            | HostCommand::SetToolSettings { .. }
            | HostCommand::SetPrivacySettings { .. }
            // Skills (0040, PR-E): turning a pack on or off is a setting; the id is checked
            // by its type, the pack by the host.
            | HostCommand::SetSkillPack { .. }
            // "Remove" on a skill added on this computer; the host refuses any other pack.
            | HostCommand::RemoveSkill { .. }
            | HostCommand::RefreshLimits { .. }
            // Updates (0037): the mode and "Check now"; installing is the main window's.
            | HostCommand::SetUpdateMode { .. }
            | HostCommand::CheckForUpdate {}
            // Protection (0051): retrying the set-up, or removing it.
            | HostCommand::RetryProtection {}
            | HostCommand::RemoveSandboxSetup {}
            // The allowed sites' list (0053, PR 2) takes one back; allowing is main's.
            | HostCommand::RevokeAllowedSite { .. }
            // Privacy's Browser row: "Try again" re-reads the firm's browser policy (0029), a
            // read on the host, one at a time, that changes nothing but what it reports.
            | HostCommand::RecheckBrowserPolicy {}
            // Adding what a preview staged: the host reads only its own staging folder.
            | HostCommand::AddSkills { .. }
            // Saving a skill the lawyer wrote: text into a pack of its own (see main's arm).
            | HostCommand::SaveSkill { .. }
            // Tools: the lawyer's own MCP servers, each a program that runs as the lawyer.
            | HostCommand::Mcp(_)
            // Suggested tools by id (0063): an entry of the host's built-in list only.
            | HostCommand::SuggestedTool(_)
            // Skills and tools: scope, a matter's switch, removal (D2a), as from main.
            | HostCommand::SetAddonScope(_)
            | HostCommand::SetAddonOn(_)
            | HostCommand::RemoveAddon(_)
            // Privacy's training rows, Plans' prices and a suggested tool's key page: a page of a
            // closed list by name or tool id, never a URL, which desktop opens as
            // `open_external` would; this window has no `open_external` (0028).
            | HostCommand::OpenKnownPage { .. }
            // Bring over from other apps (0066): chats a preview listed, written as documents
            // into a matter, never over a file.
            | HostCommand::ImportChats(_) => Ok(()),
            HostCommand::Connector(connector) => connector_settings(connector),
            // "Add a skill": the host reads the path it names, so only a path this run's
            // `pick_skill` returned, as `CreateMatter` takes only a folder ref `pick_folder`
            // issued.
            HostCommand::AddSkill { path } => picked_skill(bridge, path),
            // Bring over from other apps (0066): the matter imported chats go into, made in the
            // default location or in a folder this run's picker issued, never an existing
            // folder or the sample.
            HostCommand::CreateMatter { source, .. } => match source {
                MatterSource::DefaultLocation | MatterSource::NewFolder { .. } => {
                    picked_source(bridge, source)
                }
                MatterSource::ExistingFolder { .. } | MatterSource::Sample => Err(invalid(
                    "the settings window makes a matter only in a new folder",
                )),
            },
            _ => Err(invalid(
                "the settings window sends only set_ui_settings, set_tool_settings, \
                 set_privacy_settings, set_skill_pack, add_skill, add_skills, remove_skill, \
                 refresh_limits, set_update_mode, \
                 check_for_update, retry_protection, remove_sandbox_setup, revoke_allowed_site, \
                 recheck_browser_policy, \
                 set_addon_scope, set_addon_on, remove_addon, open_known_page, the MCP server \
                 commands, the suggested tool commands, the connector commands, import_chats \
                 and create_matter in a new folder",
            )),
        },
        _ => Err(invalid(format!("window {label} may send no command"))),
    }
}

/// Whether `main` may send `command`: an allow-list, one arm per host command and no
/// catch-all, so a command the host adds does not compile here until the bridge rules on it
/// (`docs/decisions/0019-app-stream-to-the-window.md`). Refuses what goes another way
/// (`AnswerPermission`), what may not come from the window at all (`SetMode`, a
/// `SetConfigOption` that is not a choice), and a `CreateMatter`, `RelocateMatter`,
/// `ScanFolder` or `SetDefaultLocation` whose folder ref this run's `pick_folder` did not issue.
/// `CancelScan` always passes: it starts nothing, and cancelling a scan that is not running does
/// nothing.
fn admit_main(bridge: &Bridge, command: &HostCommand) -> Result<(), HostError> {
    match command {
        HostCommand::CreateMatter { source, .. } => picked_source(bridge, source),
        // Each reads the folder the ref names: only one this run's picker issued.
        HostCommand::RelocateMatter { folder, .. }
        | HostCommand::ScanFolder { folder }
        | HostCommand::SetDefaultLocation { folder } => picked(bridge, *folder),
        // `UpdateMatter`, `OpenMatter` and `ForgetMatter` name a matter only.
        HostCommand::UpdateMatter { .. }
        | HostCommand::OpenMatter { .. }
        | HostCommand::ForgetMatter { .. }
        | HostCommand::CreateThread { .. }
        | HostCommand::SendPrompt { .. }
        | HostCommand::EditQueuedPrompt { .. }
        | HostCommand::RemoveQueuedPrompt { .. }
        | HostCommand::SendQueuedNow { .. }
        | HostCommand::ResumeQueue { .. }
        | HostCommand::Cancel { .. }
        | HostCommand::RestartAgent { .. }
        | HostCommand::AnswerElicitation { .. }
        | HostCommand::RenameThread { .. }
        | HostCommand::ArchiveThread { .. }
        // H6: names a thread only.
        | HostCommand::MarkSeen { .. }
        // The rail's triage: a thread and a time or a flag; the morning sweep a time.
        | HostCommand::SnoozeThread { .. }
        | HostCommand::MarkThreadDone { .. }
        | HostCommand::SweepDone { .. }
        | HostCommand::UndoStep { .. }
        | HostCommand::RestoreVersion { .. }
        | HostCommand::SetUiSettings { .. }
        | HostCommand::CancelScan { .. }
        // The welcome's button (UD1), and QF.11's notice for installs from before S21 (0036).
        | HostCommand::FirstAct { .. }
        // The window's "Try again" sends it; a window's focus sends `Shown` from Rust
        // (`Bridge::shown`), not through here.
        | HostCommand::RefreshLimits { .. }
        // The Chrome for Testing download (0029): the main window's consent dialog sends
        // it after the lawyer agrees, and its Cancel button the cancel. No field to check.
        | HostCommand::InstallBrowser {}
        | HostCommand::CancelBrowserInstall {}
        // R23: the rail card's update actions, "Restart to update" (now or after the answer),
        // taking a scheduled install back, and "Check again"; settings may not install (0037).
        | HostCommand::InstallUpdate { .. }
        | HostCommand::CancelScheduledUpdate {}
        | HostCommand::CheckForUpdate {}
        // 0051: the protection notice's "Set up" and the removal; no field to check.
        | HostCommand::RetryProtection {}
        | HostCommand::RemoveSandboxSetup {}
        // 0053, PR 2: a block's notice offers "Allow this site", and its undo takes it back.
        // The host allows only the host of a notice it sent, and refuses while policy forbids.
        | HostCommand::AllowBlockedSite { .. }
        | HostCommand::RevokeAllowedSite { .. }
        // The room's tracked changes in a Word file: a matter, a path inside it that the host
        // resolves and refuses unless it is a `.docx`, and change ids. Writes as a restore does.
        | HostCommand::DecideRevisions(_)
        // A comment thread of the same Word file replied to, resolved or reopened, by Word's
        // comment id; the host checks the file holds it. Writes as a decision does.
        | HostCommand::WriteComment(_)
        | HostCommand::UndoWordEdit(_)
        // Bringing a file or folder in: a matter and a preview's token. The host copies only
        // after its native confirm, drawn here in Rust (`bring_in.rs`), names each item.
        | HostCommand::BringIn { .. }
        // The pickers: a choice of a config option, which the host takes only for a model or
        // effort option of the thread's (`turn/picks.rs`), refusing every other.
        | HostCommand::SetConfigOption {
            value: ConfigValue::Select(_),
            ..
        }
        // D-050: the window's `online`/`offline` events, a flag; it only arms or takes back
        // the host's offline watch on running turns.
        | HostCommand::SetNetwork { .. }
        // The Skills and Connectors place (D2a): where an item is on, a matter's switch, and
        // removing an added one. A kind, an id and a matter only; nothing runs a new program
        // (a server's program was allowed when it was added, in Settings), and the host
        // refuses a built-in, an unknown id and what the firm locks.
        | HostCommand::SetAddonScope(_)
        | HostCommand::SetAddonOn(_)
        | HostCommand::RemoveAddon(_)
        // The Skills and Connectors place adds what its preview staged (0040, "Adding from a
        // link"): the host reads only its own staging folder, and the lawyer saw the skills
        // and where they come from first.
        | HostCommand::AddSkills { .. }
        // Saving a skill the lawyer wrote, or a draft the agent showed that they approved and
        // edited: the host writes the text as a pack of its own, never over another skill unless
        // `replaces` names one written here. It grants no more than `AddSkills`, which this
        // window may already send for any link it previews, and the agent cannot send it: only
        // the lawyer's Save in the window does.
        | HostCommand::SaveSkill { .. }
        // First start's suggested tools (0063). Safe from the window that shows agent output: it
        // names an entry of the host's built-in list by id only (no name, address, header or
        // program), the host takes those from its own list, adds only a web tool its maker runs,
        // behind the same native confirm as Settings' add, and refuses a key entry. A sign-in
        // tool cannot act for the lawyer until they finish signing in, in their own browser.
        | HostCommand::SuggestedTool(_)
        // First start's training rows and prices: a page of a closed list by name; this window
        // may open any web link with `open_external` already.
        | HostCommand::OpenKnownPage { .. } => Ok(()),
        HostCommand::AnswerPermission { .. } => Err(invalid(
            "a permission is answered with answer_permission, not dispatch",
        )),
        // A mode, or an option like it, can widen what the agent may do without asking
        // (Claude's bypassPermissions), an escalation 0001 puts behind a native dialog drawn by
        // Rust. That path does not exist yet, and the window never sends either. A model or
        // effort option is always a choice, never on or off.
        HostCommand::SetMode { .. } => Err(invalid("modes are not settable from the window yet")),
        HostCommand::SetConfigOption {
            value: ConfigValue::Boolean(_),
            ..
        } => Err(invalid(
            "only the model and effort options are settable from the window, and they are choices",
        )),
        // The tool switches live in the settings window only; the main window shows the
        // tools and offers to open Settings, so it has no caller (least privilege).
        HostCommand::SetToolSettings { .. } => Err(invalid(
            "the tool switches are set from the settings window only",
        )),
        // The browser's "Try again" sits on Privacy's Browser row since run 2, beside the
        // switch; the main window has no caller (least privilege).
        HostCommand::RecheckBrowserPolicy {} => Err(invalid(
            "the browser policy is read again from the settings window only",
        )),
        // The privacy switches live in the settings window only (UF's privacy page), as the
        // tool switches do (least privilege, 0036).
        HostCommand::SetPrivacySettings { .. } => Err(invalid(
            "the privacy switches are set from the settings window only",
        )),
        // The mode lives in the settings window only, as the other switches do.
        HostCommand::SetUpdateMode { .. } => Err(invalid(
            "the update mode is set from the settings window only",
        )),
        // Skill packs are turned on and off in the settings window's Skills pane only, as the
        // other switches are (least privilege, 0040); the matter picker only reads them.
        HostCommand::SetSkillPack { .. } => Err(invalid(
            "skill packs are turned on and off from the settings window only",
        )),
        // A skill is added and removed in the Skills pane only, as packs are turned on there.
        HostCommand::AddSkill { .. } | HostCommand::RemoveSkill { .. } => Err(invalid(
            "skills are added and removed from the settings window only",
        )),
        // Old chats are brought over from Settings only (0066), where the lawyer picks them.
        HostCommand::ImportChats(_) => Err(invalid(
            "chats are brought over from the settings window only",
        )),
        // R24: the room's hint and the balance only; the rest is the settings window's.
        HostCommand::Connector(connector) => connector_main(connector),
        // A lawyer's MCP server is a program that runs with the lawyer's access: added, changed
        // and turned on in the settings window only, never from the window that shows agent
        // output.
        HostCommand::Mcp(_) => Err(invalid(
            "the MCP servers are changed from the settings window only",
        )),
        // Desktop's own step once the keychain is allowed (it dispatches it itself, past this
        // check): no window asks the host to read the keychain again.
        HostCommand::KeychainReadAgain {} => Err(invalid(
            "keychain_read_again is sent by the app itself, never by a window",
        )),
    }
}

/// The connector commands `main` may send (R24, the app review of #470): dismissing the case-law
/// hint and refreshing the balance. One arm per command and no catch-all, as in `admit_main`.
fn connector_main(command: &ConnectorCommand) -> Result<(), HostError> {
    match command {
        ConnectorCommand::DismissCaseLawHint { .. } | ConnectorCommand::RefreshBalance { .. } => {
            Ok(())
        }
        ConnectorCommand::Check {}
        | ConnectorCommand::Add { .. }
        | ConnectorCommand::AddApiKey { .. }
        | ConnectorCommand::AddCredits { .. }
        | ConnectorCommand::SignOut { .. }
        | ConnectorCommand::Remove { .. }
        | ConnectorCommand::OpenPayLink { .. } => Err(invalid(
            "the main window sends only dismiss_case_law_hint and refresh_balance of the \
             connector commands; the rest are sent from Settings",
        )),
    }
}

/// The connector commands the settings window's Connectors section may send: all but the
/// room's hint, which it never shows. One arm per command and no catch-all.
fn connector_settings(command: &ConnectorCommand) -> Result<(), HostError> {
    match command {
        ConnectorCommand::Check {}
        | ConnectorCommand::Add { .. }
        | ConnectorCommand::AddApiKey { .. }
        | ConnectorCommand::AddCredits { .. }
        | ConnectorCommand::SignOut { .. }
        | ConnectorCommand::Remove { .. }
        | ConnectorCommand::RefreshBalance { .. }
        // The pay link the host holds, behind the native confirm; the room's banner opens
        // Settings at the connector, which sends it.
        | ConnectorCommand::OpenPayLink { .. } => Ok(()),
        ConnectorCommand::DismissCaseLawHint { .. } => Err(invalid(
            "the case-law hint is dismissed from the main window",
        )),
    }
}

/// Whether a `CreateMatter`'s or a `FolderSupport` query's `source` names a folder ref this
/// run's `pick_folder` issued: `command.invalid` when it does not, so the window can't probe
/// other refs.
pub(super) fn picked_source(bridge: &Bridge, source: &MatterSource) -> Result<(), HostError> {
    match source {
        MatterSource::NewFolder { folder } | MatterSource::ExistingFolder { folder } => {
            picked(bridge, *folder)
        }
        // The host's own default location, the sample's too: no folder ref, nothing to check.
        MatterSource::DefaultLocation | MatterSource::Sample => Ok(()),
    }
}

/// Admits a `PreviewChats` of the export `path` from the window `label` when this run's
/// `pick_skill` (export) returned it to that window. The message names no path (it may hold
/// the lawyer's name).
pub(super) fn picked_export(bridge: &Bridge, label: &str, path: &str) -> Result<(), HostError> {
    let key = (label.to_owned(), path.to_owned());
    if lock(&bridge.exports_picked).contains(&key) {
        Ok(())
    } else {
        Err(invalid(
            "the export's path was not picked in this window in this run",
        ))
    }
}

/// Admits an `AddSkill` whose `path` this run's `pick_skill` returned. The message names no
/// path (it may hold the lawyer's name).
pub(super) fn picked_skill(bridge: &Bridge, path: &str) -> Result<(), HostError> {
    if lock(&bridge.skills_picked).contains(path) {
        Ok(())
    } else {
        Err(invalid("the skill's path was not picked in this run"))
    }
}

/// Whether this run's `pick_folder` issued `folder`: `command.invalid` when it did not.
fn picked(bridge: &Bridge, folder: FolderRefId) -> Result<(), HostError> {
    if lock(&bridge.issued).contains_key(&folder) {
        Ok(())
    } else {
        Err(invalid(format!(
            "folder ref {folder} was not picked in this run"
        )))
    }
}
