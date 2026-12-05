// The kept place found again in the file as it now is: the same paragraph, else the nearest that survived.
import { expect, test } from "vitest";
import { blockOf, keptOf, type Kept } from "./use-keep.ts";

const at = (i: number, h: string, b: string[], a: string[]): Kept => ({
  v: "final",
  z: null,
  y: 0,
  i,
  h,
  o: 40,
  b,
  a,
});

test("the same paragraph, wherever the file moved it; the nearest of its like where it repeats", () => {
  const kept = at(3, "d", ["c", "b", "a"], ["e", "f"]);
  expect(blockOf(kept, ["a", "b", "c", "d", "e", "f"])).toBe(3);
  // two paragraphs added above it
  expect(blockOf(kept, ["x", "y", "a", "b", "c", "d", "e", "f"])).toBe(5);
  // a paragraph repeated (an empty line, a rule): the one nearest where it stood
  expect(blockOf(at(3, "-", [], []), ["-", "a", "b", "c", "-", "d"])).toBe(4);
});

test("a paragraph that changed while away: the nearest that survived, after it first, then before it, then its index", () => {
  const kept = at(3, "d", ["c", "b"], ["e", "f"]);
  expect(blockOf(kept, ["a", "b", "c", "D", "e", "f"])).toBe(4);
  expect(blockOf(kept, ["a", "b", "c", "D", "E", "f"])).toBe(5);
  expect(blockOf(kept, ["a", "b", "c", "D", "E", "F"])).toBe(2);
  expect(blockOf(kept, ["q", "r", "s", "t", "u", "v"])).toBe(3);
  expect(blockOf(kept, ["q"])).toBe(0);
  // a place kept before the view knew its paragraph: none, the scroll stands in
  expect(blockOf({ v: "final", z: null, y: 120 }, ["a"])).toBeNull();
});

test("a kept place is read only as this view wrote it", () => {
  expect(keptOf({ v: "final", z: null, y: 10, i: 2, h: "x", o: 5, b: ["a"], a: [1, "b"] })).toEqual(
    {
      v: "final",
      z: null,
      y: 10,
      i: 2,
      h: "x",
      o: 5,
      b: ["a"],
      a: ["b"],
    },
  );
  expect(keptOf({ v: "final", z: null, y: 10, i: -1, h: "x" })).toEqual({
    v: "final",
    z: null,
    y: 10,
  });
  expect(keptOf({ v: "nope", y: 1 })).toBeNull();
});
