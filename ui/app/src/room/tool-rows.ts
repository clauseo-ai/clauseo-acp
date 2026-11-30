// Each row of the tool line's popover, in the fewest words (DESIGN.md §Icons): the tool's glyph and name, an On or
// Off chip, the reason in a few words only when off; under the browser with no Chrome (or Edge, on Windows), what to
// install and that a new conversation then finds it, and on a Mac Download Chrome, which opens Chrome's download page; under the browser the firm's policy blocks, whose policy
// Clauseo couldn't check, or whose safe connection or unsafe-site list didn't start, the reason in full, and for the policy not checked, Try again (browser-policy.ts). Pure, so
// the tests can read every state; loaded with the popover only.
import type { Lang, Platform } from "@clauseo/components/lib/display.ts";
import { tw, type ToolsKey } from "@clauseo/components/lib/words-tools.ts";
import { toolsLine } from "@clauseo/components/lib/words-tools-line.ts";
import type { ToolGlyphState } from "@clauseo/components/icons/tool-glyph.tsx";
import type { BrowserPolicy } from "./browser-policy.ts";
import { glyphState, reasonOf, toolName, type BrowserState, type KnownTool } from "./tools.ts";

/** Try again under the browser whose policy Clauseo couldn't check: its words, and whether the read it asked for runs. */
export type RecheckPart = { button: string; waiting: boolean };

export type ToolRowWords = {
  tool: KnownTool["tool"];
  glyph: ToolGlyphState;
  name: string;
  on: boolean;
  /** The chip's word: On or Off. */
  chip: string;
  /** Why it's off, a few words; null while on. Once a policy read found nothing blocking, what it is ready for. */
  reason: string | null;
  /** The reason sits in the chip's row, after it (In Settings), not on a line of its own. */
  beside: boolean;
  /** The reason's tooltip and description: once a policy read found nothing blocking, when the browser comes; else
   * null. */
  reasonTip: string | null;
  /** A muted line under the reason saying it in full: what to install and that a new conversation then finds it, the
   * firm's policy blocks the browser, Clauseo couldn't check it, or its safe connection or unsafe-site list didn't
   * start; else null. */
  note: string | null;
  /** The lawyer's own switch holds it (SWITCHED): on, a browser not installed or blocked by policy included, or off,
   * with the settings window to turn it off or on there. The popover's foot then offers Open Settings, at the switches
   * (Privacy's "On the web"). */
  settings: boolean;
  /** Under the browser whose policy Clauseo couldn't check, Try again; else null. */
  recheck: RecheckPart | null;
  /** Under the browser with none on a Mac (any OS but Windows), Download Chrome's words: it opens Chrome's download
   * page (tool-line-context.ts's CHROME_DOWNLOAD); else null. */
  download: string | null;
};

/** The states the lawyer's own switch stands behind, which Open Settings can change: on, off, and a browser that is
 * on but not installed or blocked by a policy (turned off there, it stops being offered). Not the firm's lock, nor
 * what clears by itself in a new conversation (a policy not read yet, a safe connection or list that didn't start). */
const SWITCHED: ReadonlySet<string> = new Set([
  "available",
  "off",
  "browser_not_installed",
  "browser_blocked_by_policy",
  "browser_blocked_edge",
  "browser_blocked_chrome",
]);

export type ToolRowRoom = {
  /** Whether the host has the settings window, for Open Settings. */
  settings: boolean;
  /** The computer's OS: what to install for the browser (Chrome, or Chrome or Edge on Windows). */
  platform: Platform;
  /** The re-read of the firm's browser policy; null when the window has no app feed to hear it on. */
  policy?: BrowserPolicy | null;
};

const POLICY: ToolsKey =
  "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.";
/** On Windows the host passes over a browser its own policy blocks, so these show only when every browser installed
 * is, naming those: the firm's settings don't let apps control them, which only its IT can change (Clauseo's own
 * setting can't: such a browser refuses Clauseo anyway). */
const POLICY_BOTH: ToolsKey =
  "Your firm's settings don't let apps control Microsoft Edge or Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.";
const POLICY_EDGE: ToolsKey =
  "Your firm's settings don't let apps control Microsoft Edge. Ask your firm's IT to allow this for Clauseo, then start a new conversation.";
