// Settings › Tools' copy review entries (UC-169 to UC-196, UC-205 to UC-211, UC-250, UC-251, UC-340, UC-1581 to UC-1583, UC-1585 to UC-1598): each new string in the real settings window over the fake
// host, open at Tools in the scene that shows it (settings/sections/tools-probe.tsx, the probe's scenes), at the
// window's size. Hindi provisional.
import { mw, type McpToolsKey } from "@clauseo/components/lib/words-mcp-tools.ts";
import { ToolsSceneOver } from "../settings/sections/tools-probe.tsx";
import type { ToolsPage } from "../settings/sections/tools-scenes.ts";
import type { Entry } from "./entry.ts";
import type { WordsRef } from "./words.ts";

/** The settings window, 960 by 700 (DESIGN.md). */
const WINDOW = { width: 960, height: 700 } as const;

const toolsWords = (key: McpToolsKey): WordsRef => ({
  file: "lib/words-mcp-tools.ts",
  key,
  text: (lang) => mw(lang, key),
  later: mw.hi[key] === null,
});

const entry = (id: string, key: McpToolsKey, page: ToolsPage): Entry => ({
  id,
  words: toolsWords(key),
  screen: "settings/tools",
  ...WINDOW,
  render: (lang) => <ToolsSceneOver page={page} lang={lang} />,
});

/** Tools' entries, each id written as it is: an id never moves when an entry is added or taken out. */
export const MCP_TOOLS: Entry[] = [
  entry("UC-169", "Tools", "list"),
  entry(
    "UC-170",
    "Tools run on this computer with the same access you have: your files, your programs and the internet. Add only tools you trust.",
    "list",
  ),
  entry("UC-171", "Not used in the Safe workspace.", "list"),
  entry("UC-172", "No tools yet.", "empty"),
  entry("UC-173", "Add a tool", "empty"),
  entry("UC-174", "Your firm set these tools.", "firm-list"),
  entry("UC-175", "Your firm manages tools on this computer.", "firm-managed"),
  entry("UC-176", "Name", "add-error"),
  entry("UC-177", "Command", "add-error"),
  entry("UC-178", "A program name such as npx, or its full path.", "edit-saved"),
  entry("UC-179", "Arguments, one per line", "add-error"),
  entry("UC-180", "Environment values", "edit-saved"),
  entry("UC-181", "Saved", "edit-saved"),
  entry("UC-182", "Replace", "edit-saved"),
  entry("UC-183", "Remove {name}?", "remove-confirm"),
  entry("UC-184", "Give the tool a name.", "empty-name"),
  entry("UC-185", "That name can't be used. Choose another.", "name-taken"),
  entry("UC-186", "Use letters, numbers, - and _ only.", "name-invalid"),
  entry("UC-187", "Use a full address, such as {example}.", "url-invalid"),
  entry("UC-188", "Address", "remote"),
  entry("UC-189", "Headers", "remote"),
  // plan.md's changes after the first look: Import leads, and the host finds a bare program name itself
  entry("UC-190", "Import {count} tools from {source}", "empty-import"),
  entry("UC-191", "Import 1 tool from {source}", "empty-import"),
  entry("UC-192", "Imported {count} tools.", "list-import"),
  entry("UC-193", "Imported 1 tool.", "imported-one"),
  entry("UC-194", "{count} couldn't be imported.", "list-import"),
  entry("UC-195", "Clauseo couldn't find {program} on this computer.", "add-error"),
  entry("UC-196", "Use a program name or its full path on this computer.", "command-invalid"),
  entry("UC-205", "Use letters, numbers and _ only.", "env-invalid"),
  // one line for each tool an import left out, why in plain words
  entry("UC-206", "{name}: Clauseo couldn't find {program} on this computer.", "import-reasons"),
  entry("UC-207", "{name}: it uses a setting Clauseo doesn't support yet.", "import-reasons"),
  entry("UC-208", "{name}: it needs a value that isn't set on this computer.", "import-reasons"),
  entry("UC-209", "{name}: a tool with this name is already added.", "import-reasons"),
  entry("UC-210", "{name}: Clauseo couldn't read its settings.", "import-reasons"),
  entry(
    "UC-211",
    "{name}: it comes from a project you haven't approved in Claude Code.",
    "import-reasons",
  ),
  // A4, import over the real host: the button while in flight, and the left-out ones the host doesn't name
  entry("UC-250", "Importing…", "importing"),
  entry("UC-251", "{count} more couldn't be imported.", "import-result"),
  // a tool one import's approval box had no room for; the next import adds it
  entry(
    "UC-340",
    "{name}: there were too many tools to import at once. Import again to add it.",
    "import-reasons",
  ),
  // the form's help: the fold on reading a provider's set-up, and the line under the switch for each side
  entry("UC-1585", "How do I add a tool?", "add-command"),
  entry(
    "UC-1586",
    "Use Address when the tool's provider gives you a web address (URL).",
    "add-address",
  ),
  entry(
    "UC-1587",
    "Use Command when the provider gives you a program to run on this computer.",
    "add-command",
  ),
  entry(
    "UC-1588",
    "Add a tool here as you would add it to Claude. Most providers give set-up steps for Claude, Claude Desktop or Claude Code, with either a web address or a command.",
    "help",
  ),
  entry("UC-1589", "If they give a web address", "help"),
  entry(
    "UC-1590",
    "Choose Address. In Name, type a short name of your own. In Address, copy the whole address, starting https://: the URL Claude asks for when you add a custom connector. If they give two, use the one ending in /mcp, not /sse.",
    "help",
  ),
  entry(
    "UC-1591",
    "If they give a key in a header such as {example}, choose Add under Headers: the part before the colon is its name, and everything after the colon its value.",
    "help",
  ),
  entry("UC-1592", "If they give a command", "help"),
  entry(
    "UC-1593",
    'Choose Command. Instructions for Claude Desktop show a block like this one: the name in quotes at its top goes in Name, and "command" in Command.',
    "help",
  ),
  entry(
    "UC-1594",
    'Each item of "args" goes on its own line in Arguments, without its quotes and commas. For each item of "env", choose Add under Environment values and copy its name and its value.',
    "help",
  ),
  entry(
    "UC-1595",
    "If they give only a command, such as {example}, its first word goes in Command and each word after it on its own line in Arguments.",
    "help",
  ),
  entry("UC-1596", "In the form:", "help"),
  entry(
    "UC-1597",
    "Put keys and passwords only in Environment values or Headers. Clauseo saves them on this computer and never shows them again. Never paste a key into a question: it would go to the agent with your words.",
    "help",
  ),
  entry(
    "UC-1598",
    "If you already use the tool in Claude Desktop, Claude Code or Codex, choose Cancel and look for its Import button instead.",
    "help",
  ),
  entry(
    "UC-1581",
    "If the tool asks you to sign in, as it does in Claude, leave Headers empty. After Save, its row under Your tools offers Sign in, which opens your browser. Add a key only if the provider gives you one.",
    "help",
  ),
  entry(
    "UC-1582",
    "Instructions for Claude Code give the same in one line: the name, the address, then each header after --header.",
    "help",
  ),
  entry(
    "UC-1583",
    "Instructions for Claude Code give one line instead. The name comes just before --, and each --env value goes in Environment values, its name before the = and its value after. After --, the first word goes in Command and each word after it on its own line in Arguments.",
    "help",
  ),
];
