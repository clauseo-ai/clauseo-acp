// @vitest-environment happy-dom
// The Plan step as run 4 drew it (first-steps.tsx, training.tsx, first-screen.tsx) in the real room over the fake host:
// each card says which plans work, ChatGPT's tagged Free to try, its one button with the download's size as fine print;
// once a plan is connected, keeping client work out of training stands under the cards with a row per connected plan,
// whose Open button opens that plan's settings page and whose tick is kept on this computer; Continue never waits for
// it. And the matter's gate no longer says ChatGPT needs a paid plan.
import { afterEach, beforeEach, expect, test } from "vitest";
import { TRAINING } from "@clauseo/components/clauseo/first-launch/training-facts.ts";
import { readMarks } from "./first-start-step.ts";
import { readTrainingOff } from "./training-off.ts";
import {
  AT,
  CLAUDE,
  CODEX,
  READY,
  SIGNED_IN,
  allById,
  byId,
  install,
  mountFirstRun,
  play,
  press,
  signIn,
  text,
  unmountRoom,
} from "./rig.tsx";

const KEY = "clauseo.training-off";
const FRESH = [
  install(CLAUDE, { missing: { download_bytes: 240_000_000 } }),
  signIn(CLAUDE, { signed_out: {} }),
  install(CODEX, { missing: { download_bytes: 210_000_000 } }),
  signIn(CODEX, { signed_out: {} }),
];
const row = (agent: string) =>
  (allById("plan-row") as HTMLElement[]).find((r) => r.dataset["agent"] === agent) ?? null;
const trainingRows = () => allById("training-row") as HTMLElement[];

beforeEach(() => localStorage.removeItem(KEY));
afterEach(() => localStorage.removeItem(KEY));

test("each card leads with its plan's mark, says which plans work, and ChatGPT's is tagged Free to try", async () => {
  await mountFirstRun({ matters: [], first: FRESH });
  const claude = row(CLAUDE);
  const chatgpt = row(CODEX);
  expect(claude?.querySelector('svg[data-plan="claude"]')).not.toBeNull();
  expect(chatgpt?.querySelector('svg[data-plan="chatgpt"]')).not.toBeNull();
  expect(claude?.textContent).toContain("Claude Pro or Max. Max suits daily work.");
  expect(chatgpt?.textContent).toContain("Any ChatGPT plan, Free included.");
  expect(chatgpt?.querySelector('[data-testid="plan-tag"]')?.textContent).toBe("Free to try");
  expect(claude?.querySelector('[data-testid="plan-tag"]')).toBeNull();
  // no screen says ChatGPT needs a paid plan
  expect(text()).not.toMatch(/paid ChatGPT/);
  // what it asks stands above the cards
  const heading = document.querySelector("h1");
  expect(heading?.textContent).toBe("Connect the plan Clauseo runs on");
  expect(text()).toContain(
    "Clauseo works on your own Claude or ChatGPT account. Connect one or both.",
  );
  expect(heading!.compareDocumentPosition(claude!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // the card's own button, its size as fine print under it, no strip with a button in its corner
  const offer = chatgpt?.querySelector(".fs-offer");
  expect(offer?.querySelector("button")?.textContent).toBe("Sign in with ChatGPT");
  expect(offer?.querySelector(".fs-offer-fine")?.textContent).toBe(
    "Downloads about 210 MB the first time",
  );
  expect(chatgpt?.querySelector(".working")).toBeNull();
});

test("an account found on this computer: the card says so over its Use it, which uses it", async () => {
  const t = await mountFirstRun({
    matters: [],
    first: [install(CLAUDE, READY), signIn(CLAUDE, { login_found: { from: "claude_code" } })],
  });
  const offer = row(CLAUDE)?.querySelector(".fs-offer");
  expect(offer?.getAttribute("data-state")).toBe("login-found");
  expect(offer?.textContent).toContain(
    "Clauseo found your Claude account from Claude Code and will use it here.",
  );
  await press("Use it");
  expect(t.setups()).toEqual([{ use_found_login: { agent: CLAUDE } }]);
});

test("the training panel stands only once a plan is connected, one row per connected plan, and Continue never waits for it", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  expect(byId("training-panel")).toBeNull();
  await play(t, install(CLAUDE, READY), signIn(CLAUDE, SIGNED_IN));
  expect(byId("training-panel")?.textContent).toContain(
    "You've read more privacy policies than we ever will. Here's the one switch that matters.",
  );
  expect(trainingRows().map((r) => r.dataset["plan"])).toEqual(["claude"]);
  // the drawn row: Claude's own label and line, and where it is
  const claude = trainingRows()[0]!;
  expect(claude.textContent).toContain("Settings › Privacy");
  expect(claude.textContent).toContain("Help improve our AI models");
  expect(claude.textContent).toContain(
    "Allow the use of your chats and coding sessions to train and improve Anthropic AI models.",
  );
  // nothing ticked, and Continue goes on
  const go = byId<HTMLButtonElement>("plans-continue");
  expect(go?.disabled).toBe(false);
  await play(t, install(CODEX, READY), signIn(CODEX, SIGNED_IN));
  expect(trainingRows().map((r) => r.dataset["plan"])).toEqual(["claude", "chatgpt"]);
  expect(trainingRows()[1]?.textContent).toContain("Improve the model for everyone");
  expect(allById("training-panel")).toHaveLength(1);
  await press(byId("plans-continue"));
  expect(readMarks().connected).toBe(true);
});

test("Open {name} settings opens that plan's own settings page", async () => {
  const t = await mountFirstRun({
    matters: [],
    first: [install(CODEX, READY), signIn(CODEX, SIGNED_IN)],
  });
  await press("Open ChatGPT settings");
  expect(t.only("open_external").map((c) => c.url)).toEqual([TRAINING.chatgpt.url]);
  expect(TRAINING.chatgpt.url).toBe("https://chatgpt.com/#settings/DataControls");
  expect(TRAINING.claude.url).toBe("https://claude.ai/settings/data-privacy-controls");
});

test("the tick is kept on this computer: ticked, the next start shows it ticked", async () => {
  const first = [install(CLAUDE, READY), signIn(CLAUDE, SIGNED_IN)];
  await mountFirstRun({ matters: [], first });
  const tick = () => trainingRows()[0]?.querySelector<HTMLElement>('[role="checkbox"]') ?? null;
  expect(tick()?.getAttribute("aria-checked")).toBe("false");
  await press(tick());
  expect(tick()?.getAttribute("aria-checked")).toBe("true");
  expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toEqual({ claude: true, chatgpt: false });
  await unmountRoom();
  await mountFirstRun({ matters: [], first });
  expect(tick()?.getAttribute("aria-checked")).toBe("true");
  expect(readTrainingOff()).toEqual({ claude: true, chatgpt: false });
});

test("the matter's gate: ChatGPT's no-plan line says any ChatGPT plan works, Free included", async () => {
  await mountFirstRun({
    first: [
      install(CLAUDE, READY),
      signIn(CLAUDE, { signed_out: {} }),
      install(CODEX, READY),
      signIn(CODEX, { failed: { code: "signin.no_plan", at: AT } }),
    ],
  });
  await press(document.querySelector<HTMLElement>('.fl-gate-plan[data-plan="chatgpt"]'));
  expect(text()).toContain("Clauseo works with any ChatGPT plan, Free included.");
  expect(text()).not.toContain("paid ChatGPT plan");
});
