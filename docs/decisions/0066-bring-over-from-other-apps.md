# 0066: Bring over from other apps

## Context

Lawyers come to Clauseo from ChatGPT, Claude, Claude Cowork, Codex and Claude Code. Their old
chats, their skills and their tools stay behind in those apps. Rohan decided (2026-12-05): the
three flows live on one Settings page, "Bring over from other apps", with a card on Home that
opens it; first start does not change. Old chats become documents in a matter, not
conversations: each is a Markdown document in an "Imported chats" matter whose folder the
lawyer picks, one folder per app, so they can be searched, mentioned with @ and read by the
agent. The event log gains no new kind of conversation.

Where each app keeps what we bring over, checked against the vendors' pages on 2026-12-05
(the pages read are listed at the end):

- **ChatGPT** (chatgpt.com and its apps share one account): Settings › Data controls › Export
  data › Export, then Confirm export; an email (or SMS) when ready, which "can take up to 7
  days"; its Download data export link expires 24 hours after it arrives. Free, Go, Plus, Pro and
  eligible Edu accounts only; not Business, Enterprise or Healthcare workspaces. The zip holds an
  export viewer and the conversations as JSON. Since February 2026 the conversations may be split
  into several files (`conversations-000.json` or `conversations-0.json`; secondary sources,
  which disagree on the padding). Apps and connectors are configured in the account only.
- **Claude** (claude.ai and the Claude desktop app): Settings › Privacy › Export data, on the
  web or the desktop app, not the phone apps; a download link by email that expires after 24
  hours and may work only once; a large export may come as several zips. Team and Enterprise
  members need an owner to allow it. The JSON shape is not documented; parsers in the wild read
  `conversations.json` as an array with `uuid`, `name`, `created_at`, `updated_at` and
  `chat_messages` (some exports: `messages`), each message with `sender`, `content` blocks
  (`text`, `thinking`, `tool_use`, `tool_result`), an often empty `text`, `attachments` and
  `files`.
- **Claude Cowork**: on the new Claude experience its tasks run in the cloud. Local sessions
  are documented only for the third-party build of Claude Desktop (`Claude-3p`:
  `local-agent-mode-sessions/`, a `local_<uuid>.json` and an `audit.jsonl` per session); for the
  standard app a GitHub issue names `~/Library/Application Support/Claude/local-agent-mode-sessions/`.
  No page says whether Cowork tasks come with Claude's export. Cowork's skills are the Claude
  account's (Customize › Skills, where each has a Download); its connectors stay linked in the
  account; its local tools come from the desktop app.
- **Codex** (command line, app, editor extension): state under `$CODEX_HOME` (else `~/.codex`).
  Its source (`codex-rs/rollout`) keeps sessions in `sessions/` (by date) and
  `archived_sessions/`, as `rollout-<time>-<thread id>.jsonl`, each line
  `{timestamp, type, payload}` with types `session_meta`, `response_item`, `event_msg`,
  `turn_context` and others; thread names in `session_index.jsonl` (`{id, thread_name,
  updated_at}`, appended). Skills: `~/.agents/skills` (official), `~/.codex/skills` (seen in
  practice, its `.system` holding Codex's own).
- **Claude Code**: `$CLAUDE_CONFIG_DIR` (else `~/.claude`); transcripts at
  `projects/<project>/<session>.jsonl`, helper agents' below `<session>/subagents/`; deleted after
  `cleanupPeriodDays` (30 by default). Line shape (secondary): `type` user, assistant, system,
  summary, `custom-title`, `ai-title` and more, with `message.content` a string or blocks,
  `isSidechain`, `isMeta`. Skills: `~/.claude/skills/<skill>/SKILL.md`, synced ones in
  `skills/synced/`, plugins' in `plugins/cache/<marketplace>/<plugin>/<version>/`.

## Decision

### The page

Settings gains a section, **Bring over from other apps** (`#bring-over`; the desktop's
`SettingsSection::BringOver`, `bring_over` on the wire), shown where the transport has the export
picker. Home shows one card that opens it. Three groups:

- **Old chats**: where they go, then one row per app. ChatGPT and Claude: what comes from them,
  How to get it (the steps above, numbered, with a button that opens the app's own settings page
  by name: `open_known_page` `chatgpt_data_controls` or `claude_privacy`), and Choose the zip.
  Claude Code and Codex: how many chats are on this computer, and Look at them.
- **Skills**: Claude Code's and Codex's skills on this computer, Look at them; Claude's (Cowork's
  included) by the steps to download one and Choose the skill's zip.
