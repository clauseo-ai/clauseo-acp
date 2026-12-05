// Settings › Bring over from other apps (decision record 0066) and Home's card: each string in the real part that
// shows it, from a fixed state (bring-over-states.ts), at the settings window's size; a chats' state renders the panel
// under its row, the steps their guide. Some strings show only for a moment or in one state ("1 skill on this
// computer", "Reading the skills…", "Found in {folder}"): those render the part they sit in, in its first state. Ids
// OVER-nn, apart from the UC run's numbers.
import { bo, type BringOverKey } from "@clauseo/components/lib/words-bring-over.ts";
import type { Entry } from "../entry.ts";
import type { WordsRef } from "../words.ts";
import { BringOverLine } from "../../room/home/bring-over-line.tsx";
import {
  ChatsPanel,
  FolderPickerFailed,
  OldChats,
} from "../../settings/sections/bring-over-chats.tsx";
import { ExportGuide } from "../../settings/sections/bring-over-guide.tsx";
import type { ChatsPhase } from "../../settings/sections/bring-over-model.ts";
import { BringSkills, ClaudeSkillSteps } from "../../settings/sections/bring-over-skills.tsx";
import { BringOverLookFailed, BringOverLooking } from "../../settings/sections/bring-over.tsx";
import { BringTools } from "../../settings/sections/bring-over-tools.tsx";
import type { ChatsFrom } from "../../transport/protocol.ts";
import { found, heldFlow, listed, transportOf } from "./bring-over-states.ts";

/** The settings window, 960 by 700, as the other settings entries take it. */
const WINDOW = { width: 960, height: 700 } as const;

const EXPORT: ChatsFrom = { export: "/Users/r/Downloads/chatgpt-export.zip" };

const words = (key: BringOverKey): WordsRef => ({
  file: "lib/words-bring-over.ts",
  key,
  text: (lang) => bo(lang, key),
  later: bo.hi[key] === null,
});

const pane = (body: React.ReactNode) => <div className="set-pane set-tools bo">{body}</div>;

const chats = (into: boolean) => () =>
  pane(<OldChats transport={transportOf(false)} found={found(into)} reload={() => {}} />);
const guide = (app: "chatgpt" | "claude") => () =>
  pane(<ExportGuide app={app} transport={transportOf(false)} onChoose={() => {}} />);
const panel =
  (phase: ChatsPhase, searched = "") =>
  () =>
    pane(
      <ChatsPanel
        flow={heldFlow(phase, searched)}
        matterName="Imported chats"
        onBring={() => {}}
      />,
    );
const skills = () => () =>
  pane(<BringSkills transport={transportOf(false)} found={found(false)} reload={() => {}} />);
const skillSteps = () => () => pane(<ClaudeSkillSteps />);
const tools = (some: boolean) => () => pane(<BringTools transport={transportOf(some)} />);
const home = () => () => <BringOverLine transport={transportOf(false)} />;

const e = (id: string, key: BringOverKey, render: () => React.ReactNode): Entry => ({
  id,
  words: words(key),
  screen: "settings/bring-over",
  ...WINDOW,
  render,
});

