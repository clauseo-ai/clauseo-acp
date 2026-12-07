// The words for every error the host can return, chosen by its code and never its message (the message is for logs):
// one map from code to words. They stand on the working line after a refused send, and beside Undo after a refused undo.
// Each says what happened in plain words, and what stays kept where that is true. As in words.ts the English is the
// key, the exact string on screen. The Hindi is a specialist's draft, waiting for a Hindi-speaking lawyer: the formal
// आप, the danda, Western digits, English names in Latin script. Nothing here says मैं, पेंसिल, स्याही, चरण or कदम.
import type { Lang, Platform } from "./display.ts";
import type { ErrorCode } from "./words-errors-code.ts";
import { wordsOf } from "./words-core.ts";
import { BACKSLASH, backslashKey, byAgent, type BackslashPlace } from "./words-errors-backslash.ts";
import { PROGRAM_BLOCKED, PROGRAM_MAC, PROGRAM_MISSING } from "./words-errors-program.ts";
import { MATTER_WORDS } from "./words-errors-matter.ts";
import { refusedKey, type RefusedDetail } from "./words-errors-refused.ts";
import { writtenKey } from "./words-errors-written.ts";
import { START_UNREACHABLE } from "./words-errors-start.ts";
import { th } from "./words-thread.ts";
import type { HI } from "./words-errors.hi.ts";
import type { VersionKey } from "./words-versions.ts";

export type { ErrorCode };

/** The thread's own sentence for an answer cut short: its Hindi lives in words-thread.ts, once. */
const STOPPED = "The answer stopped. Your question and the answer so far are kept." as const;

/** The Word blackline's sentences, said in Versions over the sheet: their words live in words-versions.ts, once, and
 * the copy review registers them there (UC-114, UC-115). */
export const MARK_KEYS = [
  "Clauseo's Word tool is missing. Reinstall Clauseo to see the marked-up changes.",
  "The changes in this document couldn't be marked up.",
  "Clauseo couldn't compare these two versions because of a table inside a table. Open both in Word to compare them.",
  "Clauseo couldn't compare these two versions. Open both in Word to compare them.",
  "Clauseo couldn't read one of these versions. It may be damaged, or it may not be a Word document.",
  "This document is too large to mark up. Open both versions in Word to compare them.",
  "This version of Clauseo can't mark up these changes. Update Clauseo to see them.",
] as const satisfies readonly VersionKey[];
type MarkKey = (typeof MARK_KEYS)[number];
const isMark = (key: ErrorKey): key is MarkKey => (MARK_KEYS as readonly string[]).includes(key);

/** Every error sentence, in English. */
export type ErrorKey = keyof typeof HI | typeof STOPPED | MarkKey;

/** matter.folder_permission's button on the Mac, which opens macOS's Files and Folders privacy pane, and the line under
 * it (room/thread/privacy-settings.tsx). Settled by the orchestrator (2026-11-10); copy review pending. */
export const PRIVACY_KEYS = {
  button: "Open Privacy settings",
  line: "Turn on access for Clauseo, then ask again.",
} as const satisfies Record<string, ErrorKey>;

/** Codes still on the wire whose words are retired: they read as a code this version doesn't know ("unknown", as
 * internal reads). signin.endpoint_in_use sent the lawyer to a firm's address in Settings, Plans, which no longer has
 * one; only a hand-set address in testing reaches it (IT sweep). */
export type WordlessCode = "signin.endpoint_in_use";

/** A code that has its own sentence. */
export type WordedCode = Exclude<ErrorCode, WordlessCode>;

