// @vitest-environment happy-dom
// The Word preview at its interface: its props in, its callbacks out. A sample file is drawn as text nodes only (its
// changes by author, its numbers per view, its comments in the lane), the review bar and its keys name the changes'
// ids as the host's revisions list them, a reload keeps the blocks it already drew, a file that can't be drawn says
// why with a way on, Find counts its hits, selected words go to Ask about this, and nothing the file points to is
// ever fetched.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { del, ins, media, notice, p, r, STYLES } from "@clauseo/components/docx/samples.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { WordView, type WordViewProps } from "./word-view.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  // happy-dom has no CSS.escape; the view's selectors need it
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
});

/** Lets the worker's stand-in, the page's frames and React all settle: some rounds, then on while the file is still
 * being read (its blank sheet up), however long a loaded machine takes. */
async function settle(rounds = 6) {
  const round = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  for (let i = 0; i < rounds; i++) await round();
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++) await round();
}

type Calls = {
  accept: number[][];
  reject: number[][];
  all: number;
  undo: number;
  asked: string[];
  opened: number;
  loads: number;
};

async function mount(
  bytes: Uint8Array | (() => Promise<ArrayBuffer>),
  over: Partial<WordViewProps> = {},
) {
  const calls: Calls = { accept: [], reject: [], all: 0, undo: 0, asked: [], opened: 0, loads: 0 };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const props = (version: string, extra: Partial<WordViewProps> = {}): WordViewProps => ({
    name: "Notice to quit.docx",
    version,
    load: () => {
      calls.loads++;
      return typeof bytes === "function" ? bytes() : Promise.resolve(bytes.slice().buffer);
    },
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onOpenInWord: () => void calls.opened++,
    review: {
      accept: (ids) => void calls.accept.push([...ids]),
      reject: (ids) => void calls.reject.push([...ids]),
      acceptAll: () => void calls.all++,
      undo: () => void calls.undo++,
      decided: null,
      busy: false,
      held: false,
    },
    clauseoAuthor: "Clauseo",
    onAsk: (w) => void calls.asked.push(w),
    ...over,
    ...extra,
  });
  await act(async () => root!.render(<WordView {...props("v1")} />));
  await settle();
  const rerender = async (version: string, extra: Partial<WordViewProps> = {}) => {
    await act(async () => root!.render(<WordView {...props(version, extra)} />));
    await settle();
  };
  return { calls, rerender };
}

const $ = <T extends Element = HTMLElement>(sel: string) => host!.querySelector<T>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];
const press = async (el: Element | null) => {
  if (el === null) throw new Error("nothing to press");
  await act(async () => (el as HTMLElement).click());
};
const key = async (k: string, init: KeyboardEventInit = {}) => {
  await act(async () =>
    $(".wv")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...init })),
  );
};

test("the notice is drawn: its words as text, its changes by author with Clauseo's in yellow, its numbers per view, its comments beside", async () => {
  await mount(await notice());
  const sheet = $("[data-testid=wv-sheet]")!;
  expect(sheet.textContent).toContain("This notice expires on");
  // the deletion and the insertion, each named by its w:id, in its author's ink
  expect($("del.r-del[data-r='1']")?.textContent).toBe("28 February 2027");
  expect($("ins.r-ins[data-r='2']")?.textContent).toBe("31 March 2027");
  // Clauseo's own changes take the yellow bar; Dana's deleted paragraph her own
  const own = $$(".wp[data-own]").map((p) => p.textContent?.slice(0, 20));
  expect(own).toEqual(["This notice expires ", "The Tenant owes rent"]);
  const gone = $$(".wp[data-gone='final']");
  expect(gone).toHaveLength(1);
  expect(gone[0]!.querySelector<HTMLElement>(".wn")?.dataset).toMatchObject({ c: "4.", o: "4." });
  expect(gone[0]!.querySelector<HTMLElement>(".wn")?.dataset["f"]).toBeUndefined();
  // the comment threads in the lane: Priya's with its reply, and Dana's, resolved
  const cards = $$("[data-testid=wv-comment]");
  expect(cards.map((c) => c.textContent)).toEqual([
    expect.stringContaining("Check the figure"),
    expect.stringContaining("Clause 22 already covers this."),
  ]);
  expect(cards[0]!.textContent).toContain("The receipts are in the folder now.");
  expect(cards[1]!.dataset["done"]).toBe("");
  // no Reply or Resolve: the host can't write them
  expect(host!.textContent).not.toMatch(/Reply|Resolve\b/);
});

test("the three views switch on the root, and the review bar shows only in Changes", async () => {
  await mount(await notice());
  expect($(".wv")?.dataset["view"]).toBe("changes");
  expect($("[data-testid=wv-review]")).not.toBeNull();
  await press($("[data-testid=wv-view-final]"));
  expect($(".wv")?.dataset["view"]).toBe("final");
  expect($("[data-testid=wv-review]")).toBeNull();
  await press($("[data-testid=wv-view-original]"));
  expect($(".wv")?.dataset["view"]).toBe("original");
  await press($("[data-testid=wv-view-changes]"));
  expect($("[data-testid=wv-review]")).not.toBeNull();
});

