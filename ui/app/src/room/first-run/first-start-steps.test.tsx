// @vitest-environment happy-dom
// First start in steps (run 3, first-steps.tsx and first-screen.tsx) in the real room over the fake host: a fresh start
// opens at Welcome, with Clauseo shown at work, and Get started moves to Plan, kept for the next start; Plan's Continue
// waits for a plan that can answer, and each plan keeps its own sign-in, so both can be connected, then moves to Skills
// and tools (first-extras.test.tsx), whose Continue always stands; Matter offers the
// lawyer's folder, the sample and a quick question. The sample is a `sample` create of the sample's name (the next
// number when the name is taken, and its own line when the host refuses it), and lands on Home's first tasks, whose
// press fills the composer and sends nothing; a quick question opens the scratch matter's own tasks.
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MatterSummary } from "../../transport/protocol.ts";
import { uuid } from "../../testing/stream-script.ts";
import { FIRST_STEP_KEY, readMarks } from "./first-start-step.ts";
import type { PermissionRow, PermissionsHost } from "./permissions-host.ts";
import { SAMPLE_MARKS_KEY, SAMPLE_NAME } from "./sample.ts";
import {
  CLAUDE,
  CODEX,
  MADE_MATTER,
  READY,
  SIGNED_IN,
  allById,
  byId,
  install,
  mountFirstRun,
  play,
  press,
  sent,
  settingsView,
  settle,
  signIn,
  text,
  toStep,
  unmountRoom,
} from "./rig.tsx";

const SCRATCH: MatterSummary = { matter: uuid(8, 2), name: "Scratch", kind: "scratch" };
const SIGNED_OUT = [install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })];

const forget = () => {
  localStorage.removeItem(FIRST_STEP_KEY);
  localStorage.removeItem(SAMPLE_MARKS_KEY);
};
beforeEach(forget);
afterEach(forget);

/** Home's first tasks, by their words. */
const tasks = () =>
  allById("home-task").map((t) => t.querySelector(".home-task-words")?.textContent);

/** Waits for Home's chunk. */
async function home() {
  for (let i = 0; i < 6 && byId("home-tasks") === null; i += 1) await settle();
}

test("a fresh start opens at Welcome, shown at work; Get started moves to Plan, and the next start opens there", async () => {
  await mountFirstRun({ step: "welcome", matters: [], first: SIGNED_OUT });
  localStorage.removeItem(FIRST_STEP_KEY);
  expect(byId("first-welcome")).not.toBeNull();
  expect(byId("welcome-demo")).not.toBeNull();
  expect(text()).toContain(
    "Runs on your Claude or ChatGPT plan. Your documents stay on this computer.",
  );
  expect(byId("first-plans")).toBeNull();
  await press(byId("get-started"));
  expect(byId("first-welcome")).toBeNull();
  expect(byId("first-plans")).not.toBeNull();
  expect(readMarks()).toEqual({ welcomed: true, connected: false, extras: false });
  // a new start reads the mark back: Plan, not Welcome again
  await unmountRoom();
  await mountFirstRun({ step: "plan", matters: [], first: SIGNED_OUT });
  expect(byId("first-plans")).not.toBeNull();
});

test("Plan's Continue waits for a plan that can answer; each plan keeps its own sign-in, so both can be connected", async () => {
  const t = await mountFirstRun({
    step: "plan",
    matters: [],
    first: [...SIGNED_OUT, install(CODEX, READY), signIn(CODEX, { signed_out: {} })],
    online: true,
  });
  const go = () => byId<HTMLButtonElement>("plans-continue");
  expect(go()?.disabled).toBe(true);
  expect(byId("plans-wait")?.textContent).toBe("Connect one plan to go on.");
  await press(go());
  expect(byId("first-plans")).not.toBeNull();
  await play(t, signIn(CLAUDE, SIGNED_IN));
  const card = (agent: string) =>
    document.querySelector(`[data-testid="plan-row"][data-agent="${agent}"]`);
  expect(card(CLAUDE)?.querySelector('[data-testid="plan-connected"]')?.textContent).toBe(
    "Connected",
  );
  // ChatGPT's own sign-in is still there: one plan, or both
  expect(card(CODEX)?.textContent).toContain("Sign in with ChatGPT");
  expect(go()?.disabled).toBe(false);
  expect(byId("plans-wait")).toBeNull();
  await press(go());
  await settle();
  expect(byId("first-extras")).not.toBeNull();
  expect(readMarks()).toEqual({ welcomed: true, connected: true, extras: false });
  // both are optional: Continue stands with nothing added, and moves to Matter
  await press(byId("first-extras-continue"));
  expect(byId("first-matter")).not.toBeNull();
  expect(readMarks()).toEqual({ welcomed: true, connected: true, extras: true });
});

