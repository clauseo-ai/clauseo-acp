// The XML reader against hostile tags: a tag's attributes are read in one pass, however a file is written.
import { expect, test } from "vitest";
import { parseXml } from "./xml.ts";

test("attributes read as before: quoted either way, spaced around =, entities undone, a stray name passed over", () => {
  const el = parseXml(`<w:p w:a="1" w:b = 'two' stray w:c="&lt;3&gt;" w:d/>`);
  expect(el.a).toEqual({ "w:a": "1", "w:b": "two", "w:c": "<3>" });
});

test("a long name-like token with no = is read in one pass, not searched again from each of its characters", () => {
  const token = "x".repeat(400_000);
  const t0 = performance.now();
  const el = parseXml(`<w:p ${token} w:a="1"/>`);
  // a pattern that backtracked took time growing with the square of the token: minutes for this one
  expect(performance.now() - t0).toBeLessThan(500);
  expect(el.a).toEqual({ "w:a": "1" });
});
