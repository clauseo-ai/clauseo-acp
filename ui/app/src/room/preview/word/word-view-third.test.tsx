// @vitest-environment happy-dom
// The Word preview at its interface, third round: Word's character effects drawn, marks the host asks for, and comment
// threads the lawyer can reply to, resolve and reopen.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { effects } from "@clauseo/components/docx/samples-third.ts";
import { notice } from "@clauseo/components/docx/samples.ts";
import { WordView, type WordViewProps } from "./word-view.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const noop = () => {};
const BASE: Omit<WordViewProps, "load"> = {
  name: "x.docx",
  version: "1",
  expanded: true,
  onExpand: noop,
  onCollapse: noop,
  onOpenInWord: noop,
  review: {
    accept: noop,
    reject: noop,
    acceptAll: noop,
    undo: noop,
    decided: null,
    busy: false,
    held: false,
  },
  onAsk: noop,
};

async function mount(bytes: Uint8Array, more: Partial<WordViewProps> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <WordView {...BASE} load={() => Promise.resolve(bytes.slice().buffer)} {...more} />,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 20)));
  // on while the file is still being read, however long a loaded machine takes
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((r) => setTimeout(r, 20)));
}

const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];

test("words at a character scale are drawn scaled, a word at a time; ruby stands over its base; effects keep to their runs", async () => {
  await mount(await effects());
  const scaled = $$(".wsc");
  expect(scaled.map((w) => w.textContent)).toEqual([
    ..."Scaled to 70 per cent: the Schedule of Payments".split(" "),
    ..."Scaled to 150 per cent: NOTICE".split(" "),
  ]);
  expect(scaled[0]?.style.transform).toBe("scaleX(0.7)");
  expect(scaled.at(-1)?.style.transform).toBe("scaleX(1.5)");
  expect($("ruby rt")?.textContent).toBe("a suit pending");
  expect($("ruby")?.textContent).toBe("lis pendensa suit pending");
  const run = (words: string) =>
    $$(".wp span").find((s) => s.textContent === words && s.children.length === 0);
  expect(run("emboss")?.style.textShadow).toMatch(/^-1px -1px 0 rgba\(255, ?255, ?255, ?0?\.9\)/);
  // (happy-dom keeps no -webkit-text-* or text-emphasis property: the outline and the dots are checked in the browser)
  // the words between them carry none of it
  expect($$(".wp").some((p) => p.style.textShadow !== "")).toBe(false);
});

async function unmount() {
  await act(async () => root?.unmount());
  host?.remove();
}

test("marks: each found is numbered in the margin and pressed by its number; one not found draws nothing; the file and its changes are untouched", async () => {
  const pressed: number[] = [];
  const bytes = await notice();
  await mount(bytes);
  const before = $(".wv-panel")!.innerHTML;
  const changesBefore = $$("[data-r]").length;
  await unmount();
  await mount(bytes, {
    marks: [
      { n: 1, words: "leave the Premises clean" },
      { n: 2, words: "words this notice never says" },
      { n: 3, words: "“Landlord”" },
    ],
    markNow: 3,
    onMark: (n) => pressed.push(n),
  });
  const pins = $$(".wv-pin");
  expect(
    pins.map((p) => [p.textContent, p.getAttribute("aria-label"), p.hasAttribute("data-now")]),
  ).toEqual([
    ["1", "Mark 1", false],
    ["3", "Mark 3", true],
  ]);
  await act(async () => pins[0]!.click());
  expect(pressed).toEqual([1]);
  // the page's own elements are as they were, and no change was added
  expect($(".wv-panel")!.innerHTML).toBe(before);
  expect($$("[data-r]").length).toBe(changesBefore);
});
