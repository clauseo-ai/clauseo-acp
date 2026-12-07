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
  /** What each Accept all sent: its ids and whose set. */
  whole: { ids: number[]; only: string | null }[];
  undo: number;
  asked: string[];
  opened: number;
  loads: number;
  /** The document each write named. */
  drawn: string[];
  links: [string, string | undefined][];
};

async function mount(
  bytes: Uint8Array | (() => Promise<ArrayBuffer>),
  over: Partial<WordViewProps> = {},
) {
  const calls: Calls = {
    accept: [],
    reject: [],
    all: 0,
    whole: [],
    undo: 0,
    asked: [],
    opened: 0,
    loads: 0,
    drawn: [],
    links: [],
  };
  // what the tab says each decision came to: written
  const outcome = "done" as const;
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
      accept: (shown, drawn) => {
        calls.accept.push(shown.flatMap((x) => x.ids));
        calls.drawn.push(drawn);
        return Promise.resolve(outcome);
      },
      reject: (shown, drawn) => {
        calls.reject.push(shown.flatMap((x) => x.ids));
        calls.drawn.push(drawn);
        return Promise.resolve(outcome);
      },
      acceptAll: (shown, only, drawn) => {
        calls.all++;
        calls.whole.push({ ids: shown.flatMap((x) => x.ids), only });
        calls.drawn.push(drawn);
        return Promise.resolve(outcome);
      },
      undo: () => void calls.undo++,
      decided: null,
      busy: false,
      held: false,
    },
    clauseoAuthor: "Clauseo",
    // a host that writes nothing to disk: it says no write of its own waits to be drawn
    redrawing: false,
    onAsk: (w) => void calls.asked.push(w),
    onOpenLink: (url, label) => void calls.links.push([url, label]),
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
/** The pointer moves, as a hand does before it aims: the hold after a reload put a change in hand ends. */
const moved = async () => {
  await act(async () => {
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 1, clientY: 1 }));
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 40, clientY: 40 }));
  });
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
  // Accept all: every change on screen, as shown, as everyone's set
  await press($("[data-testid=wv-accept-all]"));
  expect(calls.all).toBe(1);
  // the notice's changes are ids 1 to 9, every one drawn (8 and 9 the paragraph deleted whole)
  expect(calls.whole).toEqual([{ ids: [1, 2, 3, 4, 5, 6, 7, 8, 9], only: null }]);
  // a key with Command held never decides
  await key("a", { metaKey: true });
  expect(calls.accept).toHaveLength(2);
  // nor one typed into Find's field
  await key("f", { metaKey: true });
  const field = host!.querySelector("[data-testid=wv-find-field]")!;
  await act(async () =>
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })),
  );
  expect(calls.accept).toHaveLength(2);
});

test("the paragraph deleted whole is one change with both its ids; what the host's grouping decides together is one step, ringed whole", async () => {
  const { calls } = await mount(await notice(), {
    revisions: [[1, 2], [3], [4], [5], [6], [7], [8, 9]],
  });
  // 1 and 2, a deletion and an insertion the host decides as one: one step, both ringed, so the ring shows all a
  // press decides
  expect(new Set($$(".wv-ring").map((e) => e.dataset["c"]))).toEqual(new Set(["body:1", "body:2"]));
  await press($("[data-testid=wv-accept]"));
  expect(calls.accept).toEqual([[1, 2]]);
  for (let i = 0; i < 6; i++) await key("ArrowDown");
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 7 of 7");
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

const setValue = async (el: HTMLInputElement | HTMLSelectElement, value: string) => {
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  });
};

test("every write names the document on screen; the bar says Accepted only when the tab says it was done", async () => {
  let said: "done" | "refused" | "cancelled" | "not-sent" | undefined = "not-sent";
  const ids: number[][] = [];
  const drawn: string[] = [];
  const decide = (got: readonly { ids: number[] }[], d: string) => {
    ids.push(got.flatMap((x) => x.ids));
    drawn.push(d);
    return said === undefined ? undefined : Promise.resolve(said);
  };
  await mount(await notice(), {
    review: {
      accept: decide,
      reject: decide,
      acceptAll: () => undefined,
      undo: () => {},
      decided: null,
      busy: false,
      held: false,
    },
  });
  // never sent, cancelled, refused, or no word at all: the bar keeps saying where it is
  for (const outcome of ["not-sent", "cancelled", "refused", undefined] as const) {
    said = outcome;
    await press($("[data-testid=wv-accept]"));
    expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 1 of 8");
  }
  said = "done";
  await press($("[data-testid=wv-accept]"));
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Accepted. 7 changes left");
  expect(ids).toHaveLength(5);
  // the version the drawn document was loaded with
  expect(new Set(drawn)).toEqual(new Set(["v1"]));
});

