// UD1, the UI review's narrow-window and text-size defects, held where happy-dom can hold them (it lays nothing out): the
// first screen's column and the install line's buttons may narrow inside the well, the gate's quiet buttons and the
// first screen's buttons wrap their words (as utilities, which a component rule can't beat), and the question and the
// foot share one scroller and its gutter. Checked by eye at 320 px and text size 20 on the review page too
// (impl-report.md); the one-scroller change of #1162 is not checked by eye here.
// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { CLAUDE, READY, button, install, mountFirstRun, signIn } from "./rig.tsx";

// the first screen's sheet and the steps' it imports, in that order
const sheet = ["first-launch.css", "first-steps.css"]
  .map((name) =>
    readFileSync(
      join(import.meta.dirname, "../../../../components/src/clauseo/first-launch", name),
      "utf8",
    ),
  )
  .join("\n");
/** The declarations of one rule of the sheet, by its exact selector. */
const rule = (selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  return at < 0 ? "" : sheet.slice(at, sheet.indexOf("}", at));
};
const wraps = (el: Element | null) => {
  const classes = el?.className.split(/\s+/) ?? [];
  return (
    classes.includes("whitespace-normal") &&
    classes.includes("h-auto") &&
    !classes.includes("whitespace-nowrap")
  );
};

test("each step's tracks can shrink below their words: no card's or way's words widen a step past the window", () => {
  expect(rule(".fs-welcome")).toContain("minmax(0, 24rem) minmax(0, 1fr)");
  expect(rule(".fs-cards")).toContain("repeat(2, minmax(0, 1fr))");
  expect(rule(".fs-ways")).toContain("repeat(3, minmax(0, 1fr))");
});

test("the install line's buttons may narrow and wrap inside the well", () => {
  const acts = rule(".working-acts:has(> .fl-install)");
  expect(acts).toContain("min-width: 0");
  expect(acts).toContain("max-width: 100%");
  expect(rule(".fl-install")).toContain("flex-wrap: wrap");
});

test("the gate's quiet buttons wrap their words: the button's nowrap gives way", async () => {
  await mountFirstRun({ first: [install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })] });
  expect(wraps(button("Use an API key instead"))).toBe(true);
  // both plans' Sign in wrap their words too, and their row wraps under the words where they don't fit
  expect(wraps(button("Sign in with Claude"))).toBe(true);
  expect(wraps(button("Sign in with ChatGPT"))).toBe(true);
  expect(rule(".fl-gate-plans")).toContain("flex-wrap: wrap");
  expect(rule(".fl-gate-plans")).toContain("max-width: 100%");
});

test("the link rows take the message's inset as a utility, which the small button's px-s3 can't beat", async () => {
  await mountFirstRun({ first: [install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })] });
  expect(button("Use an API key instead")?.className.split(/\s+/)).toContain("px-s2");
  expect(rule(".fl-way")).not.toContain("padding");
});

test("the API key row keeps the same space below it as above: its divider stands clear of the controls", () => {
  expect(rule(".fl-gate-act:has(.fl-gate-input)")).toContain("padding-bottom: var(--s1)");
  expect(rule(".fl-gate-body")).toContain("gap: var(--s0-5)");
});

test("the device code's Cancel sits on the code's line, centred on its line box", () => {
  const cancel = rule('.fl-gate-body[data-state="device"] .fl-gate-cancel');
  expect(cancel).toContain("align-self: flex-start");
  expect(cancel).toContain("var(--lh-lead-narrow) * var(--k) - var(--size-control)");
});

test("the download bar ends on Cancel's words: the row's end is the quiet button's inset plus its own", () => {
  expect(rule(".working:has(> .working-acts > .fl-install > .fl-bar)")).toContain(
    "padding-inline-end: calc(var(--s4) + var(--s1-5))",
  );
});

test("the question and the foot scroll as one, with one gutter, so the working line shares the button's edge", () => {
  expect(rule(".fl-screen")).toContain("scrollbar-gutter: stable");
  expect(rule(".fl-screen")).toContain("overflow-y: auto");
  expect(rule(".fl-welcome")).not.toContain("overflow");
  expect(rule(".fl-foot")).not.toContain("overflow");
});

// Run 3's steps (first-steps.tsx): one scroller, one gutter, as the one page had; under 1000 px the welcome's two halves,
// the plans' cards and the matter's ways each stack to one column, so no word sets a step wider than the window.
test("each step stands in the one scroller and stacks to one column when narrow", () => {
  expect(rule(".fl-screen")).toContain("min-height: 0");
  expect(rule(".fl-screen")).toContain("overflow-y: auto");
  const narrow = sheet.slice(sheet.lastIndexOf("@variant max-mid"));
  expect(narrow).toMatch(
    /\.fs-welcome,\s*\.fs-ways,\s*\.fs-cards \{\s*grid-template-columns: minmax\(0, 1fr\);/,
  );
});

test("a key or code field in the gate draws no focus ring of its own: the composer's well draws the one ring", () => {
  expect(sheet).not.toContain(".fl-gate-input:focus-visible");
  expect(rule(".fl-gate-input")).toContain("outline: none");
});
