// First start's suggested tools wait for their own sheet (first-tools-sheet.ts) beside their chunk, and their place is
// held before the folder's buttons until both are in (first-screen.tsx, first-tools-hold.tsx): the cards never draw
// unstyled, and the buttons under them don't move down as the step lands. Its own file: the step's lazy part loads once
// a file, so only the first mount sees it on its way.
// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { act } from "react";
import { FakeTools, SUGGESTED } from "../../settings/sections/tools-fake.ts";
import { forgetToolsPutAway } from "./first-tools-put-away.ts";
import { CLAUDE, READY, byId, info, install, mountFirstRun, settle, signIn } from "./rig.tsx";

const sheet = vi.hoisted(() => {
  let landed: () => void = () => {};
  const loaded = new Promise<void>((resolve) => (landed = resolve));
  return { loaded, land: () => landed(), asked: 0 };
});
vi.mock("./first-tools-sheet.ts", () => ({
  loadToolsSheet: () => {
    sheet.asked += 1;
    return sheet.loaded;
  },
}));

afterEach(() => {
  localStorage.clear();
  forgetToolsPutAway();
});

test("the step's place is held before the folder's buttons until its sheet is in, then the step draws there", async () => {
  await mountFirstRun({
    matters: [],
    first: [info(), install(CLAUDE, READY), signIn(CLAUDE, { signed_out: {} })],
    tools: new FakeTools({ control: "lawyer", servers: [], suggested: SUGGESTED }),
  });
  expect(sheet.asked).toBe(1);
  const hold = byId("first-tools-hold");
  expect(hold).not.toBeNull();
  expect(
    hold!.compareDocumentPosition(byId("open-folder")!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // its chunk is in, its sheet not yet: nothing of the step is drawn
  expect(byId("first-tools")).toBeNull();
  await act(async () => sheet.land());
  await settle();
  expect(byId("first-tools-hold")).toBeNull();
  expect(byId("first-tools")).not.toBeNull();
});