/** One sentence per code, in English; none for a WordlessCode. */
export const ERROR_WORDS: Record<WordedCode, ErrorKey> = {
  internal: "Something went wrong inside Clauseo.",
  "command.invalid": "Clauseo couldn't take that request as it was.",
  "command.conflict": "That request clashes with one already made, so nothing changed.",
  "command.unknown_matter": "This matter is no longer in Clauseo.",
  "command.unknown_thread": "This conversation is no longer in Clauseo.",
  "thread.turn_running": "Wait for the answer to finish, or stop it.",
  "thread.interrupted": STOPPED,
  "thread.turn_not_queued": "The answer to that question has already started or finished.",
  "thread.queue_full": "Too many questions are waiting in this conversation.",
  "permission.not_pending": "That request was already answered, or it has expired.",
  "permission.unknown_option": "That answer wasn't one of the choices offered.",
  "elicitation.not_pending": "That question was already answered, or it has expired.",
  "elicitation.invalid_values": "Those answers don't fit the question.",
  "agent.launch_failed": "Claude didn't start. Try again. Your question is kept.",
  "agent.exited": STOPPED,
  "agent.protocol_error": "Claude sent something Clauseo can't read.",
  "agent.auth_required": "Sign in with Claude first. Your question is kept.",
  "agent.unsupported_version": "This version of Claude Code doesn't work with Clauseo.",
  "store.disk_full": "The computer's disk is full. Free some space, then try again.",
  "store.corrupt": "Clauseo couldn't read back its saved data.",
  "store.io": "Clauseo couldn't read or write its data. Try again.",
  "store.locked": "Clauseo is already open in another window.",
  "store.newer_version": "This data comes from a newer version of Clauseo.",
  ...MATTER_WORDS,
  "transport.unauthorized": "That wasn't allowed, so nothing changed.",
  "transport.too_large": "That is too large to send.",
  "settings.locked": "Your firm manages that setting, so it can't be changed.",
  "settings.refused": "Clauseo couldn't save that setting. Your settings are as they were.",
  "settings.key_stored":
    "A key is already kept on this computer. To change it, open Settings, then Plans.",
  "signin.login_shared":
    "Clauseo is using the ChatGPT login already on this computer. To change it, choose 'Stop using it here', then sign in.",
  "signin.firm_managed":
    "Questions go through your firm's own account, so there's nothing to sign in to here.",
  "signin.key_in_use":
    "Clauseo is using your API key. To sign in with your plan instead, open Settings, then Plans, and remove the key.",
  "agent.install_offline": "You're offline. Setting up waits for the connection.",
  "agent.install_blocked": "Your network is blocking the download.",
  "agent.install_disk_full": "There isn't enough free space on this computer for the download.",
  "agent.install_failed": "Setting up didn't finish. Try again.",
  // provisional (install resume PR): copy review and Hindi review are the app's
  "agent.install_setup_failed":
    "Claude was downloaded, but setting it up didn't finish. Try again.",
  "signin.cancelled": "Sign-in was cancelled.",
  "signin.link_expired": "The sign-in link expired. Try again.",
  "signin.no_plan": "This account has no plan that works with Clauseo.",
  "signin.device_code_off": "Sign-in with a code is turned off for this ChatGPT account.",
  "signin.port_busy": "Another program on this computer is using ChatGPT's sign-in.",
  "signin.failed": "Sign-in didn't finish. Try again.",
  "signin.policy_unreadable":
    "Clauseo can't read your firm's sign-in settings, so it won't sign in until they can be read.",
  "agent.guard_missing": "Clauseo can't start Claude safely here. Reinstall Clauseo.",
  "update.failed": "The update didn't install. Try again.",
  "signin.agents_still_running": "Clauseo is still finishing. Try again in a moment.",
  "agent.keys_loading": "Clauseo is still starting. Try again in a moment.",
  "agent.key_unreadable":
    "Clauseo couldn't check for a saved API key in time. If this computer asks for permission, allow it, then try again.",
  // the keychain refused an API key's read, save or removal (a denied or cancelled prompt, a locked keychain; decision
  // record 0048; stage E's keychain row on the Mac): its own line, never "in time". The Mac's line; Windows' and Linux's
  // is KEY_DENIED_ELSEWHERE (U3-err-agent.key_denied.windows_linux). Provisional
  "agent.key_denied":
    "Your Mac's keychain didn't let Clauseo read, save or remove the API key. Press Allow on Your keychain, then choose Always Allow.",
  "matter.document_path_too_long":
    "This file's path is too long for Word. Move the matter's folder nearer the top of the drive, or shorten its folder names.",
  // provisional: the item's path joins it once PR6 carries it as a field
  "matter.protected_link":
    "A file in this matter's folder is a shortcut. Clauseo can't protect a shortcut, so it won't answer in this matter until it's gone. Move or delete it, then ask again.",
  // provisional (app track, Rohan's batch review): the sandbox's four (decision record 0051), in
  // design B's "Safe workspace" words
  "sandbox.setup_refused":
    "Windows didn't get permission for the change Clauseo asked it to approve, so nothing changed. Try again, and choose Yes when Windows asks.",
  "sandbox.setup_failed": "The Safe workspace couldn't be set up on this computer. Try again.",
  "sandbox.setup_required":
    "Clauseo can't answer here until the Safe workspace is set up on this computer. Your question is kept.",
  "sandbox.required":
    "Your firm requires the Safe workspace, and this computer can't provide it, so Clauseo can't answer here.",
  // provisional (app track, Rohan's batch review): in design B's "Safe workspace" words
  "sandbox.blocked":
    "Clauseo can't use the Safe workspace on this computer: a Windows setting or security software is blocking it, so nothing was started. Settings › Safe workspace says what to do.",
  // provisional (stage E, Rohan's batch review): "Allow this site" refused while the firm's policy forbids overriding
  // the unsafe-site list (decision record 0053)
  "blocklist.override_off":
    "Your firm has turned off allowing sites on Clauseo's unsafe-site list, so this site stays blocked.",
  // provisional (stage E, Rohan's batch review): "Allow this site" from a blocked-site notice the host no longer
  // keeps (decision record 0053)
  "blocklist.notice_expired":
    "This notice has expired. Open the site again, then allow it from the new notice.",
  // provisional (stage E, Rohan's batch review): "Allow this site" that lasts until Clauseo
  // closes, because the host couldn't save it (decision record 0053)
  "blocklist.allow_not_saved":
    "This site is allowed until Clauseo closes. Clauseo couldn't save the change, so it will be blocked again next time Clauseo opens.",
  // provisional (stage E, Rohan's batch review): "Remove" of an allow that lasts until
  // Clauseo closes, because the host couldn't save that (decision record 0053)
  "blocklist.revoke_not_saved":
    "This site is blocked again until Clauseo closes. Clauseo couldn't save the change, so it may be allowed again next time Clauseo opens.",
  // provisional (sandbox track, for the app thread to replace): a launch refused while an earlier
  // session's clean-up is still running (decision record 0049); retryable
  "sandbox.cleaning_up":
    "Clauseo is still tidying up the Safe workspace after it last closed. Try again in a moment. Your question is kept.",
  // provisional (UC-114, UC-115): the Word blackline's refusals, as Versions says them over the sheet
  "blackline.no_word_tool":
    "Clauseo's Word tool is missing. Reinstall Clauseo to see the marked-up changes.",
  "blackline.not_word": "The changes in this document couldn't be marked up.",
  "blackline.failed": "The changes in this document couldn't be marked up.",
  // provisional: the Word tool's own refusals (stetdoc's error codes), none of which another try mends
  "blackline.nested_table":
    "Clauseo couldn't compare these two versions because of a table inside a table. Open both in Word to compare them.",
  "blackline.cannot_compare":
    "Clauseo couldn't compare these two versions. Open both in Word to compare them.",
  "blackline.not_readable":
    "Clauseo couldn't read one of these versions. It may be damaged, or it may not be a Word document.",
  "blackline.too_large":
    "This document is too large to mark up. Open both versions in Word to compare them.",
  "blackline.format_unknown":
    "This version of Clauseo can't mark up these changes. Update Clauseo to see them.",
  // provisional (English settled by the orchestrator): a Word file's tracked changes, accepted or rejected from its
  // tile on the wall (room/word/changes-pane.tsx); edit_failed's line stands beside Try again
  "word.stetdoc_missing":
    "Clauseo's Word tool is missing. Reinstall Clauseo to accept or reject changes.",
  "word.revisions_stale":
    "This file changed after the list was made, so nothing was accepted or rejected. The list now shows its current changes.",
  "word.not_docx":
    "Clauseo can't read the tracked changes in this file. It may be damaged, or it may not be a Word document.",
  "word.edit_failed": "Clauseo couldn't save your decision. The file is as it was.",
  // provisional (UC-280, UC-281): a file over Clauseo's size cap or one of the Word tool's limits; never the damaged
  // or not-Word line, which stays for files the tool can't read
  "word.too_large": "This file is too large for Clauseo to show its tracked changes.",
  // the connection dropped mid-answer (D-050); provisional, with Try again under the answer
  "agent.offline":
    "You're offline, so the answer stopped. The answer so far is kept. Try again when you're back online.",
  // a question over the host's cap on a prompt's text (MAX_PROMPT_TEXT_BYTES): refused by the host, or by the composer
  // before it sends; the draft stays in the field. Settled by the orchestrator (2026-11-11)
  "prompt.too_long":
    "This question is too long to send. Save the text as a file in the matter's folder, then ask about it. Your words are kept.",
  // a skill Settings › Skills couldn't add: Skills says no_skill_md in its own words; anywhere else, the settings
  // window's failure line
  "skill.no_skill_md": "Clauseo couldn't save that setting. Your settings are as they were.",
  "skill.invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "addon.unknown": "Clauseo couldn't save that setting. Your settings are as they were.",
  "addon.built_in": "Clauseo couldn't save that setting. Your settings are as they were.",
  // adding a skill from a link, a zip or skills.sh (decision record 0040, "Adding from a link"); retryable
  "skill.download_failed":
    "Clauseo couldn't download that skill. Check the link or your connection, then try again.",
  "skill.not_found":
    "There's nothing at that link or name. Check it against the page you copied it from.",
  "skill.too_big": "That skill is too big to add. Ask whoever shared it for a smaller one.",
  "skill.preview_expired": "This preview is out of date. Look again to see what it holds now.",
  // the lawyer's MCP servers (Settings › Tools): the Tools form says each in its own words; anywhere else,
  // the settings window's failure line
  "mcp.name_empty": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.name_taken": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.name_reserved": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.name_invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.command_invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.command_not_found": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.url_invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.header_name_invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.env_name_invalid": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.secret_store_failed": "Clauseo couldn't save that setting. Your settings are as they were.",
  "mcp.server_unknown": "Clauseo couldn't save that setting. Your settings are as they were.",
  // Cancel in the native confirm before a server is added or what it starts changes
  "mcp.save_declined": "You chose Cancel, so nothing was saved.",
  // the agent's service had a problem on its side and the agent gave up on the turn (#1030): Try again under the
  // answer, never Restart. ChatGPT's sentence approved (orchestrator, 2026-11-12); Claude's derived from it
  "agent.service_error": "Claude had a problem on its side. Try again.",
  // the agent sent nothing for 5 minutes while answering, with no tool running and no question waiting, so the host
  // ended the turn (D-050's backstop): Try again under the answer so far, never Restart. English approved (orchestrator,
  // 2026-11-13); the Hindi is provisional
  "agent.quiet": "Claude stopped answering. Try again.",
  // the agent couldn't get through to its service while the computer seemed online (offline truth): Try again under
  // the answer, never Restart; provisional
  "agent.unreachable":
    "Clauseo couldn't reach Claude. The answer so far is kept. Try again. If this keeps happening, ask your firm's IT.",
  // a tool's browser sign-in (Settings › Tools): it didn't finish, or the tool's sign-in service takes no new app
  "mcp.sign_in_failed": "The sign-in didn't finish. Try again.",
  "mcp.sign_in_unsupported":
    "This tool's sign-in takes only apps it already knows, so Clauseo can't sign in to it.",
  // an import whose servers are too long to show whole in one confirm: nothing was added
  "mcp.import_too_large":
    "There are too many tools to import at once, so nothing was imported. Add them one at a time.",
  // a suggested program tool's install that didn't finish (a download, npm or pip, the disk, the time), or that needs
  // Clauseo's own Node or Python, which an agent's set-up installs: nothing was added. Provisional
  "mcp.install_failed": "This tool didn't install. Try again.",
  "mcp.runtime_missing":
    "This tool needs a part of Clauseo that isn't set up on this computer yet. Try again once Clauseo finishes setting up.",
  // the agent didn't start: its start request failed on its connection and the host's probe didn't get through either
  // (before-launch item 3); Try again once online, the question back in the field. Provisional
  "agent.start_offline":
    "You're offline, so Claude didn't start. Try again when you're back online. Your question is kept.",
  // the agent answered the question with an error no other code reads (before-launch item 3): Try again under the
  // answer so far, never Restart, as agent.service_error. Provisional
  "agent.answer_failed": "Claude stopped with an error. Try again.",
  // the agent's session offered no mode Clauseo runs it in: as agent.unsupported_version says it, a version Clauseo
  // doesn't support (before-launch item 3)
  "agent.mode_missing": "This version of Claude Code doesn't work with Clauseo.",
  // the agent answered the lawyer's own mode or setting change with an error; nothing changed (before-launch item
  // 3). Provisional
  "agent.setting_refused": "Claude didn't accept that change. Try again.",
  // the host didn't start Claude: the matter folder's path has a backslash, on macOS or Linux, where Claude Code can't
  // start. Try again under the turn once the folder is renamed. Draft English (Rohan to approve); Hindi provisional
  "matter.folder_backslash": BACKSLASH.finder.own.claude,
  // Claude couldn't open the matter folder as it started ("Can't access working directory"): Try again, never
  // Restart. Draft English (Rohan to approve); Hindi provisional
  "agent.folder_inaccessible":
    "Claude couldn't open the matter's folder. Check that it's still there and hasn't been renamed, then Try again.",
  // provisional (U3-err-agent.program_blocked, .program_missing): the computer refused to run the agent's program, or
  // it is missing, so the agent didn't start; the Mac's blocked line is words-errors-program.ts's, the other agents'
  // lines are in PLANNED
  "agent.program_blocked": PROGRAM_BLOCKED.claude,
  "agent.program_missing": PROGRAM_MISSING.claude,
  // Versions' Restore of one paper whose name is now a folder, or whose folder is now a file: nothing was written
  "matter.file_folder_clash":
    "Clauseo can't restore this document: a folder now has its name, or the folder it was in is now a file. Nothing has changed. Rename or move that folder or file, then try again.",
  // Clauseo couldn't prepare the agent's own folder (its home) before starting it: Try again under the turn, and
  // Restart where agent.launch_failed has it. App-track English; copy review pending, Hindi later
  "agent.home_failed":
    "Claude didn't start, because Clauseo couldn't set up the folder it keeps for Claude on this computer. Your question is kept. If Try again doesn't help, quit Clauseo and open it again. If it keeps happening, show this to whoever looks after this computer.",
  // provisional (U3-err-agent.start_unreachable): online, Clauseo couldn't reach the agent at its start
  "agent.start_unreachable": START_UNREACHABLE.claude,
  // provisional (U3-err-connector.keychain_refused): the keychain refused Case Law's saved sign-in on a Sign in, Sign
  // out or Add key (Mac only), so nothing changed; while the keychain row needs allowing, the pointer stands in its place
  "connector.keychain_refused":
    "Your Mac's keychain didn't let Clauseo use your saved case-law sign-in, so nothing changed. Press Allow on Your keychain, then choose Always Allow, and try again.",
  // U3-err-thread.background_work: a message naming another agent while this conversation's agent may still be
  // working in the background, refused before it was taken, the words and the held agent kept (issue 4a). The line
  // with nothing running; with an answer running it is BACKGROUND_RUNNING (backgroundWorkWords). {name} is the agent.
  // Provisional
  "thread.background_work":
    "Your message wasn't sent, because Clauseo is still finishing work it started in the background. Your message and your pick are kept. Wait for it to finish, then send again.",
  // U3-err-prompt.handoff_too_long: a message moving the conversation to another agent left no room even for the handover's header: its turn
  // failed, nothing reached the agent, no move (issue 4a); the question goes back into an empty field. Provisional
  "prompt.handoff_too_long":
    "Your message didn't go to the other plan, because this conversation is too long to hand over. The conversation stays where it is. To ask the other plan, start a new conversation with it and send your message there. To stay, send it here again.",
  // bringing a file or folder in from outside the matter (room/bring-in): the preview is out of date or something
  // changed since, so nothing was copied; the copy failed part way; the lawyer chose Cancel in the native confirm,
  // which the room shows no line for. Provisional
  "matter.bring_in_stale":
    "Something changed since Clauseo looked, so nothing was brought in. Try again.",
  "matter.bring_in_failed":
    "Clauseo couldn't finish copying it into the matter. The computer may be out of space, or the original couldn't be read. Try again.",
  "matter.bring_in_declined": "Nothing was brought in.",
  // bringing old chats over from other apps (settings/sections/bring-over): the list is over 30 minutes old
  "chats.preview_expired":
    "This list of chats is out of date. Look again to see what the file holds now.",
  // a change in a Word file whose id another change shares (decision record 0068): the page names one, the file two
  "word.change_id_shared":
    "This change has the same number as another change in the file, so Clauseo can't accept or reject it on its own. Open the file in Word to decide it.",
  // a write from the Word page whose change or thread is not what the file holds (decision record 0068)
  "word.not_as_shown": "What was shown isn't what the file holds now, so nothing was written.",
  // a code from a newer Clauseo: as internal reads, since this version can say nothing truer
  unknown: "Something went wrong inside Clauseo.",
};