const UC_BRING_OVER: Entry[] = [
  e("OVER-01", "Bring over from other apps", chats(false)),
  e(
    "OVER-02",
    "Bring your old chats, skills and tools over from ChatGPT, Claude, Claude Code and Codex. Nothing changes in those apps.",
    chats(false),
  ),
  e("OVER-03", "Old chats", chats(false)),
  e(
    "OVER-04",
    "Each chat becomes a document in a matter, so Clauseo can read it, and you can find it and mention it with @.",
    chats(false),
  ),
  e("OVER-05", "They go into", chats(false)),
  e("OVER-06", "The matter {name}, in {folder}", chats(true)),
  e("OVER-07", "A new matter, Imported chats, in {folder}", chats(false)),
  e("OVER-08", "A new matter, Imported chats, in the folder you chose", chats(false)),
  e("OVER-09", "Imported chats", chats(false)),
  e("OVER-10", "Change folder", chats(false)),
  e(
    "OVER-11",
    "Chats from chatgpt.com and the ChatGPT app, from the zip file ChatGPT emails you.",
    chats(false),
  ),
  e(
    "OVER-12",
    "Chats from claude.ai and the Claude app, from the zip file Claude emails you.",
    chats(false),
  ),
  e("OVER-13", "1 chat on this computer", chats(true)),
  e("OVER-14", "{n} chats on this computer", chats(false)),
  e("OVER-15", "None on this computer", chats(false)),
  e("OVER-16", "How to get it", chats(false)),
  e("OVER-17", "Hide the steps", chats(false)),
  e("OVER-18", "Choose the zip", chats(false)),
  e("OVER-19", "Look at them", chats(false)),
  e("OVER-20", "Open ChatGPT's settings in your browser.", guide("chatgpt")),
  e("OVER-21", "Open ChatGPT's settings", guide("chatgpt")),
  e(
    "OVER-22",
    "Go to Data controls. Under Export data, press Export, then Confirm export.",
    guide("chatgpt"),
  ),
  e(
    "OVER-23",
    "ChatGPT emails you when the file is ready. That can take from a few minutes to a few days.",
    guide("chatgpt"),
  ),
  e(
    "OVER-24",
    "In the email, press Download data export. The link works for 24 hours.",
    guide("chatgpt"),
  ),
  e(
    "OVER-25",
    "On a Business or Enterprise workspace, your admin exports the data instead.",
    guide("chatgpt"),
  ),
  e("OVER-26", "Open Claude's settings in your browser.", guide("claude")),
  e("OVER-27", "Open Claude's settings", guide("claude")),
  e("OVER-28", "Go to Privacy and press Export data.", guide("claude")),
  e(
    "OVER-29",
    "Claude emails you a download link. It works for 24 hours, and may work only once.",
    guide("claude"),
  ),
  e(
    "OVER-30",
    "Download the zip. If Claude sent more than one, bring each over in turn.",
    guide("claude"),
  ),
  e(
    "OVER-31",
    "On a Team or Enterprise plan, an owner may need to allow members to export first.",
    guide("claude"),
  ),
  e("OVER-32", "Come back here and press Choose the zip.", guide("chatgpt")),
  e(
    "OVER-33",
    "If the zip opened into a folder, choose the file named conversations inside it.",
    guide("chatgpt"),
  ),
  e(
    "OVER-34",
    "Waiting for the email? Close Settings for now, and come back here when it arrives.",
    guide("chatgpt"),
  ),
  e("OVER-35", "Reading the chats…", panel({ k: "reading", from: { app: "codex" } })),
  e(
    "OVER-36",
    "A large file can take a minute or two.",
    panel({ k: "reading", from: { app: "codex" } }),
  ),
  e(
    "OVER-37",
    "1 chat found",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(5), more: 0, leftOut: 0 }),
  ),
  e(
    "OVER-38",
    "{n} chats found",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-39",
    "Search the chats",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-40",
    "Select all",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-41",
    "1 message",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-42",
    "{n} messages",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-43",
    "No date",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-44",
    "Already brought over",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-45",
    "No chats match.",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(0), more: 0, leftOut: 0 }, "zzz"),
  ),
  e(
    "OVER-46",
    "Showing {shown} of {n}. Search to find the others.",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-47",
    "{n} left out: too large to read, or with nothing said in them.",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-48",
    "{n} more than one list holds. Bring these over, then choose the zip again for the rest.",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(0), more: 1240, leftOut: 0 }),
  ),
  e(
    "OVER-49",
    "All of these are in {matter} already.",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(6), more: 0, leftOut: 0 }),
  ),
  e(
    "OVER-50",
    "Bring over 1 chat",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(5), more: 0, leftOut: 0 }),
  ),
  e(
    "OVER-51",
    "Bring over {n} chats",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-52",
    "Bringing over…",
    panel({ k: "importing", from: EXPORT, token: "t", chats: listed(0), more: 0, leftOut: 0 }),
  ),
  e(
    "OVER-53",
    "Cancel",
    panel({ k: "list", from: EXPORT, token: "t", chats: listed(2), more: 0, leftOut: 3 }),
  ),
  e(
    "OVER-54",
    "Brought over 1 chat into {matter}.",
    panel({ k: "done", written: 1, already: 0, matter: "Imported chats" }),
  ),
  e(
    "OVER-55",
    "Brought over {n} chats into {matter}.",
    panel({ k: "done", written: 1204, already: 37, matter: "Imported chats" }),
  ),
  e(
    "OVER-56",
    "Each is a document in the folder named for its app.",
    panel({ k: "done", written: 1204, already: 37, matter: "Imported chats" }),
  ),
  e(
    "OVER-57",
    "{n} were there already and were left as they are.",
    panel({ k: "done", written: 1204, already: 37, matter: "Imported chats" }),
  ),
  e(
    "OVER-58",
    "Nothing new to bring over: those chats are there already.",
    panel({ k: "done", written: 0, already: 6, matter: "Imported chats" }),
  ),
  e(
    "OVER-59",
    "There are no chats in that file. Choose the zip from ChatGPT's or Claude's email.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "refused", why: "nothing_found" } }),
  ),
  e(
    "OVER-60",
    "No chats were found on this computer.",
    panel({
      k: "trouble",
      from: { app: "codex" },
      trouble: { k: "refused", why: "nothing_found" },
    }),
  ),
  e(
    "OVER-61",
    "That file didn't open. It may not have finished downloading: download it again from the email, then choose it here.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "refused", why: "damaged" } }),
  ),
  e(
    "OVER-62",
    "Clauseo didn't open that zip, because some of what's in it isn't safe to read. Download it again from the email.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "refused", why: "unsafe" } }),
  ),
  e(
    "OVER-63",
    "That file is larger than Clauseo can read.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "refused", why: "too_big" } }),
  ),
  e(
    "OVER-64",
    "Clauseo doesn't recognise the chats in that file. Choose the zip from ChatGPT's or Claude's email.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "refused", why: "unknown_shape" } }),
  ),
  e(
    "OVER-65",
    "This list is out of date.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "expired" } }),
  ),
  e("OVER-66", "Look again", panel({ k: "trouble", from: EXPORT, trouble: { k: "expired" } })),
  e(
    "OVER-67",
    "Clauseo couldn't bring those chats over, so nothing was changed.",
    panel({ k: "trouble", from: EXPORT, trouble: { k: "failed", code: "internal" } }),
  ),
  e(
    "OVER-68",
    "Skills from Claude Code and Codex are copied here once you've seen them.",
    skills(),
  ),
  e("OVER-69", "1 skill on this computer", skills()),
  e("OVER-70", "{n} skills on this computer", skills()),
  e(
    "OVER-71",
    "Skills you added in Claude, Claude Cowork included, are kept in your Claude account.",
    skills(),
  ),
  e("OVER-72", "In Claude, open Customize, then Skills.", skillSteps()),
  e("OVER-73", "Choose a skill, press ··· beside its switch, then Download.", skillSteps()),
  e("OVER-74", "Press Choose the skill's zip and pick the file you downloaded.", skillSteps()),
  e("OVER-75", "Choose the skill's zip", skills()),
  e("OVER-76", "Found in {folder}", skills()),
  e("OVER-77", "Reading the skills…", skills()),
  e("OVER-78", "1 tool set up in {source}", tools(true)),
  e("OVER-79", "{n} tools set up in {source}", tools(true)),
  e("OVER-80", "Bring it over", tools(true)),
  e("OVER-81", "Bring them over", tools(true)),
  e(
    "OVER-82",
    "No tools left to bring over from Claude Desktop, Claude Code or Codex.",
    tools(false),
  ),
  e(
    "OVER-83",
    "ChatGPT's apps and connectors are kept in your ChatGPT account. To use the same tool here, add it in Tools by its web address.",
    tools(true),
  ),
  e(
    "OVER-84",
    "Connectors you use in Claude and Claude Cowork are kept in your Claude account. To use one here, add it in Tools by its web address.",
    tools(true),
  ),
  e("OVER-85", "Open Tools", tools(true)),
  e(
    "OVER-86",
    "Coming from ChatGPT or Claude? Bring over your old chats, skills and tools.",
    home(),
  ),
  e(
    "OVER-87",
    "There are more on this computer than one list holds. Bring these over, then look at them again for the rest.",
    panel({
      k: "list",
      from: { app: "codex" },
      token: "t",
      chats: listed(0),
      more: 1240,
      leftOut: 0,
    }),
  ),
  e(
    "OVER-88",
    "Clauseo couldn't open the file picker.",
    panel({ k: "trouble", from: null, trouble: { k: "picker" } }),
  ),
  e("OVER-89", "Try again", panel({ k: "trouble", from: null, trouble: { k: "picker" } })),
  e("OVER-90", "Looking for other apps on this computer…", () => pane(<BringOverLooking />)),
  e("OVER-91", "Clauseo couldn't look for other apps on this computer.", () =>
    pane(<BringOverLookFailed onRetry={() => {}} />),
  ),
  e("OVER-92", "Clauseo couldn't open the folder picker.", () =>
    pane(<FolderPickerFailed onRetry={() => {}} busy={false} />),
  ),
];
export default UC_BRING_OVER;
