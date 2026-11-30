// First start's suggested tools step (UC-1632 to UC-1638, UC-suggested-legal-tools.json): its lead (its heading is
// Settings' own, "Suggested tools", UC-1600; UC-1631 was the step's own heading until the two took one name), a card
// once its tool is added, the step's Done, and the step folded to its one line. The real room on the first screen over
// the fake host, with Settings › Tools' fake (tools-fake.ts): Claude ready and signed out (the set-up first, both plans
// named), or signed in (the plan named); one tool added and one signed in. Hindi provisional.
import { sg, type SuggestedToolsKey } from "@clauseo/components/lib/words-suggested-tools.ts";
import { FakeTools, SUGGESTED, remote } from "../../settings/sections/tools-fake.ts";
import type { McpSignIn, SetupEvent } from "../../transport/protocol.ts";
import type { Entry } from "../entry.ts";
import { render, type Scene } from "../registry-ud1-scene.tsx";
import type { WordsRef } from "../words.ts";

/** The first screen with the step: tall enough for its cards. */
const WINDOW = { width: 1100, height: 1400 } as const;
const SCREEN = "first-launch/welcome";

const words = (key: SuggestedToolsKey): WordsRef => ({
  file: "lib/words-suggested-tools.ts",
  key,
  text: (lang) => sg(lang, key),
  later: sg.hi[key] === null,
});

const READY: SetupEvent = {
  agent_install_progress: { agent: "claude-acp", state: { ready: { version: "0.1.0" } } },
};
const SIGNED_OUT: SetupEvent[] = [
  READY,
  { sign_in_changed: { agent: "claude-acp", state: { signed_out: {} } } },
];
const SIGNED_IN: SetupEvent[] = [
  READY,
  {
    sign_in_changed: {
      agent: "claude-acp",
      state: {
        signed_in: {
          email: "asha@rathi-law.in",
          plan: "Claude Max",
          method: "plan",
          source: "own",
          at: Date.UTC(2026, 10, 24, 9, 0),
        },
      },
    },
  },
];

const url = (id: string) => SUGGESTED.find((s) => s.id === id)?.url ?? "";

/** The fake with `added`'s tools already the lawyer's, by suggestion id and name, each signed in as it says; a
 * sign-in started here waits in the browser, so the review page can show it. */
const tools =
  (added: [string, string, McpSignIn?][] = []) =>
  () => {
    const fake = new FakeTools({
      control: "lawyer",
      servers: added.map(([id, name, sign_in]) =>
        remote(name, url(id), sign_in === undefined ? {} : { sign_in }),
      ),
      suggested: SUGGESTED,
    });
    fake.holdSignIn = true;
    return fake;
  };

const LATER = '[data-testid="first-tools-later"]';

const scene = (over: Partial<Scene> = {}) =>
  render({ first: true, events: SIGNED_OUT, tools: tools(), ...over });

const STEP = scene();
const NAMED = scene({ events: SIGNED_IN });
const ONE = tools([["lex_uk", "lex-uk"]]);
const ADDED = scene({
  tools: tools([
    ["lex_uk", "lex-uk"],
    ["vaquill_us", "vaquill-us", "signed_in"],
  ]),
});
const FOLDED_NONE = scene({ clicks: [LATER] });
const FOLDED_ONE = scene({ tools: ONE, clicks: [LATER] });
const FOLDED_TWO = scene({
  tools: tools([
    ["lex_uk", "lex-uk"],
    ["a2aj_canada", "a2aj-canada"],
  ]),
  clicks: [LATER],
});

const entry = (id: string, key: SuggestedToolsKey, shown: Entry["render"]): Entry => ({
  id,
  words: words(key),
  screen: SCREEN,
  ...WINDOW,
  render: shown,
});

/** The entries, each id written as it is: an id never moves when an entry is added or taken out. */
const ENTRIES: Entry[] = [
  entry(
    "UC-1632",
    "{name} can search these for you. Add any now, or later in Settings › Tools.",
    NAMED,
  ),
  entry(
    "UC-1633",
    "Claude or ChatGPT can search these for you. Add any now, or later in Settings › Tools.",
    STEP,
  ),
  entry("UC-1634", "Added", ADDED),
  entry("UC-1635", "Done", ADDED),
  entry("UC-1636", "1 tool added", FOLDED_ONE),
  entry("UC-1637", "{count} tools added", FOLDED_TWO),
  entry("UC-1638", "No tools added. Add them any time in Settings › Tools.", FOLDED_NONE),
];

export default ENTRIES;
