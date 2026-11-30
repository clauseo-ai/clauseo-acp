// Home's sheet, read as text (happy-dom lays nothing out): a row's title and a conversation row's matter name each
// stay on one line and are cut with "…", and the matter name, which may shrink, never takes more than half the row,
// so a long one neither squeezes the title away nor spills out of the row.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const home = readFileSync(new URL("home.css", import.meta.url), "utf8");

/** The body of the first rule for a selector. */
const rule = (css: string, selector: string): string =>
  css.split(`${selector} {`)[1]?.split("}")[0] ?? "";

const CUT = [
  /min-width: 0;/,
  /overflow: hidden;/,
  /text-overflow: ellipsis;/,
  /white-space: nowrap;/,
];

test("a row's title is cut with an ellipsis on one line", () => {
  for (const want of CUT) expect(rule(home, ".home-row-title")).toMatch(want);
});

test("a conversation row's matter name is cut with an ellipsis, shrinks, and keeps to half the row", () => {
  const note = rule(home, ".home-row-note");
  for (const want of CUT) expect(note).toMatch(want);
  expect(note).toMatch(/flex: 0 1 auto;/);
  expect(note).not.toMatch(/flex: none;/);
  expect(note).toMatch(/max-width: 50%;/);
});
