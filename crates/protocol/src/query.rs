//! Queries: reads a client makes without changing anything. They need no receipt, and every
//! field is checked by its type when the query decodes ([`PageLimit`], [`ReadLen`], [`Count`]),
//! so a query has no `validate` step; a refused query fails as `command.invalid`.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use crate::open_enum::open_unit_enum;
use crate::{
    AddonList, AgentId, AgentKind, AgentModels, AgentPrefs, AllowedSite, BlobHash, BringInPicked,
    BringInPreview, ChatPreview, ChatsFrom, CheckpointId, ClientName, CompactString, ConfigOption,
    Count, Date, Error, FileChange, FileRefId, FolderPlace, LastExit, LastStop, MatterId,
    MatterKind, MatterPath, MatterSource, MatterStatus, NamedChoice, OtherAppsFound, PackId,
    PackList, PackStatus, Protection, ProtectionView, QueueHoldReason, RestoreRequest,
    RevisionList, SearchAnswer, SearchRequest, Seq, SettingsView, SkillFrom, SkillPreview,
    SkillSearch, SkippedFile, StreamId, SuggestedSkill, ThreadId, ThreadStatus, Timestamp, TurnId,
    UpdateView, ViewEntry, WordBlackline, WrittenSkill,
};

/// Most entries one `PageEntries` returns: the size of a `Reset`'s view window (about 200 recent
/// entries), so a page is never larger than the `Reset` it continues from.
pub const MAX_PAGE_ENTRIES: u32 = 200;

/// Most bytes one `ReadBlob` returns (1 MiB): one reply stays bounded, and every blob is text
/// today.
pub const MAX_BLOB_READ_BYTES: u32 = 1024 * 1024;

/// Most entries one `ListPapers` returns, papers, skipped files and unread folders together:
/// one reply stays bounded however large the folder.
pub const MAX_PAPERS: u32 = 2_000;

/// Defines a newtype over `u32` in `1..=$max`, which its constructor and its decoder both
/// check, so an out-of-range value never reaches the host.
macro_rules! bounded_u32 {
    ($(#[doc = $doc:expr])* pub struct $name:ident(1..=$max:ident);) => {
        $(#[doc = $doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
        #[cfg_attr(feature = "specta", derive(specta::Type), specta(type = u32))]
        pub struct $name(u32);

        impl $name {
            #[doc = concat!("Wraps `value`, which must be in 1..=[`", stringify!($max), "`].")]
            pub fn new(value: u32) -> Result<Self, Error> {
                if (1..=$max).contains(&value) {
                    Ok(Self(value))
                } else {
                    Err(Error::OutOfRange {
                        kind: stringify!($name),
                        value: i128::from(value),
                        min: 1,
                        max: i128::from($max),
                    })
                }
            }

            /// The number inside.
            pub const fn get(self) -> u32 {
                self.0
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                fmt::Display::fmt(&self.0, f)
            }
        }

        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
                serializer.serialize_u32(self.0)
            }
        }

        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
                Self::new(u32::deserialize(deserializer)?).map_err(de::Error::custom)
            }
        }
    };
}

bounded_u32! {
    /// How many entries one `PageEntries` asks for: 1 to [`MAX_PAGE_ENTRIES`].
    pub struct PageLimit(1..=MAX_PAGE_ENTRIES);
}
bounded_u32! {
    /// How many bytes one `ReadBlob` asks for: 1 to [`MAX_BLOB_READ_BYTES`].
    pub struct ReadLen(1..=MAX_BLOB_READ_BYTES);
}

