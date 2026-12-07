// @vitest-environment happy-dom
// The Word preview at its interface, third round: Word's character effects drawn, marks the host asks for, and comment
// threads the lawyer can reply to, resolve and reopen.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  effects,
  equations,
  nested,
  pageNumbers,
  repairing,
  unshown,
} from "@clauseo/components/docx/samples-third.ts";
import { docx, para } from "@clauseo/components/docx/samples-build.ts";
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
    acceptAll: () => Promise.resolve("done" as const),
    undo: noop,
    decided: null,
    busy: false,
    held: false,
  },
  onAsk: noop,
  // a host that writes nothing to disk: it says no write of its own waits to be drawn
  redrawing: false,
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
    hand: 3,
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

test("comments: without the host's controls the threads are read only; with them, Reply, Resolve and Reopen name the thread's first w:id; a refused call says so", async () => {
  const bytes = await notice();
  await mount(bytes);
  expect($$("[data-testid=wv-thread-acts]")).toHaveLength(0);
  // a resolved thread is folded to its first line until pressed
  const resolved = $$("[data-testid=wv-comment]").find((c) => c.hasAttribute("data-done"))!;
  expect(resolved.hasAttribute("data-folded")).toBe(true);
  expect(resolved.querySelector(".wv-reply")).toBeNull();
  await unmount();
  const calls: string[] = [];
  let refuse = false;
  const write =
    (what: string) =>
    (...args: unknown[]) => {
      calls.push(`${what} ${args.filter((a) => typeof a === "string").join(" | ")}`);
      return refuse ? Promise.reject(new Error("locked")) : Promise.resolve("done" as const);
    };
  await mount(bytes, {
    comments: {
      reply: write("reply"),
      resolve: write("resolve"),
      reopen: write("reopen"),
      busy: false,
      held: false,
    },
  });
  const field = $("[data-testid=wv-reply-field]") as HTMLInputElement;
  expect(field.placeholder).toBe("Reply");
  expect(field.getAttribute("aria-label")).toBe("Reply to Priya Nair");
  await act(async () => $("[data-testid=wv-resolve]")!.click());
  // typed words turn Resolve into Reply; the field empties once the host has them
  // oxlint-disable-next-line typescript/unbound-method
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(field, "Checked: the receipts match.");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect($("[data-testid=wv-resolve]")).toBeNull();
  await act(async () => $("[data-testid=wv-reply-send]")!.click());
  expect(field.value).toBe("");
  // the resolved thread unfolds on a press, and offers Reopen
  await act(async () => $("[data-testid=wv-fold]")!.click());
  await act(async () => $("[data-testid=wv-reopen]")!.click());
  // each write names the document on screen: the version it was loaded with
  expect(calls).toEqual([
    "resolve 10 | 1",
    "reply 10 | Checked: the receipts match. | 1",
    "reopen 12 | 1",
  ]);
  // the host refuses: a sentence under the thread
  refuse = true;
  await act(async () => $("[data-testid=wv-resolve]")!.click());
  expect($("[data-testid=wv-thread-failed]")?.textContent).toBe(
    "Clauseo couldn't resolve this comment. Try again.",
  );
});

test("comments: while Word holds the file the controls wait and say why", async () => {
  await mount(await notice(), {
    comments: { reply: noop, resolve: noop, reopen: noop, busy: false, held: true },
  });
  expect(($("[data-testid=wv-resolve]") as HTMLButtonElement).disabled).toBe(true);
  expect(($("[data-testid=wv-reply-field]") as HTMLInputElement).disabled).toBe(true);
  expect($(".wv-well-note")?.textContent).toBe("Word has this file open");
});

