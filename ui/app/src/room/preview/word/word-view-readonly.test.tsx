// @vitest-environment happy-dom
// The Word preview with each callback the tab may leave out (a read-only page: no `review`, no `comments`, no
// `onAsk`, no `onMark`, no `onOpenLink`, no `redrawing`, no `onKeep`): it draws no control that does nothing and binds
// no key that does nothing.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { notice } from "@clauseo/components/docx/samples.ts";
import { links, twoHands } from "@clauseo/components/docx/samples-third.ts";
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
/** All the tab must give: a read-only page. */
const BARE: Omit<WordViewProps, "load"> = {
  name: "Lease.docx",
  version: "1",
  expanded: true,
  onExpand: noop,
  onCollapse: noop,
  onOpenInWord: noop,
};

async function show(bytes: Uint8Array, more: Partial<WordViewProps> = {}) {
  if (root === null) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  await act(async () =>
    root!.render(
      <WordView
        {...BARE}
        load={() => Promise.resolve(bytes.slice().buffer as ArrayBuffer)}
        {...more}
      />,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => new Promise((res) => setTimeout(res, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((res) => setTimeout(res, 20)));
}
const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];
/** A key pressed on the page: whether the view took it (its default prevented). */
const taken = async (key: string) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  await act(async () => void $(".wv")!.dispatchEvent(e));
  return e.defaultPrevented;
};
const select = async () => {
  const para = $$(".wv-sbody > .wp").find((p) => p.textContent?.startsWith("The Landlord gives"))!;
  const range = document.createRange();
  range.selectNodeContents(para);
  await act(async () => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    $("[data-testid=wv-sheet]")!.dispatchEvent(new Event("pointerup", { bubbles: true }));
  });
  for (let i = 0; i < 2; i++) await act(async () => new Promise((res) => setTimeout(res, 20)));
};

test("without onAsk, selected words offer Copy alone; with it, Ask about this beside Copy", async () => {
  await show(await notice());
  await select();
  expect($("[data-testid=wv-pop]")).not.toBeNull();
  expect($("[data-testid=wv-ask]")).toBeNull();
  expect($$("[data-testid=wv-pop] > *").map((e) => e.dataset["testid"])).toEqual(["wv-copy"]);
  const asked: string[] = [];
  await show(await notice(), { onAsk: (w) => void asked.push(w) });
  await select();
  await act(async () => $("[data-testid=wv-ask]")!.click());
  expect(asked).toHaveLength(1);
});

test("without review, no bar, no Accept or Reject anywhere, and A, R and the arrows are not taken", async () => {
  await show(await twoHands());
  expect($("[data-testid=wv-review]")).toBeNull();
  expect(
    $$("button").filter((b) => /^(Accept|Reject|Accept all|Undo)/.test(b.textContent ?? "")),
  ).toEqual([]);
  for (const key of ["a", "r", "A", "R", "ArrowDown", "ArrowUp"])
    expect(await taken(key)).toBe(false);
  // with it, they are
  await show(await twoHands(), {
    review: {
      accept: () => Promise.resolve("done"),
      reject: () => Promise.resolve("done"),
      acceptAll: () => Promise.resolve("done"),
      undo: noop,
      decided: null,
      busy: false,
      held: false,
    },
  });
  expect($("[data-testid=wv-review]")).not.toBeNull();
  expect(await taken("ArrowDown")).toBe(true);
});

test("without comments, a thread is read only: no reply field, Resolve, Reopen or Undo", async () => {
  await show(await twoHands());
  expect($$("[data-testid=wv-comment]").length).toBe(2);
  for (const id of ["wv-reply-field", "wv-resolve", "wv-reopen", "wv-reply-send", "wv-thread-undo"])
    expect($(`[data-testid=${id}]`)).toBeNull();
});

test("without onMark, a mark's number is a label: no button, nothing to tab to", async () => {
  const marks = [{ n: 1, words: "leave the Premises clean" }];
  await show(await notice(), { marks, hand: 1 });
  const pin = $(".wv-pin");
  expect(pin?.tagName).toBe("SPAN");
  expect(pin?.getAttribute("aria-label")).toBe("Mark 1");
  expect(pin?.tabIndex).toBe(-1);
  // with it, the number is a key
  await show(await notice(), { marks, hand: 1, onMark: noop });
  expect($(".wv-pin")?.tagName).toBe("BUTTON");
});

test("without onOpenLink, a link to the web is not drawn as something to press; one within the file still is", async () => {
  await show(await links());
  // the view says whether its web links go anywhere: the stylesheet gives them the pressing hand only then
  expect($(".wv")?.hasAttribute("data-links")).toBe(false);
  expect($$(".wl").length).toBeGreaterThan(0);
  // a press on one does nothing and breaks nothing
  await act(async () => $(".wl")!.click());
  await show(await links(), { onOpenLink: noop });
  expect($(".wv")?.hasAttribute("data-links")).toBe(true);
});

test("without redrawing or onKeep, the view keeps its own count: a second decision waits for the file the first left", async () => {
  const sent: number[][] = [];
  const review: NonNullable<WordViewProps["review"]> = {
    accept: (shown) => (sent.push(shown.flatMap((x) => x.ids)), Promise.resolve("done")),
    reject: () => Promise.resolve("done"),
    acceptAll: () => Promise.resolve("done"),
    undo: noop,
    decided: null,
    busy: false,
    held: false,
  };
  await show(await twoHands(), { review });
  await act(async () => $("[data-testid=wv-accept]")!.click());
  await act(async () => $("[data-testid=wv-accept]")!.click());
  expect(sent).toEqual([[1]]);
  // zoom and views, with no one to keep the place for: nothing throws, nothing is drawn for it
  await act(async () => $("[data-testid=wv-view-final]")?.click());
  expect($(".wv")).not.toBeNull();
});
