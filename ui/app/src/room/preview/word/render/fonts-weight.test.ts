// A face named by its weight is its family at that weight, where only the family is installed.
import { expect, test } from "vitest";
import { byWeight, fontMap, scaleOf, withCarried } from "./fonts.ts";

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

test("a missing face takes its measured stand-in, scaled to its width under an alias where the window can", () => {
  const mac = (f: string) =>
    [
      "PT Sans",
      "Baskerville",
      "Palatino",
      "PT Serif",
      "Devanagari MT",
      "Helvetica",
      "Times New Roman",
    ].includes(f);
  const asked: string[] = [];
  const map = fontMap(mac, (alias, family, k) => {
    asked.push(`${alias} = ${family} × ${k}`);
    return true;
  });
  expect(map.stack("Aptos", undefined).split(", ").slice(0, 2)).toEqual([
    '"wv Aptos"',
    '"PT Sans"',
  ]);
  expect(map.stack("Garamond", undefined).split(", ").slice(0, 2)).toEqual([
    '"wv Garamond"',
    '"Baskerville"',
  ]);
  // Palatino is Book Antiqua's own width: no alias
  expect(map.stack("Book Antiqua", undefined).split(", ")[0]).toBe('"Palatino"');
  // Cambria in the carried Caladea, its own metrics: no alias, and before Georgia
  const carried = fontMap(withCarried(mac), () => true);
  expect(carried.stack("Cambria", undefined).split(", ")[0]).toBe('"Caladea"');
  expect(map.stack("Mangal", undefined).split(", ").slice(0, 2)).toEqual([
    '"wv Mangal"',
    '"Devanagari MT"',
  ]);
  expect(asked).toEqual([
    "wv Aptos = PT Sans × 0.996",
    "wv Garamond = Baskerville × 0.967",
    "wv Mangal = Devanagari MT × 1.142",
  ]);
  // where the window can't declare a face, the stand-in as it is
  expect(fontMap(mac).stack("Aptos", undefined).split(", ")[0]).toBe('"PT Sans"');
  expect(scaleOf("Century Schoolbook", "PT Serif")).toBe(1.043);
});