/** The window's highlights, stood in for: happy-dom has no CSS Custom Highlight API. */
function highlights(): Map<string, Set<Range>> {
  const reg = new Map<string, Set<Range>>();
  (globalThis as { Highlight?: unknown }).Highlight = class extends Set<Range> {};
  const css = (globalThis as { CSS?: object }).CSS ?? {};
  Object.defineProperty(globalThis, "CSS", {
    value: { escape: (s: string) => s.replace(/["\\]/g, "\\$&"), ...css, highlights: reg },
    configurable: true,
    writable: true,
  });
  return reg;
}
const words = (reg: Map<string, Set<Range>>, name: string) =>
  [...(reg.get(name) ?? [])].map((r) => r.toString());

async function rerender(bytes: Uint8Array, more: Partial<WordViewProps>) {
  await act(async () =>
    root!.render(
      <WordView {...BASE} load={() => Promise.resolve(bytes.slice().buffer)} {...more} />,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((r) => setTimeout(r, 20)));
}

test("openAt: the words a press names are marked in the relied tone, and a second press into the open view marks its own", async () => {
  const reg = highlights();
  const bytes = await notice();
  await mount(bytes, { openAt: { words: "leave the Premises clean" } });
  expect(words(reg, "wv-open")).toEqual(["leave the Premises clean"]);
  expect(words(reg, "wv-find")).toEqual([]);
  await rerender(bytes, { openAt: { words: "the Landlord" } });
  expect(words(reg, "wv-open")).toEqual(["the Landlord"]);
  // a press for the first change: the words marked before are marked no longer
  await rerender(bytes, { openAt: { change: "first" } });
  expect(words(reg, "wv-open")).toEqual([]);
});

test("openAt: the words a press marked go with their paragraph when a reload takes it away, the paragraph after kept", async () => {
  const reg = highlights();
  const both = await docx({
    body: para("Clause one: leave the Premises clean.") + para("Clause two stays."),
  });
  await mount(both, { openAt: { words: "leave the Premises clean" } });
  expect(words(reg, "wv-open")).toEqual(["leave the Premises clean"]);
  // the agent takes the clause out: the paragraph after it is kept, so a range moved to the page stays connected
  const one = await docx({ body: para("Clause two stays.") });
  await rerender(one, { version: "2", openAt: { words: "leave the Premises clean" } });
  expect([...(reg.get("wv-open") ?? [])]).toEqual([]);
});

/** The desk laid out (happy-dom lays nothing out): `shown` false stands for a tab put away, display none. */
function laidOut(shown: () => boolean) {
  const proto = HTMLElement.prototype;
  const height = Object.getOwnPropertyDescriptor(proto, "clientHeight");
  const rects = Object.getOwnPropertyDescriptor(Element.prototype, "getClientRects");
  Object.defineProperty(proto, "clientHeight", {
    configurable: true,
    get: () => (shown() ? 600 : 0),
  });
  Object.defineProperty(Element.prototype, "getClientRects", {
    configurable: true,
    value: () => (shown() ? [new DOMRect(0, 0, 100, 600)] : []),
  });
  return () => {
    if (height !== undefined) Object.defineProperty(proto, "clientHeight", height);
    if (rects !== undefined) Object.defineProperty(Element.prototype, "getClientRects", rects);
  };
}

test("kept: the place the view reports comes back when it mounts again: its view, its zoom", async () => {
  const undo = laidOut(() => true);
  try {
    const places: unknown[] = [];
    const bytes = await notice();
    await mount(bytes, { onKeep: (p) => places.push(p) });
    await act(async () => $("[data-testid=wv-view-final]")!.click());
    expect(places.at(-1)).toMatchObject({ v: "final", z: null });
    await unmount();
    await mount(bytes, { kept: places.at(-1), onKeep: (p) => places.push(p) });
    expect($(".wv")?.dataset["view"]).toBe("final");
    expect($("[data-testid=wv-view-final]")?.getAttribute("aria-pressed")).toBe("true");
  } finally {
    undo();
  }
});

test("kept: a new press wins over the kept place: put away in Final, then Tracked changes pressed, it opens in Changes", async () => {
  const undo = laidOut(() => true);
  try {
    const kept = { v: "final", z: 1.3, y: 400 };
    await mount(await notice(), { kept, openAt: { change: "first" } });
    expect($(".wv")?.dataset["view"]).toBe("changes");
    expect($("[data-testid=wv-review]")).not.toBeNull();
  } finally {
    undo();
  }
});

test("kept: an answer's numbered mark in hand wins over the kept place: the page is not scrolled back to it", async () => {
  const undo = laidOut(() => true);
  try {
    const kept = { v: "changes", z: 1, y: 400 };
    await mount(await notice(), {
      kept,
      marks: [{ n: 1, words: "leave the Premises clean" }],
      hand: 1,
    });
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect($("[data-testid=wv-desk]")!.scrollTop).not.toBe(400);
  } finally {
    undo();
  }
});

test("kept: a view put away and hidden never reports itself at the top, before it goes or as it goes", async () => {
  let shown = true;
  const undo = laidOut(() => shown);
  try {
    const places: { y: number }[] = [];
    await mount(await notice(), { onKeep: (p) => places.push(p as { y: number }) });
    const desk = $(".wv-desk")!;
    desk.scrollTop = 300;
    await act(async () => {
      desk.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 250));
    });
    // in page px: 300 screen px at the page's zoom
    const y = places.at(-1)?.y ?? 0;
    expect(y).toBeGreaterThan(0);
    const told = places.length;
    // put away: hidden, its scroll reads 0
    shown = false;
    desk.scrollTop = 0;
    await act(async () => {
      desk.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 250));
    });
    await unmount();
    expect(places.length).toBe(told);
    expect(places.at(-1)?.y).toBe(y);
  } finally {
    undo();
  }
});

