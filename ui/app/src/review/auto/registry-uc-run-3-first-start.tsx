// Run 3's first start (UC-1736 to UC-1787, UC-run-3-first-start.json): the steps Rohan approved as a prototype
// (first-steps.tsx), each line on the step that shows it, over the first run's scenes (registry-ud1-scene.tsx); and
// Home's first tasks (home/tasks.ts), the real room with Home's row pressed on a fresh matter of each kind: the
// lawyer's own folder, the sample, and the scratch matter. The aria label "{n} of 4" is said, not drawn. Hindi
// provisional.
import { detailed, fakeNext } from "../../room/fake-next.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { MatterSummary } from "../../transport/protocol.ts";
import type { FirstLaunchKey } from "@clauseo/components/lib/words-first-launch.ts";
import type { RoomKey } from "@clauseo/components/lib/words-room.ts";
import type { Entry } from "../entry.ts";
import { WELCOME } from "../registry-ud1.tsx";
import { render, type Scene } from "../registry-ud1-scene.tsx";
import { RoomClicking } from "../states.tsx";
import { firstLaunchWords, roomWords } from "../words.ts";

/** The first screen, tall enough for each step. */
const SCREEN = { width: 1100, height: 900 } as const;
/** A wide window, where the rail stands beside the work. */
const WIDE = { width: 1512, height: 945 } as const;

const WELCOME_S: Scene = { ...WELCOME, step: "welcome" };
const PLAN_S: Scene = { ...WELCOME, step: "plan" };
/** Claude signed in on Plan: its card says Connected, and Continue stands. */
const PLAN_ON: Scene = {
  first: true,
  step: "plan",
  events: [
    { agent_install_progress: { agent: "claude-acp", state: { ready: { version: "0.1.0" } } } },
    {
      sign_in_changed: {
        agent: "claude-acp",
        state: {
          signed_in: {
            email: "lawyer@example.com",
            plan: "Claude Max",
            method: "plan",
            source: "own",
            at: 1,
          },
        },
      },
    },
  ],
};
const MATTER_S: Scene = { ...WELCOME, step: "matter", scratch: true };

const steps = (id: string, key: FirstLaunchKey, scene: Scene): Entry => ({
  id,
  words: firstLaunchWords(key),
  screen: "first-launch/steps",
  ...SCREEN,
  render: render(scene),
});

/** A room whose one matter is `matter`, open, with no conversation yet. */
const roomWith = (matter: MatterSummary) => () =>
  new FakeTransport({ next: fakeNext({ matters: () => [detailed(matter)] }) });

const FOLDER = roomWith({
  matter: "00000000-0000-4000-8000-000000000091",
  name: "Mehta lease renewal",
  kind: "folder",
});
const SAMPLE = roomWith({
  matter: "00000000-0000-4000-8000-000000000092",
  name: "Raghavan v. Navkiran Health (sample)",
  kind: "folder",
});
const SCRATCH = roomWith({
  matter: "00000000-0000-4000-8000-000000000098",
  name: "Scratch",
  kind: "scratch",
});

const tasks = (id: string, key: RoomKey, host: () => FakeTransport): Entry => ({
  id,
  words: roomWords(key),
  screen: "home/first-tasks",
  ...WIDE,
  render: () => <RoomClicking host={host} clicks={['[data-testid="home-entry"]']} />,
});