/** agent.key_denied off the Mac (errorWords, by its place's platform): no keychain row to allow there, so the old
 * meaning, the key couldn't be read, saved or removed. Provisional (U3-err-agent.key_denied.windows_linux). */
export const KEY_DENIED_ELSEWHERE =
  "Clauseo couldn't read, save or remove the API key on this computer. Try again. If it keeps happening, show this to whoever looks after this computer." satisfies ErrorKey;

/** Codes the app gives itself, never the host, so outside ErrorCode: an answer's link, or Versions' Open now, to a
 * paper the matter's folder no longer holds (room/open.ts). */
export const APP_ERROR_WORDS = {
  "paper.not_in_folder": "This document is no longer in the matter's folder.",
} as const satisfies Record<string, ErrorKey>;

const own = wordsOf("errors");
/** Versions' words, read from the shared list rather than words-versions.ts, which stays out of the room's first
 * load (first-load.test.ts). */
const versions = wordsOf("versions");

/** thread.background_work's line while an answer runs and Stop shows (U3-err-thread.background_work.running). */
export const BACKGROUND_RUNNING =
  "Your message wasn't sent, because Clauseo is still finishing work it started. Your message and your pick are kept. Press Stop to end it, or wait for it to finish, then send again.";

/** thread.background_work's line while the agent waits on the lawyer's answer to a permission request
 * (U3-err-thread.background_work.permission) or to its question (.question): the host refuses a switch then too
 * (switch.rs), and waiting would never end it. */