test("the review bar: a refusal in place of what it would say, with the way on; Undo kept after the last change; what it said dropped when the file changes again", async () => {
  const bytes = await notice();
  const tries: string[] = [];
  const refused = {
    sentence: "Word has the file open, so the change wasn't made.",
    way: { label: "Try again", onPress: () => tries.push("again") },
  };
  await mount(bytes, { review: { ...BASE.review!, refused } });
  expect($("[data-testid=wv-review-said]")?.textContent).toBe(refused.sentence);
  await act(async () => $("[data-testid=wv-refused-way]")!.click());
  expect(tries).toEqual(["again"]);
  expect($("[data-testid=wv-undo]")).toBeNull();
  // Accept all: the file comes back with no change left, and the bar stays with Undo
  await rerender(bytes, { review: { ...BASE.review!, refused: null } });
  await act(async () => $("[data-testid=wv-accept-all]")!.click());
  const none = await effects();
  await rerender(none, { version: "2", review: { ...BASE.review!, decided: "accept" } });
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Accepted. No changes left");
  expect($("[data-testid=wv-undo]")).not.toBeNull();
  // someone else's change on disk: the file comes back with changes, and what the bar said goes
  await rerender(bytes, { version: "3", review: { ...BASE.review!, decided: null } });
  expect($("[data-testid=wv-review-said]")?.textContent).toMatch(/^Change 1 of \d+$/);
});

test("a narrow pane folds the lane: a flag per note in the page's margin, and a press opens its card over the page", async () => {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 480,
  });
  try {
    await mount(await notice(), { expanded: false });
    expect($(".wv")?.hasAttribute("data-folded")).toBe(true);
    expect($(".wv")?.hasAttribute("data-lane")).toBe(false);
    const flags = $$("[data-testid=wv-flag]");
    // the change in hand, Priya's thread (with its reply: 2) and Dana's
    expect(flags.map((f) => f.textContent)).toEqual(["", "2", ""]);
    expect($$("[data-testid=wv-comment]")).toHaveLength(0);
    await act(async () => flags[1]!.click());
    const card = $("[data-testid=wv-comment]");
    expect(card?.hasAttribute("data-float")).toBe(true);
    expect(card?.textContent).toContain("Check the figure");
    expect(flags[1]?.getAttribute("aria-expanded")).toBe("true");
  } finally {
    if (width !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", width);
  }
});

test("equations are drawn as MathML, built element by element, the display one on its own line", async () => {
  await mount(await equations());
  const maths = $$("math.wmath");
  expect(maths).toHaveLength(4);
  expect(maths.map((m) => m.getAttribute("display"))).toEqual([null, null, "block", null]);
  expect(maths[0]?.namespaceURI).toBe("http://www.w3.org/1998/Math/MathML");
  expect(maths[0]?.querySelector("mfrac")?.textContent).toBe("rn");
  expect(maths[1]?.querySelector("mroot")?.textContent).toBe("y3");
  expect(maths[2]?.querySelector("munderover > mo")?.textContent).toBe("∑");
  expect(maths[3]?.querySelectorAll("mtable mtd")).toHaveLength(4);
});

