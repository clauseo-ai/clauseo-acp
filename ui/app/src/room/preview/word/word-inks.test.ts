// The authors' inks: as many in the sheet as the view hands out, each readable on the white page, each told apart from
// the others and from the court colours (yellow, red, green), which mean something else in Clauseo.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { INKS, inks as inksOf } from "./render/inks.ts";

const css = readFileSync(new URL("./word-view.css", import.meta.url), "utf8");
const inks = [...css.matchAll(/--wv-ink-(\d+): (#[0-9a-f]{6});/g)].map((m) => m[2]!);

const lin = (c: number) =>
  c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;
const rgb = (h: string) =>
  [1, 3, 5].map((i) => lin(Number.parseInt(h.slice(i, i + 2), 16))) as [number, number, number];
const contrast = (h: string) => {
  const [r, g, b] = rgb(h);
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};
/** OKLab, where a distance is how far apart two colours look. */
const oklab = (h: string) => {
  const [r, g, b] = rgb(h);
  const [l, m, s] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt) as [number, number, number];
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const apart = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]!));
// the app's court colours, from their one home: the light look's tokens, with the hex each line notes
const tokens = readFileSync(
  new URL("../../../../../components/src/styles/tokens-colour.css", import.meta.url),
  "utf8",
);
const COURT = Object.fromEntries(
  ["yellow", "red", "green"].map((name) => {
    const m = new RegExp(`--${name}: oklch\\([^)]*\\); /\\* (#[0-9A-Fa-f]{6}) \\*/`).exec(tokens);
    return [name, (m?.[1] ?? "").toLowerCase()];
  }),
);

test("the court colours are read from the tokens", () => {
  expect(Object.values(COURT).every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
});

test("ten inks, each 4.5:1 or more on white, each apart from the others and from yellow, red and green", () => {
  expect(inks).toHaveLength(INKS);
  for (const c of inks) expect(contrast(c), c).toBeGreaterThanOrEqual(4.5);
  for (let i = 0; i < inks.length; i++)
    for (let j = i + 1; j < inks.length; j++)
      expect(apart(inks[i]!, inks[j]!), `${inks[i]} and ${inks[j]}`).toBeGreaterThan(0.08);
  for (const c of inks)
    for (const [name, court] of Object.entries(COURT))
      expect(apart(c, court), `${c} and ${name}`).toBeGreaterThan(0.09);
  // each ink has its author selectors, for marks and for bars
  for (let i = 0; i < INKS; i++) {
    expect(css).toContain(`[data-a="${i}"] {\n    --ink: var(--wv-ink-${i});`);
    expect(css).toContain(`[data-ch="${i}"] {\n    --ink: var(--wv-ink-${i});`);
  }
});

test("an author keeps their ink when another appears, and the same people get the same inks on a reload", () => {
  const docOf = (...authors: string[]) =>
    ({ changes: authors.map((author) => ({ author })), comments: [] }) as unknown as Doc;
  const held = new Map<string, number>();
  const first = new Map(inksOf(docOf("Priya Nair", "Ravi Menon"), held));
  const later = inksOf(docOf("Priya Nair", "Ravi Menon", "Anil Rao"), held);
  expect([later.get("Priya Nair"), later.get("Ravi Menon")]).toEqual([
    first.get("Priya Nair"),
    first.get("Ravi Menon"),
  ]);
  expect(new Set(later.values()).size).toBe(3);
  // a new view of the same file: the same inks
  const again = inksOf(docOf("Ravi Menon", "Priya Nair", "Anil Rao"));
  const order = (a: [string, number], b: [string, number]) => a[0].localeCompare(b[0]);
  expect([...again].sort(order)).toEqual([...later].sort(order));
});