- **Tools**: Settings › Tools' own import, per app with tools not here yet; then where ChatGPT's
  and Claude's tools live and how to add the same tool here by its web address.

### Old chats

- **Wire.** `HostQuery::OtherApps` answers `OtherAppsFound`: Codex's and Claude Code's session
  files and skills, counted without reading a chat, the matter chats went into before (`into`),
  and the default location. `HostQuery::PreviewChats { from }`, `from` an export path or an app
  (`claude_code`, `codex`), answers `ChatPreview::Found { token, chats, more, left_out }` (the
  chats not brought over into the matter first, then newest first, at most 20,000 rows kept
  while reading, each `{key, app, title, started, messages, imported}`, so a second preview
  after an import reaches the chats the first left out) or
  `ChatPreview::Refused { why }` (`nothing_found`, `damaged`, `unsafe`, `too_big`,
  `unknown_shape`). `HostCommand::ImportChats { token, pick: "all" | {keys}, matter }` answers
  `CommandOutcome::ChatsImported { written, already }`. New error code `chats.preview_expired`
  (a token unknown or over 30 minutes old). All closed types (0002).
- **The matter.** The first known matter whose folder holds the documents' ledger is the one
  chats went into before. With none, the page makes one with `CreateMatter` (name "Imported
  chats", in the default location, or in a folder the lawyer picks), then imports into it.
- **The document.** `<app folder>/<YYYY-MM-DD> <title>.md` (`Undated <title>.md` without a date;
  a name every OS holds, at most 90 characters before `.md` and 249 UTF-8 bytes in all, cut at a
  character's boundary, so ` (999)` still fits a 255-byte name; ` (2)` on when taken), in the folder
  `ChatGPT`, `Claude`, `Claude Code` or `Codex`. Front matter `title` (a JSON string), `from`,
  `started`, `imported` and `chat: <app>:<id>`, then `# <title>`, one line saying where it came
  from, and each message under `## You · <date> UTC` or `## <assistant> · <date> UTC`, its words
  as the app kept them, then `Attached: <names>`. Each message stays as the app kept it, with its
  own time; only pieces the app marks as one message (Claude Code's lines of one `message.id`)
  are joined. Times are UTC: no time zone database.
- **What is kept.** The lawyer's and the assistant's visible words, each message's time and the
  attachments' names. Dropped: tool calls and results, reasoning, system and hidden messages, a
  ChatGPT branch not shown (the thread runs up from `current_node`), Codex's and Claude Code's
  own prompts (environment context, command output, caveats), Claude Code's helper agents
  (`isSidechain`), its own (`isMeta`) lines and its compaction summaries (`isCompactSummary`).
  A Claude Code session is a tree (`uuid`, `parentUuid`): a rewound branch stays in the file, so
  the chat is the branch ending at the last conversation line, followed up `parentUuid` (or
  `logicalParentUuid` across a compaction), each line once; a ChatGPT branch likewise visits each
  node once, so a cycle ends it. Codex keeps the `event_msg` messages the lawyer saw, falling
  back to `response_item` messages for an older file, and notes a prompt's `local_images` by
  file name and `images` as "an image", never reading them. A chat with nothing left is counted
  in `left_out`.
- **Once each.** A chat's key is `<app>:<the app's id>`. `.clauseo/added-documents.json` in the
  matter folder records each key with the path it took; a key counts as brought over while its
  file is still there, so a deleted document can come back and a second import skips the rest.
  Before a batch is placed its keys are recorded as pending, each with its document's exact
  identity (its folder, the name it asks for, its length and the SHA-1 of its bytes); a write cut
  short between placing and recording is settled on the next one by finding each pending
  document at that name or a numbered one with exactly those bytes, so a retry writes no
  numbered copy and a document that only quotes another chat is never taken for it. A candidate
  that does not read fails the settle. A ledger that does not read, names a path that is not
  `<folder>/<name>`, or would pass its 32 MiB read limit, fails the write.

### Safety and privacy

- **Only what the lawyer picked.** An export path reaches the host only if this run's
  `pick_skill` (`what: export`, a `.zip` or `.json` file dialog) returned it to the same window:
  the bridge keeps those paths, with the window, apart from skills' (`exports_picked`).
  `OtherApps`, `PreviewChats` and `PreviewSkill` of an app are the settings window's alone, as
  are `pick_skill`'s `export` and `matter_folder`: Home's card only opens Settings. An app's
  files are read only under the folders the desktop configured
  (`HostConfig::with_other_apps`: home, `$CODEX_HOME` or `~/.codex`, `$CLAUDE_CONFIG_DIR` or
  `~/.claude`, an override taken only when absolute); a host without them reads none, so no
  test reaches a real home. Below an app's folder no link is followed: `projects`, `sessions`,
  `archived_sessions`, every folder and file in them, `session_index.jsonl` (read to 64 MiB)
  and the skill roots are opened or checked without following one, and only regular files are
  read, capped on the opened handle.
- **No new permission.** The export and folder pickers are `pick_skill` with a `what`
  argument, the settings window's existing grant (0028). The settings window may send
  `ImportChats` and a `CreateMatter` in a new folder (default location or a ref this run's picker
  issued); the main window may not import chats.
- **The zip, read in place.** `clauseo-chat-import` opens the zip's directory, refuses the whole
  zip when any name would land outside a folder (`..`, a root, a drive, a `\`) or is listed
  twice, when an entry it reads is encrypted or a link, or when its end record (zip64's too) says
  more than 200,000 entries or a central directory over 64 MiB, checked before anything is
  indexed; it reads only `conversations*.json` at the top or one folder down (never `__MACOSX` or
  a hidden folder), and never unpacks anything to disk. One budget of 8 GiB covers every
  conversations file of an export as the bytes come out. A cut or damaged zip is `damaged`.
- **Bounded memory.** A conversations file is split into its array's elements by a byte scanner
  (strings, escapes, nesting), and one element at a time is parsed; an element over 64 MiB is
  skipped and counted, never parsed. Session files are read a line at a time, a line over
  16 MiB skipped; a file over 1 GiB is skipped; at most 20,000 files per app, those whose name
  says a chat not brought over first, the rest counted in `more`. The import reads
  the source again on the matter's thread and writes in batches of 100 documents or 16 MiB.
- **The matter's writer.** `ImportChats` runs on the matter's own thread and is refused while a
  turn, an undo, a restore or another import runs or waits there; it holds the writer from its
  send until the thread answers, so a relocate, an undo, a restore, a bring-in and `ForgetMatter`
  are refused meanwhile (turns still run; their checkpoints wait behind the writes). The next
  checkpoint records the documents as the lawyer's change. Documents are written through
  `clauseo_matters` (`Matter::add_documents`): the matter folder, `.clauseo`, the staging folder
  `.clauseo/incoming-documents/` and the app's folder are each opened once without following a
  link and used by handle (macOS and Linux: `openat` with `O_NOFOLLOW`; Windows: `NtCreateFile`
  relative to the parent's handle with `FILE_OPEN_REPARSE_POINT`, a reparse point refused), so
  a linked folder, or one swapped for a junction during the import, fails the write or is
  never followed, and nothing lands outside. The matter's marker is read through the same
  opened `.clauseo`. Each document is synced, then given its name by a hard link or a rename
  that never replaces (`RENAME_NOREPLACE`, `RENAME_EXCL`; on Windows
  `NtSetInformationFile(FileRenameInformation)` relative to the folder's handle with
  `ReplaceIfExists` false), never over a file.
- **Logs.** A read's failure logs its code only, never a path, a title or a chat's words.

### Skills

`SkillFrom::App(SkillApp)` (`claude_code` or `codex`) previews every skill the app keeps:
Claude Code's `skills/`, `skills/synced/` and its plugins' `skills/` (newest version first);
Codex's `~/.agents/skills` and `<codex>/skills`, never its hidden `.system`. Each is read as a
folder added here is (0040's `added::read_source`: no link, no hard link, the per-skill caps),
and copied into the preview's staging folder, so what is added is the bytes shown; the first of
two skills of one folder name wins. The preview, ticks and Add are Add a skill's (0040, 0064):
the agent never writes a skill. The list's source line reads "From a folder on this computer";
the preview says where they were found (`~/.claude/skills`). A Claude skill comes as the zip
the lawyer downloads, through Add a skill's zip path.

### Tools

Settings › Tools' import (`McpCommand::Import`, `McpImportSource`) is reused as it is: one row
per app with tools not here yet. Cowork has no tool configuration of its own on disk that its
pages document, so it is not a source: its local tools come from the desktop app's config,
which Claude Desktop's source reads. ChatGPT's and Claude's connectors live in their accounts;
the page says so and how to add the same tool by its web address.

### Speed

Measured on the Mac mini (Apple M6, 12 cores), release build, a 190 MB Claude-shaped
`conversations.json` of 1,158 conversations, three rounds: the byte scanner then `from_slice` per
element took 271, 238 and 260 ms (median 260 ms); `serde_json::Deserializer::from_reader` with a
sequence visitor took 328, 324 and 327 ms (median 327 ms). The scanner is kept: faster, and its
cap per chat bounds memory where the reader's cannot.

## Consequences

- A new crate, `clauseo-chat-import` (reads only), which `host` depends on.
- The documents are plain files: Clauseo's search finds them by name, @ mentions them, the agent
  reads them; Versions records them at the next checkpoint.
- A vendor that changes its export shape breaks only its reader: unknown elements are counted,
  and a file with no chat Clauseo knows is `unknown_shape`.
- Not covered: Cowork's local sessions (format undocumented, and no sample was read), Claude's
  projects and memories files, and the chats a firm's workspace keeps (its admin's export).
  Times are UTC.

### Pages read on 2026-12-05

- https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data
- https://help.openai.com/en/articles/11487775-connectors-in-chatgpt
- https://developers.openai.com/api/docs/guides/custom-mcp-server.md
- https://community.openai.com/t/decoding-exported-data-by-parsing-conversations-json-and-or-chat-html/403144/24 (secondary)
- https://difegam.github.io/chatgpt-to-markdown/explanation/export-format (secondary)
- https://support.claude.com/en/articles/9450526-export-your-claude-data
- https://claude.com/docs/third-party/claude-desktop/import
- https://claude.com/docs/third-party/claude-desktop/data-storage
- https://support.claude.com/en/articles/15811196-what-to-expect-with-claude-cowork-in-the-cloud
- https://support.claude.com/en/articles/12512180-use-skills-in-claude.md
- https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop
- https://modelcontextprotocol.io/docs/develop/connect-local-servers
- https://github.com/anthropics/claude-code/issues/65695 (secondary)
- https://learn.chatgpt.com/docs/config-file/config-advanced.md
- https://developers.openai.com/codex/skills.md
- https://github.com/openai/codex (`codex-rs/rollout`, `codex-rs/history`; secondary)
- https://code.claude.com/docs/en/claude-directory.md
- https://code.claude.com/docs/en/settings.md
- https://code.claude.com/docs/en/skills.md
- https://code.claude.com/docs/en/plugins/loading.md
- https://lin-guanguo.github.io/llm-memory-research/agent-cli/claude-session-file-schema/ (secondary)
- https://docs.rs/pond-db/0.3.2/src/pond/adapter/claude_ai_export.rs.html (secondary)

## Status

proposed

## Date

2026-12-05
