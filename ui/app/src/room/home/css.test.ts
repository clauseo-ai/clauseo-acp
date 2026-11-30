// Home's sheet, read as text (happy-dom lays nothing out). Run 3's scroll bugs: the old Home's column was its own
// scroller, narrower than the centre, so its scrollbar stood two-thirds across, and as a flex child with no
// min-height: 0 it could be scrolled by a focus but not by the lawyer. Now the work itself scrolls, as wide as the
// centre, and no measured column scrolls. A row's title and a conversation row's matter name each stay on one line
// and are cut with "…", and the matter name never takes more than half the row.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const home = readFileSync(new URL("home.css", import.meta.url), "utf8");

/** The body of the first rule for a selector. */
const rule = (css: string, selector: string): string =>
  css.split(`${selector} {`)[1]?.split("}")[0] ?? "";

/** Every rule's selector and body. */
const rules = (css: string): { selector: string; body: string }[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: (m[1] ?? "").trim(),
    body: m[2] ?? "",
  }));

test("Home scrolls as the whole work, whose scrollbar stands at the centre's edge", () => {
  const work = rule(home, ".room-work[data-home]");
  expect(work).toMatch(/overflow-y: auto;/);
  expect(work).not.toMatch(/max-width/);
  // the work's room-work box takes flex: 1 and min-height: 0 from shell.css, so it never grows past the centre
});

test("no rule in Home's sheet makes a measured column a scroller", () => {
  const scrollers = rules(home).filter((r) => /overflow(-y)?: (auto|scroll)/.test(r.body));
  expect(scrollers.map((r) => r.selector)).toEqual([".room-work[data-home]"]);
  for (const r of scrollers) expect(r.body).not.toMatch(/max-width/);
  expect(rule(home, ".home-measure")).toMatch(/max-width: var\(--measure\);/);
});

test("the thread's empty box goes on Home, outside the layers, so the box's flex utility can't keep it", () => {
  const unlayered = home.slice(home.lastIndexOf("@layer components"));
  const close = unlayered.indexOf("\n}\n");
  expect(rule(unlayered.slice(close), ".room-work[data-home] .room-transcript")).toMatch(
    /display: none;/,
  );
});

test("nothing in Home's column shrinks: it scrolls instead", () => {
  expect(rule(home, ".room-work[data-home] > *")).toMatch(/flex-shrink: 0;/);
});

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