test("a file Word must repair still opens, with one quiet line saying so and Open in Word", async () => {
  const opened: string[] = [];
  await mount(await repairing(), { onOpenInWord: () => opened.push("word") });
  expect($(".wv-sbody")?.textContent).toContain("Commitment letter");
  expect($("[data-testid=wv-repair]")?.textContent).toBe(
    "Word will offer to repair this file when it opens it.Open in Word",
  );
  await act(async () => $("[data-testid=wv-repair] button")!.click());
  expect(opened).toEqual(["word"]);
  await unmount();
  await mount(await notice());
  expect($("[data-testid=wv-repair]")).toBeNull();
});

test("a footer's page fields show numbers: the schedule's own page, restarted in roman, of the count of pages", async () => {
  await mount(await pageNumbers());
  expect($$(".wv-foot").map((f) => f.textContent)).toEqual(["Page i of 2"]);
});

test("a paragraph's lines stand as high as their words, not its own larger size; an empty one takes its mark's", async () => {
  const run = (t: string) => `<w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>${t}</w:t></w:r>`;
  await mount(
    await docx({
      body: `<w:p>${run("Nine point words")}</w:p><w:p><w:pPr><w:rPr><w:sz w:val="28"/></w:rPr></w:pPr></w:p>${para("Twelve")}`,
    }),
  );
  const [small, empty] = $$(".wv-sbody > .wp");
  // the paragraph is 12 pt (16 px) by its style: its own size gives way to its 9 pt (12 px) words
  expect([
    small?.dataset["lo"],
    small?.style.fontSize,
    small?.style.getPropertyValue("--wfs"),
  ]).toEqual(["12", "12px", "16px"]);
  expect(small?.querySelector<HTMLElement>(".wm")?.style.fontSize).toBe("12px");
  // an empty paragraph's line is its mark's: 14 pt
  expect(empty?.dataset["lo"]).toBeUndefined();
  expect(
    Number.parseFloat(empty?.querySelector<HTMLElement>(".wm")?.style.fontSize ?? ""),
  ).toBeCloseTo(18.667, 2);
});

test("changes inside changes: each is drawn, one inside another, so every step rings something; a move is one step", async () => {
  await mount(await nested());
  expect($("[data-testid=wv-review-said]")?.textContent).toBe("Change 1 of 9");
  // every change the bar can hold has words or a mark on the page carrying it
  const drawn = new Set([
    ...$$("[data-r]").map((e) => e.dataset["r"]),
    ...$$("[data-ids]").flatMap((e) => e.dataset["ids"]!.split(" ")),
  ]);
  for (const id of [1, 2, 3, 5, 6, 7, 8, 9, 10])
    expect(drawn.has(String(id)), `change ${id} drawn`).toBe(true);
  // Ben's deletion of Asha's insertion: the deletion's mark inside the insertion's
  const del = $("ins.r-ins > del.r-del");
  expect(del?.textContent).toBe("plus interest ");
  expect([del?.parentElement?.dataset["r"], del?.dataset["r"]]).toEqual(["1", "2"]);
  // the mark inserted and deleted joins its paragraph to the next in both other views
  expect($$(".wv-sbody > .wp")[3]?.dataset["join"]).toBe("final original");
  expect($$(".wv-sbody > .wp")[3]?.dataset["mark"]).toBe("8 7");
});

test("a change the page doesn't draw is never the change in hand: the bar counts it as not shown here, with Word", async () => {
  const opened: string[] = [];
  await mount(await unshown(), { onOpenInWord: () => opened.push("word") });
  // the body's insertion is the one step; the later pages' header and the comment's words are not drawn
  expect($("[data-testid=wv-review-said]")?.textContent).toBe(
    "Change 1 of 1 · Changes not shown here: 2",
  );
  expect(
    $$("[data-r]")
      .filter((e) => e.closest(".wv-lane") === null)
      .map((e) => e.dataset["r"]),
  ).toEqual(["1"]);
  await act(async () => $("[data-testid=wv-unshown]")!.click());
  expect(opened).toEqual(["word"]);
});
