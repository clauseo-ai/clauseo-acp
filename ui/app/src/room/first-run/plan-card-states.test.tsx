// @vitest-environment happy-dom
// The Plan step's card in each state past its offer, drawn in the card's own language (plan-status.tsx) rather than
// the working line's grey well: the download's words and its bytes on one row over a thin bar, setting up and the
// browser's sign-in over a sweeping bar, a failure's words in the error's tone with Try again as the card's dark
// button, and Connected. Every press is the line's own, so each sends what it sent before. And the papers line under
// the cards names every plan with a card.
import { expect, test } from "vitest";
import {
  AT,
  CLAUDE,
  CODEX,
  READY,
  SIGNED_IN,
  allById,
  install,
  mountFirstRun,
  play,
  press,
  settingsView,
  setups,
  signIn,
  text,
} from "./rig.tsx";

const FRESH = [
  install(CLAUDE, { missing: { download_bytes: 237_000_000 } }),
  signIn(CLAUDE, { signed_out: {} }),
  install(CODEX, { missing: { download_bytes: 160_000_000 } }),
  signIn(CODEX, { signed_out: {} }),
];
const row = (agent: string) =>
  (allById("plan-row") as HTMLElement[]).find((r) => r.dataset["agent"] === agent) ?? null;
const status = (agent: string) => row(agent)?.querySelector<HTMLElement>(".fs-status") ?? null;
const bar = (agent: string) => status(agent)?.querySelector('[role="progressbar"]') ?? null;
const within = (agent: string, id: string) =>
  row(agent)?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
const BOTH =
  "Your documents stay on this computer. Claude or ChatGPT sees the parts it reads to answer you.";

test("downloading: the words and how far on one row, the bar the card's width, and Cancel; no well, no clock", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  await press(within(CLAUDE, "install-sign-in"));
  await play(
    t,
    signIn(CLAUDE, "queued"),
    install(CLAUDE, { downloading: { received: 95_000_000, total: 237_000_000 } }),
  );
  const card = status(CLAUDE);
  expect(card?.dataset["state"]).toBe("downloading");
  expect(card?.querySelector(".fs-status-words")?.textContent).toBe("Getting Claude ready…");
  expect(within(CLAUDE, "plan-amount")?.textContent).toBe("95 of 237 MB");
  expect(bar(CLAUDE)?.getAttribute("aria-valuenow")).toBe("40.1");
  expect(bar(CLAUDE)?.getAttribute("aria-valuetext")).toBe("Getting Claude ready… 95 MB of 237 MB");
  // the working line's well and its clock are gone from the card
  expect(row(CLAUDE)?.querySelector(".working, .working-lead")).toBeNull();
  // its one way: Cancel, quiet, which stops the download and its waiting sign-in as before
  const ways = [...(card?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
  expect(ways).toEqual(["Cancel"]);
  await press(within(CLAUDE, "signin-foot-cancel"));
  expect(setups(t).at(-1)).toEqual({ cancel_agent_install: { agent: CLAUDE } });
});

test("setting up: the stage's words over a sweeping bar, with no share and no amount", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  await play(t, install(CLAUDE, "installing"));
  expect(status(CLAUDE)?.textContent).toContain("Setting up Claude…");
  expect(bar(CLAUDE)?.hasAttribute("aria-valuenow")).toBe(false);
  expect(status(CLAUDE)?.querySelector(".fs-bar")?.hasAttribute("data-busy")).toBe(true);
  expect(within(CLAUDE, "plan-amount")).toBeNull();
});

test("signing in in the browser: the words, a sweeping bar and Cancel, which cancels the sign-in", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  await press(within(CODEX, "install-sign-in"));
  await play(t, install(CODEX, READY), signIn(CODEX, { waiting: { since: AT, nudge: false } }));
  const card = status(CODEX);
  expect(card?.dataset["state"]).toBe("waiting");
  expect(card?.querySelector(".fs-status-words")?.textContent).toBe(
    "Finish signing in with your browser.",
  );
  expect(card?.querySelector(".fs-bar")?.hasAttribute("data-busy")).toBe(true);
  await press(within(CODEX, "signin-foot-cancel"));
  expect(setups(t).at(-1)).toEqual({ cancel_sign_in: { agent: CODEX } });
});

test("a failed download: its words in the error's tone, Try again as the card's dark button, the proxy and Details quiet", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  await play(
    t,
    install(CLAUDE, { failed: { code: "agent.install_failed", hosts: [], log: ["x"] } }),
  );
  const card = status(CLAUDE);
  expect(card?.hasAttribute("data-failed")).toBe(true);
  expect(card?.dataset["code"]).toBe("agent.install_failed");
  expect(card?.querySelector(".fs-status-break")).not.toBeNull();
  expect(card?.textContent).toContain("Claude couldn't be downloaded.");
  expect(card?.querySelector(".fs-bar")).toBeNull();
  const retry = within(CLAUDE, "install-retry");
  expect(retry?.textContent).toBe("Try again");
  // the card's dark button, its width, as Sign in is in the offer
  expect(retry?.classList.contains("fs-offer-act")).toBe(true);
  const quiet = [...(card?.querySelectorAll(".fs-status-ways button") ?? [])];
  expect(quiet.map((b) => b.textContent)).toEqual(["Use the system proxy", "Details"]);
  await press(retry);
  expect(setups(t).at(-1)).toEqual({ retry_agent_install: { agent: CLAUDE } });
  await press(within(CLAUDE, "install-proxy"));
  expect(setups(t).at(-1)).toEqual({
    retry_agent_install: { agent: CLAUDE, use_system_proxy: true },
  });
});

test("connected: the card says Connected, with no bar and no ways", async () => {
  await mountFirstRun({
    matters: [],
    first: [...FRESH, install(CLAUDE, READY), signIn(CLAUDE, SIGNED_IN)],
  });
  expect(row(CLAUDE)?.querySelector('[data-testid="plan-connected"]')?.textContent).toBe(
    "Connected",
  );
  expect(status(CLAUDE)).toBeNull();
});

test("the papers line names every plan with a card: both while one is picked, and one alone when the other has none", async () => {
  const t = await mountFirstRun({ matters: [], first: FRESH });
  expect(text()).toContain(BOTH);
  await press(within(CODEX, "install-sign-in"));
  await play(t, signIn(CODEX, "queued"));
  // ChatGPT picked and on its way, Claude's card beside it: both named, never ChatGPT alone
  expect(text()).toContain(BOTH);
  expect(text()).not.toContain("this computer. ChatGPT sees");
  await play(t, install(CODEX, READY), signIn(CODEX, SIGNED_IN));
  expect(text()).toContain(BOTH);
});

test("the papers line names the one plan with a card where the firm's policy keeps the other off", async () => {
  await mountFirstRun({
    matters: [],
    first: [
      install(CLAUDE, READY),
      signIn(CLAUDE, { signed_out: {} }),
      install(CODEX, { missing: { download_bytes: 160_000_000 } }),
      signIn(CODEX, { signed_out: {} }),
    ],
    settings: settingsView({ locked: ["plans.claude-acp"] }),
  });
  expect(allById("plan-row").map((r) => (r as HTMLElement).dataset["agent"])).toEqual([CODEX]);
  expect(text()).toContain(
    "Your documents stay on this computer. ChatGPT sees the parts it reads to answer you.",
  );
});