/// A read. JSON: `"list_matters"` or `{"list_threads": {...}}`; unknown fields are refused.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum HostQuery {
    /// Every matter on Clauseo's list (a forgotten matter is not), oldest first.
    ListMatters,
    /// The threads of one matter.
    ListThreads {
        /// The matter.
        matter: MatterId,
    },
    /// Older entries of a stream's view, for scrolling back: up to `limit` entries with an
    /// `order` below `before_order`, newest last.
    PageEntries {
        /// The stream.
        stream: StreamId,
        /// Entries before this order; `None` pages from the newest entry.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        before_order: Option<Seq>,
        /// How many.
        limit: PageLimit,
    },
    /// The files that differ between two versions of a matter, or between a version and the
    /// matter's folder as it is now when `to` is `None` (nothing is stored).
    CompareVersions {
        /// The matter.
        matter: MatterId,
        /// The older version.
        from: CheckpointId,
        /// The newer version; `None` (missing or `null` in JSON) is the folder now.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        to: Option<CheckpointId>,
    },
    /// What restoring a version would do now, file by file. Writes nothing.
    PreviewRestore {
        /// The matter.
        matter: MatterId,
        /// The version to restore.
        checkpoint: CheckpointId,
        /// The whole matter or chosen files, as `RestoreVersion` takes it.
        scope: RestoreRequest,
        /// The `restore` checkpoint it would take back, as `RestoreVersion` takes it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        undoes: Option<CheckpointId>,
    },
    /// What undoing a turn's step would meet now: the step's files whose content in the folder
    /// differs from the step's after-turn checkpoint (edited since). Writes nothing and logs
    /// nothing. Refused as `command.invalid` when the turn has no step to undo (not started or
    /// ended in this thread, no after-turn checkpoint, or undone already).
    PreviewUndo {
        /// The thread.
        thread: ThreadId,
        /// The step's turn.
        turn: TurnId,
    },
    /// Part of a blob's text.
    ReadBlob {
        /// The blob.
        hash: BlobHash,
        /// The first byte to read, at most [`MAX_SAFE`](crate::MAX_SAFE).
        offset: Count,
        /// How many bytes.
        len: ReadLen,
    },
    /// The display settings in force, and the keys the firm's policy locks.
    GetSettings,
    /// The files of a matter's folder as it is now, for its file list (`QueryResult::Papers`).
    ListPapers {
        /// The matter.
        matter: MatterId,
    },
    /// The agents in the settings, for a new thread's choice of agent.
    ListAgents,
    /// Where `MatterSource::DefaultLocation` makes new matters, for display: the form's folder
    /// line before a pick. JSON: `"get_default_location"`. A host with no default location (no
    /// `matters.default_location` and no Documents folder, issue #365) refuses it with
    /// `command.invalid`, as it refuses a `DefaultLocation` create; the form then asks for a
    /// folder.
    GetDefaultLocation,
    /// Search inside matters and conversations (decision 0043). Answered
    /// `QueryResult::Search`.
    Search(SearchRequest),
    /// The Windows folder check of the place a `CreateMatter` with `source` would use, before
    /// the matter exists: the New matter dialog's warning. Send the same `source` the create
    /// will. `existing_folder` checks that folder; `new_folder` its picked parent;
    /// `default_location` the default location (its nearest folder that exists, before the
    /// first matter makes it). Answered `QueryResult::FolderSupport` with the values a matter's
    /// row shows (`MatterSummary::folder_support`). What `CreateMatter` refuses before its
    /// matter is made is refused here with the same code (`matter.folder_is_home` and the
    /// rest, for an existing folder), and an unknown ref is `command.invalid`. A check that
    /// doesn't answer in time answers `check_failed`. JSON:
    /// `{"folder_support": {"source": {"existing_folder": {"folder": "..."}}}}`.
    FolderSupport {
        /// Where the matter would be made, as `CreateMatter` names it.
        source: MatterSource,
    },
    /// Where the updater stands (decision record 0037), read after subscribing to the app
    /// stream as `GetSettings` is. Answered `QueryResult::Update`. JSON: `"get_update"`.
    GetUpdate,
    /// How the run before this one ended, and the file actions it left unfinished, for the
    /// notice after Clauseo closed unexpectedly. Answered `QueryResult::LastExit`, the same all
    /// through a run. JSON: `"last_exit"`.
    LastExit,
    /// Every skill pack folder in `<data>/skill-packs/`, and every pack `skills.enabled`
    /// names, each with its state (decision record 0040), sorted by id; read off the host
    /// thread. Answered `QueryResult::SkillPacks`. JSON: `"list_skill_packs"`.
    ListSkillPacks,
    /// Every skill and tool, built in and added, in one list (`addons.rs`); read off the host
    /// thread. Answered `QueryResult::Addons`. `matter` is accepted and changes nothing yet:
    /// every row's scope is `all` and `on` the all-matters default until per-matter switches
    /// land (D2). JSON: `{"list_addons": {"matter": "..."}}`, `matter` optional.
    ListAddons {
        /// The matter whose switches `on` follows (D2); `None` for the all-matters default.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        matter: Option<MatterId>,
    },
    /// Search the skills.sh catalogue (`skill_add.rs`), off the host thread, on the lawyer's own
    /// action. Answered `QueryResult::SkillSearch`; `skill.download_failed` when it cannot be
    /// reached. JSON: `{"search_skills": {"q": "contract review"}}`.
    SearchSkills {
        /// The words; every one must match (none matching, the last is dropped once).
        q: String,
    },
    /// Read a skill source and stage it (`skill_add.rs`): downloads or reads only now, off the
    /// host thread. Answered `QueryResult::SkillPreview`; refused with `skill.download_failed`,
    /// `skill.not_found`, `skill.too_big`, `skill.invalid` or `command.invalid`.
    /// JSON: `{"preview_skill": {"from": {"skills_sh": "anthropics/skills"}}}`.
    PreviewSkill {
        /// Where to read.
        from: SkillFrom,
    },
    /// What this computer holds of other apps' chats and skills, counted off the host thread
    /// without reading a chat (`bring_over.rs`). Answered `QueryResult::OtherApps`.
    /// JSON: `"other_apps"`.
    OtherApps,
    /// List the chats of a data export or an app's files (`bring_over.rs`), read off the host
    /// thread, one chat at a time. Answered `QueryResult::ChatPreview`; `command.invalid` for an
    /// export path `pick_skill` did not return.
    /// JSON: `{"preview_chats": {"from": {"app": "codex"}}}`.
    PreviewChats {
        /// Where to read.
        from: ChatsFrom,
    },
    /// The skills Clauseo suggests, in its order, from its built-in list; reads no file.
    /// Answered `QueryResult::SuggestedSkills`. JSON: `"suggested_skills"`.
    SuggestedSkills,
    /// A skill the lawyer wrote in Clauseo (`SaveSkill`), as its form shows it, for Edit; read
    /// off the host thread. Answered `QueryResult::WrittenSkill`; refused with
    /// `addon.unknown` for a pack that is not one the lawyer wrote here.
    /// JSON: `{"written_skill": {"id": "reply-to-a-notice"}}`.
    WrittenSkill {
        /// The pack.
        id: PackId,
    },
    /// This computer's sandbox and the firm's protection settings (decision record 0051).
    /// Answered `QueryResult::Protection`, from the host's cache, at once.
    /// JSON: `"protection"`.
    Protection,
    /// The sites the lawyer allowed despite the unsafe-site block list (decision record 0053,
    /// PR 2), `Always` first, each sorted by host, then by matter. Listed whatever the policy
    /// says: while `network.allow_unsafe_site_override` is off none is honoured, and
    /// `SettingsView::locked` says so. Answered `QueryResult::AllowedSites`.
    /// JSON: `"allowed_sites"`.
    AllowedSites,
    /// The Word blackline of one `.docx` between a version and another version, or the
    /// matter's folder as it is now when `to` is `None`, as `CompareVersions` takes them. The
    /// host runs stetdoc on copies outside the matter and writes nothing in it. Answered
    /// `QueryResult::WordBlackline`; refused with `blackline.not_word` for a path that does
    /// not end in `.docx`, `blackline.no_word_tool` when this Clauseo has no stetdoc, and
    /// `blackline.failed` when stetdoc fails, takes too long or prints what the host can't
    /// read. JSON: `{"word_blackline": {"matter": "...", "path": "...", "from": "..."}}`.
    WordBlackline {
        /// The matter.
        matter: MatterId,
        /// The document, relative to the matter folder.
        path: MatterPath,
        /// The older version.
        from: CheckpointId,
        /// The newer version; `None` (missing or `null` in JSON) is the folder now.
        #[serde(skip_serializing_if = "Option::is_none", default)]
        to: Option<CheckpointId>,
    },
    /// The tracked changes of one Word file of a matter, read with stetdoc from a private copy
    /// (`revisions.rs`). Answered `QueryResult::Revisions`. Writes nothing. A file that is not
    /// a `.docx` or does not read as one is `word.not_docx`; one over stetdoc's limits,
    /// `word.too_large`; no stetdoc, `word.stetdoc_missing`.
    ListRevisions {
        /// The matter.
        matter: MatterId,
        /// The Word file.
        path: MatterPath,
    },
    /// What bringing files or folders from elsewhere on the computer into a matter would do
    /// (`bring_in.rs`): reads each path's kind and, for a folder, its files' count and bytes,
    /// off the host thread; names no file inside a folder and writes nothing. Answered
    /// `QueryResult::BringInPreview`; `command.invalid` for 0 or more than 20 paths, and
    /// `command.unknown_matter`. JSON: `{"preview_bring_in": {"matter": "...", "from": [".."]}}`.
    PreviewBringIn {
        /// The matter they would go into.
        matter: MatterId,
        /// Full paths on this computer, as the lawyer dropped or wrote them; `~/` is the home
        /// folder.
        from: Vec<String>,
    },
    /// Opens the native file picker (the desktop's, `HostConfig::with_bring_in_picker`) over
    /// the window, for files to bring into the matter, and previews those picked as
    /// `PreviewBringIn` does. Answered `QueryResult::BringInPicked`: cancelled, too many, or the
    /// preview, whose token `BringIn` copies with no second confirm. One picker at a time; no
    /// picker wired, or one open already, is `matter.bring_in_declined`.
    /// JSON: `{"pick_bring_in": {"matter": "..."}}`.
    PickBringIn {
        /// The matter they would go into.
        matter: MatterId,
    },
}