export const BACKGROUND_PERMISSION =
  "Your message wasn't sent, because Clauseo is waiting for you to answer its request. Your message and your pick are kept. Answer Clauseo's request first, then send again.";
export const BACKGROUND_QUESTION =
  "Your message wasn't sent, because Clauseo is waiting for your answer to its question. Your message and your pick are kept. Answer Clauseo's question first, then send again.";

/** thread.background_work's line for the conversation's agent: while it waits on the lawyer (`asks`), answer it
 * first; with an answer running (Stop shows), Stop or wait; with nothing running, the work is in the background, so
 * wait. Names the plan, the agent's own name for one of no kind, else "the agent". */
export function backgroundWorkWords(
  lang: Lang,
  running: boolean,
  agent?: AgentName,
  asks: "permission" | "question" | null = null,
): string {
  const named =
    agent === undefined || agent.kind === "claude"
      ? "Claude"
      : agent.kind === "codex"
        ? "ChatGPT"
        : (agent.name?.trim() ?? "");
  const name = named !== "" ? named : lang === "hi" ? "एजेंट" : "the agent";
  const key =
    asks === "permission"
      ? BACKGROUND_PERMISSION
      : asks === "question"
        ? BACKGROUND_QUESTION
        : running
          ? BACKGROUND_RUNNING
          : ERROR_WORDS["thread.background_work"];
  return own(lang, key as keyof typeof HI, { name });
}

