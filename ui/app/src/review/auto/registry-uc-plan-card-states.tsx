// The Plan step's cards past their offer (UC-1980, UC-plan-card-states.json): each card draws its download in its own
// language (plan-status.tsx), what happens on the left and how far on the right of one row over a thin bar. Both
// plans download at about 40%, each with its Cancel, as Rohan saw them on the signed build. Hindi provisional.
import type { InstallProgress, SetupEvent, SignIn } from "../../transport/protocol.ts";
import type { Entry } from "../entry.ts";
import { render, type Scene } from "../registry-ud1-scene.tsx";
import { firstLaunchWords } from "../words.ts";

const CLAUDE = "claude-acp";
const CODEX = "codex-acp";
const install = (agent: string, state: InstallProgress): SetupEvent => ({
  agent_install_progress: { agent, state },
});
const signIn = (agent: string, state: SignIn): SetupEvent => ({
  sign_in_changed: { agent, state },
});

/** Both plans pressed: each downloads, its sign-in waiting for it. */
const DOWNLOADING: Scene = {
  first: true,
  step: "plan",
  online: true,
  events: [
    install(CLAUDE, { downloading: { received: 95_000_000, total: 237_000_000 } }),
    signIn(CLAUDE, "queued"),
    install(CODEX, { downloading: { received: 64_000_000, total: 160_000_000 } }),
    signIn(CODEX, "queued"),
  ],
};

const ENTRIES: Entry[] = [
  {
    id: "UC-1980",
    words: firstLaunchWords("{done} of {total} MB"),
    screen: "first-launch/steps",
    width: 1100,
    height: 900,
    render: render(DOWNLOADING),
  },
];

export default ENTRIES;