/// A query's answer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum QueryResult {
    /// For `ListMatters`.
    Matters(Vec<MatterSummary>),
    /// For `ListThreads`.
    Threads(Vec<ThreadSummary>),
    /// For `PageEntries`, newest last; fewer than `limit` means none older is left.
    Entries(Vec<ViewEntry>),
    /// For `CompareVersions`.
    FileChanges(Vec<FileChange>),
    /// For `PreviewRestore`.
    RestorePreview(RestorePreview),
    /// For `PreviewUndo`.
    UndoPreview(UndoPreview),
    /// For `ReadBlob`.
    Blob(BlobRange),
    /// For `GetSettings`.
    Settings(SettingsView),
    /// For `GetUpdate`.
    Update(UpdateView),
    /// For `LastExit`.
    LastExit(LastExit),
    /// For `ListPapers`: the matter's folder as it is now, by the rules a checkpoint versions
    /// it by (the same excluded names, size cap and cloud-only files).
    Papers {
        /// The files a checkpoint versions, sorted by path bytes.
        papers: Vec<PaperSummary>,
        /// The files a checkpoint does not version (over the size cap, cloud-only), with why,
        /// sorted by path bytes.
        skipped: Vec<SkippedFile>,
        /// The subfolders that could not be read (permission denied, or not downloaded from
        /// the cloud), sorted by path bytes. What they hold is not listed; a checkpoint keeps
        /// it as it was.
        unread: Vec<MatterPath>,
        /// Whether the folder holds more than [`MAX_PAPERS`] entries: `papers`, `skipped` and
        /// `unread` together are then its first [`MAX_PAPERS`] by path (a folder counted
        /// where `<folder>/` sorts).
        truncated: bool,
        /// Where the matter's folder lives, as `FolderScanned`'s `place` says it: for the
        /// words of a cloud-only file in `skipped`. Asked of the OS on each listing; reads no
        /// file.
        place: FolderPlace,
    },
    /// For `ListAgents`: one per settings agent whose id is a valid [`AgentId`], sorted by id.
    Agents(Vec<AgentSummary>),
    /// For `GetDefaultLocation`. JSON: `{"default_location": {"display": "..."}}`.
    DefaultLocation(DefaultLocation),
    /// For `Search`: a page of hits, or `Cancelled` when a newer search from the same window
    /// came first.
    Search(SearchAnswer),
    /// For `FolderSupport`. JSON: `{"folder_support": {"support": "network"}}`, or
    /// `{"folder_support": {}}` for a fine folder.
    FolderSupport(PickedFolderSupport),
    /// For `ListSkillPacks`.
    SkillPacks(Vec<PackStatus>),
    /// For `ListAddons`.
    Addons(AddonList),
    /// For `SearchSkills`.
    SkillSearch(SkillSearch),
    /// For `PreviewSkill`.
    SkillPreview(SkillPreview),
    /// For `SuggestedSkills`.
    SuggestedSkills(Vec<SuggestedSkill>),
    /// For `WrittenSkill`.
    WrittenSkill(WrittenSkill),
    /// For `Protection`.
    Protection(ProtectionView),
    /// For `AllowedSites`.
    AllowedSites(Vec<AllowedSite>),
    /// For `WordBlackline`.
    WordBlackline(WordBlackline),
    /// For `ListRevisions`.
    Revisions(RevisionList),
    /// For `PreviewBringIn`.
    BringInPreview(BringInPreview),
    /// For `OtherApps`.
    OtherApps(OtherAppsFound),
    /// For `PreviewChats`.
    ChatPreview(ChatPreview),
    /// For `PickBringIn`.
    BringInPicked(BringInPicked),
}

