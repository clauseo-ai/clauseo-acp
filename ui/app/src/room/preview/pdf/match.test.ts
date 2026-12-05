// The PDF view's reckonings (match.ts): the zoom steps between their ends, and an answer's quoted words found in a
// page's text however its quotes, dashes, line breaks and hyphens differ, and not found when they differ in words.
import { expect, test } from "vitest";
import { looselyHas, nextZoom, ZOOMS } from "./match.ts";

test("the zoom steps to the next stop, and stays at the ends", () => {
  expect(nextZoom(1, 1)).toBe(1.1);
  expect(nextZoom(1, -1)).toBe(0.9);
  expect(nextZoom(0.73, 1)).toBe(0.8);
  expect(nextZoom(0.73, -1)).toBe(0.67);
  expect(nextZoom(ZOOMS[0], -1)).toBe(ZOOMS[0]);
  expect(nextZoom(4, 1)).toBe(4);
});

test.each([
  ["not less than two months’ notice in writing", "not less than two months' notice"],
  ["NOT LESS THAN\ntwo   months", "not less than two months"],
  ["the term — five years", "the term - five years"],
  ["the Land- lord shall", "the Landlord shall"],
])("%s holds %s", (text, words) => {
  expect(looselyHas(text, words)).toBe(true);
});

test.each([
  ["not less than one month", "not less than two months"],
  ["anything", ""],
  ["anything", "   "],
])("%s does not hold %s", (text, words) => {
  expect(looselyHas(text, words)).toBe(false);
});