test("Accept and Reject name the change in hand's ids; the keys step, accept and reject; Accept all and Undo pass through", async () => {
  const { calls } = await mount(await notice());
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 1 of 8");
  expect($("del[data-r='1']")?.classList.contains("wv-ring")).toBe(true);
  await press($("[data-testid=wv-accept]"));
  expect(calls.accept).toEqual([[1]]);
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Accepted. 7 changes left");
  await key("ArrowDown");
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 2 of 8");
  expect($("ins[data-r='2']")?.classList.contains("wv-ring")).toBe(true);
  await key("r");
  expect(calls.reject).toEqual([[2]]);
  await key("ArrowUp");
  await key("a");
  expect(calls.accept).toEqual([[1], [1]]);
  await press($("[data-testid=wv-accept-all]"));
  expect(calls.all).toBe(1);
  // a key typed into Find never decides
  await key("a", { metaKey: true });
  expect(calls.accept).toHaveLength(2);
});

test("the paragraph deleted whole is one change with both its ids; the host's grouping, when given, is followed", async () => {
  const { calls } = await mount(await notice(), {
    revisions: [[1, 2], [3], [4], [5], [6], [7], [8, 9]],
  });
  await press($("[data-testid=wv-accept]"));
  expect(calls.accept).toEqual([[1, 2]]);
  for (let i = 0; i < 7; i++) await key("ArrowDown");
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 8 of 8");
  await press($("[data-testid=wv-reject]"));
  expect(calls.reject).toEqual([[8, 9]]);
});

test("Undo shows once a decision can be taken back, and calls back", async () => {
  const bytes = await notice();
  const { calls, rerender } = await mount(bytes);
  await press($("[data-testid=wv-accept]"));
  await rerender("v1", {
    review: {
      accept: () => {},
      reject: () => {},
      acceptAll: () => {},
      undo: () => void calls.undo++,
      decided: "accept",
      busy: false,
      held: true,
    },
  });
  expect($("[data-testid=wv-review-said]")?.textContent).toContain("Word has this file open");
  await press($("[data-testid=wv-undo]"));
  expect(calls.undo).toBe(1);
});

test("a reload in place keeps every block it already drew and draws the changed one again", async () => {
  const make = (second: string) =>
    docx({
      styles: STYLES,
      body: p(r("The title.")) + second + p(ins(3, "Asha", r("Kept as it was."))),
    });
  let bytes = await make(
    p(r("Rent is ") + del(1, "Asha", "fixed") + ins(2, "Asha", r("variable")) + r(".")),
  );
  const { calls, rerender } = await mount(() => Promise.resolve(bytes.slice().buffer));
  const before = $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl");
  expect(before).toHaveLength(3);
  // the file changed on disk: its first two changes accepted
  bytes = await make(p(r("Rent is variable.")));
  await rerender("v2");
  expect(calls.loads).toBe(2);
  const after = $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl");
  // the blocks that did not change are the very elements drawn before; the changed one was built again
  expect(after[0]).toBe(before[0]);
  expect(after[2]).toBe(before[2]);
  expect(after[1]).not.toBe(before[1]);
  expect(after[1]!.textContent).toBe("Rent is variable.");
});

test("a file that can't be read says why, in a sentence, with Open in Word; a failed load offers Try again", async () => {
  const ole = new Uint8Array(1024);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const { calls } = await mount(ole);
  expect($("[data-testid=wv-failed]")?.textContent).toContain(
    "This document is protected with a password. Open it in Word to read it.",
  );
  await press(
    [...$("[data-testid=wv-failed]")!.querySelectorAll("button")].find(
      (b) => b.textContent === "Open in Word",
    )!,
  );
  expect(calls.opened).toBe(1);
  await act(async () => root?.unmount());
  host?.remove();
  let fail = true;
  const good = await notice();
  const second = await mount(() =>
    fail ? Promise.reject(new Error("gone")) : Promise.resolve(good.slice().buffer),
  );
  expect($("[data-testid=wv-failed]")?.textContent).toContain("Clauseo couldn't open this file.");
  fail = false;
  await press(
    [...$("[data-testid=wv-failed]")!.querySelectorAll("button")].find(
      (b) => b.textContent === "Try again",
    )!,
  );
  await settle();
  expect(second.calls.loads).toBe(2);
  expect($("[data-testid=wv-failed]")).toBeNull();
  expect($("[data-testid=wv-sheet]")?.textContent).toContain("Notice to quit");
});