/// A picked folder's check, for `FolderSupport`. A struct, so later fields are additive; it
/// accepts fields it does not know.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PickedFolderSupport {
    /// What keeps Codex's sandbox from working fully in the folder, as a matter's row shows it
    /// (`MatterSummary::folder_support`), `check_failed` included. Missing for a fine folder,
    /// and always off Windows.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub support: Option<FolderSupportKind>,
}

/// One file of a matter's folder, as `ListPapers` lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct PaperSummary {
    /// The file's id for commands, the same for the same path for the host's whole run.
    pub file: FileRefId,
    /// The file, relative to the matter folder.
    pub path: MatterPath,
    /// Its size in bytes.
    pub size: Count,
    /// When it was last modified.
    pub modified: Timestamp,
    /// A `.docx` that holds tracked changes or comments, as the host found them in its XML:
    /// what its tile's Tracked changes press waits for. False is left out of the JSON.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub tracked: bool,
}

/// One agent in the settings, for `ListAgents`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct AgentSummary {
    /// Its id, as a thread names it.
    pub id: AgentId,
    /// What it is ([`AgentKind::of`]); `None` for an id that names no known agent, such as
    /// `fake-agent`. Left out of the JSON when `None`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub kind: Option<AgentKind>,
    /// Its config options as its latest session (or the host's probe of the agent) reported
    /// them, kept across restarts, so a new conversation can offer the model and effort before
    /// any session; empty, and left out of the JSON, until either has run.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub config_options: Vec<ConfigOption>,
    /// Its models and their efforts by name, with the ones a new session starts on: from the
    /// host's probe of the agent (at start and after a sign-in) or its latest session, kept
    /// across restarts. `None`, and left out of the JSON, until either has run.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub models: Option<AgentModels>,
    /// True when the host's last probe of the agent's models failed or timed out and neither a
    /// kept list nor a session has filled `models`: the list could not be read (the host tries
    /// again, a few times), as against a probe still running. Cleared once a probe or a session
    /// fills `models`. Left out of the JSON when false.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub models_unread: bool,
}

