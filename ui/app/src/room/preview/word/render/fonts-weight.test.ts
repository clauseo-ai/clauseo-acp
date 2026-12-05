// A face named by its weight is its family at that weight, where only the family is installed.
import { expect, test } from "vitest";
import { byWeight, fontMap } from "./fonts.ts";

test("Helvetica Light is Helvetica at 300 where only Helvetica is installed; a face that is installed is itself", () => {
  expect(byWeight("Helvetica Light")).toEqual({ family: "Helvetica", weight: 300 });
  expect(byWeight("Segoe UI Semibold")).toEqual({ family: "Segoe UI", weight: 600 });
  expect(byWeight("Arial Black")).toEqual({ family: "Arial", weight: 900 });
  expect(byWeight("Times New Roman")).toBeNull();
  const map = fontMap((f) => ["Helvetica", "Arial Black"].includes(f));
  expect(map.stack("Helvetica Light", undefined).startsWith('"Helvetica"')).toBe(true);
  expect(map.weight("Helvetica Light")).toBe(300);
  expect(map.stack("Arial Black", undefined).startsWith('"Arial Black"')).toBe(true);
  expect(map.weight("Arial Black")).toBeUndefined();
});