test("from the moment a newer file is known until it is drawn, nothing is written: no decision, no key, no reply", async () => {
  let release: (b: ArrayBuffer) => void = () => {};
  const first = await notice();
  let calls = 0;
  const { calls: seen, rerender } = await mount(
    () => {
      calls++;
      return calls === 1
        ? Promise.resolve(first.slice().buffer)
        : new Promise<ArrayBuffer>((r) => (release = r));
    },
    { expanded: true, comments: ACTS },
  );
  // the agent's change lands: the tab knows a newer version, its bytes still on their way
  await rerender("v2", { expanded: true, comments: ACTS });
  await press($("[data-testid=wv-accept]"));
  await press($("[data-testid=wv-accept-all]"));
  await typeAt($("[data-testid=wv-sheet] .wp"), "a");
  expect(seen.accept).toEqual([]);
  expect(seen.all).toBe(0);
  expect(($("[data-testid=wv-accept]") as HTMLButtonElement).disabled).toBe(true);
  expect(($("[data-testid=wv-resolve]") as HTMLButtonElement).disabled).toBe(true);
  // the new document drawn: a press aimed before it is held until the pointer moves; then writes again, naming it
  await act(async () => release(first.slice().buffer));
  await settle();
  await press($("[data-testid=wv-accept]"));
  expect(seen.accept).toEqual([]);
  await moved();
  await press($("[data-testid=wv-accept]"));
  expect(seen.accept).toHaveLength(1);
  expect(seen.drawn).toEqual(["v2"]);
});

test("filtered to one person, Accept all names that person's changes only, and says whose", async () => {
  const { calls } = await mount(await notice(), { expanded: true });
  const only = $<HTMLSelectElement>("[data-testid=wv-only]")!;
  await setValue(only, "Priya Nair");
  const all = $("[data-testid=wv-accept-all]")!;
  expect(all.textContent).toBe("Accept all 2 from Priya Nair");
  await press(all);
  // Priya's two changes (ids 5 and 6), as her set
  expect(calls.whole).toEqual([{ ids: [5, 6], only: "Priya Nair" }]);
  expect(calls.accept).toEqual([]);
});

test("a link's address goes out with the words the lawyer sees on it", async () => {
  const { calls } = await mount(await media());
  await press($$(".wl").find((l) => l.dataset["href"]?.startsWith("https:")) ?? null);
  expect(calls.links).toEqual([["https://main.sci.gov.in/", expect.any(String)]]);
  expect(calls.links[0]![1]).not.toBe("https://main.sci.gov.in/");
  expect(calls.links[0]![1]!.length).toBeGreaterThan(0);
});

test("a reply's words stay unless the tab says it was written; Undo takes back the latest comment write", async () => {
  let outcome: "done" | "cancelled" = "cancelled";
  let undone = 0;
  await mount(await notice(), {
    expanded: true,
    comments: {
      ...ACTS,
      reply: () => Promise.resolve(outcome),
      undoable: { id: "10", act: "reply" },
      undo: () => void undone++,
    },
  });
  const field = $<HTMLInputElement>("[data-testid=wv-reply-field]")!;
  await setValue(field, "Receipts checked.");
  await press($("[data-testid=wv-reply-send]"));
  // the lock dialog's Cancel: the words are still there to send
  expect($<HTMLInputElement>("[data-testid=wv-reply-field]")?.value).toBe("Receipts checked.");
  outcome = "done";
  await press($("[data-testid=wv-reply-send]"));
  expect($<HTMLInputElement>("[data-testid=wv-reply-field]")?.value).toBe("");
  await press($("[data-testid=wv-thread-undo]"));
  expect(undone).toBe(1);
});

test("after a reload that renumbers the changes nothing is in hand: never another that took its id", async () => {
  const file = (a: number, b: number, bWords: string, bWho = "Asha") =>
    docx({
      body:
        p(r("One ") + ins(a, "Asha", r("first"))) +
        p(r("Two ") + ins(b, bWho, r(bWords))) +
        p(r("Three ") + ins(a + 50, "Asha", r("third"))),
    });
  let bytes = await file(1, 2, "second");
  const { rerender } = await mount(() => Promise.resolve(bytes.slice().buffer));
  await key("ArrowDown");
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 2 of 3");
  // Word saved the file and numbered every id again: the changes are not as they were, so nothing is in hand
  bytes = await file(11, 12, "second");
  await rerender("v2");
  expect($("[data-testid=wv-review-said]")?.textContent).toBe(
    "This file changed, so no change is in hand.",
  );
  expect($(".wv-ring")).toBeNull();
  // another person's change now holds its id, and the second is gone: nothing in hand, Accept waits for a press
  bytes = await file(11, 12, "other words", "Ben");
  await rerender("v3");
  expect(($("[data-testid=wv-accept]") as HTMLButtonElement).disabled).toBe(true);
  expect($(".wv-ring")).toBeNull();
});