test("Find opens on Command-F and counts its hits in the view in front", async () => {
  await mount(await notice());
  await key("f", { metaKey: true });
  const field = $<HTMLInputElement>("[data-testid=wv-find-field]");
  expect(field).not.toBeNull();
  await act(async () => {
    // React reads a field's value through the element's own setter, so the test types through it
    // oxlint-disable-next-line typescript/unbound-method
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(field, "the tenant");
    field!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect($("[data-testid=wv-find-count]")?.textContent).toBe("1 of 5");
  await act(async () =>
    field!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect($("[data-testid=wv-find-count]")?.textContent).toBe("2 of 5");
});

test("selected words offer Ask about this, which hands them over", async () => {
  const { calls } = await mount(await notice());
  const para = $$(".wv-sbody > .wck > *, .wv-sbody > .wp, .wv-sbody > .wtbl")
    .filter((b) => b.classList.contains("wp"))
    .find((p) => p.textContent?.startsWith("The Landlord gives"))!;
  const range = document.createRange();
  range.selectNodeContents(para);
  await act(async () => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    $("[data-testid=wv-sheet]")!.dispatchEvent(new Event("pointerup", { bubbles: true }));
  });
  await settle(2);
  await press($("[data-testid=wv-ask]"));
  expect(calls.asked).toHaveLength(1);
  expect(calls.asked[0]).toContain("The Landlord gives the Tenant notice to quit");
});

test("nothing the file points to is fetched, and words that look like markup make no element", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const open = vi.spyOn(XMLHttpRequest.prototype, "open");
  await mount(await media());
  expect(fetch).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
  // the pictures drawn are the file's own, from data: URLs (EMF and WMF drawn again as SVG, TIFF as PNG); the linked
  // one is its name in a frame, and the chart its placeholder, with Open in Word
  expect($$("img").map((i) => i.getAttribute("src")?.slice(0, 15))).toEqual([
    "data:image/png;",
    "data:image/svg+",
    "data:image/svg+",
    "data:image/png;",
  ]);
  expect($$(".wpic").map((e) => e.textContent)).toEqual(["Remote logo"]);
  const chart = $(".wobj")!;
  expect(chart.getAttribute("aria-label")).toBe("Chart: Rent by year");
  expect(chart.querySelector(".wobj-words")?.textContent).toBe("Rent (lakh)");
  expect(chart.querySelector("button")?.textContent).toBe("Open in Word");
  expect($("[data-testid=wv-sheet]")!.textContent).toContain("<img src=x onerror=alert(1)>");
  expect($$("[data-testid=wv-sheet] script, [data-testid=wv-sheet] [onerror]")).toHaveLength(0);
  // a script link is no link
  expect($$(".wl").map((l) => l.dataset["href"])).toEqual(["https://main.sci.gov.in/", "#target"]);
});

const ACTS = { reply: () => {}, resolve: () => {}, reopen: () => {}, busy: false, held: false };
const typeAt = async (el: Element | null, k: string, init: KeyboardEventInit = {}) => {
  if (el === null) throw new Error("nothing to type into");
  await act(async () =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...init })),
  );
};

test("a review key acts only when pressed on the page: never from a field, a button, a card, with a modifier, mid-composition or held", async () => {
  const { calls } = await mount(await notice(), { expanded: true, comments: ACTS });
  // Find's field, the reply field in the lane, a button of the review bar, a comment card's words
  await key("f", { metaKey: true });
  await typeAt($("[data-testid=wv-find-field]"), "a");
  await typeAt($("[data-testid=wv-reply-field]"), "a");
  await typeAt($("[data-testid=wv-reply-field]"), "r");
  await typeAt($("[data-testid=wv-accept]"), "a");
  await typeAt($("[data-testid=wv-comment] .wv-said"), "a");
  // on the page, but with a modifier, while an input method composes, or held down
  await key("a", { ctrlKey: true });
  await key("a", { altKey: true });
  await key("a", { isComposing: true });
  await key("Process");
  await key("a", { repeat: true });
  expect(calls.accept).toEqual([]);
  expect(calls.reject).toEqual([]);
  // a plain press on the page decides
  await typeAt($("[data-testid=wv-sheet] .wp"), "a");
  expect(calls.accept).toEqual([[1]]);
});

test("a press inside an open card never closes it: its reply field, its words", async () => {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 480,
  });
  try {
    const { calls } = await mount(await notice(), { comments: ACTS });
    await press($$("[data-testid=wv-flag]")[1] ?? null);
    const card = () => $("[data-testid=wv-comment]");
    expect(card()?.hasAttribute("data-open")).toBe(true);
    // nothing covers the open card to close it
    expect(card()?.querySelector(".wv-cardpress")).toBeNull();
    await press($("[data-testid=wv-reply-field]"));
    await press(card()?.querySelector(".wv-said") ?? null);
    expect(card()?.hasAttribute("data-open")).toBe(true);
    expect($("[data-testid=wv-reply-field]")).not.toBeNull();
    await typeAt($("[data-testid=wv-reply-field]"), "a");
    expect(calls.accept).toEqual([]);
    // a press on the card's words, then a key: the focus fell to the view, but the press was in the card
    await act(async () => {
      card()
        ?.querySelector(".wv-said")
        ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      $(".wv")!.focus();
    });
    await key("a");
    expect(calls.accept).toEqual([]);
    // Escape with words in the reply field keeps the card and the words
    const field = $<HTMLInputElement>("[data-testid=wv-reply-field]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        field,
        "Agreed",
      );
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await typeAt(field, "Escape");
    expect(card()?.hasAttribute("data-open")).toBe(true);
    expect($<HTMLInputElement>("[data-testid=wv-reply-field]")?.value).toBe("Agreed");
  } finally {
    if (width !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", width);
  }
});
