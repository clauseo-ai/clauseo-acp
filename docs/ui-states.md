# UI states

Every state the screens must design for, and where its data comes from. Each row names the state, the
type and variant that produce it (or the crate that will add it), and the data the screen gets.
This file holds engineering facts only; design writes the copy. The test
`every_listed_variant_is_in_ui_states` in `crates/protocol/tests/ui_states.rs` checks that every
variant of each enum it lists appears in sections 1 to 9, as `Type::Variant` in the second column of
a table row. Prose, code blocks, HTML comments, indented code and section 10 do not count.

A variant named `Unknown` is a value from a newer Clauseo that this version does not know. It is
never produced by this version, so each needs only a neutral fallback.

Paths (`MatterPath`) may hold bidi marks such as U+200F, so every path is shown bidi-isolated
(`<bdi>` or `unicode-bidi: isolate`).

Wire names are snake case (`at_limit`, `send_now`); the tables use the Rust names. The event schema is
in [0002](decisions/0002-event-schema.md), the error codes in [0003](decisions/0003-error-codes.md).

## 1. Thread status

Shown as the sidebar dot (`ThreadSummary.status`) and in the thread header (`HeaderEntry`).

| State | Type and variant | Data the screen gets |
|---|---|---|
| Idle, ready for a prompt | `ThreadStatus::Idle` | title, agent, mode, config options, commands, plan, context usage (`ContextUsage`) |
| Agent starting | `ThreadStatus::Starting` | as idle; the agent has no session yet |
| A turn the agent started on its own, opening | `ThreadStatus::Starting` | as idle; no question in the transcript. Stop stands in Ask's place, as for any turn on its way |
| A prompt queued while a turn is starting | `ThreadStatus::Starting` (`NeedsYou` while asked), unchanged until that turn starts or ends | the queued `ViewEntry::UserMessage`, `UserMessageStatus::Queued` |
| Turn running | `ThreadStatus::Running` | as idle; also while prompts of the same thread wait in its queue |
| Needs you: a permission or elicitation is pending | `ThreadStatus::NeedsYou` | the pending `ViewEntry::Permission` or `ViewEntry::Elicitation` |
| Waiting for another thread in the matter to finish | `ThreadStatus::Queued` | `behind`: the thread holding the matter; its title from `ThreadSummary` |
| Paused at the usage limit | `ThreadStatus::PausedAtLimit` | `resets_at` when known; section 8 |
| Agent exited | `ThreadStatus::AgentExited` | the status only (the exit code is in the log's `DetachReason::Exited`, not in a view entry; the stderr tail is never shown). Restart action: `HostCommand::RestartAgent`, refused with `ErrorCode::ThreadTurnRunning` during a turn |
| Agent stopped while idle (the `agents` crate will emit it) | `ThreadStatus::IdleStopped` | the status only (logged as `DetachReason::IdleStopped`); resuming is in section 10 |
| Archived | `ThreadStatus::Archived` | title, agent; read-only |

Detach reasons are in the log only (`agent_session_detached`, read through `SubscribeEvents`); no view
entry carries them: `DetachReason::Exited`, `DetachReason::Closed`, `DetachReason::Restarting`,
`DetachReason::IdleStopped`, and `DetachReason::Unknown`.

Resuming after an idle stop: `HeaderEntry.resuming_since` is set while the thread's status is
`Starting` because a send resumed it, and cleared when the status leaves `Starting` or the agent
attaches again. The app may show a "resuming" cue while it is set, after about 300 ms. The 300 ms
threshold belongs to the app, not the host: the host only sends the time. The status itself stays
`Starting`; the field is not a status.

## 2. Transcript entries

Entries sort by `order`. Text streams through `ViewPatchBody::AppendText`; everything else arrives as
`ViewPatchBody::Upsert`. Opening a thread, or a lost cursor, sends `ViewPatchBody::Reset` with a
`ViewWindow`: the header, about 200 recent entries, and `has_older` when older entries exist. Older
entries page in on scroll through `HostQuery::PageEntries`, which returns `QueryResult::Entries`.

| State | Type and variant | Data the screen gets |
|---|---|---|
| User message, sent | `ViewEntry::UserMessage` with `UserMessageStatus::Sent`, `Delivery::Queue` | content blocks (text, attached files), turn, delivery; a long text block arrives cut and grows by `AppendText` with `AppendTarget::UserBlock` and its index |
| User message, queued behind a running turn | `UserMessageStatus::Queued` | content, turn; edit, remove and send now in section 5 |
| User message, edited while queued | `UserMessageStatus::Queued` with `edited` | the new content; same turn, same place |
| User message, removed from the queue or cancelled before it started | `UserMessageStatus::Removed` | the text stays, so it can be sent again |
| User message, sent now | `Delivery::SendNow` | content; the running turn ends `StopReason::Cancelled` |
| User message, steered | `Delivery::Steer` | content; then the entry's `steer` holds one outcome below |
| Steer taken into the running turn | `SteerOutcome::Injected` | the turn that answers it |
| Steer moved to the next turn (the turn had just ended) | `SteerOutcome::Requeued` | the new turn, which starts next |
| Steer sent as send now (no real steer for this agent) | `SteerOutcome::SentNow` | the new turn; the running one is cancelled |
| Steer not sent (a turn ended before Claude was seen to take it in) | `SteerOutcome::NotSent` | the turn that ended; the text stays, to send again |
| Steer outcome from a newer Clauseo | `SteerOutcome::Unknown` | the outcome's kind only |
| Answer, streaming | `ViewEntry::AgentText`, `TextKind::Answer` | text so far, growing by `AppendText` |
| Answer, complete | `ViewEntry::AgentText` | full text; the turn has ended |
| Thought, streaming and complete | `ViewEntry::AgentText`, `TextKind::Thought` | as the answer |
| Agent image | `ViewEntry::AgentContent` with `ContentBlock::Image` | `data` inline, or `TextOrBlob::Blob` (preview, size; full data by `HostQuery::ReadBlob`); MIME type |
| Agent audio | `ContentBlock::Audio` | data (inline or blob), MIME type |
| Agent embedded file | `ContentBlock::Resource` | URI, MIME type, text or blob |
| Agent link to a file | `ContentBlock::ResourceLink` | URI, name, title, description, size |
| Agent block this version cannot show | `ContentBlock::Unsupported` | the block's kind; `RawFrom::Acp` (an ACP kind) or `RawFrom::Clauseo` (a newer Clauseo) |
| Tool call: read | `ToolKind::Read` | title, locations, status, content |
| Tool call: edit | `ToolKind::Edit` | as above; diffs in content |
| Tool call: delete | `ToolKind::Delete` | as above |
| Tool call: move | `ToolKind::Move` | as above |
| Tool call: search | `ToolKind::Search` | as above |
| Tool call: run a command | `ToolKind::Execute` | as above; raw input (the command) |
| Tool call: think | `ToolKind::Think` | as above |
| Tool call: fetch from the web | `ToolKind::Fetch` | as above |
| Tool call: switch mode | `ToolKind::SwitchMode` | as above |
| Tool call: other | `ToolKind::Other` | as above; `tool_name` when the agent gave one |
| Tool call carried on in the background while a steer was answered | `ToolCallEntry.background` (`BackgroundMark`) | the steered message, the finish time once it finished |
| Tool call of a kind from a newer Clauseo | `ToolKind::Unknown` | as other |
| Tool call waiting to run | `ToolCallStatus::Pending` | `ViewEntry::ToolCall` fields |
| Tool call running | `ToolCallStatus::InProgress` | as above |
| Tool call done | `ToolCallStatus::Completed` | as above; raw output |
| Tool call failed | `ToolCallStatus::Failed` | as above |
| Tool call cancelled with its turn | `ToolCallStatus::Cancelled` | as above |
| Tool call status from a newer Clauseo | `ToolCallStatus::Unknown` | as above |
| Tool output text | `ToolCallContent::Text` | inline text, or a blob shown by its preview and size |
| Tool output block | `ToolCallContent::Content` | any `ContentBlock` above |
| Tool diff | `ToolCallContent::Diff` | location, old text (none for a new file), new text; each inline or blob |
| Large payload shown by its preview | `TextOrBlob::Blob` | `BlobRef`: preview (at most 512 bytes), size; the rest by `HostQuery::ReadBlob` |
| Location inside the matter | `ToolLocation::Inside` | matter path, line |
| Location outside the matter (flagged) | `ToolLocation::Outside` | display text only |
| Plan entries by priority | `PlanPriority::High`, `PlanPriority::Medium`, `PlanPriority::Low` | entry text, in the header's plan |
| Plan entries by status | `PlanStatus::Pending`, `PlanStatus::InProgress`, `PlanStatus::Completed` | as above |
| Notice, information | `ViewEntry::Notice` with `NoticeLevel::Info` | text |
| Notice, warning | `NoticeLevel::Warning` | text |
| Notice level from a newer Clauseo | `NoticeLevel::Unknown` | text |
| Notice from the agent | `ViewEntry::Notice` with no `kind` | text, the agent's own words |
| Host notice: the agent no longer remembers the earlier turns | `NoticeKind::ContextNotRestored` | none; the app's own words (the host's English `text` until it renders the kind) |
| Host notice: documents an undo removed came back (a sync client put them back) and stay | `NoticeKind::FilesCameBack` | files (at most five, sorted by path), more (how many beyond them); the app's own words (the host's English `text`, a count only, until it renders the kind) |
| Host notice: Claude's auto mode isn't available, so the session runs in `acceptEdits` (the account, the settings or the agent ruled it out, or the model did and its name is unknown) | `NoticeKind::AutoModeUnavailable` | none; the app's own words (TN-10) |
| Host notice: as above, because the session's model has no auto mode (Claude Code moved the session to `acceptEdits` itself) | `NoticeKind::AutoModeUnavailableForModel` | model, its display name as the model choices give it ("Haiku 4.5"); the host's English `text` until the app renders the kind |
| Host notice: a prompt's own model or effort pick could not be used (the session does not offer it, the agent refused it, or it was not set in time), so the answer ran with what the session holds; once a turn | `NoticeKind::PickNotUsed` | model and effort, the display names of what the answer ran with, each left out when the session names none; the host's English `text` until the app renders the kind |
| Host notice: ChatGPT's automatic mode isn't available (the account refuses Codex's reviewer), so the session runs in `workspace-write` | `NoticeKind::AutoModeUnavailable` from a Codex thread | none; the app's own words (UC-982, provisional) |
| Host notice: Clauseo's data fence refused, unasked, a request of the agent's that reached outside the matter (once a turn; the agent is told by a steer where it takes one) | `NoticeKind::OutsideMatterBlocked` | none; the app's own words (the host's English `text` until it renders the kind) |
| Host notice: Clauseo declined, unasked, a shell command of Codex's that needed the internet (once a turn; the agent is told by a steer, else at the start of the next prompt); the host no longer sends it | `NoticeKind::ShellNetworkBlocked` | none; the app's own words (TN-13, TN-14; the host's English `text` until it renders the kind) |
| Host notice: as above, in a session without web search (turned off), so it offers none; the host no longer sends it | `NoticeKind::ShellNetworkBlockedNoWebSearch` | none; the app's own words (UC-570, UC-571) |
| Host notice: Clauseo's pre-write guard refused a step that would change a document open in Word (Codex only: it sends no step of its own for it; one a document a turn, at most eight lines a turn) | `NoticeKind::HeldOpenBlocked` | file (the document's name alone, cut to 60 characters, only when the matter holds it); the app's own words (UC-700, UC-701; the host's English `text` until it renders the kind) |
| Host notice: Clauseo's pre-write guard refused a step that would change the matter's `.codex` folder (Codex only, once a turn) | `NoticeKind::CodexFolderBlocked` | none; the app's own words (UC-702, UC-703; the host's English `text` until it renders the kind) |
| Host notice: the guard refused a step on a document its record names but the matter does not hold, so no document is named (Codex only, once a turn) | `NoticeKind::GuardStepBlocked` | none; the app's own words (UC-704) |
| Host notice: the steps the guard refused in a turn past the eight lines it names (Codex only, once at the turn's end) | `NoticeKind::GuardStepsMore` | more, the count; the app's own words (UC-705, UC-706) |
| Host notice: the browser saved a file in Clauseo's own folder for the matter, not the matter's folder, as the matter's drive can't keep the "downloaded from the internet" mark (once per file) | `NoticeKind::DownloadOutsideMatter` | Show in Finder (File Explorer, folder): `reveal` with the `download` target; the app's own words (UC-520) |
| Host notice: Claude's sandbox could not be set up (macOS, Linux), so Claude asks before running commands and the session has no browser (once a thread) | `NoticeKind::SandboxOff` | none; the app's own words (UC-510) |
| Host notice: a Case Law call of the thread's agent (or of a helper through its session) was refused for lack of credit (once a turn) | `NoticeKind::CaseLawOutOfCredit` | none in the notice: the pay link and whether credits came are the connectors' state; the app's own words ("Credits added. Ask again to search case law." once credits arrive; provisional), the host's English `text` until it renders the kind |
| Host notice: a script Claude ran in Claude Code's Code Mode failed or was refused before it ran, and Claude went on another way (Claude Code's own line goes to the host log only) | `NoticeKind::ScriptFailed` | none; text, the host's words |
| Host notice: a tool the lawyer added (an MCP server) or a built-in one (Case Law, the browser) did not start for this session, so the answer runs without it (once per tool per session start; the agent's own report goes to the host log only) | `NoticeKind::ToolNotStarted` | none; text, the host's words, naming the tool as the lawyer knows it |
| Host notice of a kind from a newer Clauseo | `NoticeKind::Unknown` | text, the host's English fallback |
| Host notice: a skill pack the launch left out | `NoticeKind::SkillPackNotLoaded`, with `pack` (the pack's id) and `reason` (`PackSkipReason`) | the pack and the reason in the app's own words (the host's English `text` until the app renders the kind) |
| Compaction started and completed | `ViewEntry::Marker` with `MarkerKind::Compaction`: `CompactionStatus::Started`, `CompactionStatus::Completed` | summary (inline or blob) when completed |
| Undo marker | `ViewEntry::Marker` with `MarkerKind::StepUndone` | the step's turn, the new checkpoint, restored paths, kept paths |
| Restore marker (the matter's stream, and the conversation it was asked from) | `ViewEntry::Marker` with `MarkerKind::VersionRestored` | the version restored from, the new checkpoint, scope, the restore it undid (`undoes`) |
| Located folder marker ("Found at ...") | `ViewEntry::Marker` with `MarkerKind::MatterRelocated` | the folder's path |
| Interactive view: one version of a page the agent showed (`show_view`), sealed in a frame sized to its content, with Open beside and Expand | `ViewEntry::InteractiveView` | name (the page's identity in the thread), version, title, the turn, `html` (a `BlobRef`: the page by `HostQuery::ReadBlob`), checked, shown at; a version whose step was undone (`MarkerKind::StepUndone` for its turn) is marked undone and skipped as the latest |
| Interactive view the check passed (with or without problems it told the agent) | `ViewChecked::Checked` | as above |
| Interactive view shown without a check (no checker, or its window was not available) | `ViewChecked::NotChecked` | as above |
| Interactive view check state from a newer Clauseo | `ViewChecked::Unknown` | as above; shown as not checked |

## 3. Step card

One `ViewEntry::Step` per ended turn that started, and per turn that failed before it started (its
agent's launch failed; decision 0002) (a turn cancelled or removed before it starts gets none;
see the cancelled row): stop reason, the failure code (`failure`) when it failed, files
changed, skipped files, the after-turn checkpoint or none, `undone` once the step was undone, and
token usage (`usage`: total, input, output, thought, `cached_read`, `cached_write`) when the agent
reported it.

| State | Type and variant | Data the screen gets |
|---|---|---|
| Finished normally | `StopReason::EndTurn` | files changed; the queue moves on |
| Stopped at the token limit | `StopReason::MaxTokens` | files changed; the queue is held |
| Stopped at the agent's turn-request limit | `StopReason::MaxTurnRequests` | as above |
| Agent refused | `StopReason::Refusal` | as above |
| Cancelled (by the lawyer or by send now) | `StopReason::Cancelled` | as above; a queued prompt removed before it started gets no step card, only `UserMessageStatus::Removed` |
| Ended by a refusal: the agent cancelled the turn right after the lawyer's Don't allow (Codex), with no Stop after it | `StopReason::NotAllowed` | as cancelled; the words say the lawyer did not allow it and the answer ended there |
| Ended by Clauseo's own refusal: the agent cancelled the turn right after the host refused, unasked, a request into Clauseo's data folder (Codex), with no Stop after it | `StopReason::OutsideMatter` | as cancelled; the words say Clauseo stopped the answer because the agent, named as the error words name it (else "the AI"), tried to open files outside the matter, and the answer so far is kept |
| Stopped at the usage limit | `StopReason::AtLimit` | as above; the `ViewEntry::LimitStop` card in section 8 |
| Too long for the model: the agent refused the question, or the conversation with it, as too long to read (decision 0057) | `StopReason::TooLong` | as above (the queue is held, no `turn_failed` before it); the words name the agent (Claude, ChatGPT), say to shorten the question or ask it in a new conversation, and that the question and the answer so far are kept |
| Failed | `StopReason::Failed` | `failure`: the error code (section 9); the event's detail is never shown |
| Stop reason from a newer Clauseo | `StopReason::Unknown` | as failed, without a code |
| File added | `ChangeKind::Added` | path, size, after content id |
| File modified | `ChangeKind::Modified` | path, size, before and after content ids |
| File deleted | `ChangeKind::Deleted` | path, size, before content id |
| File renamed | `ChangeKind::Renamed` | old and new path |
| File may include the lawyer's edits | `FileChange.may_include_lawyer_edits` (no agent tool call wrote the path: a read, a search or a shell call's location never counts) | Undo, in Versions or the thread, asks in Versions' undo dialog ("may hold your own edits") with Keep current chosen until the lawyer says otherwise |
| File skipped: over the size cap | `SkippedFileReason::OverSizeCap` | path |
| File skipped: cloud-only | `SkippedFileReason::CloudOnly` | path |
| Undo kept a file in a folder that did not list at the turn's start | `SkippedFileReason::UnreadFolder` | path (undo only: the cloud line if the folder syncs, else the no-copy line) |
| File skipped for a reason from a newer Clauseo | `SkippedFileReason::Unknown` | path |
| Checkpoint missing, undo impossible | no `checkpoint_after`, so the UI derives undo as not possible | shown, never silent |
| Step already undone | `undone` true | the undo marker (section 2) |
| Undo disabled while a turn runs in this thread | `HeaderEntry.status` is `ThreadStatus::Starting`, `ThreadStatus::Running`, `ThreadStatus::NeedsYou` or `ThreadStatus::Queued` (the derived undo stays as it is) | the step |
| Undo refused: a turn runs in another thread of the matter | the host checks when the command arrives: `ErrorCode::MatterTurnRunning` | the code only (retryable) |
| Undo with a choice per file | `HostCommand::UndoStep` with `FileChoice::Undo`, `FileChoice::Keep` | the step's files |
| Undo asks first: a file changed after Clauseo's edit | `HostQuery::PreviewUndo` returns `QueryResult::UndoPreview` | `edited_since`: the step's files whose content now differs from its after-turn checkpoint; empty, with no file that may include the lawyer's edits, means Undo needs no ask |

## 4. Approvals

| State | Type and variant | Data the screen gets |
|---|---|---|
| Permission option: allow once | `PermissionKind::AllowOnce` | option id; the agent's label as secondary text |
| Permission option: always allow | `PermissionKind::AllowAlways` | as above |
| Permission option: reject once | `PermissionKind::RejectOnce` | as above |
| Permission option: always reject | `PermissionKind::RejectAlways` | as above |
| Permission option of a kind from a newer Clauseo | `PermissionKind::Unknown` | the agent's label only |
| Permission pending | `ViewEntry::Permission` with `PermissionState::Pending` | options, the tool call it is for, deliverable |
| Permission the agent is waiting on | `Deliverable::Live` | as above |
| Permission that can no longer reach the agent | `Deliverable::NotResumable` | as above; answering is not possible |
| Deliverability from a newer Clauseo | `Deliverable::Unknown` | as not resumable |
| Tool call touches a location outside the matter | `ToolLocation::Outside` on the `ViewEntry::ToolCall` the permission's `tool_call` names | display text, flagged |
| Permission answered | `PermissionState::Resolved` with `PermissionChoice::Selected` | option id and kind, by whom (`Principal::LocalDesktop`) |
| Permission cancelled | `PermissionState::Resolved` with `PermissionChoice::Cancelled` | by whom |
| Permission refused because a program holds the file open (`held_open`): "Word has Brief.docx open. Close it in Word or save a copy, then ask again." | `PermissionState::Resolved` with `held_open` set; the choice is the reject-once option, or `PermissionChoice::Cancelled` when none was offered | the matter path a program holds open (Word, Excel or PowerPoint by an owner file, or any program on Windows); the lawyer was not asked |
| Permission for the agent's own plan note, in its own config folder (not one of the lawyer's files) | `PermissionAbout::AgentPlan` in the entry's `about` | as a pending permission; asking and answering are unchanged |
| Permission about something from a newer Clauseo | `PermissionAbout::Unknown` | as a permission without `about` |
| Permission expired | `PermissionState::Expired` | one reason below |
| Permission expired: the agent exited | `ExpiryReason::AgentExited` | the request |
| Permission expired: the turn ended | `ExpiryReason::TurnEnded` | the request |
| Permission expired: the host restarted | `ExpiryReason::HostRestarted` | the request |
| Expiry reason from a newer Clauseo | `ExpiryReason::Unknown` | the request |
| Answer came too late or twice | `ErrorCode::PermissionNotPending` | the entry's current state |
| Answer names an option not offered | `ErrorCode::PermissionUnknownOption` | the request |
| Elicitation pending | `ViewEntry::Elicitation` with `ElicitationState::Pending` | the request below |
| Elicitation form | `ElicitationRequest::Form` | message; schema with string, number, boolean and enum fields |
| Elicitation link | `ElicitationRequest::Url` | message, URL |
| Elicitation answered | `ElicitationState::Resolved` | outcome below, by whom |
| Elicitation accepted | `ElicitationOutcome::Accepted` | by whom; the values are never logged |
| Elicitation declined | `ElicitationOutcome::Declined` | by whom |
| Elicitation cancelled | `ElicitationOutcome::Cancelled` | by whom |
| Elicitation ended in a way from a newer Clauseo | `ElicitationOutcome::Unknown` | answered, by whom; no outcome named |
| Elicitation expired | `ElicitationState::Expired`: `ExpiryReason::AgentExited`, `ExpiryReason::TurnEnded`, `ExpiryReason::HostRestarted`, `ExpiryReason::Unknown` | as for permissions |
| Elicitation answered too late | `ErrorCode::ElicitationNotPending` | the entry's current state |
| Elicitation values do not match the schema | `ErrorCode::ElicitationInvalidValues` | the form, to correct |

## 5. Composer

| State | Type and variant | Data the screen gets |
|---|---|---|
| Config option, select | `ConfigOptionKind::Select` | id, name, current value, choices (with groups) |
| Config option, on or off | `ConfigOptionKind::Boolean` | id, name, current value |
| Config option categories | `ConfigCategory::Mode`, `ConfigCategory::Model`, `ConfigCategory::ThoughtLevel`, `ConfigCategory::Other` | set through `HostCommand::SetConfigOption`; `HostCommand::SetMode` when the agent has no mode option |
| Slash commands | `AvailableCommand` | name, description, input hint |
| Send, queued when a turn runs | `Delivery::Queue` | `HostCommand::SendPrompt` without `delivery` means queue |
| Send now | `Delivery::SendNow` | cancels the running turn, then sends this prompt |
| Steer | `Delivery::Steer` | the host steers where the agent can, else sends now; the result arrives as the entry's `steer`. Before sending, `HeaderEntry.steer_joins_turn` says which: true when a steer adds to the running answer (claude-agent-acp), false when it cancels and sends now (the answer so far is kept) |
| Delivery from a newer client | `Delivery::Unknown` | never run: `HostCommand::SendPrompt` takes the closed `DeliveryRequest`, so the command fails to decode with `ErrorCode::CommandInvalid` |
| Queued prompts, in order | `ViewEntry::UserMessage` per queued turn | content; actions `HostCommand::EditQueuedPrompt` (new text; the files stay), `HostCommand::RemoveQueuedPrompt`, `HostCommand::SendQueuedNow`; at most `MAX_QUEUED_TURNS` |
| Queue held, also after a restart | `HeaderEntry.queue_held` in the thread header, `ThreadSummary.queue_held` in the sidebar | the entries with `UserMessageStatus::Queued` remain, with `HostCommand::ResumeQueue`; the last step's stop reason (section 3) only when the thread has one |
| Queue full | `ErrorCode::ThreadQueueFull` | retryable: the prompt can be sent once a queued turn starts |
| Edit, remove or send now refused: the turn already started | `ErrorCode::ThreadTurnNotQueued` | the turn's current state |
| Close to the limit: `used_percent` at 95% or more, or the window's `warning` | `AgentLimitsView.meter` (`LimitMeter`, tone `MeterTone::Near`) | tone (`MeterTone::Near` starts at 75%, not at this 95%), used percent, window label, reset time; section 8 |
| Context usage | `HeaderEntry.usage` (`ContextUsage`) | context used, context size, cost |
| Browser off: the firm's browser policy couldn't be read | `HeaderEntry.tools`, the browser `ToolAvailability::Unavailable` with `ToolsUnavailableReason::BrowserPolicyUnreadable` | the reason and its note (UET-46, UET-47), and Try again (UET-31): `HostCommand::RecheckBrowserPolicy`, from the settings window only since run 2 (Privacy's Browser row, UC-1716, UC-1717); it answers `Done` and logs nothing, and a second one while a read runs joins it; a read still running after 10 s ends as `Unreadable` |
| Browser off on Windows: only a per-user Chrome | `HeaderEntry.tools`, the browser `ToolAvailability::Unavailable` with `ToolsUnavailableReason::BrowserPerUserChromeOnly` | the reason and its note (UC-554, UC-551): install Microsoft Edge, or ask the firm's IT to install Chrome for everyone; no button. An older app that doesn't know the reason leaves the browser out of the tool line |
| The policy re-read, app-wide | `HostEvent::BrowserPolicy` with `BrowserPolicyState::Checking`, `Unreadable`, `Blocked` or `Clear`; the latest in every app catch-up | `Checking`: Try again waits (disabled, busy); `Unreadable`: as before; `Blocked`: the host re-words those headers to what blocks: `BrowserBlockedByPolicy` (UET-44, UET-45; UC-550 on Windows), or on Windows `BrowserBlockedEdge` (UC-552) or `BrowserBlockedChrome` (UC-553), no button; `Clear`: "Ready for new conversations" with "The browser comes with your next conversation." (as after a Chrome download); a running session's header and tools stay as they are |
| Why the browser isn't ready, app-wide (run 2) | `HostEvent::BrowserAvailability { reason }`: set by each launch's browser entry (a machine reason, or none when it got the browser) and by a policy re-read's end; the latest in every app catch-up | Settings › Web and views' Browser row (Privacy's until run 3), the one place it shows (UC-1709 to UC-1718): the reason in plain words per platform, Try again where a re-read can help, "The browser comes with your next conversation." after a clean read; the Mac's own download (UC-1705 to UC-1708) first |
| Cost line, pay as you go only | `AgentLimitsView.billing` is `BillingKind::PayAsYouGo`; `ContextUsage.cost` | amount and currency, an estimate; hidden for `BillingKind::Plan` |

## 6. Versions

The matter's stream: one `ViewEntry::MatterHeader` and one `ViewEntry::Version` per checkpoint, across
every thread in the matter.

Every `ViewEntry::Version` has its checkpoint, kind and time (`ts`), plus thread and turn when the
checkpoint was recorded with them. Only `OutsideEdits` versions carry `files`; a turn's files are on
its step card, and compare (below) lists the files between any two versions.

| State | Type and variant | Data the screen gets |
|---|---|---|
| Import of the folder | `ViewEntry::Version` with `CheckpointKind::Import` | time |
| Before an agent's turn | `CheckpointKind::BeforeTurn` | time, thread and turn (an agent in a thread) |
| After an agent's turn | `CheckpointKind::AfterTurn` | time, thread and turn |
| Edits made outside Clauseo | `CheckpointKind::OutsideEdits` | time, `files` (the lawyer, outside Clauseo) |
| Undo of a step | `CheckpointKind::Undo` | time, thread and turn when recorded; restored and kept paths are on the undo marker (`MarkerKind::StepUndone`) |
| Restore of a version | `CheckpointKind::Restore` | time; the version restored from and the scope are on the restore marker (`MarkerKind::VersionRestored`) |
| Tracked changes of a Word file accepted or rejected | `CheckpointKind::Revisions` | time; the file is the one `HostCommand::DecideRevisions` named |
| A comment thread of a Word file replied to, resolved or reopened | `CheckpointKind::Comments` | time; the file is the one `HostCommand::WriteComment` named |
| Checkpoint of a kind from a newer Clauseo | `CheckpointKind::Unknown` | time only |
| Compare two versions | `HostQuery::CompareVersions` with `to` a checkpoint returns `QueryResult::FileChanges` | per file: change kind, sizes, may include the lawyer's edits |
| Compare a version with the folder now | `HostQuery::CompareVersions` with `to` missing or `null` returns `QueryResult::FileChanges` | the same per file fields; nothing is stored |
| Preview a restore | `HostQuery::PreviewRestore` returns `QueryResult::RestorePreview` | `changes` (files written), `added_since` (left in place), `kept` (left as they are), `locked` (open in another program) |
| Restore the whole matter | `RestoreRequest::Matter` | `HostCommand::RestoreVersion` |
| Restore some files | `RestoreRequest::Files` | the chosen paths |
| Restore or undo refused: a file is open in another program | `ErrorCode::MatterFileLocked` | retryable; `HostError.files`, the files to close |
| Restore, undo, or accepting or rejecting tracked changes: the folder refused some files (each as it was; everything else done, with its checkpoint and marker; `of` 1 means the action was on that file alone) | `ErrorCode::MatterFileRefused` | retryable; `HostError.files`, the refused files (at most 50), the one to name first; `HostError.refusal`: `refused`, how many; `of`, the action's file count (deletions included); `because`, the cause they share, missing when they differ (the line with no reason) |
| Restore, undo, or accepting or rejecting tracked changes: a file written in place failed partway, so the action stopped there with no checkpoint of it (`HostError.write_failure.put_back`: the file is as it was; otherwise it may be damaged; `of` 1: nothing else changed) | `ErrorCode::MatterFileWriteFailed` | retryable; `HostError.files`, the file; the line points to the version from just before in Versions unless nothing changed |
| Refused because the file's permissions refuse the change | `RefusedBecause::Permissions` | the line "set so it can't be changed" |
| Refused because the file has a second name (a hard link) | `RefusedBecause::SecondName` | the line "also appears somewhere else on this computer" |
| Refused because Clauseo could not first check its saved copy of the file | `RefusedBecause::SavedCopyUnconfirmed` | the line "couldn't first check its saved copy"; try again |
| Refused because the file changed while Clauseo was writing it (another program saved it in that instant; left as that program saved it) | `RefusedBecause::ChangedWhileWriting` | the line "changed while Clauseo was changing it" |
| Refused for a cause from a newer Clauseo | `RefusedBecause::Unknown` | the permissions line |
| Restore refused: a turn runs in the matter | `ErrorCode::MatterTurnRunning` | retryable |
| Folder missing (the locate-folder flow) | `ErrorCode::MatterFolderMissing` | the matter's name |
| Folder there without its `.clauseo/matter.json`, or with another matter's (the locate-folder flow) | `ErrorCode::MatterFolderNotAMatter` | the matter's name |
| The privacy settings keep Clauseo out of the folder (macOS Files and Folders; the app's Privacy settings button) | `ErrorCode::MatterFolderPermission` | the turn is refused before the agent starts, or as its session opens |
| The folder's path has a backslash (`\`), where Claude can't start (macOS, Linux): the stop line names the agent ("Claude can't work in this matter's folder because its name has a backslash (\). Rename the folder in Finder, then Try again."; when a folder above it holds the backslash, the line names that folder; Linux says "your file manager") | `ErrorCode::MatterFolderBackslash` | the turn is refused before the agent starts |
| The agent couldn't open the matter's folder as it started (Claude Code's "Can't access working directory"): the stop line names the agent ("Claude couldn't open the matter's folder. Check that it's still there and hasn't been renamed, then Try again.") | `ErrorCode::AgentFolderInaccessible` | the turn fails as the session opens |
| Checkpoint failed | `ErrorCode::MatterCheckpointFailed` | the turn is refused before it starts |

## 7. Matter

| State | Type and variant | Data the screen gets |
|---|---|---|
| Scratch matter, created on first start | `ViewEntry::MatterHeader` with `MatterKind::Scratch` | name |
| Quick questions, the scratch matter on the rail (1 Dec): the list's first row, with its icon and no heading, above a hairline and every group; open, its conversations and New conversation under it as an open matter's, and no menu; titled "Quick questions" in the toolbar, "Kept like any matter" under it | `MatterKind::Scratch`, the matter's `list_threads` | as an open matter's rows |
| Home (run 3; a house beside New matter since 1 Dec): the open matter's new conversation (the scratch matter's with none open, or the open one's folder missing), "Start a conversation" and its matter picker (the scratch matter first, as Quick questions, then folders found, opened last first) over the room's composer, the conversations active last under it, and the line to Settings › Tools while the lawyer has no tool; a pick opens that matter's new conversation, Home standing; the first Ask makes the thread and leaves Home | `matters_changed`, `list_threads` per matter, `McpToolsView` (`control`, `servers`), `open_settings` with section `"tools"` | per row: title, the matter's name |
| New folder | `MatterKind::Folder` from `MatterSource::NewFolder` | name, import summary |
| Existing folder | `MatterKind::Folder` from `MatterSource::ExistingFolder` | name, import summary: files, bytes, cloud-only files |
| New folder in the default location, no picker | `MatterKind::Folder` from `MatterSource::DefaultLocation` | name |
| Where new matters go, before a pick | `HostQuery::GetDefaultLocation` returns `QueryResult::DefaultLocation` | `display`, the folder below home |
| Picked folder's support for Codex's sandbox (Windows), before the matter exists | `HostQuery::FolderSupport { source }` (the `CreateMatter` source) returns `QueryResult::FolderSupport`; `check_failed` when the check doesn't answer in 5 s; an existing folder create refuses gets create's `matter.folder_*` code | `support`: `network`, `no_permissions`, `cant_change_permissions`, `check_failed`, or missing |
| Folder refused, one code per reason, each its own line (`matter.folder_refused` before decision record 0022) | `ErrorCode::MatterFolderIsDrive`, `ErrorCode::MatterFolderIsHome`, `ErrorCode::MatterFolderIsSystem`, `ErrorCode::MatterFolderUnreadable`, `ErrorCode::MatterFolderInMattersRoot` (the matters folder only), `ErrorCode::MatterFolderInClauseoData` (Clauseo's data folder, or a folder in it), `ErrorCode::MatterFolderTooDeep` (Windows) | choose another folder; Create waits |
| Folder inside a matter's folder, or holding one | `ErrorCode::MatterFolderInsideMatter`, `ErrorCode::MatterFolderHoldsMatter` | `HostError.matter` when that matter is on the list: the line names it and Open {name} opens it (New matter and the first screen); with no matter (one being made or forgotten) or one not on the list, the refused line ("Clauseo can't make a matter of this folder. Choose another folder.") and no Open; Create waits |
| Folder is the same folder as a matter's, a rare case (a listed matter's own folder opens that matter instead) | `ErrorCode::MatterFolderIsMatter` | the refused line, no name, no Open; Create waits |
| First screen: the folder picked is being made a matter | `MatterCreated` (a made matter, or one the host already has for the folder) | "Opening the folder…" under Open the folder, which waits until the host answers; then the matter opens |
| The sample matter made (first start's "Try the sample matter"): a new folder in the default location, named "Raghavan v. Navkiran Health (sample)" (the next number when a folder of that name is there), holding the sample's 14 documents before its first version | `MatterSource::Sample`, `MatterCreated` | refused with `command.invalid` when the folder exists (the next number is tried, up to 4), else the host's code |
| Matter list | `HostQuery::ListMatters` returns `QueryResult::Matters` | name, kind, client, pinned, last opened, last activity, folder display, status and protection per matter (the store's `next_date` stays in the summary, unshown: the rail orders by need, then activity) |
| Matter protected (0051) | `Protection::Protected` with `ProtectionTier::A` or `ProtectionTier::B` | `tier`; `MatterSummary::protection`, `HostEvent::ProtectionChanged` |
| Matter Not protected (0051) | `Protection::NotProtected` (tier `ProtectionTier::C`) | `cause`, below; missing `protection` means not known yet |
| Not protected: no sandbox on this computer | `NotProtectedCause::Unsupported` | Linux, Windows on ARM, a build without it |
| Not protected: set-up not done | `NotProtectedCause::NeedsSetUp` | offer the set-up (`HostCommand::RetryProtection`) |
| Not protected: set-up refused | `NotProtectedCause::SetUpRefused` | the administrator prompt was declined; offer it again |
| Not protected: set-up failed | `NotProtectedCause::SetUpFailed` | offer to try again |
| Not protected: the pool is full | `NotProtectedCause::PoolFull` | counts: `size`, `open`, `held`, `owed`, `set_aside` |
| Not protected: switched off | `NotProtectedCause::SwitchedOff` | `at` |
| Not protected: a cause from a newer Clauseo | `NotProtectedCause::Unknown` | show as Not protected |
| This computer's protection (0051) | `HostQuery::Protection` returns `QueryResult::Protection` | `tier`, `computer` (a `Protection`), `required`, `unprotected_auto_allowed`; `command.invalid` until the host builds it |
| Remove the sandbox's set-up (0051) | `HostCommand::RemoveSandboxSetup` | one administrator prompt; `command.invalid` until the host builds it |
| Site blocked: the agent asked for a site the block list names (0053) | `HostEvent::SiteBlocked` | `host`, `tag` (`phishing`, `malware`; `unknown` from a newer Clauseo), `list_generated`, `override_allowed`; one notice per `block_id`, its `count` updated when re-sent; with `override_allowed`, "Allow this site" sends `HostCommand::AllowBlockedSite` (`matter` or `always`); the notice under the turn's answer (`ui/app/src/room/thread/site-blocked.tsx`), only where the event names a thread and a turn |
| Sites allowed despite the block list (0053, PR 2) | `HostQuery::AllowedSites` returns `QueryResult::AllowedSites` | per site: `host`, `scope` (`matter`, `always`), `matter` for `matter`, `allowed_at`, `saved` (false when Clauseo couldn't save the allow, so it lasts until Clauseo closes); each removed with `HostCommand::RevokeAllowedSite`; none is honoured while `network.allow_unsafe_site_override` is in `SettingsView::locked` as false; Settings, Web and views (Privacy until run 3), "Unsafe sites you let through", its note saying what the list is (`ui/app/src/settings/sections/allowed-sites.tsx`), matter names from `matters_changed` |
| Settings › Tools, Suggested tools (the feature's one name, first start's step's too): the tools Clauseo suggests that the lawyer has not added, in groups by country, the lawyer's own first (guessed from the time zone), then the others in the host's order, the tools of no one country last (0063) | `McpToolsView` `suggested` (`McpSuggestion`) | per tool: `id` (the app words its name, maker and what it covers), `name` (the server it is added under), `region`, `url`, `access`, `key_page`, `cost` (`free`, `free_to_start`), `first_start`, `added` (the lawyer's server at its address, which takes it out of Suggested); empty under a firm's list, where Suggested holds only Clauseo's card |
| Adding a suggested tool in Settings › Tools | `McpCommand::SaveServer`, then `McpCommand::SignIn` for `McpSuggestionAccess::SignIn` | `open`: saved at its address with no header; `key`: the card's key field and the maker's `key_page`, the key sent in `header` (`Bearer <key>` when `bearer`, a pasted "Bearer " taken off), an empty key refused in the card; `sign_in`: saved, then signed in on its row; a refusal says its line in the card, which stays (`mcp.name_taken` names the lawyer's tool of that name; `mcp.save_declined` says nothing) |
| First start's steps (run 3): Welcome (what Clauseo is, shown at work once, then at rest; Get started; the counts' line), Plan (both plans' cards, each its own working line and sign-in; Continue once one can answer; the documents line), Skills and tools (0064: the suggested skills and the suggested tools marked for first start, the lawyer's country first, both optional, Continue always; where to add more later), Matter (what macOS or Windows needs answered, then the lawyer's folder, the sample matter, or a quick question in the scratch matter; a new, empty matter's form), kept in the page's storage (`clauseo.first-start`); a matter made, or the scratch matter opened, opens Home on its first tasks. First start's suggested tools step (0063) retired with them, and back in Skills and tools (1 Dec) | `SetupState`, `McpToolsView` (Home's tools line, Skills and tools' tools), `SuggestedSkills`, `CreateMatter` with `MatterSource::Sample`, `OpenMatter` | the step marks; per plan as the first screen's rows were; a refused sample says its own line |
| Suggested skills (0064): Settings › Skills, Skills and connectors' Add a skill, and first start's Skills and tools | `HostQuery::SuggestedSkills` returns `QueryResult::SuggestedSkills` | per skill: `id`, `region` (none for any country), `area`, `author`, `licence`, `source_url`, `checked`, `first_start`; added when the skills list holds a row `from` `{"kind": "suggested", "text": <id>}` |
| Adding a suggested skill (0064) | `HostQuery::PreviewSkill` `{"suggested": <id>}`, then `HostCommand::AddSkills` | the preview's one skill with its `body`; refused as any preview and add are (0040) |
| Saving a skill the lawyer wrote, or a draft the agent showed (0064) | `HostCommand::SaveSkill` (`skill`, `scope`, `replaces`), `HostQuery::WrittenSkill` | `Done`, then `addons_changed`; refused: `command.invalid` (a blank or too long part), `skill.invalid` (the shell marker), `addon.unknown` (`replaces` no skill written here), `settings.locked`, `command.unknown_matter` |
| Adding a suggested tool by id, from the main or the settings window | `HostCommand::SuggestedTool` (`Add`, `SignIn`, `CancelSignIn`), with an `McpSuggestionId` only | `add`: an `open` or `sign_in` entry saved as `SaveServer` adds it (the native confirm included), switched on, and a `sign_in` entry then signed in, answered when that ends; `Done` with nothing changed for an entry already added; refused: a `key` or `program` entry, or `sign_in` of another kind, `command.invalid`; `sign_in` of an entry not added `mcp.server_unknown`; `mcp.name_taken`, `mcp.save_declined` (says nothing), `mcp.sign_in_failed`, `mcp.sign_in_unsupported`, `settings.locked` |
| Settings › Tools, Suggested: a program tool (0063's amendment of 2026-11-30), offered in Settings only and only on a platform its pins install on (the Python tools on macOS arm64 and Windows x64; the npm tools everywhere), in its country's group (Singapore, Malaysia, Germany, the United Kingdom, or European Union) | `McpSuggestionAccess::Program` (`key_env`), `McpSuggestion.install`, `added` | the card says "Runs on this computer. Made by {maker}, a community project."; Add sends `McpCommand::AddSuggestedProgram` (a `key_env` tool first opens the key field and the maker's `key_page`, an empty key refused in the card); a key tool's field is labelled "Key from {maker}"; once added, the card stays and says Added |
| A suggested program's install: none running | `McpInstall::Idle` | Add, or Added once `added` names the lawyer's server |
| A suggested program's install: running, from the Add (or Reinstall) until the install and its save end; an add while the tool's files are being removed waits here until the removal ends | `McpInstall::Installing` | "Installing…" with Cancel (`McpCommand::CancelSuggestedProgram`); a cancel saves nothing, says no failure, and leaves no files of a tool no server starts |
| A suggested program's install: the last one did not finish (an install thread that ended without answering counts as `mcp.install_failed`) | `McpInstall::Failed` (`code`: `mcp.install_failed`, `mcp.runtime_missing`) | the code's line in the card, and Add again; Reinstall for an added tool |
| A suggested program's install: added, but a session's launch found no install this build starts (an app update pinned a new version or another Python, or the folder is gone), so the tool was left out | `McpInstall::Missing`, with `added` | "Needs installing again before your agent can use it." with Reinstall, which sends `McpCommand::AddSuggestedProgram` with no key: the saved server and its key stay, nothing is saved and no confirm is asked |
| A tool's browser sign-in, on its row in Settings › Tools: none for a local tool or one that takes no sign-in | `McpSignIn::NotUsed` | nothing on the row |
| A tool's browser sign-in: needed (no token saved, or one that can no longer be renewed; sessions leave the tool out) | `McpSignIn::Needed` | Sign in (`McpCommand::SignIn`); none once this window's last sign-in was refused `mcp.sign_in_unsupported` |
| A tool's browser sign-in: waiting in the browser (the host's word, or this window's `sign_in` not yet answered), from the native confirm on (where the browser goes: the sign-in page's host and the tool's, with a warning when they are different websites; Cancel there ends it as cancelled) | `McpSignIn::Waiting` | "Finish signing in, in your browser." with Cancel (`McpCommand::CancelSignIn`); a cancelled sign-in (answered Done) says no failure |
| A tool's browser sign-in: signed in (kept across a rename that keeps the address) | `McpSignIn::SignedIn` | a quiet "Signed in" and Sign out (`McpCommand::SignOut`); a sign-out the keychain does not do is `mcp.secret_store_failed` |
| Clauseo connectors (what Settings › Connectors was; the proper name of Clauseo's own paid case-law service, never a word for other tools): Clauseo's case-law card, "Indian case law, by Clauseo" (its Set up or Manage read aloud with that name), leads India's tools in Settings › Tools' Suggested while the connectors state lists the connector, with where it stands, its cost in Clauseo credits and the credit to Indian Kanoon; Set up or Manage opens its panel in Tools' place, with Back to tools and the connector's whole block (sign-in, credits, packs, spend, privacy, key); the side has no Connectors | `connectors_changed` (`ConnectorsState`) | as Settings › Connectors had it; `open_settings` with section `"connectors"` (`settings.html#connectors`) opens Tools with the panel open, once a state lists the connector; Tools on the side opens its list |
| Matter idle | `MatterStatus::Idle` | nothing runs, nothing to read |
| Matter working | `MatterStatus::Working` | a thread's turn starts, runs or waits for the writer |
| Matter needs a permission | `MatterStatus::NeedsPermission` | outranks every other status |
| Matter needs an answer | `MatterStatus::NeedsAnswer` | an elicitation waits |
| Matter answer ready | `MatterStatus::Ready` | a turn finished after the matter was last opened |
| Matter stopped | `MatterStatus::Stopped` | `at`, when the turn stopped short |
| Matter paused at the limit | `MatterStatus::PausedAtLimit` | `resets_at`, the earliest reset, when known |
| Matter details changed, opened, forgotten | `HostCommand::UpdateMatter`, `HostCommand::OpenMatter`, `HostCommand::ForgetMatter` | `Done`; forgetting deletes nothing |
| Thread list | `HostQuery::ListThreads` returns `QueryResult::Threads` | title, agent, status per thread |
| Documents (the folder as it is now; asked again after a `checkpoint_recorded` or `outside_edits`) | `HostQuery::ListPapers` returns `QueryResult::Papers` | per file Clauseo versions: `FileRefId`, path, size, modified; sorted by path |
| Files Clauseo does not version | `QueryResult::Papers` `skipped` | path and `SkippedFileReason` (over the size cap, cloud-only) |
| Folders that could not be read (no permission, or not downloaded) | `QueryResult::Papers` `unread` | folder paths; their files are kept in the history as they were |
| More entries than the list holds | `QueryResult::Papers` with `truncated` | the first 2,000 entries by path (`MAX_PAPERS`): documents, skipped files and unread folders together |
| Word blackline shown in part, or with something to know | `QueryResult::WordBlackline` `notices` (`BlacklineNotice`) | one line over the sheet per notice: a part not shown (the rest is, a `not_shown` paragraph where it stood), hidden text shown as ordinary text (each such paragraph `hidden`), numbers that may differ from Word's, changes outside what is shown (comments, or a note, header or footer whose view failed), a header or footer compare couldn't compare (`header_or_footer_not_compared`: in one version only, with no one-to-one partner, or on a section the other version lacks; its changes aren't shown), a comment's or a text box's text, table formatting (`cell_format_changed`: a table's, a row's or a cell's; one line naming each table in `changed_tables` by place, number and groups, up to four, past four the first three and how many more), anything else that may differ; `unknown` reads as the last; after the body, each footnote, endnote, header or footer in `parts` under its heading ("Footnote 3", "Header (first page)", with its first section only where two would share a heading), its paragraphs marked as the body's; a paragraph whose formatting alone changed is `formatted`; a change with no text of its own is a run naming its object (`BlacklineObject`: picture, chart, shape, note, field, other), shown as "[picture]" and so on; two files that differ with no change shown get `may_differ` |

## 8. Account limits

Delivered by `HostEvent::AccountLimitsChanged`, never logged. The window's whole limits view
(`LimitsView`) arrives by `HostEvent::LimitsViewChanged` on the limits subscription, never logged and
in no stream. The mapping from `AccountLimits` to `LimitsView` (freshness needs the clock) is
`limits`' job (`crates/limits/src/view.rs`). The wire writes the tones in snake case (`at_limit`).

| State | Type and variant | Data the screen gets |
|---|---|---|
| Meter neutral, under 75% | `MeterTone::Neutral` | used percent, window label, reset time |
| Meter near, from 75% or on the window's warning | `MeterTone::Near` | as above |
| Meter at the limit, 100% or rejected | `MeterTone::AtLimit` | as above; never shown as an error |
| Fresh, read under 15 minutes ago | `LimitSource::Fresh` | numbers, reset times, `Freshness::Fresh` |
| Stale, aged or the last read failed | `LimitSource::Stale` with `StaleReason::Aged`, `StaleReason::ReadFailed` | same numbers, muted, with the check time; `Freshness::Stale` |
| Loading, first read | `LimitSource::Loading` | no numbers; `Freshness::Loading` |
| Unavailable, never read or read failed | `LimitSource::Unavailable` with `UnavailableReason::NeverRead`, `UnavailableReason::ReadFailed` | a try-again action (`HostCommand::RefreshLimits` with `RefreshWhy::TryAgain`); chat never blocked; `Freshness::Unavailable` |
| Unavailable, the sign-in lacks the profile scope | `UnavailableReason::MissingScope` | a sign-in-again action; `Freshness::MissingScope` |
| Not applicable (API key, Bedrock, Vertex) | `LimitSource::NotApplicable` | `BillingKind::PayAsYouGo`, `at_limit_text`, the cost line; no bars; `Freshness::NotApplicable`. `AgentLimitsView.provider` (`BillingProvider`) names who bills it: `BillingProvider::Anthropic` (Anthropic), `BillingProvider::Bedrock` (AWS), `BillingProvider::Vertex` (Google Cloud), `BillingProvider::OpenAi` (OpenAI API account), `BillingProvider::Other`; no provider for a plan |
| Live only, from the agent's signal while it works | `LimitSource::LiveOnly` | live bars, the update time (`checked_at`); `Freshness::LiveOnly` |
| Freshness from a newer Clauseo | `LimitSource::Unknown` | as unavailable |
| Reset time passed, one row | `WindowFreshness::ResetPassed` | the reset time, refreshing; never the old percentage |
| Next refresh on the settings page, planned copy "Refreshes at the 4:45 pm reset" | `AgentLimitsView.next_read_at` | the next shown reset time; left out when no reset is pending |
| Refresh when a window gets focus, or a meter or the settings page opens, and each minute while Plan and usage is in view | `HostCommand::RefreshLimits` with `RefreshWhy::Shown` | reads only data older than 2 minutes (Claude) or 1 minute (Codex); answers `Done` and logs nothing; `agent` left out means every agent |
| Try again | `HostCommand::RefreshLimits` with `RefreshWhy::TryAgain` | reads now unless a read is in flight or the last read started under 10 s ago (then it re-emits the view); no read while that agent has a permission or elicitation pending, it starts once answered |
| At the limit, the agent pauses | `AtLimitBehaviour::Pauses` | `at_limit_text`, which the planned `limits` crate writes from the behaviour |
| At the limit, extra usage | `AtLimitBehaviour::ExtraUsage` | as above (whether extra usage is on is folded into the text) |
| At the limit, credits | `AtLimitBehaviour::Credits` | as above (whether the plan has credits is folded into the text) |
| At-limit card, reset time known | `ViewEntry::LimitStop` with `resets_at` | turn, window, reset time, `LimitStopReason::PlanWindow`; partial output and the checkpoint stay |
| At-limit card, reset time unknown | `ViewEntry::LimitStop` without `resets_at` | as above |
| At-limit card, workspace reasons | `LimitStopReason::WorkspaceCredits`, `LimitStopReason::WorkspaceSpendCap`, `LimitStopReason::Temporary` | as above |
| At-limit card actions: continue at the reset (sandboxed matter only), notify, ask the other signed-in agent | planned: the `limits` crate | reset time, the other agent's sign-in state |
| Sidebar paused | `ThreadStatus::PausedAtLimit` | reset time |
| Agent-picker line | `AgentLimitsView.meter` per `AgentKind::Claude`, `AgentKind::Codex` | tightest window: used percent, label |
| Plan and usage settings page | `LimitsView` | per agent: plan, `BillingKind::Plan` or `BillingKind::PayAsYouGo` with its provider, each `LimitWindowView` (label, used percent, tone, reset time, freshness), at-limit text, check time, next read time |

## 9. Errors

Copy is chosen by code; `HostError.message` is for logs and never shown. Retryable codes may be
retried as they are; the others need the lawyer or a fix first. Meanings are in 0003.

| Group | Codes | Retryable |
|---|---|---|
| Internal | `ErrorCode::Internal` | no |
| Command | `ErrorCode::CommandInvalid`, `ErrorCode::CommandConflict`, `ErrorCode::CommandUnknownMatter`, `ErrorCode::CommandUnknownThread` | no |
| Thread | `ErrorCode::ThreadTurnRunning`, `ErrorCode::ThreadQueueFull` | yes |
| Thread | `ErrorCode::ThreadInterrupted`, `ErrorCode::ThreadTurnNotQueued` | no |
| Permission | `ErrorCode::PermissionNotPending`, `ErrorCode::PermissionUnknownOption` | no |
| Elicitation | `ErrorCode::ElicitationNotPending`, `ErrorCode::ElicitationInvalidValues` | no |
| Agent | `ErrorCode::AgentLaunchFailed`, `ErrorCode::AgentExited` | yes |
| Agent not started: Clauseo couldn't prepare its own folder under the data folder (its home, or its session's folders); the stop line names the agent and offers Try again | `ErrorCode::AgentHomeFailed` | yes |
| Agent | `ErrorCode::AgentProtocolError`, `ErrorCode::AgentAuthRequired`, `ErrorCode::AgentUnsupportedVersion` | no |
| Claude refused: its guard can't be set up in a forced-ask folder (reinstall) | `ErrorCode::AgentGuardMissing` | no |
| Store | `ErrorCode::StoreIo` | yes |
| Store | `ErrorCode::StoreDiskFull`, `ErrorCode::StoreCorrupt`, `ErrorCode::StoreLocked`, `ErrorCode::StoreNewerVersion` | no |
| Matter | `ErrorCode::MatterCheckpointFailed`, `ErrorCode::MatterFileLocked`, `ErrorCode::MatterFileRefused`, `ErrorCode::MatterFileWriteFailed`, `ErrorCode::MatterTurnRunning` | yes |
| Matter | `ErrorCode::MatterFolderMissing`, `ErrorCode::MatterCodexFolder`; `ErrorCode::MatterFolderRefused` only from a host before decision record 0022 | no |
| Codex refused: its sandbox can't work in the folder (Windows) | `ErrorCode::MatterFolderNetwork`, `ErrorCode::MatterFolderNoPermissions` | no |
| Matter folder refused (0022) | `ErrorCode::MatterFolderIsDrive`, `ErrorCode::MatterFolderIsHome`, `ErrorCode::MatterFolderIsSystem`, `ErrorCode::MatterFolderUnreadable`, `ErrorCode::MatterFolderIsMatter`, `ErrorCode::MatterFolderInMattersRoot`, `ErrorCode::MatterFolderInClauseoData`, `ErrorCode::MatterFolderInsideMatter`, `ErrorCode::MatterFolderHoldsMatter`, `ErrorCode::MatterFolderTooDeep` (Windows) | no |
| Transport | `ErrorCode::TransportUnauthorized`, `ErrorCode::TransportTooLarge` | no |
| Settings | `ErrorCode::SettingsLocked`, `ErrorCode::SettingsRefused`, `ErrorCode::SettingsKeyStored` | no |
| Agent install (0048) | `ErrorCode::AgentInstallOffline`, `ErrorCode::AgentInstallDiskFull`, `ErrorCode::AgentInstallFailed` | yes |
| Agent install: every file downloaded, the set-up failed (install resume PR) | `ErrorCode::AgentInstallSetupFailed` | yes |
| Agent install (0048) | `ErrorCode::AgentInstallBlocked` | no |
| Sign-in (0048) | `ErrorCode::SigninLinkExpired`, `ErrorCode::SigninPortBusy`, `ErrorCode::SigninFailed` | yes |
| Sign-in (0048) | `ErrorCode::SigninCancelled`, `ErrorCode::SigninNoPlan`, `ErrorCode::SigninDeviceCodeOff`, `ErrorCode::SigninPolicyUnreadable`, `ErrorCode::SigninLoginShared`, `ErrorCode::SigninFirmManaged`, `ErrorCode::SigninKeyInUse`, `ErrorCode::SigninEndpointInUse` | no |
| Update (0037) | `ErrorCode::UpdateFailed` | yes |
| Leave order | `ErrorCode::SigninAgentsStillRunning` | yes |
| Launch while the keys load (0048) | `ErrorCode::AgentKeysLoading` | yes |
| Launch with an unreadable key (0048): its read had not answered in time (`AgentKeyUnreadable`), or the key store answered it with an error, such as a denied permission prompt (`AgentKeyDenied`) | `ErrorCode::AgentKeyUnreadable`, `ErrorCode::AgentKeyDenied` | yes |
| Settings › Tools, Clauseo connectors (what Settings › Connectors was): Sign out, Sign in or a new key (on a Mac) while the keychain refuses the saved sign-in (its read, or the write, or a key's delete, until Clauseo is allowed to use it); nothing was changed, and the connector's own row shows the sign-in could not be read. Remove is never refused for it: case law is forgotten here and listed with `left_in_keychain` (the saved sign-in stays in the keychain) until the next add, sign-out or remove | `ErrorCode::ConnectorKeychainRefused` | yes |
| Open in Word with a path too long for Word (0026, Windows) | `ErrorCode::MatterDocumentPathTooLong` | no |
| A protected name in the matter is a shortcut (Windows, S15 PR4a2) | `ErrorCode::MatterProtectedLink` | no |
| Sandbox set-up refused or failed (0051) | `ErrorCode::SandboxSetupRefused`, `ErrorCode::SandboxSetupFailed` | yes |
| Sandbox set-up needed, or required by the firm and not available (0051) | `ErrorCode::SandboxSetupRequired`, `ErrorCode::SandboxRequired` | no |
| The matter's folder is there without its Clauseo file (the locate-folder flow) | `ErrorCode::MatterFolderNotAMatter` | no |
| The computer's privacy settings keep Clauseo out of the matter's folder (macOS Files and Folders) | `ErrorCode::MatterFolderPermission` | no |
| The matter's folder has a backslash (`\`) in its path, where Claude can't start (macOS, Linux); New matter, Locate and the start screen's Open the folder warn first, with Choose another folder and Create anyway (New matter), Locate anyway (Locate) or Open anyway (start screen) | `ErrorCode::MatterFolderBackslash` | no |
| The agent couldn't open the matter's folder as it started (Claude Code's "Can't access working directory") | `ErrorCode::AgentFolderInaccessible` | yes |
| Sandbox blocked by a Windows setting or security tool, such as its set-up program missing (S15) | `ErrorCode::SandboxBlocked` | no |
| "Allow this site" is turned off, by the firm's policy or in settings (0053) | `ErrorCode::BlocklistOverrideOff` | no |
| "Allow this site" from a notice the host no longer keeps (0053) | `ErrorCode::BlocklistNoticeExpired` | no |
| "Allow this site" that lasts until Clauseo closes, because Clauseo couldn't save it (0053) | `ErrorCode::BlocklistAllowNotSaved` | no |
| Removing an allowed site that is blocked again until Clauseo closes, because Clauseo couldn't save that (0053) | `ErrorCode::BlocklistRevokeNotSaved` | no |
| Safe workspace still cleaning up after an earlier session, its stop or sweep not done after 15 s (S15) | `ErrorCode::SandboxCleaningUp` | yes |
| Word blackline: no Word tool, or not a Word document | `ErrorCode::BlacklineNoWordTool`, `ErrorCode::BlacklineNotWord` | no |
| Word blackline failed (the compare or its view) | `ErrorCode::BlacklineFailed` | yes |
| Word blackline refused by stetdoc: a table inside a table, a compare it refused, a version it can't read, one too large, or a view in a format Clauseo doesn't know | `ErrorCode::BlacklineNestedTable`, `ErrorCode::BlacklineCannotCompare`, `ErrorCode::BlacklineNotReadable`, `ErrorCode::BlacklineTooLarge`, `ErrorCode::BlacklineFormatUnknown` | no |
| Tracked changes: no stetdoc, a file that is not a Word document, or a list that went stale | `ErrorCode::WordStetdocMissing`, `ErrorCode::WordNotDocx`, `ErrorCode::WordRevisionsStale` | no |
| Tracked changes: a decision naming a change whose id another change in the file shares (unique by the standard, reused by a tool or a hand edit); the bar says to decide it in Word and nothing is written | `ErrorCode::WordChangeIdShared` | no |
| Word page: a decision or a comment write whose change or thread is not what the file lists for it (the page showed one thing, the bytes hold another); the bar says so, nothing is written, and the page draws the file again | `ErrorCode::WordNotAsShown` | no |
| Tracked changes: a file over Clauseo's 512,000,000-byte cap or one of stetdoc's limits (size, entries, compression ratio, XML size or depth); the pane says the file is too large in place of the list | `ErrorCode::WordTooLarge` | no |
| Settings › Skills, Add a skill: the folder picked holds no `SKILL.md`; the pane says so and adds nothing | `ErrorCode::SkillNoSkillMd` | no |
| Settings › Skills, Add a skill: the skill could not be read, is too large or breaks a pack rule; the pane says it can't be added and adds nothing | `ErrorCode::SkillInvalid` | no |
| Skills and Connectors: the skill or tool changed is no longer there (removed meanwhile); the list reads again and nothing changed | `ErrorCode::AddonUnknown` | no |
| Skills and Connectors: a built-in skill or tool cannot be removed or re-scoped (nor, for now, a built-in skill switched per matter); nothing changed | `ErrorCode::AddonBuiltIn` | no |
| Add a skill from a link or skills.sh: the download failed (offline, a proxy, or the site failed); the dialog says so and offers to try again | `ErrorCode::SkillDownloadFailed` | yes |
| Add a skill from a link or skills.sh: that name or link has no skill; the dialog says so and adds nothing | `ErrorCode::SkillNotFound` | no |
| Add a skill: the download, the archive or each skill in it is over its size cap; the dialog says it is too big and adds nothing | `ErrorCode::SkillTooBig` | no |
| Add a skill: the preview is over 30 minutes old (or Clauseo restarted); the dialog asks to preview again | `ErrorCode::SkillPreviewExpired` | no |
| Tracked changes: stetdoc failed or timed out | `ErrorCode::WordEditFailed` | yes |
| Offline mid-answer (D-050): only while the window says offline (`HostCommand::SetNetwork`) and the host's probe of the agent's service can't get through either; the answer so far stays, the stop line says so and offers Try again | `ErrorCode::AgentOffline` | yes |
| The agent's service had a problem on its side and the agent gave up on the turn (#1030; codex-acp's `internal_error`, `provider_error`, `overloaded`): the answer so far stays, the stop line names the agent ("ChatGPT had a problem on its side. Try again.") and offers Try again, never Restart or a time mark; the queue is held | `ErrorCode::AgentServiceError` | yes |
| The agent sent nothing for 5 minutes while answering, with no tool running and no question waiting (D-050's backstop: a blocked network the host's probe could not see): the answer so far stays, the stop line names the agent ("Claude stopped answering. Try again.") and offers Try again, never Restart or a time mark; the queue is held | `ErrorCode::AgentQuiet` | yes |
| The agent couldn't get through to its service while the computer seemed online (the service, a proxy or a firewall refused, timed out or blocked it): the answer so far stays, the stop line names the agent ("Clauseo couldn't reach Claude. The answer so far is kept. Try again. If this keeps happening, ask your firm's IT.") and offers Try again, never Restart or a time mark; the queue is held | `ErrorCode::AgentUnreachable` | yes |
| The agent didn't start: it answered a start request (`initialize`, `session/new`, `session/load`) with an error naming a connection failure (or went silent past its bound), the window says the computer is offline, and the host's own probe of the agent's service didn't get through either; the line names the agent ("You're offline, so Claude didn't start. Try again when you're back online. Your question is kept.") and the question goes back into the field. Without the probe's word, the same error is `ErrorCode::AgentLaunchFailed` | `ErrorCode::AgentStartOffline` | yes |
| A start failed on its connection while the window says the computer is online, and the host's probe couldn't reach the agent's service (a slow connection, a firm's network): the line names the agent ("Claude didn't start, because Clauseo couldn't reach Claude from this computer, though it's online. …"); the question goes back to the field and Restart is offered | `ErrorCode::AgentStartUnreachable` | yes |
| The agent answered the question with an error no other code reads (a JSON-RPC error to `session/prompt`, or Codex giving up on a connection the host doesn't read as offline): the answer so far stays, the stop line names the agent ("Claude stopped with an error. Try again.") and offers Try again, never Restart or a time mark | `ErrorCode::AgentAnswerFailed` | yes |
| The agent's session offered no mode Clauseo runs it in: the line says what `ErrorCode::AgentUnsupportedVersion` says ("This version of Claude Code doesn't work with Clauseo.") | `ErrorCode::AgentModeMissing` | no |
| The agent didn't accept the lawyer's own mode or setting change on a running session (it answered with an error); nothing changed: the line names the agent ("Claude didn't accept that change. Try again.") | `ErrorCode::AgentSettingRefused` | yes |
| The computer refused to run the agent's program (permission, policy or antivirus): the line names the agent, and on Windows points to Windows Security's Protection history ("This computer stopped a program Claude needs from starting, so Claude didn't start. …"); the Mac's line says "allow it there"; the question goes back to the field and Restart is offered | `ErrorCode::AgentProgramBlocked` | no |
| The agent's program is missing from this computer: the line names the agent and says to reopen Clauseo and choose Install ("A program Claude needs is missing from this computer, so Claude didn't start. Quit Clauseo and open it again, then choose Install when Clauseo offers it. Your question is kept."); no Restart, which can't put the program back | `ErrorCode::AgentProgramMissing` | no |
| A question whose text is over 6 MiB (`MAX_PROMPT_TEXT_BYTES`, counted as JSON-escaped bytes), or, to a ChatGPT conversation, over Codex's own 1,048,576 characters (`codex_input.rs`, checked by the host only): the composer checks the 6 MiB cap when Ask is pressed and sends nothing; a command that reaches the host anyway gets the code too; the working line says so and the draft is kept | `ErrorCode::PromptTooLong` | no |
| Settings › Tools: a server the form can't save as it is (a name, the program's path, the URL, a header or variable name), or a server no longer there; the firm's list is `ErrorCode::SettingsLocked` | `ErrorCode::McpNameEmpty`, `ErrorCode::McpNameTaken`, `ErrorCode::McpNameReserved`, `ErrorCode::McpNameInvalid`, `ErrorCode::McpCommandInvalid`, `ErrorCode::McpCommandNotFound`, `ErrorCode::McpUrlInvalid`, `ErrorCode::McpHeaderNameInvalid`, `ErrorCode::McpEnvNameInvalid`, `ErrorCode::McpServerUnknown` | no |
| Settings › Tools: the keychain didn't save a value, so the server is as it was | `ErrorCode::McpSecretStoreFailed` | yes |
| Settings › Tools: the lawyer chose Cancel in the confirm before a program was added or changed, so nothing was saved | `ErrorCode::McpSaveDeclined` | no |
| Settings › Tools: an import's servers are too long to show whole in one confirm, so nothing was imported | `ErrorCode::McpImportTooLarge` | no |
| Settings › Tools: a tool's browser sign-in didn't finish (its sign-in service could not be reached or refused it, the browser did not open, or the sign-in timed out); its row says so and offers Sign in again | `ErrorCode::McpSignInFailed` | yes |
| Settings › Tools: a tool's sign-in service takes only apps it already knows, so Clauseo can't sign in to it; its row says so and offers no Sign in | `ErrorCode::McpSignInUnsupported` | no |
| Settings › Tools: a suggested program's install didn't finish (a download failed, npm or pip failed, the disk was full, or it took over 10 minutes); its card says so and offers Add again, and nothing was saved | `ErrorCode::McpInstallFailed` | yes |
| Settings › Tools: a suggested program needs Clauseo's own Node or Python, which this computer doesn't have yet (an agent's set-up installs it); its card says so, and nothing was installed or saved | `ErrorCode::McpRuntimeMissing` | yes |
| Versions: Restore of one document whose name is now a folder, or whose folder is now a file; nothing was written; the dialog says so when Restore finds it (the band, when the preview does), naming the folder or file in the way (`HostError::files`) | `ErrorCode::MatterFileFolderClash` | no |
| A message naming another agent while the conversation's agent may still be working in the background (a command it left running, or a call in flight): nothing was sent, the draft is kept, and the line says to send again once that work ends | `ErrorCode::ThreadBackgroundWork` | yes |
| A message moving the conversation to another agent whose context has no room for any of the earlier conversation: the turn failed before anything was sent, the conversation stays with its agent, and the step card says so | `ErrorCode::PromptHandoffTooLong` | no |
| Bringing a file or folder into the matter: the preview is out of date (over 10 minutes old, used, or Clauseo restarted) or something changed since (its copy's name is taken, the source is gone or refused now, or a file in it is another since the copy's check); nothing was copied, and the line over the composer says so and to try again | `ErrorCode::MatterBringInStale` | no |
| Bringing a file or folder into the matter: the copy failed part way (no space, no permission, or a name taken after some copies were in place). What came in before stays, and `HostError::files` names it: the line over the composer says "Brought in 2 of 3: “Lease.pdf”, “Exhibits”. Clauseo couldn't copy the rest." and a drop's copies are named at the field's end; when nothing came in, the line says the copy failed and to try again. No Try again button: the lawyer drops or pastes again | `ErrorCode::MatterBringInFailed` | yes |
| Bringing a file or folder into the matter: the lawyer chose Cancel in the desktop's confirm; nothing was copied, and the line over the composer goes back to what the field's words ask for, with nothing said | `ErrorCode::MatterBringInDeclined` | no |
| Bringing old chats over (Settings › Bring over from other apps): the list of chats is out of date (over 30 minutes old, or Clauseo restarted); nothing was written, and the page lists the chats again for the lawyer to pick | `ErrorCode::ChatsPreviewExpired` | no |
| A code from a newer Clauseo | `ErrorCode::Unknown` | no |

A failed turn shows its code from `turn_failed` on the step card (section 3).

## 10. Planned, not in this protocol yet

These arrive later as additive events and commands.

| State | Type and variant | Data the screen gets |
|---|---|---|
| Onboarding: welcome | planned: the `agents` crate | nothing downloads yet: each agent's size (`AgentInstallProgress` `Missing { download_bytes }`) |
| Onboarding: choose the agent | planned: the `agents` crate | the two agents with their sizes, an API key or an account the firm provides; choosing one (`InstallAgent`, no confirm) or signing in to it starts its download (0033, "When an install starts") |
| Onboarding: sign in, waiting, cancelled, timed out, no plan, network failure | planned: the `agents` crate | sign-in progress and its failure |
| Onboarding: matter protection, sandbox unavailable | planned: the `sandbox` crate | the protection level; the ask-before-each-change fallback |
| Onboarding: first matter, folder unreadable | planned: the `agents` crate (flow); `ErrorCode::MatterFolderUnreadable` exists | folder state |
| Onboarding: first question, sign-in expired | planned: the `agents` crate; `ErrorCode::AgentAuthRequired` exists | example prompts from the matter's files |
| Protection status: protected | planned: the `sandbox` crate | the protection level, what the agent can reach |
| Protection status: Not protected | planned: the `sandbox` crate | the matter runs without the sandbox; persistent on the matter |
| One-time explanation of Not protected | planned: the `sandbox` crate | shown once per machine |
| Denial card: a blocked web domain | planned: the `sandbox` crate | the domain; allowing it |
| Denial card: a blocked folder | planned: the `sandbox` crate | the path; allowing it restarts the agent and resumes the thread |
| Agent download progress | planned: the `agents` crate | percent, failure |
| Resuming after an idle stop | planned: the `agents` crate | the thread; `ThreadStatus::IdleStopped` is section 1 |