test("an id used again in another part is another change: drawn, inked and filtered as its own, and sent as shown, for the host to refuse the id they share", async () => {
  const sect = `<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>`;
  const bytes = await docx({
    body: p(r("Body ") + ins(3, "Asha Rao", r("body words"))) + sect,
    header: p(r("Head ") + ins(3, "Ben Cole", r("header words"))),
    rels: `<Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`,
  });
  const { calls } = await mount(bytes, { expanded: true });
  // one step: a press sends id 3, which decides both, so both are ringed
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 1 of 1");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["header words", "body words"]);
  // two inks: Ben's header words are not drawn in Asha's
  const [head, body] = $$("ins.r-ins");
  expect(new Set([head?.dataset["a"], body?.dataset["a"]]).size).toBe(2);
  // filtered to Ben: his header words in hand, sent as shown; id 3 would decide Asha's too, so the host refuses an id
  // two changes share (word.change_id_shared)
  await setValue($<HTMLSelectElement>("[data-testid=wv-only]")!, "Ben Cole");
  await key("ArrowDown");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["header words"]);
  await key("a");
  expect(calls.accept).toEqual([[3]]);
});

test("a block kept across a reload still names its change rightly when a change is added before it", async () => {
  const later = p(r("Later ") + ins(5, "Asha", r("kept words")));
  let bytes = await docx({ body: p(r("First paragraph.")) + later });
  const { rerender } = await mount(() => Promise.resolve(bytes.slice().buffer));
  const kept = $$(".wv-sbody > .wp")[1];
  expect($(".wv-ring")?.textContent).toBe("kept words");
  // the agent inserts words in the first paragraph: the later paragraph's block is kept, its change now the second
  bytes = await docx({ body: p(r("First ") + ins(4, "Asha", r("new words"))) + later });
  await rerender("v2");
  expect($$(".wv-sbody > .wp")[1]).toBe(kept);
  expect($$(".wv-ring")).toEqual([]);
  await key("ArrowDown");
  await key("ArrowDown");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["kept words"]);
  await key("ArrowUp");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["new words"]);
});

test("a new author's first change: the blocks drawn before are kept and inked again as the file drawn afresh inks them", async () => {
  const later = p(r("Later ") + ins(5, "Asha", r("kept words")) + del(6, "Asha", "gone words"));
  const v1 = await docx({ body: p(r("First paragraph.")) + later });
  const v2 = await docx({ body: p(r("First ") + ins(4, "Ben", r("new words"))) + later });
  const inks = () =>
    $$("[data-c]").map((e) => `${e.textContent}:${e.dataset["a"]}`) +
    $$(".wp[data-ch]")
      .map((e) => e.dataset["ch"])
      .join(",");
  // the file as it is now, drawn afresh
  await mount(v2);
  const fresh = inks();
  await act(async () => root?.unmount());
  host?.remove();
  // the same file arriving as a reload of the one before: Ben is new, and the inks move
  let bytes = v1;
  const { rerender } = await mount(() => Promise.resolve(bytes.slice().buffer));
  const kept = $$(".wv-sbody > .wp")[1];
  bytes = v2;
  await rerender("v2");
  expect($$(".wv-sbody > .wp")[1]).toBe(kept);
  expect(inks()).toBe(fresh);
});

test("a change the file gave no id is never sent; Enter that ends an input method's word never sends a reply", async () => {
  const sent: string[] = [];
  const { calls } = await mount(
    await docx({
      body: p(r("No id: ") + `<w:ins w:author="Asha"><w:r><w:t>unnamed</w:t></w:r></w:ins>`),
    }),
  );
  await press($("[data-testid=wv-accept]"));
  expect(calls.accept).toEqual([]);
  await act(async () => root?.unmount());
  host?.remove();
  await mount(await notice(), {
    expanded: true,
    comments: { ...ACTS, reply: (_id, text) => void sent.push(text) },
  });
  const field = $<HTMLInputElement>("[data-testid=wv-reply-field]")!;
  await setValue(field, "नमस्ते");
  await typeAt(field, "Enter", { isComposing: true });
  expect(sent).toEqual([]);
  await typeAt(field, "Enter");
  expect(sent).toEqual(["नमस्ते"]);
});

test("a hairline across a table is drawn inside the cell below it, its width in the padding, never a border to lay out", async () => {
  const line = `w:val="single" w:sz="1" w:color="000000"`;
  const cell = (t: string) =>
    `<w:tc><w:tcPr><w:tcBorders><w:top ${line}/><w:bottom ${line}/></w:tcBorders></w:tcPr>${p(r(t))}</w:tc>`;
  await mount(
    await docx({
      body: `<w:tbl><w:tblPr><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tr>${cell("one")}</w:tr><w:tr>${cell("two")}</w:tr></w:tbl>`,
    }),
  );
  const [first, last] = $$(".wtbl td");
  for (const td of [first!, last!]) {
    expect(td.style.borderTop).not.toContain("solid");
    expect(td.style.boxShadow).toContain("inset 0 0.33px");
    expect(td.style.paddingTop).toBe("0.33px");
  }
  // the last row draws its own bottom; the first row's bottom is the second's top
  expect(last!.style.boxShadow).toContain("inset 0 -0.33px");
  expect(first!.style.boxShadow).not.toContain("-0.33px");
});