/// Where new matters go, for `GetDefaultLocation`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct DefaultLocation {
    /// The folder for display only, as `MatterSummary::folder_display` writes a matter's: below
    /// the home folder the part after it (`Documents/Clauseo`, no `~`), elsewhere the whole
    /// path. It is `matters.default_location`, or `Documents/Clauseo` when that is not set; a
    /// `DefaultLocation` create makes `<this>/<name>`.
    pub display: String,
}

/// What a restore would do now, for `PreviewRestore`. Each list is sorted by path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct RestorePreview {
    /// The files the restore would write, as the change from the folder now to the version
    /// (`modified`, or `added` for a file brought back). Empty when the folder already
    /// stands as the version.
    pub changes: Vec<FileChange>,
    /// Files the undone restore added that still hold what it wrote: the restore deletes them.
    /// Empty unless it undoes a restore; missing from an older host's answer.
    #[serde(default)]
    pub removes: Vec<MatterPath>,
    /// Files in the folder now that the version does not have: the restore leaves them.
    pub added_since: Vec<MatterPath>,
    /// Files that differ from the version but the restore cannot write (cloud-only, over the
    /// size cap, behind a symlink, and the like): left as they are.
    pub kept: Vec<MatterPath>,
    /// Files of `changes` open in another program now: `RestoreVersion` would fail with
    /// `matter.file_locked`, naming them, and write nothing.
    pub locked: Vec<MatterPath>,
}

