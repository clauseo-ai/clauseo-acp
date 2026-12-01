// UD1-107 to UD1-118 (run 4, the Plan step and keeping client work out of training), apart from registry-ud1.tsx to
// keep it under the size limit: the cards' lines and tag over both plans not yet connected, the training panel with
// ChatGPT connected and with both, ChatGPT's no-plan line in the matter's gate, and Settings › Privacy's Model
// training. Their place in UD1's SCENES is their id; the two Settings lines are nulls there, their entries below.
import type { FirstLaunchKey } from "@clauseo/components/lib/words-first-launch.ts";
import type { AgentId, InstallProgress, SetupEvent, SignIn } from "../transport/protocol.ts";
import { keepTrainingOff } from "../room/first-run/training-off.ts";
import type { Entry } from "./entry.ts";
import { CHATGPT_NO_PLAN } from "./registry-ud1-signin.tsx";
import type { Scene } from "./registry-ud1-scene.tsx";
import { SettingsOver } from "./states-settings.tsx";
import { firstLaunchWords } from "./words.ts";

const CLAUDE: AgentId = "claude-acp";
const CODEX: AgentId = "codex-acp";
const install = (agent: AgentId, state: InstallProgress): SetupEvent => ({
  agent_install_progress: { agent, state },
});
const signIn = (agent: AgentId, state: SignIn): SetupEvent => ({
  sign_in_changed: { agent, state },
});

/** Plan, neither plan here yet: both cards with their Sign in and the download's size under it. */
const PLAN: Scene = {
  first: true,
  step: "plan",
  events: [
    install(CLAUDE, { missing: { download_bytes: 240_000_000 } }),
    signIn(CLAUDE, { signed_out: {} }),
    install(CODEX, { missing: { download_bytes: 210_000_000 } }),
    signIn(CODEX, { signed_out: {} }),
  ],
};
const signedIn = (agent: AgentId, plan: string) =>
  signIn(agent, {
    signed_in: { email: "lawyer@example.com", plan, method: "plan", source: "own", at: 1 },
  });
/** Plan with ChatGPT connected: the training panel under the cards, ChatGPT's row in it. */
const CHATGPT_ON: Scene = {
  first: true,
  step: "plan",
  events: [
    install(CLAUDE, { missing: { download_bytes: 240_000_000 } }),
    signIn(CLAUDE, { signed_out: {} }),
    install(CODEX, { ready: { version: "0.1.0" } }),
    signedIn(CODEX, "ChatGPT Free"),
  ],
};
/** Plan with both connected: a row for each. */
const BOTH_ON: Scene = {
  first: true,
  step: "plan",
  events: [
    install(CLAUDE, { ready: { version: "0.1.0" } }),
    signedIn(CLAUDE, "Claude Max"),
    install(CODEX, { ready: { version: "0.1.0" } }),
    signedIn(CODEX, "ChatGPT Free"),
  ],
};

/** UD1-107 onwards, in order: each line, its scene and its screen. */
export const RUN4_SCENES: ([FirstLaunchKey, Scene, string] | null)[] = [
  ["Claude Pro or Max. Max suits daily work.", PLAN, "steps"],
  ["Any ChatGPT plan, Free included.", PLAN, "steps"],
  ["Free to try", PLAN, "steps"],
  ["Downloads about {mb} MB the first time", PLAN, "steps"],
  ["Clauseo works on your own Claude or ChatGPT account. Connect one or both.", PLAN, "steps"],
  ["Keep client work out of training", CHATGPT_ON, "steps"],
  [
    "You've read more privacy policies than we ever will. Here's the one switch that matters.",
    CHATGPT_ON,
    "steps",
  ],
  ["Open {name} settings", BOTH_ON, "steps"],
  ["I've switched it off", BOTH_ON, "steps"],
  ["Clauseo works with any ChatGPT plan, Free included.", CHATGPT_NO_PLAN, "signin-noplan"],
  // UD1-117 and UD1-118: Settings › Privacy's Model training (RUN4_ENTRIES)
  null,
  null,
];

/** Settings › Privacy, tall enough for its groups; the second with Claude's tick kept. A cell is a page of its own,
 * so the tick is kept as the cell is made, before the window reads it. */
const privacy = (id: string, key: FirstLaunchKey, ticked: boolean): Entry => ({
  id,
  words: firstLaunchWords(key),
  screen: "settings/privacy",
  width: 960,
  height: 1000,
  render: (lang) => {
    keepTrainingOff("claude", ticked);
    return <SettingsOver section="privacy" lang={lang} />;
  },
});

export const RUN4_ENTRIES: Entry[] = [
  privacy("UD1-117", "Model training", false),
  privacy("UD1-118", "You switched it off", true),
];