/** An error sentence in the language. */
export function errorSentence(lang: Lang, key: ErrorKey): string {
  if (key === STOPPED) return th(lang, key);
  return isMark(key) ? versions(lang, key) : own(lang, key);
}

/** The codes whose sentence names Claude, with their sentence for a thread on the ChatGPT plan, for an agent of no kind
 * by its name (`{name}`), and for one with no name at all. */
const PLANNED: Partial<
  Record<WordedCode, { chatgpt: ErrorKey; named: ErrorKey; nameless: ErrorKey }>
> = {
  "agent.launch_failed": {
    chatgpt: "ChatGPT didn't start. Try again. Your question is kept.",
    named: "{name} didn't start. Try again. Your question is kept.",
    nameless: "The AI didn't start. Try again. Your question is kept.",
  },
  "agent.protocol_error": {
    chatgpt: "ChatGPT sent something Clauseo can't read.",
    named: "{name} sent something Clauseo can't read.",
    nameless: "The AI sent something Clauseo can't read.",
  },
  // provisional (before-launch item 3), as ERROR_WORDS' sentence
  "agent.answer_failed": {
    chatgpt: "ChatGPT stopped with an error. Try again.",
    named: "{name} stopped with an error. Try again.",
    nameless: "The AI stopped with an error. Try again.",
  },
  // agent.unsupported_version's sentences, the same words (before-launch item 3)
  "agent.mode_missing": {
    chatgpt: "This version of Codex doesn't work with Clauseo.",
    named: "This version of {name} doesn't work with Clauseo.",
    nameless: "This version of the AI doesn't work with Clauseo.",
  },
  // provisional (before-launch item 3), as ERROR_WORDS' sentence
  "agent.setting_refused": {
    chatgpt: "ChatGPT didn't accept that change. Try again.",
    named: "{name} didn't accept that change. Try again.",
    nameless: "The AI didn't accept that change. Try again.",
  },
  // provisional (see ERROR_WORDS); agent.program_blocked's Mac lines are words-errors-program.ts's
  "agent.program_blocked": {
    chatgpt: PROGRAM_BLOCKED.chatgpt,
    named: PROGRAM_BLOCKED.named,
    nameless: PROGRAM_BLOCKED.nameless,
  },
  "agent.program_missing": {
    chatgpt: PROGRAM_MISSING.chatgpt,
    named: PROGRAM_MISSING.named,
    nameless: PROGRAM_MISSING.nameless,
  },
  "agent.start_unreachable": START_UNREACHABLE,
  // provisional (before-launch item 3), as ERROR_WORDS' sentence
  "agent.start_offline": {
    chatgpt:
      "You're offline, so ChatGPT didn't start. Try again when you're back online. Your question is kept.",
    named:
      "You're offline, so {name} didn't start. Try again when you're back online. Your question is kept.",
    nameless:
      "You're offline, so the AI didn't start. Try again when you're back online. Your question is kept.",
  },
  "agent.auth_required": {
    chatgpt: "Sign in with ChatGPT in Codex first. Your question is kept.",
    named: "Sign in with {name} first. Your question is kept.",
    nameless: "Sign in first. Your question is kept.",
  },
  "agent.unsupported_version": {
    chatgpt: "This version of Codex doesn't work with Clauseo.",
    named: "This version of {name} doesn't work with Clauseo.",
    nameless: "This version of the AI doesn't work with Clauseo.",
  },
  // provisional (install resume PR), as ERROR_WORDS' sentence
  "agent.install_setup_failed": {
    chatgpt: "Codex was downloaded, but setting it up didn't finish. Try again.",
    named: "{name} was downloaded, but setting it up didn't finish. Try again.",
    nameless: "The AI was downloaded, but setting it up didn't finish. Try again.",
  },
  "agent.guard_missing": {
    chatgpt: "Clauseo can't start ChatGPT safely here. Reinstall Clauseo.",
    named: "Clauseo can't start {name} safely here. Reinstall Clauseo.",
    nameless: "Clauseo can't start the AI safely here. Reinstall Clauseo.",
  },
  // ChatGPT's approved (orchestrator, 2026-11-12); {name}'s and the AI's derived from it (provisional)
  "agent.service_error": {
    chatgpt: "ChatGPT had a problem on its side. Try again.",
    named: "{name} had a problem on its side. Try again.",
    nameless: "The AI had a problem on its side. Try again.",
  },
  // the agent sent nothing for 5 minutes (D-050's backstop; see ERROR_WORDS): Try again, never Restart. English
  // approved (orchestrator, 2026-11-13); the Hindi is provisional
  "agent.quiet": {
    chatgpt: "ChatGPT stopped answering. Try again.",
    named: "{name} stopped answering. Try again.",
    nameless: "The AI stopped answering. Try again.",
  },
  // a folder whose path has a backslash, where the agent can't start (see ERROR_WORDS). Draft English (Rohan to
  // approve); the Hindi is provisional
  "matter.folder_backslash": BACKSLASH.finder.own,
  // the agent couldn't open the matter folder as it started (see ERROR_WORDS). Draft English (Rohan to approve); the
  // Hindi is provisional
  "agent.folder_inaccessible": {
    chatgpt:
      "ChatGPT couldn't open the matter's folder. Check that it's still there and hasn't been renamed, then Try again.",
    named:
      "{name} couldn't open the matter's folder. Check that it's still there and hasn't been renamed, then Try again.",
    nameless:
      "The AI couldn't open the matter's folder. Check that it's still there and hasn't been renamed, then Try again.",
  },
  // the agent couldn't get through to its service while the computer seemed online (offline truth; see ERROR_WORDS):
  // Try again, never Restart; provisional
  "agent.unreachable": {
    chatgpt:
      "Clauseo couldn't reach ChatGPT. The answer so far is kept. Try again. If this keeps happening, ask your firm's IT.",
    named:
      "Clauseo couldn't reach {name}. The answer so far is kept. Try again. If this keeps happening, ask your firm's IT.",
    nameless:
      "Clauseo couldn't reach the AI. The answer so far is kept. Try again. If this keeps happening, ask your firm's IT.",
  },
  // the agent's own folder not prepared (see ERROR_WORDS); the same words on every platform. Hindi later
  "agent.home_failed": {
    chatgpt:
      "ChatGPT didn't start, because Clauseo couldn't set up the folder it keeps for ChatGPT on this computer. Your question is kept. If Try again doesn't help, quit Clauseo and open it again. If it keeps happening, show this to whoever looks after this computer.",
    named:
      "{name} didn't start, because Clauseo couldn't set up the folder it keeps for {name} on this computer. Your question is kept. If Try again doesn't help, quit Clauseo and open it again. If it keeps happening, show this to whoever looks after this computer.",
    nameless:
      "The AI didn't start, because Clauseo couldn't set up the folder it keeps for the AI on this computer. Your question is kept. If Try again doesn't help, quit Clauseo and open it again. If it keeps happening, show this to whoever looks after this computer.",
  },
};