/// What undoing a step would meet now, for `PreviewUndo`. A struct, so later fields (such as
/// the files open in another program) are additive; it accepts fields it does not know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct UndoPreview {
    /// The step's files whose content now differs from the step's after-turn checkpoint
    /// (changed, deleted, or added at a path the step deleted), sorted by path. Compared by
    /// content: a file the cache vouches for by its stat is not read, any other is hashed. A
    /// file not read (cloud-only, over the size cap) is not listed. Empty when nothing changed
    /// since: Undo then needs no "changed after Clauseo's edit" ask.
    pub edited_since: Vec<MatterPath>,
}

/// One matter in a list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct MatterSummary {
    /// The matter.
    pub matter: MatterId,
    /// Its name.
    pub name: String,
    /// How it was made.
    pub kind: MatterKind,
    /// The time of the newest event in the matter's stream or any of its threads' streams;
    /// missing only when none has one (never, for a matter made by this version).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub last_activity: Option<Timestamp>,
    /// The client it is for, once set.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub client: Option<ClientName>,
    /// Its next date, once set.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub next_date: Option<Date>,
    /// The skill packs it may load, once set (decision record 0040); missing means the global
    /// `skills.enabled` list, and `[]` means no pack for this matter.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub skill_packs: Option<PackList>,
    /// The model and effort a new conversation in it starts with, per agent kind, once set
    /// (`UpdateMatter::agent_prefs`, or a successful `SetConfigOption` in one of its threads).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub agent_prefs: Option<AgentPrefs>,
    /// Whether it is pinned to the top of the rail; missing reads as `false`.
    #[serde(default)]
    pub pinned: bool,
    /// When the lawyer last opened it (`OpenMatter`), once they have.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub last_opened: Option<Timestamp>,
    /// What it is doing over all its threads, computed when asked. This host always writes
    /// it; missing (an older host's answer) reads as `idle`.
    #[serde(default = "MatterStatus::idle")]
    pub status: MatterStatus,
    /// Its folder for display only, never a path to act on: below the home folder, the part
    /// after it (`Documents/Clauseo/State v. Kunal Desai`, no `~`, the system's separators);
    /// elsewhere the whole path. This host always writes it; missing (an older host's
    /// answer) reads as empty, which the UI shows as no folder line.
    #[serde(default)]
    pub folder_display: String,
    /// Whether its folder is where the host last recorded it: in `ListMatters`, as of this list;
    /// in `MattersChanged`, as the last `ListMatters` read it (an in-memory cache of that read,
    /// not state in the log; `found` before any read and after a relocate). Missing reads as
    /// `found`.
    #[serde(default)]
    pub folder_state: FolderState,
    /// What keeps Codex's sandbox from working fully in its folder, on Windows, as the host last
    /// checked it: when the matter was made and at each agent launch (an in-memory reading, not
    /// state in the log); `check_failed` when that check couldn't answer. Missing when the
    /// folder is fine, before any check since the host started, and off Windows.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub folder_support: Option<FolderSupportKind>,
    /// Whether its agents run in the sandbox, and why not (decision record 0051): an in-memory
    /// reading, not state in the log. Missing when not known yet: before the host has decided,
    /// and from a host that does not tell.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub protection: Option<Protection>,
}

open_unit_enum! {
    /// Whether a matter's folder is where the host recorded it. One `stat` per matter when the
    /// host lists matters: it says nothing about the folder's `.clauseo/matter.json`.
    pub enum FolderState {
        /// A folder is there.
        Found,
        /// No folder is there (moved, deleted, or its drive is not mounted): the matter offers
        /// "Locate folder" (`RelocateMatter`).
        Missing,
    }
    test mod folder_state;
}

