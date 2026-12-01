// Settings › Privacy, What leaves this computer, explained (UC-2400 to UC-2406): the real settings window over a
// scripted host, open at Privacy, at the window's size. The group's note leads with the calm truth; one row per plan
// the window knows (both while it knows none), each with its mark and exactly what goes to it; the web's row while
// either web tool is on (on here); Clauseo's case-law row while that connector is on and signed in; under the rows, the
// line on the plan check at start. Every entry shows the section with the tools on and the connector signed in, so
// each of its rows is on screen.
import type { ConnectorsState, ToolsSettingsView } from "../../transport/protocol.ts";
import type { Entry } from "../entry.ts";
import { SettingsOver } from "../states-settings.tsx";
import { settingsWords } from "../words.ts";
import type { SettingsKey } from "@clauseo/components/lib/words-settings.ts";

const ON: ToolsSettingsView = { web_search: true, browser: true, views: true };

/** Clauseo's case-law connector, on and signed in, so its row shows. */
const CASE_LAW: ConnectorsState = {
  available: true,
  locked: false,
  connectors: [
    { id: "case-law", name: "Clauseo Case Law", packs: [], status: { signed_in: { low: false } } },
  ],
};

const entry = (id: string, key: SettingsKey): Entry => ({
  id,
  words: settingsWords(key),
  screen: "settings/privacy",
  width: 960,
  height: 700,
  render: (lang) => <SettingsOver section="privacy" lang={lang} tools={ON} connectors={CASE_LAW} />,
});

const ENTRIES: Entry[] = [
  entry(
    "UC-2400",
    "Your documents stay on this computer. To answer you, only what's needed goes out, and only to the places below.",
  ),
  entry("UC-2401", "{name}, on your own plan"),
  entry(
    "UC-2402",
    "Your question, and the parts of your documents {name} reads to answer it, which can be a whole document. Your {name} plan's terms cover them, as when you use {name} yourself.",
  ),
  entry("UC-2403", "Web search and websites"),
  entry(
    "UC-2404",
    "Search words, and a visit to each page read for you. Clauseo tells {names} never to put client names or confidential details in a search.",
  ),
  entry(
    "UC-2405",
    "The words of each case-law search go to Clauseo's server, which looks them up in Indian Kanoon. Your documents aren't sent.",
  ),
  entry(
    "UC-2406",
    "At start, Clauseo asks your plan how much of it is left. No documents or questions go with it.",
  ),
];
export default ENTRIES;