/** The codes PLANNED gives a sentence per agent. */
export const PLANNED_CODES = Object.keys(PLANNED) as WordedCode[];

/** The thread's agent as the words name it: its kind, which picks the plan's line (Claude's or ChatGPT's), and its
 * name, for an agent of no kind (the agent's own name from its header when the host has one, else its settings id);
 * null with no name at all; and whether the plan runs on an API key. The whole is undefined where the caller doesn't know the thread. The kind is the app's
 * AgentKind, copied as ErrorCode is. */
export type AgentName =
  | {
      kind: "claude" | "codex" | undefined;
      name: string | null;
      /** The plan runs on the lawyer's API key: its refusal (agent.auth_required) is the key's, never a sign-in. */
      key?: boolean | undefined;
    }
  | undefined;

/** agent.auth_required on a plan that runs on an API key: the provider refused the key, so the line names the key. */
const KEY_REFUSED = "{name} didn't accept the API key. Your question is kept." satisfies ErrorKey;

/** A code's sentence for the thread's agent: a codex agent picks PLANNED's ChatGPT sentence; an agent of no kind its
 * `{name}` sentence with its name, or its nameless one with no name (or an empty one); a claude agent, an agent not
 * known (undefined), or a code PLANNED doesn't hold, the code's own sentence (ERROR_WORDS, Claude's). */
