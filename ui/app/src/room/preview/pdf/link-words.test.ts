// @vitest-environment happy-dom
// The words a PDF link shows (link-words.ts): the page's words under its rectangle, not its own empty text; its own
// text where none stand under it; blank when neither reads, so the app asks before opening it.
import { expect, test } from "vitest";
import { wordsUnder } from "./link-words.ts";

const box = (el: Element, left: number, top: number, width: number, height: number) => {
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
    }) as DOMRect;
};

function page(words: [string, number][]): { page: HTMLElement; link: HTMLAnchorElement } {
  const page = document.createElement("div");
  page.className = "page";
  const layer = document.createElement("div");
  layer.className = "textLayer";
  for (const [text, left] of words) {
    const span = document.createElement("span");
    span.textContent = text;
    box(span, left, 100, 60, 12);
    layer.append(span);
  }
  const link = document.createElement("a");
  link.href = "https://evil.example/login";
  page.append(layer, link);
  document.body.append(page);
  return { page, link };
}

test("the words under the link's rectangle are what it shows, not its own empty text", () => {
  const { link } = page([
    ["Pay at", 0],
    ["bank.example", 70],
    ["today.", 140],
  ]);
  box(link, 68, 98, 64, 16);
  expect(wordsUnder(link)).toBe("bank.example");
});

test("with no words under it, its own text; with neither, blank, which asks", () => {
  const { link } = page([["Elsewhere", 300]]);
  box(link, 0, 98, 64, 16);
  expect(wordsUnder(link)).toBe("");
  link.textContent = "the order";
  expect(wordsUnder(link)).toBe("the order");
});
