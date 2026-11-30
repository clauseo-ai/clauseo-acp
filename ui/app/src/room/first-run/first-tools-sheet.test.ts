// First start's suggested tools' sheet (first-tools-sheet.ts): the cards' sheet is out of the room's first stylesheet
// and in the step's own, which loads as a link from the app's origin; a sheet that failed is asked for again.
// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { forgetToolsSheet, loadToolsSheet } from "./first-tools-sheet.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const CARDS = '@import "@clauseo/components/clauseo/suggested-tools.css";';

afterEach(() => {
  forgetToolsSheet();
  for (const link of document.head.querySelectorAll("link")) link.remove();
  vi.restoreAllMocks();
});

test("the cards' sheet is the step's own, not the room's first stylesheet's", () => {
  expect(read("../../styles/index.css")).not.toContain(CARDS);
  expect(read("./first-tools.css")).toContain(CARDS);
});

test("the sheet loads as one link, resolving once it has loaded", async () => {
  const loaded = loadToolsSheet(true);
  expect(loadToolsSheet(true)).toBe(loaded);
  const links = document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
  expect(links).toHaveLength(1);
  links[0]!.dispatchEvent(new Event("load"));
  await expect(loaded).resolves.toBeUndefined();
});

test("a sheet that failed resolves, goes, and is asked for again at the next call", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const failed = loadToolsSheet(true);
  document.head.querySelector("link")!.dispatchEvent(new Event("error"));
  await expect(failed).resolves.toBeUndefined();
  expect(document.head.querySelector("link")).toBeNull();
  void loadToolsSheet(true);
  expect(document.head.querySelectorAll("link")).toHaveLength(1);
});