const POLICY_CHROME: ToolsKey =
  "Your firm's settings don't let apps control Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.";
/** Windows: the only Chrome is installed for this user alone, which Clauseo's browser can't start. */
const PER_USER: ToolsKey =
  "Clauseo can't use a copy of Google Chrome installed just for you. Install Microsoft Edge, or ask your firm's IT to install Google Chrome for everyone on this computer. Then start a new conversation.";
const UNREADABLE: ToolsKey =
  "Clauseo couldn't check this computer's browser settings, so it won't use a browser for now. It checks again the next time it needs one.";
const NO_CONNECTION: ToolsKey =
  "Clauseo couldn't start its safe connection for the browser, so it won't use one for now. It tries again when a new conversation starts.";
const NO_LIST: ToolsKey =
  "Clauseo's unsafe-site list didn't load, so it won't use a browser for now. It tries again when a new conversation starts.";

/** What to install, in full: the browser's skill loads as each conversation starts, so a browser installed later
 * is there in the next new conversation. On a Mac, the browsers Clauseo looks for (host's browser/chrome.rs);
 * Windows takes Edge too. */
const INSTALL_MAC: ToolsKey =
  "Clauseo didn't find Google Chrome, Microsoft Edge, Brave or Chromium on this computer. Install one, then start a new conversation.";
const INSTALL_WINDOWS: ToolsKey =
  "Install Google Chrome or Microsoft Edge, then start a new conversation.";

/** The browser's reason in full: what to install with none on the computer, its policy keeping it off, or its safe
 * connection or unsafe-site list not started; else null. */
function browserNote(lang: Lang, platform: Platform, state: BrowserState): string | null {
  if (state === "browser_not_installed")
    return tw(lang, platform === "windows" ? INSTALL_WINDOWS : INSTALL_MAC);
  if (state === "browser_blocked_by_policy")
    return tw(lang, platform === "windows" ? POLICY_BOTH : POLICY);
  if (state === "browser_blocked_edge") return tw(lang, POLICY_EDGE);
  if (state === "browser_blocked_chrome") return tw(lang, POLICY_CHROME);
  if (state === "browser_per_user_chrome_only") return tw(lang, PER_USER);
  if (state === "browser_policy_unreadable") return tw(lang, UNREADABLE);
  if (state === "no_proxy") return tw(lang, NO_CONNECTION);
  if (state === "block_list_not_loaded") return tw(lang, NO_LIST);
  return null;
}

/** Try again under the browser whose policy Clauseo couldn't check, by the last read's state: waiting while one runs;
 * null once a read found it clear (the row then says the browser is ready), or with no app feed
 * to hear the read on. */
function recheckPart(lang: Lang, policy: BrowserPolicy | null | undefined): RecheckPart | null {
  if (policy == null || policy.state === "clear") return null;
  return { button: tw(lang, "Try again"), waiting: policy.state === "checking" };
}

/** One row, for a tool the line speaks for. */
export function toolRow(lang: Lang, tool: KnownTool, room: ToolRowRoom): ToolRowWords {
  const on = tool.state === "available";
  const reason = reasonOf(tool, room.platform);
  const unread = tool.tool === "browser" && tool.state === "browser_policy_unreadable";
  // a read since found nothing blocking: the next conversation gets the browser
  const ready = unread && room.policy?.state === "clear";
  return {
    tool: tool.tool,
    glyph: glyphState(tool),
    name: toolsLine(lang, toolName(tool)),
    on,
    chip: toolsLine(lang, on ? "On" : "Off"),
    // once nothing blocks it, the reason says what it is ready for
    reason:
      reason === null
        ? null
        : ready
          ? tw(lang, "Ready for new conversations")
          : toolsLine(lang, reason),
    beside: tool.state === "off",
    reasonTip: ready ? tw(lang, "The browser comes with your next conversation.") : null,
    note: tool.tool === "browser" && !ready ? browserNote(lang, room.platform, tool.state) : null,
    settings: SWITCHED.has(tool.state) && room.settings,
    recheck: unread ? recheckPart(lang, room.policy) : null,
    download:
      tool.tool === "browser" &&
      tool.state === "browser_not_installed" &&
      room.platform !== "windows"
        ? tw(lang, "Download Chrome")
        : null,
  };
}