open_unit_enum! {
    /// Why Codex's sandbox can't work fully in a matter's folder on Windows: the sandbox adds
    /// permission entries to the folder before Codex may write there. A folder with none of
    /// these has no value.
    pub enum FolderSupportKind {
        /// The lawyer can't change the folder's permissions: Codex starts, but asks before every
        /// file edit, and its shell's writes there fail.
        CantChangePermissions,
        /// The folder is on a network drive: Codex can neither read nor write it, so it is not
        /// started there (`matter.folder_network`).
        Network,
        /// The folder's drive keeps no permissions (FAT, exFAT): Codex is not started there
        /// (`matter.folder_no_permissions`).
        NoPermissions,
        /// The check couldn't answer (an io error, or no folder there): Claude runs in forced
        /// ask, and Codex isn't refused (its own sandbox applies).
        CheckFailed,
    }
    test mod folder_support_kind;
}

/// What an older host, which sent no state, means: the folder is taken as found.
impl Default for FolderState {
    fn default() -> Self {
        Self::Found
    }
}

/// One thread in a list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[expect(
    clippy::struct_excessive_bools,
    reason = "independent flags of a list row, each its own wire field"
)]
pub struct ThreadSummary {
    /// The thread.
    pub thread: ThreadId,
    /// Its matter.
    pub matter: MatterId,
    /// Its title, once it has one.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    #[cfg_attr(feature = "specta", specta(type = Option<String>))]
    pub title: Option<CompactString>,
    /// Its agent.
    pub agent: AgentId,
    /// Where it stands.
    pub status: ThreadStatus,
    /// Whether its queue is held, as [`HeaderEntry::queue_held`](crate::HeaderEntry::queue_held);
    /// missing reads as `false`.
    #[serde(default)]
    pub queue_held: bool,
    /// Why its queue waits, as
    /// [`HeaderEntry::queue_held_reason`](crate::HeaderEntry::queue_held_reason); set only while
    /// `queue_held` is true. Missing reads as `None`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub queue_held_reason: Option<QueueHoldReason>,
    /// Whether the lawyer has seen how its last turn ended: true when no turn ended after its
    /// last `MarkSeen` (or none ended at all). Missing (an older host's answer) reads as `true`.
    #[serde(default = "seen_default")]
    pub seen: bool,
    /// When its snooze ends, as [`HeaderEntry::snoozed_until`](crate::HeaderEntry::snoozed_until):
    /// the host clears it when the time comes. Missing reads as `None`.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub snoozed_until: Option<Timestamp>,
    /// Whether it is marked done, as [`HeaderEntry::done`](crate::HeaderEntry::done); missing
    /// reads as `false`.
    #[serde(default)]
    pub done: bool,
    /// How and when its last turn ended, once one has. Known for every thread the host has
    /// loaded since it started (at start-up, every thread not archived in a listed matter).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub last_stop: Option<LastStop>,
    /// The time of the newest event in its stream.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub last_activity: Option<Timestamp>,
    /// The model its latest turn ran with (or runs with, while it runs), from that turn's
    /// `TurnStarted`; missing reads as `None`: no turn yet, or one logged before the field.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub model: Option<NamedChoice>,
    /// The effort its latest turn ran with, as `model`; `None` too for a model with no effort.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub effort: Option<NamedChoice>,
    /// Whether the running (else the latest) turn is in code mode: set by the reducer at the
    /// turn's first script call (`ToolCallStarted` whose ACP id passes
    /// [`is_code_mode_call`](crate::is_code_mode_call)), cleared by the next `TurnStarted`. Each
    /// ended turn keeps its own mark on its step (`StepEntry::code_mode`). Missing reads as
    /// `false`, and `false` is left out.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub code_mode: bool,
}

/// What a missing `ThreadSummary::seen` reads as: nothing to show.
const fn seen_default() -> bool {
    true
}

/// Part of a blob as UTF-8 text cut to whole characters.
///
/// `offset` is the byte where `text` starts: the requested one, moved forward to the next
/// character start if it fell inside a character. `end` is the byte just after the last returned
/// character, so the next read starts at `end`, and `end == size_bytes` means the blob is done. A
/// `len` too short for the character at `offset` still returns that one character, so `end`
/// always passes `offset` before the end. Both are at most [`MAX_SAFE`](crate::MAX_SAFE).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BlobRange {
    /// The byte where `text` starts.
    pub offset: Count,
    /// The byte just after `text`.
    pub end: Count,
    /// The text.
    pub text: String,
}
