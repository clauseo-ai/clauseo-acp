// The reading column above the thread, read as text (happy-dom lays nothing out). Run 4: a new conversation's line
// and its cards were centred in the work (mx-auto), while the thread and the composer stand in the window-centred
// column shell.css's gutters make; with the papers hidden the composer stood 230 px left of the line over it. Each
// part above the thread now takes .room-column, which pads by the same gutters as the thread's inner box.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const shell = readFileSync(
  new URL("../../../components/src/clauseo/shell.css", import.meta.url),
  "utf8",
);

/** The body of the first rule for a selector, nested rules included. */
const rule = (css: string, selector: string): string =>
  css.split(`${selector} {`)[1]?.split("\n  }")[0] ?? "";

const parts = [
  "new-conversation-line.tsx",
  "sample-tasks.tsx",
  "scratch-line.tsx",
  "matter-blocked.tsx",
  "first-read/first-read-offer.tsx",
  "connectors/case-law-card.tsx",
];

test("the column above the thread pads by the thread's own gutters", () => {
  const column = rule(shell, ".room-column");
  const thread = rule(shell, ".room-thread-inner");
  expect(thread).toMatch(/var\(--gutter-end\) var\(--s6\) var\(--gutter-start\)/);
  expect(column).toMatch(/padding-left: var\(--gutter-start\);/);
  expect(column).toMatch(/padding-right: var\(--gutter-end\);/);
  expect(column).toMatch(/max-width: var\(--measure\);/);
  expect(column).not.toMatch(/margin[^;]*auto;[\s\S]*@variant/);
});

test.each(parts)("%s stands in the column, not centred in the work", (file) => {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  expect(source).toMatch(/room-column/);
  expect(source).not.toMatch(/mx-auto[^"]*max-w-measure|max-w-measure[^"]*mx-auto/);
});
