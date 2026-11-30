// Suggested tools' copy review entries (UC-1600 to UC-1630, UC-1639 to UC-1656, UC-suggested-legal-tools.json): each new string of
// Settings › Tools' Suggested, its rows' sign-in and Clauseo connectors' panel in the real settings window over the
// fake host, open at Tools in the scene that shows it (settings/sections/tools-scenes.ts), and About's credit; then the
// programs that run on this computer. The two sign-in error codes and the two install ones take their U3-err entries
// from ERROR_WORDS (registry.tsx). Hindi provisional.
import { sg, type SuggestedToolsKey } from "@clauseo/components/lib/words-suggested-tools.ts";
import { ToolsSceneOver } from "../../settings/sections/tools-probe.tsx";
import type { ToolsPage } from "../../settings/sections/tools-scenes.ts";
import type { Entry } from "../entry.ts";
import { SettingsOver } from "../states-settings.tsx";
import type { WordsRef } from "../words.ts";

/** The settings window, 960 by 700 (DESIGN.md). */
const WINDOW = { width: 960, height: 700 } as const;

const words = (key: SuggestedToolsKey): WordsRef => ({
  file: "lib/words-suggested-tools.ts",
  key,
  text: (lang) => sg(lang, key),
  later: sg.hi[key] === null,
});

const entry = (id: string, key: SuggestedToolsKey, page: ToolsPage): Entry => ({
  id,
  words: words(key),
  screen: "settings/tools",
  ...WINDOW,
  render: (lang) => <ToolsSceneOver page={page} lang={lang} />,
});

/** The entries, each id written as it is: an id never moves when an entry is added or taken out. */
const ENTRIES: Entry[] = [
  entry("UC-1600", "Suggested tools", "suggested"),
  // UC-1634: a card once its tool is added, on Settings › Tools (first start's tools step, where it stood first,
  // retired in run 3)
  entry("UC-1634", "Added", "program-done"),
  entry("UC-1601", "Tools for legal work, run online by their makers.", "suggested"),
  entry("UC-1602", "India", "suggested"),
  entry("UC-1603", "United Kingdom", "suggested"),
  entry("UC-1604", "United States", "suggested"),
  entry("UC-1605", "Canada", "suggested"),
  entry("UC-1606", "Any country", "suggested"),
  entry("UC-1607", "Free", "suggested"),
  entry("UC-1608", "Free to start, then paid", "suggested"),
  entry("UC-1609", "Clauseo credits", "suggested"),
  entry("UC-1610", "What your agent asks it, such as searches, goes to {maker}.", "suggested"),
  entry("UC-1611", "Indian case law, by Clauseo", "suggested"),
  entry("UC-1612", "US case law, court dockets and citation checks.", "suggested"),
  entry("UC-1613", "UK legislation, from the UK government's AI incubator.", "suggested"),
  entry("UC-1614", "US federal and state statutes, regulations and case law.", "suggested"),
  entry(
    "UC-1615",
    "Canadian case law and statutes, from York University and Toronto Metropolitan University.",
    "suggested",
  ),
  entry(
    "UC-1616",
    "Indian company and LLP records from the MCA, and GST registrations.",
    "suggested",
  ),
  entry("UC-1617", "US federal laws, regulations and other official publications.", "suggested"),
  entry("UC-1618", "Climate-aligned contract clauses.", "suggested"),
  entry("UC-1619", "Get a key from {maker}", "suggested-key"),
  entry("UC-1620", "Kept on this computer and sent only to {maker}.", "suggested-key"),
  entry("UC-1621", "Paste the key from {maker} first.", "suggested-key-empty"),
  entry("UC-1622", "Finish signing in, in your browser.", "sign-in"),
  entry("UC-1623", "Signed in", "sign-in"),
  entry(
    "UC-1624",
    "You already have a tool named {name}. Rename or remove it to add this one.",
    "suggested-taken",
  ),
  entry("UC-1625", "Set up", "clauseo-new"),
  entry("UC-1626", "Manage", "suggested"),
  entry("UC-1627", "Clauseo connectors", "clauseo-panel"),
  entry("UC-1628", "Back to tools", "clauseo-panel"),
  {
    id: "UC-1629",
    words: words("Indian case law, by Clauseo, is powered by Indian Kanoon."),
    screen: "settings/about",
    ...WINDOW,
    render: (lang) => <SettingsOver section="about" lang={lang} />,
  },
  entry("UC-1630", "Your tools", "suggested"),
  entry("UC-1639", "Singapore", "programs"),
  entry("UC-1640", "Malaysia", "programs"),
  entry("UC-1641", "Germany", "programs"),
  entry("UC-1642", "European Union", "programs"),
  entry("UC-1643", "Runs on this computer. Made by {maker}, a community project.", "programs"),
  entry("UC-1644", "Installing…", "program-installing"),
  entry(
    "UC-1645",
    "Singapore's Acts and subsidiary legislation, from Singapore Statutes Online.",
    "programs",
  ),
  entry("UC-1646", "Malaysia's federal Acts, from the Laws of Malaysia.", "programs"),
  entry("UC-1647", "German federal law, court decisions and Bundestag papers.", "programs"),
  entry(
    "UC-1648",
    "UK case law from Find Case Law, legislation and Parliament's records.",
    "programs",
  ),
  entry("UC-1649", "EU treaties, regulations, directives and case law, from EUR-Lex.", "programs"),
  entry(
    "UC-1650",
    "UK company records from Companies House: officers, filings and charges.",
    "programs",
  ),
  entry(
    "UC-1651",
    "Tools for legal work. Most run online by their makers; some run on this computer.",
    "programs",
  ),
  entry("UC-1652", "Key from {maker}", "suggested-key"),
  entry("UC-1653", "Needs installing again before your agent can use it.", "program-missing"),
  entry("UC-1654", "Reinstall", "program-missing"),
  entry(
    "UC-1655",
    "Signing up first, or closed the page? When you're ready, press Open sign-in again.",
    "sign-in-again",
  ),
  entry("UC-1656", "Open sign-in again", "sign-in-again"),
];

export default ENTRIES;