test("Matter offers the lawyer's folder, the sample and a quick question; the sample lands on Home's first tasks", async () => {
  const t = await mountFirstRun({ step: "matter", matters: [SCRATCH], first: SIGNED_OUT });
  expect(byId("open-folder")).not.toBeNull();
  expect(byId("quick-question")).not.toBeNull();
  await press(byId("try-sample"));
  expect(sent(t, "create_matter")).toEqual([{ name: SAMPLE_NAME, source: "sample" }]);
  await home();
  expect(byId("home")?.querySelector("h2")?.textContent).toBe("Give it a first task");
  expect(tasks()).toEqual([
    "Prepare the consumer complaint against the insurer: a chronology, the case law on pre-existing disease, the claim amount from the bills, and an annexure index.",
    "Build a dated chronology from every document, and flag each place two documents disagree.",
    "Redline the junior's draft legal notice with tracked changes, and explain each change in a comment.",
  ]);
  // a task fills the composer and sends nothing: the lawyer reads it, edits it or not, and asks
  await press(allById("home-task")[1] as HTMLElement);
  const field = byId<HTMLTextAreaElement>("composer");
  expect(field?.value ?? field?.textContent).toBe(
    "Build a dated chronology from every document, and flag each place two documents disagree.",
  );
  expect(sent(t, "send_prompt")).toEqual([]);
  expect(sent(t, "create_thread")).toEqual([]);
});

test("a sample folder already on disk (command.invalid) tries the next number; another refusal says its own line", async () => {
  let tries = 0;
  const t = await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    create: (name) => {
      tries += 1;
      if (tries === 1) throw { code: "command.invalid", message: "exists", retryable: false };
      if (name.includes("(sample 2)"))
        throw { code: "matter.folder_unreadable", message: "no", retryable: false };
      return { matter_created: { matter: MADE_MATTER } };
    },
  });
  await press(byId("try-sample"));
  expect(sent(t, "create_matter").map((c) => c.name)).toEqual([
    SAMPLE_NAME,
    "Raghavan v. Navkiran Health (sample 2)",
  ]);
  // Documents access refused, and no Documents row on screen (none listed): the cause alone, pointing at nothing
  expect(byId("sample-failed")?.textContent).toBe(
    "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go.",
  );
  expect(byId("first-matter")).not.toBeNull();
});

test("a sample refused Documents access names the Documents row only while that row is on screen to allow", async () => {
  const docs: PermissionRow = {
    id: "files_documents",
    state: "not_asked",
    folder: "Documents",
    settings_path: null,
    note: null,
  };
  const host: PermissionsHost = { list: async () => [docs], ask: async () => docs };
  await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    permissions: host,
    create: () => {
      throw { code: "matter.folder_permission", message: "no", retryable: false };
    },
  });
  expect(
    document.querySelector('[data-testid="permission-row"][data-id="files_documents"]'),
  ).not.toBeNull();
  await press(byId("try-sample"));
  expect(byId("sample-failed")?.textContent).toBe(
    "Clauseo couldn't make the sample matter: it isn't allowed into the folder where new matters go. Allow access to the Documents folder above, then try again.",
  );
});

test("a folder a removed sample matter still names (matter.folder_is_matter) tries the next number, and the sample is made", async () => {
  const t = await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    create: (name) => {
      if (name === SAMPLE_NAME)
        throw { code: "matter.folder_is_matter", message: "a forgotten matter", retryable: false };
      return { matter_created: { matter: MADE_MATTER } };
    },
  });
  await press(byId("try-sample"));
  expect(sent(t, "create_matter").map((c) => c.name)).toEqual([
    SAMPLE_NAME,
    "Raghavan v. Navkiran Health (sample 2)",
  ]);
  expect(byId("sample-failed")).toBeNull();
  await home();
  expect(tasks()[0]).toContain("Prepare the consumer complaint");
});