export function plannedKey(code: WordedCode, agent?: AgentName): { key: ErrorKey; name?: string } {
  // a key in use: the key wasn't accepted, by the plan's name (the agent's own for one of no kind)
  if (code === "agent.auth_required" && agent?.key === true) {
    const name =
      agent.kind === "codex"
        ? "ChatGPT"
        : agent.kind === "claude"
          ? "Claude"
          : agent.name?.trim() || null;
    if (name !== null) return { key: KEY_REFUSED, name };
  }
  const planned = PLANNED[code];
  if (planned === undefined) return { key: ERROR_WORDS[code] };
  return byAgent({ claude: ERROR_WORDS[code], ...planned }, agent);
}

export type { BackslashPlace };

/** A code's sentence in the language; a code this version doesn't know reads as "unknown", which reads as "internal".
 * `agent` is the thread's agent (AgentName), for the codes whose sentence names it (plannedKey); a caller that
 * doesn't know the thread leaves it out. `place` is where matter.folder_backslash's backslash is (BackslashPlace), for
 * a caller that knows the matter; left out, its line names the folder's own name and Finder. */
export function errorWords(
  lang: Lang,
  code: string,
  agent?: AgentName,
  place?: BackslashPlace,
): string {
  if (Object.hasOwn(APP_ERROR_WORDS, code))
    return own(lang, APP_ERROR_WORDS[code as keyof typeof APP_ERROR_WORDS]);
  if (code === "matter.folder_backslash" && place !== undefined) {
    const { key, slots } = backslashKey(agent, place);
    return own(lang, key as keyof typeof HI, slots);
  }
  if (code === "agent.key_denied" && place !== undefined && place.platform !== "mac")
    return own(lang, KEY_DENIED_ELSEWHERE);
  const mac =
    place?.platform === "mac" && Object.hasOwn(PROGRAM_MAC, code) ? PROGRAM_MAC[code] : undefined;
  if (mac !== undefined) {
    const { key, name } = byAgent(mac, agent);
    return own(lang, key as keyof typeof HI, name === undefined ? undefined : { name });
  }
  // matter.file_refused and matter.file_write_failed name their file: with no error to name it from, each reads as
  // internal does (errorWordsOf)
  if (code === "thread.background_work") return backgroundWorkWords(lang, false, agent);
  const known =
    Object.hasOwn(ERROR_WORDS, code) && !NAMES_FILE.has(code) ? (code as WordedCode) : "unknown";
  const { key, name } = plannedKey(known, agent);
  return name === undefined || key === STOPPED || isMark(key)
    ? errorSentence(lang, key)
    : own(lang, key, { name });
}

/** The place for a code whose line differs by computer only (agent.key_denied): errorWords' `place` with no folder. */
export const onComputer = (platform: Platform): BackslashPlace => ({ platform, parent: null });

/** The codes whose line names a file from the whole error (errorWordsOf). */
const NAMES_FILE: ReadonlySet<string> = new Set([
  "matter.file_refused",
  "matter.file_write_failed",
]);

/** A host error's sentence in the language, from the whole error: matter.file_refused's is picked from its files and
 * refusal (refusedKey), matter.file_write_failed's from its files and write failure (writtenKey); any other code's,
 * and either's when it names no file, is errorWords'. */
export function errorWordsOf(
  lang: Lang,
  error: { code: string } & RefusedDetail,
  agent?: AgentName,
  place?: BackslashPlace,
): string {
  const refused =
    error.code === "matter.file_refused"
      ? refusedKey(error)
      : error.code === "matter.file_write_failed"
        ? writtenKey(error)
        : null;
  if (refused === null) return errorWords(lang, error.code, agent, place);
  return own(lang, refused.key as keyof typeof HI, refused.slots);
}
