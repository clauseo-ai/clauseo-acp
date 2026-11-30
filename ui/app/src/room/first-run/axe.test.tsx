// UD1: axe-core over the first run's first screen and its sign-in gate, as room/axe.test.tsx runs it over the room:
// every violation, page-has-heading-one included (the first screen's header has no title, so its h1 is the question's,
// visually hidden). happy-dom computes no styles, so colour contrast is the review page's to check.
// @vitest-environment happy-dom
import axe from "axe-core";
import { expect, test } from "vitest";
import { CLAUDE, READY, byId, install, mountFirstRun, press, signIn, toStep } from "./rig.tsx";

async function violations(): Promise<string[]> {
  document.title = "Clauseo";
  const results = await axe.run(document, { resultTypes: ["violations"] });
  return results.violations.map(
    (v) => `${v.id} at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
}

test("axe: each of first start's steps has one level-one heading and no violation, with the new matter form", async () => {
  await mountFirstRun({
    step: "welcome",
    matters: [],
    first: [
      install(CLAUDE, { downloading: { received: 1, total: 200e6 } }),
      signIn(CLAUDE, { signed_out: {} }),
    ],
  });
  const ones = () => [...document.querySelectorAll("h1")].map((h) => h.textContent);
  expect(ones()).toEqual(["Hand it a matter. It does the work."]);
  expect(await violations()).toEqual([]);
  await press(byId("get-started"));
  expect(ones()).toEqual(["Connect the plan Clauseo runs on"]);
  expect(await violations()).toEqual([]);
  await toStep("matter");
  expect(ones()).toEqual(["Pick your first matter"]);
  expect(await violations()).toEqual([]);
  await press(byId("start-new-matter"));
  // New matter's question, then the new folder's form
  expect(byId("matter-made")).not.toBeNull();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(await violations()).toEqual([]);
  await press(byId("matter-made"));
  expect(byId("matter-name")).not.toBeNull();
  expect(await violations()).toEqual([]);
});

test("axe: the sign-in gate and the key panel in the composer have no violation", async () => {
  await mountFirstRun({ first: [install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })] });
  expect(byId("signin")).not.toBeNull();
  expect(await violations()).toEqual([]);
  await press("Use an API key instead");
  expect(byId("signin-key")).not.toBeNull();
  expect(await violations()).toEqual([]);
});
