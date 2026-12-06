# Glossary

One name per thing. Code, docs and UI use these words exactly. "Avoid" lists words not to use for
the same thing. Lawyer-facing words are marked (UI).

| Term | Meaning | Avoid |
|---|---|---|
| Matter | A lawyer's folder of documents for one piece of work, plus Clauseo's version history of it. | project, workspace, case (in code) |
| Bring in (UI) | Copy a file or folder from elsewhere on the computer into a matter's folder, after the lawyer's native confirm (`PreviewBringIn`, `BringIn`); the original stays where it is. Never a grant of access to the original. | import (that makes a matter of a folder), attach (but for Attach files), upload, add access |
| Attach files (UI) | The composer's paperclip: a bring-in of files the lawyer chooses in the native file picker (`PickBringIn`, decision record 0067), each copy then named in the field as an `@` paper. The only place "attach" is said. | upload, add files |
| Scratch matter | The built-in matter for quick questions with no folder of their own (`MatterKind::Scratch`). Lawyers see it as "Quick questions" (UI), the rail's first row. | default matter; "Scratch matter" on screen |
| Bring over (UI) | Bring what a lawyer kept in another app (ChatGPT, Claude, Claude Cowork, Claude Code, Codex) into Clauseo: old chats as documents, skills, tools; Settings › Bring over from other apps and Home's card (decision record 0066). | import, migrate, bring in (that copies a file into a matter) |
| Imported chat (UI) | A chat from another app, written as a Markdown document in a matter (by default the matter "Imported chats"), one folder per app; never a thread, nothing in the event log (`ImportChats`, decision record 0066). | conversation, thread (for these), transcript |
| Thread | One conversation with one agent inside a matter. Lawyers see it as "conversation" (UI). | chat, session (in UI); "conversation" in code |
| Turn | One prompt from the lawyer and everything the agent does until it stops. | run, exchange |
| Agent | The lawyer's coding agent (Claude Code, Codex) that Clauseo runs. | assistant (in code), model, bot |
| Adapter | The ACP program that wraps an agent (`claude-agent-acp`, `codex-acp`). | bridge, plugin |
| ACP | Agent Client Protocol, spoken over stdio between Clauseo and an adapter. | |
| Session | An ACP session, the adapter's view of a thread. Not shown to lawyers. | |
| MCP server | A tool server an agent starts for a session. Clauseo passes only the ones the lawyer turned on in `mcp.servers` (each is off until then); a firm's policy can replace the list. | tool, plugin, connector (for this) |
| Suggested tool (UI) | An MCP server Clauseo suggests the lawyer add, from the host's built-in list (`McpSuggestion`); once added it is the lawyer's like any other. Settings › Tools and first start both head them "Suggested tools". | recommended tool, featured tool, connector, Tools for your research |
| Suggested skill (UI) | A skill Clauseo suggests, a copy built into Clauseo of one published under MIT or Apache-2.0 (`SuggestedSkill`, decision record 0064); once added it is the lawyer's like any skill added here. Settings › Skills, Skills and connectors and first start head them "Suggested skills". | recommended skill, featured skill, skill pack |
| Written skill (UI) | A skill the lawyer wrote in Clauseo, or saved from a draft the agent showed (`SaveSkill`, decision record 0064); its row says "Written by you". | custom skill, own skill, recipe |
| Clauseo connectors (UI) | The proper name of Clauseo's own paid case-law service: the panel (sign-in, credits, spend, privacy) that the card "Indian case law, by Clauseo" in Suggested tools opens. Never a word for other tools. | Connectors (as a settings section), connectors (for tools) |
| Host | The Rust session host: one thread that owns sessions, commands, permissions and subscriptions. | backend, server, core (for the host alone) |
| Core crates | `protocol`, `reducer`, `store`, `matters`, `host`, `acp`, `sandbox` (with the egress proxy). | |
| Event | One entry in the append-only log, with `event_id`, `stream`, `seq` and kind. | message, record |
| Stream | The log of one thread or one matter (`thread:<uuid>`, `matter:<uuid>`); `seq` and cursors count per stream. | channel, topic, feed |
| Domain event | An event the log stores (`DomainEvent`): what happened in a thread or matter. | host event, notification |
| Host event | What a subscriber receives (`HostEvent`): patches, events, caught up, account limits. Never logged. | domain event, push |
| `seq` | Gapless per-stream number the host assigns to each event. | index, offset |
| Epoch | One load of a stream's view in the host (`ViewEpoch`); cursors count within it, and a subscriber naming another epoch gets a `Reset`. | generation, session (for this) |
| Cursor | Per-stream number on view patches; the webview applies only the next one. | version (for this) |
| View patch | `Upsert`, `Remove`, `AppendText` or `Reset`, sent from host to UI. | diff, delta |
| Error code | The stable dotted string a failed host call carries (`store.disk_full`); the UI picks copy by it. | error message, status |
| Queued prompt | A prompt sent while a turn runs in its thread; it waits as its own turn and can be edited, removed or sent now. | pending message, draft |
| Send now | Cancel the running turn and send this prompt next. | interrupt, force send |
| Steer | Add a prompt to the running turn where the agent can, else send it now. A real steer ends as `SteerOutcome::Injected`; one that came as the turn ended ends as `Requeued`, and one sent as send now (the agent cannot steer) as `SentNow`. | inject (in prose), nudge |
| Queue held | A thread's queued turns wait until the lawyer resumes them (`HostCommand::ResumeQueue`); a cancel, a stop at the token limit or a restart holds the queue (`HeaderEntry::queue_held`). | paused |
| Subscriber | Anything that receives view patches for a stream (a window now, a phone later). | listener |
| Checkpoint | A commit in the matter's shadow repository, taken before and after each turn. | snapshot (taken for store snapshots) |
| Blob | A stored payload too large to keep inline, named by its BLAKE3 hash; a `TextOrBlob` holds it as a `BlobRef` with a preview. | attachment, file (for this) |
| Snapshot | A stored fold of a stream's events (a thread's or a matter's), so reopening skips the full log. | checkpoint |
| Versions (UI) | What lawyers see of checkpoints. | git, commits, history (in UI) |
| Step (UI) | An ended turn as the lawyer sees it: its step card, its changes and its undo. The code names its id `turn` (`StepEntry`, `HostCommand::UndoStep { turn }`, `DomainEvent::StepUndone { turn }`, `MarkerKind::StepUndone`). | turn (in UI) |
| Changes in this step (UI) | The files one turn changed. | diff (in UI) |
| Undo (UI) | Move the matter forward to a state that reverses a step. Never rewrites history. | revert, rollback |
| Marker | A line in a thread or matter view recording an undo, a restore or a compaction (`MarkerEntry`, `MarkerKind`). | divider, banner |
| Condense (UI) | What lawyers see of a compaction: the agent replaces the earlier conversation with a summary it keeps, to make room (`CompactionChanged`, `MarkerKind::Compaction`, one marker per compaction). "Condensing the conversation so far", "Earlier conversation condensed". | compact, compaction, context window, tokens, summarise (in UI) |
| Outside edits | Files changed in the matter folder outside Clauseo between turns (the lawyer, Word, a sync client), captured in a checkpoint and logged on the matter stream (`DomainEvent::OutsideEdits`). | external changes |
| Restore (UI) | Bring back a file or the matter as it was at a version. | checkout |
| Compare (UI) | Show the difference between two versions. | diff (in UI) |
| Sandbox | The OS-level jail around the agent process. | VM, container |
| Tier A, B, C | Protection levels: A needs no admin, B uses a sandbox user (Windows, one admin prompt), C has no sandbox. | |
| Not protected (UI) | What a matter shows when it runs in tier C. | unsafe, insecure |
| Auto mode | The adapter preset that acts without asking, with the agent's own checks; every Claude session outside forced ask starts in it. | YOLO, full access |
| Egress proxy | Clauseo's local CONNECT-only proxy. Today only the guarded browser goes through it; it becomes the agent's only route to the network once the jail holds the agent. | firewall |
| Permission request | The agent asking before a tool action, logged as `PermissionRequested`; any client may answer, the first valid answer wins, and it can expire unanswered. | approval prompt, confirmation |
| Elicitation | The agent asking the lawyer for input, as a form Clauseo renders or a page opened outside the app (`ElicitationRequest`); the answer's values are not logged. | input request, question |
| Notice | A message for the lawyer from the agent or the host, with a level (`Notice`, `NoticeEntry`). | toast, alert |
| Denial | A blocked path or domain, reported to the host as an event and shown as a card. | error |
| Launcher | The trait `process` uses to start an agent: passthrough or one of the sandbox launchers. | runner, spawner |
| Policy layer | Settings pushed by a firm's IT (registry, managed preferences, policy file). | admin config |
| Locked key | A setting the policy layer sets, so the user cannot change it; `Effective::apply_ui_patch` refuses a patch that names one (`Error::Locked`). | managed setting, admin lock |
| Profile | Clauseo's instructions, tools, helper agents and skills, translated per agent. | persona, prompt |
| Skill | A packaged instruction set in Agent Skills format (`SKILL.md`). | recipe, macro |
| Workspace | Only Anthropic's API workspace, as named in limit reasons (`LimitStopReason::WorkspaceCredits`, `WorkspaceSpendCap`); those logged names stay. Never a matter. | |
| Principal | Who made a call; only `LocalDesktop` today. | user (for this) |
| Preview (UI) | A paper of the matter shown inside Clauseo as a tab of the documents pane, or over the whole window: a PDF or a Word document (`ui/app/src/room/preview/`, decision record 0068), its bytes read over `clauseo-paper` by its file ref. A Word preview reads only in 0.1.1 (`word-writes.ts`): its changes are decided in the tracked-changes list. | viewer, document view |
| Mark (UI) | A passage an answer links in a paper, drawn over its preview in the relied tone and numbered when the answer links two or more; never written into the file (decision record 0068). | annotation |
| Quote (UI) | Words chosen in a preview and put in the composer by Ask about this: a chip there and in the sent question, plain text to the agent (`quote-text.ts`, decision record 0068). | snippet, clipping |
| Blank app | The empty Tauri shell, kept as the control for memory and start-up budgets. | hello world |
| Interactive view (UI) | A page the agent wrote and showed with `show_view`, sealed in the thread at its own height, beside in the documents pane or expanded; each `show_view` of the same path is its next version (`InteractiveViewEntry`, `DomainEvent::InteractiveViewShown`). "View" for short in the UI. | artifact, widget, canvas, interactive answer |
| Lite mode | Reduced rendering for remote sessions, software rendering or reduced motion. | low-power mode |
