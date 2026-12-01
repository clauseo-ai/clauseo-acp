// The web brief's copy review entries for Settings' Privacy section, apart from registry.tsx to keep that file under the size
// limit: each new string in the real window (settings-app.tsx) over FakeTransport, open at Privacy, at the window's
// size. The plans' rows show both plans while the window knows none, Claude's alone with Claude's limits only; the
// tools' switches show only when the host sends them (SettingsView.tools): on, web search off, or both locked and off
// as a firm's policy sends them. The websites' row shows always but with both tools off; the Browser switch's reason
// (no website check) while it is on. An info tip's entries show the tip open, pressed once the page has it.
import { st, type SettingsKey } from "@clauseo/components/lib/words-settings.ts";
import { tw, type ToolsKey } from "@clauseo/components/lib/words-tools.ts";
import { toolsLine, type ToolsLineKey } from "@clauseo/components/lib/words-tools-line.ts";
import type { LimitsView, PrivacySettings, ToolsSettingsView } from "../transport/protocol.ts";
import type { Entry } from "./entry.ts";
import { OpenTip } from "./open-tip.tsx";
import { SettingsOver } from "./states-settings.tsx";
import { firstLaunchWords, settingsWords, type WordsRef } from "./words.ts";

/** The settings window, 960 by 700 (DESIGN.md). */
const WINDOW = { width: 960, height: 700 } as const;

/** The state each entry shows its section in; `tip` names an info tip's button to press open once it shows. `web`:
 * the entry's words stand in Web and views (the tools' switches, moved out of Privacy in run 3), not Privacy. */
type State = {
  web?: boolean;
  tools?: ToolsSettingsView;
  privacy?: PrivacySettings;
  locked?: string[];
  limits?: LimitsView;
  tip?: SettingsKey;
};

const ON: ToolsSettingsView = { web_search: true, browser: true, views: true };
const OFF: ToolsSettingsView = { web_search: false, browser: false, views: true };
/** The anonymous counts on, after the first act, as the host sends them. */
const COUNTS: PrivacySettings = { counts: true, crash_reports: false, counts_started: true };

/** A line of the room's tool line words (words-tools-line.ts) that Settings says too. */
const lineWords = (key: ToolsLineKey): WordsRef => ({
  file: "lib/words-tools-line.ts",
  key,
  text: (lang) => toolsLine(lang, key),
  later: toolsLine.hi[key] === null,
});

/** A line of the room's popover words (words-tools.ts) that Settings says too. */
const toolWords = (key: ToolsKey): WordsRef => ({
  file: "lib/words-tools.ts",
  key,
  text: (lang) => tw(lang, key),
  later: tw.hi[key] === null,
});

const entry = (id: string, words: WordsRef, state: State = {}): Entry => ({
  id,
  words,
  screen: state.web === true ? "settings/web" : "settings/privacy",
  ...WINDOW,
  render: (lang) => {
    const over = (
      <SettingsOver
        section={state.web === true ? "web" : "privacy"}
        lang={lang}
        {...(state.locked === undefined ? {} : { locked: state.locked })}
        {...(state.limits === undefined ? {} : { limits: state.limits })}
        {...(state.tools === undefined ? {} : { tools: state.tools })}
        {...(state.privacy === undefined ? {} : { privacy: state.privacy })}
      />
    );
    return state.tip === undefined ? over : <OpenTip label={st(lang, state.tip)}>{over}</OpenTip>;
  },
});

/** Privacy's entries, each id written as it is: an id never moves when an entry is added or taken out. Retired in
 * round 3 (icons first): UEP-05, UEP-09, UEP-11, UEP-12; UEP-17 (each plan's own what-line, now UEP-23's one note);
 * UEP-02 (the pane's lead, which repeated its first heading); UEP-16 (Not available yet under the Browser switch,
 * wrong once #870's browser runs without a website check); UEP-06 (Brave Search as Anthropic's "subprocessor", on
 * Claude's row; UEP-28 on Web search's row says it plainly, D-068); UEP-19 (the browser's note, now UC-213 with ChatGPT in
 * it). */
export const WEB_SETTINGS: Entry[] = [
  entry("UEP-01", settingsWords("Privacy")),
  entry("UEP-03", settingsWords("What leaves this computer")),
  entry("UEP-04", settingsWords("To {name}, on your plan")),
  // what goes to a plan, once, as the group's note over both plans' rows
  entry("UEP-23", settingsWords("Questions, the documents' parts they need, web searches.")),
  // behind Web search's info icon, the tip open below it (D-068: it sat on Claude's row and said "subprocessor")
  entry(
    "UEP-28",
    settingsWords(
      "Claude's web searches go through Brave Search, a service Anthropic uses to run web searches.",
    ),
    {
      web: true,
      tools: ON,
      tip: "More about Brave Search",
    },
  ),
  entry("UEP-21", settingsWords("More about Brave Search"), {
    web: true,
    tools: ON,
    tip: "More about Brave Search",
  }),
  // the group as a firm locks it: both switches off, each glyph locked, each with the room's lock reason in its
  // helper's place
  entry("UEP-07", settingsWords("On the web"), {
    web: true,
    tools: OFF,
    locked: ["tools.web_search", "tools.browser"],
  }),
  entry("UEP-24", lineWords("Managed by firm"), {
    web: true,
    tools: OFF,
    locked: ["tools.web_search", "tools.browser"],
  }),
  // web search off: its globe slashed
  entry("UEP-08", settingsWords("Web search"), { web: true, tools: { ...ON, web_search: false } }),
  entry("UEP-18", settingsWords("Search the web and read pages."), { web: true, tools: ON }),
  // the browser off: its window slashed, its helper shown (the no-check reason stands only while it is on)
  entry("UEP-10", settingsWords("Browser"), { web: true, tools: { ...ON, browser: false } }),
  entry("UC-213", settingsWords("Clauseo uses it to open web pages. Runs on this computer."), {
    web: true,
    tools: { ...ON, browser: false },
  }),
  // the group's note, the room's words (UET's popover tooltip says them too)
  entry("UEP-20", toolWords("Changes apply to new conversations."), { web: true, tools: ON }),
  entry("UEP-14", settingsWords("To the websites Clauseo visits")),
  entry("UEP-15", settingsWords("Websites see Clauseo's visits, as they see any browser's."), {
    tip: "About websites",
  }),
  entry("UEP-22", settingsWords("About websites"), {
    tip: "About websites",
  }),
  // D-064: under the group's rows, what Clauseo fetches by itself when it starts
  entry(
    "UEP-27",
    settingsWords(
      "When it starts, Clauseo asks Claude or ChatGPT how much of your plan is left. No documents or questions go with it.",
    ),
  ),
  // D-052: the anonymous counts' switch, in the first run's words (UD1-06, UD1-08), on
  entry("UEP-25", firstLaunchWords("Send anonymous counts"), { tools: ON, privacy: COUNTS }),
  entry(
    "UEP-26",
    firstLaunchWords(
      "How many questions, which features, how long answers take. Never your documents, your questions or the answers.",
    ),
    { tools: ON, privacy: COUNTS },
  ),
  // 0060: crash reports follow the counts; Settings' own sentence after the first run's line
  entry(
    "UC-261",
    settingsWords(
      "If Clauseo crashes, a short crash report goes with them, never anything from your documents.",
    ),
    { tools: ON, privacy: COUNTS },
  ),
];
