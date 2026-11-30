// Run 2's copy review entries (UC-1700 to UC-1729, UC-run-2-fixes.json): the strings of the fixes after Rohan's second
// test run. Rename in a conversation's actions (UC-1700) and its field's name (UC-1701): the real room over
// FakeTransport at a wide window, the matter open with two conversations, the open one's actions opened (and Rename
// pressed). Home's two lists (UC-1702, UC-1703) and Home itself (UC-1704): the same room with Home's row pressed. The
// Browser row's helper while Clauseo's own browser downloads (UC-1705), is checked (UC-1706), or failed, out of space
// (UC-1707) or any other way (UC-1708), and why the browser isn't ready (UC-1709 to UC-1716, Windows' on a Windows
// window), with Try again (UC-1717) and what a clean re-read says (UC-1718): the settings window open at Privacy, the
// state in the feed's first frames. Hindi provisional.
import type { SettingsKey } from "@clauseo/components/lib/words-settings.ts";
import type { Platform } from "@clauseo/components/lib/display.ts";
import type {
  BrowserInstallState,
  BrowserPolicyState,
  MatterSummary,
  ToolsUnavailableReason,
} from "../../transport/protocol.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { fakeNext, railStates } from "../../room/fake-next.ts";
import type { ThreadInfo } from "../../room/host-next.ts";
import type { Entry } from "../entry.ts";
import { MATTER } from "../hosts.ts";
import { RoomClicking } from "../states.tsx";
import { PressOnce } from "../open-tip.tsx";
import { SettingsOver } from "../states-settings.tsx";
import { matterWords, roomWords, settingsWords } from "../words.ts";

/** A wide window, where the rail stands beside the work. */
const WIDE = { width: 1512, height: 945 } as const;

const SCRATCH: MatterSummary = {
  matter: "00000000-0000-4000-8000-000000000098",
  name: "Scratch",
  kind: "scratch",
};

const thread = (n: number, title: string): ThreadInfo => ({
  thread: `00000000-0000-7000-8000-00000000d${n}00`,
  matter: MATTER.matter,
  agent: "claude-acp",
  status: "idle",
  seen: true,
  title,
});

const host = () =>
  new FakeTransport({
    next: fakeNext({
      matters: () => railStates(MATTER, SCRATCH, Date.now()),
      threads: (m) =>
        m === MATTER.matter
          ? [thread(1, "Waiting period and pre-existing conditions"), thread(2, "Indemnity")]
          : [],
    }),
  });

/** The open conversation's actions, then its first item, Rename. */
const ACTIONS = ".room-conv-item[data-current] .room-conv-more";
const RENAME = '[role="menu"] [role="menuitem"]';

/** The settings window, 960 by 700 (DESIGN.md). */
const SETTINGS = { width: 960, height: 700 } as const;

/** What the feed's first frames carry for the Browser row, and the window's OS. */
type Seen = {
  install?: BrowserInstallState;
  reason?: ToolsUnavailableReason;
  policy?: BrowserPolicyState;
  platform?: Platform;
};

/** Privacy's Browser row saying what `seen` holds. */
const browserEntry = (id: string, key: SettingsKey, seen: Seen): Entry => ({
  id,
  words: settingsWords(key),
  screen: "settings/privacy",
  ...SETTINGS,
  render: (lang) => (
    <SettingsOver
      section="privacy"
      lang={lang}
      tools={{ web_search: true, browser: true, views: true }}
      {...(seen.install === undefined ? {} : { browserInstall: seen.install })}
      {...(seen.reason === undefined ? {} : { browserReason: seen.reason })}
      {...(seen.policy === undefined ? {} : { browserPolicy: seen.policy })}
      {...(seen.platform === undefined ? {} : { platform: seen.platform })}
    />
  ),
});

const ENTRIES: Entry[] = [
  {
    id: "UC-1700",
    words: matterWords("Rename"),
    screen: "matters/conversation-actions",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={[ACTIONS]} />,
  },
  {
    id: "UC-1701",
    words: matterWords("Conversation name"),
    screen: "matters/conversation-rename",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={[ACTIONS, RENAME]} />,
  },
  {
    id: "UC-1702",
    words: matterWords("Recent matters"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
  {
    id: "UC-1703",
    words: matterWords("Recent conversations"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
  {
    id: "UC-1704",
    words: roomWords("Home"),
    screen: "home",
    ...WIDE,
    render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
  },
  browserEntry("UC-1705", "Getting the browser: {n}%. It'll be ready for your next conversation.", {
    install: { downloading: { bytes: 84_000_000, total: 200_337_306 } },
  }),
  browserEntry("UC-1706", "Checking Clauseo's own browser.", { install: "unpacking" }),
  browserEntry(
    "UC-1707",
    "Not enough space on this computer for Clauseo's own browser. Clauseo tries again when it next starts.",
    { install: { failed: { code: "disk_space", message: "" } } },
  ),
  browserEntry(
    "UC-1708",
    "Clauseo's own browser didn't download. Clauseo tries again when it next starts.",
    { install: { failed: { code: "network", message: "" } } },
  ),
  browserEntry(
    "UC-1709",
    "Clauseo's own browser isn't ready. Clauseo tries again when it next starts.",
    { reason: "browser_not_installed" },
  ),
  browserEntry(
    "UC-1710",
    "Install Google Chrome or Microsoft Edge, then start a new conversation.",
    { reason: "browser_not_installed", platform: "windows" },
  ),
  browserEntry(
    "UC-1711",
    "A Chrome or Edge policy on this computer doesn't let apps control the browser, so Clauseo can't use one for you.",
    { reason: "browser_blocked_by_policy" },
  ),
  browserEntry(
    "UC-1712",
    "Your firm's settings don't let apps control Microsoft Edge or Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
    { reason: "browser_blocked_by_policy", platform: "windows" },
  ),
  browserEntry(
    "UC-1713",
    "Your firm's settings don't let apps control Microsoft Edge. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
    { reason: "browser_blocked_edge", platform: "windows" },
  ),
  browserEntry(
    "UC-1714",
    "Your firm's settings don't let apps control Google Chrome. Ask your firm's IT to allow this for Clauseo, then start a new conversation.",
    { reason: "browser_blocked_chrome", platform: "windows" },
  ),
  browserEntry(
    "UC-1715",
    "Clauseo can't use a copy of Google Chrome installed just for you. Install Microsoft Edge, or ask your firm's IT to install Google Chrome for everyone on this computer. Then start a new conversation.",
    { reason: "browser_per_user_chrome_only", platform: "windows" },
  ),
  browserEntry(
    "UC-1716",
    "Clauseo couldn't check this computer's browser settings, so it won't use a browser for now. It checks again the next time it needs one.",
    { reason: "browser_policy_unreadable" },
  ),
  browserEntry("UC-1717", "Try again", { reason: "browser_policy_unreadable" }),
  {
    id: "UC-1718",
    words: settingsWords("The browser comes with your next conversation."),
    screen: "settings/privacy",
    ...SETTINGS,
    render: (lang) => (
      <PressOnce selector='[data-testid="browser-try-again"]'>
        <SettingsOver
          section="privacy"
          lang={lang}
          tools={{ web_search: true, browser: true, views: true }}
          browserReason="browser_policy_unreadable"
          recheckFinds="clear"
        />
      </PressOnce>
    ),
  },
];

export default ENTRIES;