const ENTRIES: Entry[] = [
  steps("UC-1736", "{n} of 4", WELCOME_S),
  steps("UC-1737", "Hand it a matter. It does the work.", WELCOME_S),
  steps(
    "UC-1738",
    "Whole tasks, start to finish, in your matter's own folder. Every change is saved and can be undone.",
    WELCOME_S,
  ),
  steps("UC-1739", "Get started", WELCOME_S),
  steps(
    "UC-1740",
    "Runs on your Claude or ChatGPT plan. Your papers stay on this computer.",
    WELCOME_S,
  ),
  steps("UC-1741", "Play again", WELCOME_S),
  steps(
    "UC-1742",
    "Prepare the consumer complaint against the insurer, with a chronology and case law",
    WELCOME_S,
  ),
  steps("UC-1743", "Read 14 papers, the scan too", WELCOME_S),
  steps("UC-1744", "Built a chronology", WELCOME_S),
  steps("UC-1745", "2 papers disagree", WELCOME_S),
  steps("UC-1746", "Found 6 judgments on pre-existing disease", WELCOME_S),
  steps("UC-1747", "Two helpers at once: the annexures and the claim amount", WELCOME_S),
  steps("UC-1748", "Version saved", WELCOME_S),
  steps("UC-1749", "Undo any change", WELCOME_S),
  steps("UC-1750", "Claude Pro or Max", PLAN_S),
  steps("UC-1751", "A paid ChatGPT plan", PLAN_S),
  steps("UC-1752", "Connected", PLAN_ON),
  steps("UC-1753", "Continue", PLAN_ON),
  steps("UC-1754", "Connect the plan Clauseo runs on", PLAN_S),
  steps("UC-1755", "One or both. Nothing extra to pay: your own plan does the work.", PLAN_S),
  steps("UC-1756", "Connect one plan to go on.", PLAN_S),
  steps("UC-1757", "Pick your first matter", MATTER_S),
  steps(
    "UC-1758",
    "A matter is the folder for one piece of work, such as a client's dispute or a deal.",
    MATTER_S,
  ),
  steps("UC-1759", "Open a matter folder", MATTER_S),
  steps("UC-1760", "A folder of your own papers.", MATTER_S),
  steps("UC-1761", "Try the sample matter", MATTER_S),
  steps("UC-1762", "A made-up insurance claim dispute, 14 papers.", MATTER_S),
  steps("UC-1763", "Just a quick question", MATTER_S),
  steps("UC-1764", "No papers needed.", MATTER_S),
  steps("UC-1765", "Making the sample matter…", MATTER_S),
  steps("UC-1766", "Clauseo couldn't make the sample matter.", MATTER_S),
  steps(
    "UC-1782",
    "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go. Allow Documents access above, then try again.",
    MATTER_S,
  ),
  steps(
    "UC-1783",
    "Clauseo couldn't make the sample matter: there's no free folder for it where new matters go. Open a matter folder instead.",
    MATTER_S,
  ),
  steps("UC-1784", "Back to plans", MATTER_S),
  steps(
    "UC-1785",
    "This computer is offline, so no plan can be connected yet. Once it's back online, sign in to a plan and press Continue.",
    PLAN_S,
  ),
  steps(
    "UC-1786",
    "Your firm's settings leave no plan for Clauseo to connect. Ask your IT team to turn on Claude or ChatGPT for Clauseo.",
    PLAN_S,
  ),
  steps(
    "UC-1787",
    "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go.",
    MATTER_S,
  ),
  steps("UC-1767", "Or start a new, empty matter", MATTER_S),
  tasks("UC-1768", "Give it a first task", FOLDER),
  tasks("UC-1769", "Draft", SAMPLE),
  tasks("UC-1770", "Analyse", FOLDER),
  tasks("UC-1771", "Review", FOLDER),
  tasks("UC-1772", "Explain", SCRATCH),
  tasks("UC-1773", "Research", SCRATCH),
  tasks(
    "UC-1774",
    "Prepare the consumer complaint against the insurer: a chronology, the case law on pre-existing disease, the claim amount from the bills, and an annexure index.",
    SAMPLE,
  ),
  tasks(
    "UC-1775",
    "Build a dated chronology from every paper, and flag each place two papers disagree.",
    FOLDER,
  ),
  tasks(
    "UC-1776",
    "Redline the junior's draft legal notice with tracked changes, and explain each change in a comment.",
    SAMPLE,
  ),
  tasks("UC-1777", "Summarise these papers in a page, with the key dates and who is who.", FOLDER),
  tasks(
    "UC-1778",
    "List the open issues in this matter, and what each paper says about them.",
    FOLDER,
  ),
  tasks(
    "UC-1779",
    "Explain the limitation period for a breach of contract claim, with the law behind it.",
    SCRATCH,
  ),
  tasks("UC-1780", "Draft a short legal notice demanding payment of an unpaid invoice.", SCRATCH),
  tasks("UC-1781", "Find the leading cases on when a contract term is unfair.", SCRATCH),
];

export default ENTRIES;