test("every name taken: the sample says there's no free folder and points to the lawyer's own", async () => {
  await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    create: () => {
      throw { code: "command.invalid", message: "exists", retryable: false };
    },
  });
  await press(byId("try-sample"));
  expect(byId("sample-failed")?.textContent).toBe(
    "Clauseo couldn't make the sample matter: there's no free folder for it where new matters go. Open a matter folder instead.",
  );
});

test("a matter of the lawyer's own named like the sample gets a folder's first tasks: the sample is known by id", async () => {
  await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    picked: { folder: "folder-ref-1", display: `Documents/${SAMPLE_NAME}` },
  });
  await press(byId("open-folder"));
  await home();
  expect(tasks()[0]).toBe(
    "Summarise these documents in a page, with the key dates and who is who.",
  );
});

test("a new step's heading takes the focus: Get started, Continue and Back never leave it on a button that's gone", async () => {
  const t = await mountFirstRun({
    step: "welcome",
    matters: [SCRATCH],
    first: SIGNED_OUT,
    online: true,
  });
  // the first step shown waits for the lawyer: nothing moves the focus
  expect(document.activeElement?.tagName).not.toBe("H1");
  await press(byId("get-started"));
  expect(document.activeElement?.textContent).toBe("Connect the plan Clauseo runs on");
  await play(t, signIn(CLAUDE, SIGNED_IN));
  await press(byId("plans-continue"));
  await settle();
  expect(document.activeElement?.textContent).toBe("Add skills and tools for your work");
  await press(byId("first-extras-continue"));
  expect(document.activeElement?.textContent).toBe("Pick your first matter");
  await press(byId("first-back"));
  await settle();
  expect(byId("first-extras")).not.toBeNull();
  expect(document.activeElement?.textContent).toBe("Add skills and tools for your work");
  await press(byId("first-extras-back"));
  expect(byId("first-plans")).not.toBeNull();
  expect(document.activeElement?.textContent).toBe("Connect the plan Clauseo runs on");
  expect(readMarks()).toEqual({ welcomed: true, connected: false, extras: false });
});

test("Plan says why nothing can be connected: offline, or a firm's policy that leaves no plan", async () => {
  await mountFirstRun({ step: "plan", matters: [], first: SIGNED_OUT, online: false });
  expect(byId("plans-wait")?.textContent).toBe(
    "This computer is offline, so no plan can be connected yet. Once it's back online, sign in to a plan and press Continue.",
  );
  await unmountRoom();
  await mountFirstRun({
    step: "plan",
    matters: [],
    first: [install(CLAUDE, READY)],
    settings: settingsView({ locked: ["plans.claude-acp", "plans.codex-acp"] }),
    online: true,
  });
  expect(allById("plan-row")).toEqual([]);
  expect(byId("plans-wait")?.textContent).toBe(
    "Your firm's settings leave no plan for Clauseo to connect. Ask your IT team to turn on Claude or ChatGPT for Clauseo.",
  );
});

test("no firm's line while the host hasn't said what each plan is yet: setup_info not come", async () => {
  await mountFirstRun({ step: "plan", matters: [], first: [], online: true });
  expect(byId("plans-wait")?.textContent).toBe("Connect one plan to go on.");
});

test("no firm's line for paused downloads with no size: the firm's policy said nothing", async () => {
  await mountFirstRun({
    step: "plan",
    matters: [],
    first: [install(CLAUDE, "paused"), install(CODEX, "paused")],
    online: true,
  });
  expect(byId("plans-wait")?.textContent).toBe("Connect one plan to go on.");
});

test("a quick question opens the scratch matter on Home, with its own first tasks", async () => {
  await mountFirstRun({ step: "matter", matters: [SCRATCH], first: SIGNED_OUT });
  await press(byId("quick-question"));
  await home();
  expect(tasks()).toEqual([
    "Explain the limitation period for a breach of contract claim, with the law behind it.",
    "Draft a short legal notice demanding payment of an unpaid invoice.",
    "Find the leading cases on when a contract term is unfair.",
  ]);
});

test("a step's mark kept elsewhere in this window moves the screen at once", async () => {
  await mountFirstRun({ step: "plan", matters: [], first: SIGNED_OUT });
  await toStep("matter");
  expect(byId("first-matter")).not.toBeNull();
});
