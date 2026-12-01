// @vitest-environment happy-dom
// First start holds the room until it ends (first-start-hold.ts), in the real room over the fake host: Skills and
// connectors and Quick questions open from the rail with no step marks over them, and Home goes back to the step the
// lawyer was on, never to Home's first task; once Matter's quick question ends first start, Home opens as always.
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MatterSummary } from "../../transport/protocol.ts";
import { uuid } from "../../testing/stream-script.ts";
import { FIRST_STEP_KEY, readMarks } from "./first-start-step.ts";
import { CLAUDE, READY, byId, install, mountFirstRun, press, settle, signIn } from "./rig.tsx";

const SCRATCH: MatterSummary = {
  matter: uuid(8, 2),
  name: "Scratch",
  kind: "scratch",
};
const SIGNED_OUT = [install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })];

const forget = () => localStorage.removeItem(FIRST_STEP_KEY);
beforeEach(forget);
afterEach(forget);

/** First start's step marks, wherever they stand. */
const stepMarks = () => document.querySelector(".fs-marks");

/** Waits for a lazy chunk's element. */
async function until(id: string) {
  for (let i = 0; i < 6 && byId(id) === null; i += 1) await settle();
}

test("Skills and connectors then Home, mid first start, goes back to the same step, with no step marks on the library", async () => {
  await mountFirstRun({ step: "plan", matters: [SCRATCH], first: SIGNED_OUT });
  expect(byId("first-plans")).not.toBeNull();
  await press(byId("library-entry"));
  await settle();
  expect(byId("first-plans")).toBeNull();
  expect(stepMarks()).toBeNull();
  await press(byId("home-entry"));
  await settle();
  expect(byId("first-plans")).not.toBeNull();
  expect(byId("home-tasks")).toBeNull();
  expect(readMarks()).toEqual({
    welcomed: true,
    connected: false,
    extras: false,
  });
});

test("Quick questions from the rail, mid first start, shows no step marks, and Home goes back to the step", async () => {
  await mountFirstRun({
    step: "extras",
    matters: [SCRATCH],
    first: SIGNED_OUT,
  });
  await until("first-extras");
  expect(byId("first-extras")).not.toBeNull();
  await press(document.querySelector<HTMLElement>('[data-kind="scratch"]'));
  await settle();
  expect(byId("first-extras")).toBeNull();
  expect(stepMarks()).toBeNull();
  await press(byId("home-entry"));
  await until("first-extras");
  expect(byId("first-extras")).not.toBeNull();
  expect(byId("home-tasks")).toBeNull();
});

test("after Matter's quick question ends first start, Home opens Home as always", async () => {
  await mountFirstRun({
    step: "matter",
    matters: [SCRATCH],
    first: SIGNED_OUT,
  });
  await press(byId("quick-question"));
  await until("home-tasks");
  expect(readMarks().done).toBe(true);
  await press(byId("library-entry"));
  await settle();
  expect(byId("home-tasks")).toBeNull();
  await press(byId("home-entry"));
  await until("home-tasks");
  expect(byId("home-tasks")).not.toBeNull();
  expect(byId("first-matter")).toBeNull();
  expect(stepMarks()).toBeNull();
});
