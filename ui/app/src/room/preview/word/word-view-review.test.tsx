// @vitest-environment happy-dom
// The Word preview at its interface, the review under a filter and after a write: what the bar says when the person
// filtered to has no change left, the change in hand always one the filter shows, the sentence each outcome of a
// comment write is given, a file with no tracked changes, and where focus goes on Expand and back.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { twoHands, unshown } from "@clauseo/components/docx/samples-third.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { everyChange, ins, p, r } from "@clauseo/components/docx/samples.ts";
import type { WordOutcome } from "./word-props.ts";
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
const REVIEW: NonNullable<WordViewProps["review"]> = {
  accept: () => Promise.resolve("done"),
  reject: () => Promise.resolve("done"),
  acceptAll: () => Promise.resolve("done"),
  undo: noop,
  decided: null,
  busy: false,
  held: false,
};
const BASE: Omit<WordViewProps, "load"> = {
  name: "Lease.docx",
  version: "1",
  expanded: true,
  onExpand: noop,
  onCollapse: noop,
  onOpenInWord: noop,
  review: REVIEW,
  onAsk: noop,
};

async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((r) => setTimeout(r, 20)));
}
/** Draws `bytes` with `more`: mounted the first time, the same view given new props after. */
async function show(bytes: Uint8Array, more: Partial<WordViewProps> = {}) {
  if (root === null) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  await act(async () =>
    root!.render(
      <WordView {...BASE} load={() => Promise.resolve(bytes.slice().buffer)} {...more} />,
    ),
  );
  await settle();
}

const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];
const said = () => $("[data-testid=wv-review-said]")?.textContent ?? null;
const only = () => $("[data-testid=wv-only]") as HTMLSelectElement;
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
const choose = async (el: HTMLSelectElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

test("filtered to a person with no change left: the bar says so, counts the others', and offers everyone's", async () => {
  await show(await twoHands());
  await choose(only(), "Bina Shah");
  expect($("[data-testid=wv-accept-all]")?.textContent).toBe("Accept all 2 from Bina Shah");
  await press($("[data-testid=wv-accept-all]"));
  // before the file comes back, and after: none of hers left, Asha's three remain
  expect(said()).toBe("Accepted. No changes left from Bina Shah. 3 from others.");
  await show(await twoHands(false), { version: "2", review: { ...REVIEW, decided: "accept" } });
  expect(said()).toBe("Accepted. No changes left from Bina Shah. 3 from others.");
  // the filter still names her, and Undo stays beside the words; nothing of hers to step through or decide
  expect(only().value).toBe("Bina Shah");
  expect($("[data-testid=wv-undo]")).not.toBeNull();
  expect($("[data-testid=wv-accept-all]")).toBeNull();
  expect($("[data-testid=wv-next]")).toBeNull();
  await press($("[data-testid=wv-everyone]"));
  expect(only().value).toBe("");
  expect(said()).toBe("Change 1 of 3");
});

test("filtered, one decision: the bar counts what is left of that person's, by name", async () => {
  await show(await twoHands());
  await choose(only(), "Bina Shah");
  await press($("[data-testid=wv-reject]"));
  expect(said()).toBe("Rejected. 1 left from Bina Shah");
});

test("after Undo brings a person's changes back under their filter, the ring, the card and the count name one of theirs", async () => {
  await show(await twoHands());
  await choose(only(), "Bina Shah");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["due monthly"]);
  await press($("[data-testid=wv-accept-all]"));
  await show(await twoHands(false), { version: "2", review: { ...REVIEW, decided: "accept" } });
  expect($$(".wv-ring")).toEqual([]);
  // Undo: the file as it was
  await show(await twoHands(), { version: "3", review: { ...REVIEW, decided: null } });
  expect(said()).toBe("Change 1 of 2");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["due monthly"]);
  const card = $("[data-testid=wv-change-card]")?.textContent ?? "";
  expect(card).toContain("Bina Shah");
  expect(card).toContain("due monthly");
  // the others' marks are off on blocks built after the filter was set
  expect(
    $$("[data-c]")
      .filter((e) => e.dataset["off"] === undefined)
      .map((e) => e.textContent),
  ).toEqual(["due monthly", " by phone"]);
});

test("the filter is by person for changes and comments alike, and says so", async () => {
  await show(await twoHands());
  expect(only().getAttribute("aria-label")).toBe("Changes and comments by");
  expect($$("[data-testid=wv-comment]")).toHaveLength(2);
  await choose(only(), "Bina Shah");
  expect($$("[data-testid=wv-comment]").map((c) => c.textContent?.includes("Agreed."))).toEqual([
    true,
  ]);
});

test("each outcome of a comment write gets its own sentence: Try again only where a second try may pass", async () => {
  const outcome: { next: WordOutcome | "throw" } = { next: "changed" };
  const resolve = () =>
    outcome.next === "throw"
      ? Promise.reject(new Error("no answer"))
      : Promise.resolve(outcome.next);
  const comments = { reply: resolve, resolve, reopen: resolve, busy: false, held: false };
  await show(await twoHands(), { comments });
  const sentence = async () => {
    await press($("[data-testid=wv-resolve]"));
    return $("[data-testid=wv-thread-failed]")?.textContent ?? null;
  };
  // the page still shows the file the write was refused on: never that it shows the file as it is
  expect(await sentence()).toBe("This file changed after it was shown, so nothing was written.");
  outcome.next = "refused";
  expect(await sentence()).toBe("Clauseo couldn't resolve this comment.");
  outcome.next = "throw";
  expect(await sentence()).toBe("Clauseo couldn't resolve this comment. Try again.");
  outcome.next = "cancelled";
  expect(await sentence()).toBeNull();
  // the host's refusal said in the bar, in its words: the card adds nothing to it
  outcome.next = "throw";
  const sentenceOfHost = "This file changed after it was shown, so nothing was written.";
  await show(await twoHands(), {
    comments,
    review: { ...REVIEW, refused: { sentence: sentenceOfHost } },
  });
  expect(await sentence()).toBeNull();
  expect(said()).toBe(sentenceOfHost);
});

test("a decision refused because the file changed: the bar says so, never Try again", async () => {
  const review = { ...REVIEW, accept: () => Promise.resolve("changed" as const) };
  await show(await twoHands(), { review });
  await press($("[data-testid=wv-accept]"));
  // until the file read after the refusal is drawn, the page is the one refused: it is never said to be the file
  expect(said()).toBe("This file changed after it was shown, so nothing was written.");
  expect($("[data-testid=wv-refused-way]")).toBeNull();
  await show(await twoHands(), { review, version: "2" });
  expect(said()).toBe(
    "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
  );
});

test("a file with no tracked changes: no views to switch, no review bar, its comments still there", async () => {
  const cm = `<w:comment w:id="1" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z" w:initials="A"><w:p>${r("Fine.")}</w:p></w:comment>`;
  const plain = await docx({
    body: p(
      `<w:commentRangeStart w:id="1"/>${r("No changes here.")}<w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r>`,
    ),
    comments: cm,
  });
  await show(plain);
  expect($("[data-testid=wv-view-final]")).toBeNull();
  expect($("[data-testid=wv-review]")).toBeNull();
  expect($$("[data-testid=wv-comment]")).toHaveLength(1);
  // a file with changes offers all three
  await show(await twoHands(), { version: "2" });
  expect($("[data-testid=wv-view-final]")).not.toBeNull();
});

test("Expand puts the focus in the expanded view, which says what it is; back in the pane, the focus is on Expand", async () => {
  await show(await twoHands(), { expanded: false });
  const expand = $("[data-testid=wv-expand]")!;
  expand.focus();
  expect(document.activeElement).toBe(expand);
  await show(await twoHands(), { expanded: true });
  const view = $("[data-testid=word-view]")!;
  expect(document.activeElement).toBe(view);
  expect(view.getAttribute("role")).toBe("region");
  expect(view.getAttribute("aria-label")).toBe("Lease.docx, expanded");
  await show(await twoHands(), { expanded: false });
  expect(document.activeElement).toBe($("[data-testid=wv-expand]"));
  // focus somewhere else in the window is left where it is
  const elsewhere = document.createElement("button");
  document.body.append(elsewhere);
  elsewhere.focus();
  await show(await twoHands(), { expanded: true });
  expect(document.activeElement).toBe(elsewhere);
  elsewhere.remove();
});

test("a press for the first change, filtered to one person: the first of theirs is in hand, rung where the bar counts", async () => {
  await show(await twoHands());
  await choose(only(), "Bina Shah");
  await press($("[data-testid=wv-next]"));
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual([" by phone"]);
  // Tracked changes pressed again from elsewhere, after a reload
  await show(await twoHands(), { version: "2", openAt: { change: "first" } });
  expect(said()).toBe("Change 1 of 2");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["due monthly"]);
  expect($("[data-testid=wv-change-card]")?.textContent).toContain("due monthly");
});

test("filtered to one person, nothing of anyone else's is marked: no bar beside their paragraphs, a shared bar in the person's ink, no tint on words only their comments cover; Find reads the page as it shows", async () => {
  await show(await twoHands());
  const paras = () => $$(".wv-sbody > .wp");
  const inkOf = (words: string) =>
    $$("[data-c]").find((e) => e.textContent === words)?.dataset["a"];
  const asha = inkOf("shall");
  const bina = inkOf("due monthly");
  expect(asha).not.toBe(bina);
  // everyone: each paragraph's bar in the ink of its first change
  expect(paras().map((e) => e.dataset["ch"])).toEqual([asha, bina, asha]);
  await choose(only(), "Bina Shah");
  // Asha's paragraph: no bar; Bina's: hers; the shared one: hers
  expect(paras().map((e) => e.dataset["barOff"] !== undefined)).toEqual([true, false, false]);
  expect(
    paras()
      .map((e) => e.dataset["ch"])
      .slice(1),
  ).toEqual([bina, bina]);
  // Asha's comment covers " in advance": no tint; Bina's keeps hers
  const tint = (words: string) => $$("[data-cm]").find((e) => e.textContent === words);
  expect(tint(" in advance")?.dataset["cmOff"]).toBe("");
  expect(tint(" to the landlord")?.dataset["cmOff"]).toBeUndefined();
  // Asha's deleted " may" is gone from Changes under the filter, and found in Original, which the filter leaves whole
  const find = async (words: string) => {
    await press($("[data-testid=wv-find]"));
    const field = $("[data-testid=wv-find-field]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, words);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const said = $("[data-testid=wv-find-count]")?.textContent ?? null;
    await press($("[aria-label='Close Find']"));
    return said;
  };
  expect(await find("may")).toBe("Not found");
  await press($("[data-testid=wv-view-original]"));
  expect(await find("may")).toBe("1 of 1");
  // everyone again: every bar back in its first change's ink, every tint back
  await press($("[data-testid=wv-view-changes]"));
  await choose(only(), "");
  expect(paras().map((e) => e.dataset["ch"])).toEqual([asha, bina, asha]);
  expect($$("[data-bar-off], [data-cm-off], [data-off]")).toEqual([]);
});

/** A review path that records what each write names. */
function recording() {
  const sent: {
    accept: number[][];
    reject: number[][];
    all: number;
    whole: { ids: number[]; only: string | null }[];
  } = { accept: [], reject: [], all: 0, whole: [] };
  const review: NonNullable<WordViewProps["review"]> = {
    ...REVIEW,
    accept: (shown) => (sent.accept.push(shown.flatMap((x) => x.ids)), Promise.resolve("done")),
    reject: (shown) => (sent.reject.push(shown.flatMap((x) => x.ids)), Promise.resolve("done")),
    acceptAll: (shown, only) => (
      sent.all++,
      sent.whole.push({ ids: shown.flatMap((x) => x.ids), only }),
      Promise.resolve("done")
    ),
  };
  return { sent, review };
}

test("Accept all is off while a change of its set is not shown here: the host would refuse a set the page did not show", async () => {
  const { sent, review } = recording();
  // a body change on screen; one in a header the page doesn't draw, one in a comment's words
  await show(await unshown(), { review });
  expect($("[data-testid=wv-accept-all]")?.textContent).toBe("Accept all");
  expect(($("[data-testid=wv-accept-all]") as HTMLButtonElement).disabled).toBe(true);
  await press($("[data-testid=wv-accept-all]"));
  expect(sent.all).toBe(0);
  // the change on screen is decided as shown
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([[1]]);
  // what is left is counted and named, never "No changes left"
  expect(said()).toBe("Accepted. No changes left here · Changes not shown here: 2");
});

test("a change the host groups with one the page doesn't draw is sent as shown, its own id alone, for the host to refuse", async () => {
  const { sent, review } = recording();
  await show(await unshown(), { review, revisions: [[1, 2], [3]] });
  await press($("[data-testid=wv-accept]"));
  // the host lists 1 and 2 as one change: shown in part, it is refused there (word.not_as_shown)
  expect(sent.accept).toEqual([[1]]);
});

test("filtered, Accept all sends every change of the person's the page shows, with whose they are", async () => {
  const { sent, review } = recording();
  await show(await twoHands(), { review });
  await choose(only(), "Bina Shah");
  expect($("[data-testid=wv-accept-all]")?.textContent).toBe("Accept all 2 from Bina Shah");
  await press($("[data-testid=wv-accept-all]"));
  expect(sent.whole).toEqual([{ ids: [3, 5], only: "Bina Shah" }]);
});

test("with every change in parts the page doesn't draw, the bar still stands and names them", async () => {
  const comments = `<w:comment w:id="5" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"><w:p><w:ins w:id="3" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z">${r("final ")}</w:ins>${r("wording.")}</w:p></w:comment>`;
  const bytes = await docx({
    body: p(
      `<w:commentRangeStart w:id="5"/>${r("Plain words.")}<w:commentRangeEnd w:id="5"/><w:r><w:commentReference w:id="5"/></w:r>`,
    ),
    comments,
  });
  await show(bytes);
  expect(said()).toContain("Changes not shown here: 1");
  expect($("[data-testid=wv-unshown]")?.textContent).toBe("Changes not shown here: 1");
  expect($("[data-testid=wv-accept-all]")?.hasAttribute("disabled")).toBe(true);
});

test("a press for the first change starts from the changes on screen, and the change in hand stays one of them across a reload", async () => {
  await show(await unshown(), { openAt: { change: "first" } });
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["for signature "]);
  await show(await unshown(), { version: "2", openAt: { change: "first" } });
  expect(said()).toBe("Change 1 of 1 · Changes not shown here: 2");
  expect($$(".wv-ring").map((e) => e.textContent)).toEqual(["for signature "]);
});

test("filtered, the others' deleted table row and the paragraph they deleted whole are gone from Changes, as in Final", async () => {
  await show(await everyChange());
  const row = () => $$("tr.r-row-del")[0];
  const whole = () =>
    $$(".wp[data-gone~='final']").find((e) => e.textContent?.includes("deleted whole"));
  expect(row()?.dataset["off"]).toBeUndefined();
  await choose(only(), "Ben Okafor");
  expect(row()?.dataset["off"]).toBe("");
  expect(whole()?.dataset["goneOff"]).toBe("");
  // list numbers are never marked as someone's change
  expect($$(".wn[data-off]")).toEqual([]);
});

const type = async (el: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

test("words typed while a reply is on its way stay in the field once the reply is written", async () => {
  let written: (o: "done") => void = () => {};
  const comments = {
    reply: () => new Promise<"done">((res) => (written = res)),
    resolve: noop,
    reopen: noop,
    busy: false,
    held: false,
  };
  await show(await twoHands(), { comments });
  const field = () => $$("[data-testid=wv-reply-field]")[0] as HTMLInputElement;
  await type(field(), "Agreed, subject to the date.");
  await press($$("[data-testid=wv-reply-send]")[0] ?? null);
  // the lawyer goes on typing the next reply before the first is written
  await type(field(), "And the deposit too.");
  await act(async () => written("done"));
  expect(field().value).toBe("And the deposit too.");
});

test("Escape keeps an open card whose reply field holds words, wherever in the card the focus is", async () => {
  const comments = { reply: noop, resolve: noop, reopen: noop, busy: false, held: false };
  // in the pane a thread's controls show only while its card is open
  await show(await twoHands(), { comments, expanded: false });
  await press($$("[data-cm]").find((e) => e.textContent === " to the landlord") ?? null);
  const field = $("[data-testid=wv-reply-field]") as HTMLInputElement;
  await type(field, "Draft reply");
  // the focus on the card's other control, its Reply button
  const other = $("[data-testid=wv-reply-send]")!;
  other.focus();
  await act(async () =>
    other.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(($("[data-testid=wv-reply-field]") as HTMLInputElement | null)?.value).toBe("Draft reply");
  // the focus out of the card, on the bar's Next (where Tab from the field goes in WebKit): the card stays too
  const next = $("[data-testid=wv-next]")!;
  next.focus();
  await act(async () =>
    next.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(($("[data-testid=wv-reply-field]") as HTMLInputElement | null)?.value).toBe("Draft reply");
});

test("typing in Find lays out neither the lane nor the marks again, and reads the page's words once", async () => {
  await show(await twoHands());
  const lane = $("[data-testid=wv-lane]")!;
  let placed = 0;
  const rect = lane.getBoundingClientRect.bind(lane);
  lane.getBoundingClientRect = () => {
    placed++;
    return rect();
  };
  const walk = document.createTreeWalker.bind(document);
  let walks = 0;
  document.createTreeWalker = ((...a: Parameters<typeof walk>) => {
    walks++;
    return walk(...a);
  }) as typeof document.createTreeWalker;
  try {
    await press($("[data-testid=wv-find]"));
    const field = $("[data-testid=wv-find-field]") as HTMLInputElement;
    for (const words of ["d", "du", "due", "due m"]) await type(field, words);
    expect($("[data-testid=wv-find-count]")?.textContent).toBe("1 of 1");
    // the page's words indexed once, for the first search; the lane never placed again
    expect(walks).toBe(1);
    expect(placed).toBe(0);
  } finally {
    document.createTreeWalker = walk;
  }
});

test("a link's label is all of its words as shown, however formatting cuts them into runs: the address, never a fragment", async () => {
  const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const bytes = await docx({
    body: p(
      r("See ") +
        `<w:hyperlink r:id="rIdL">${r("main", "<w:b/>")}${r(".sci.gov")}${r(".in", "<w:i/>")}</w:hyperlink>` +
        r(" for the order."),
    ),
    rels: `<Relationship Id="rIdL" Type="${T}/hyperlink" Target="https://main.sci.gov.in/" TargetMode="External"/>`,
  });
  const opened: [string, string | undefined][] = [];
  await show(bytes, { onOpenLink: (url, label) => void opened.push([url, label]) });
  // (a press on a link while words are selected is a selection, not a press: none is left from a test before)
  document.getSelection()?.removeAllRanges();
  const middle = $$(".wl").find((e) => e.textContent === ".sci.gov");
  await press(middle ?? null);
  expect(opened).toEqual([["https://main.sci.gov.in/", "main.sci.gov.in"]]);
});

test("a link's label is never cut, however long: the place a long label names at its end reaches the check", async () => {
  const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const words = `${"The judgment of the court, read in full at ".repeat(6)}main.sci.gov.in`;
  const bytes = await docx({
    body: p(`<w:hyperlink r:id="rIdL">${r(words)}</w:hyperlink>`),
    rels: `<Relationship Id="rIdL" Type="${T}/hyperlink" Target="https://elsewhere.example/" TargetMode="External"/>`,
  });
  const opened: [string, string | undefined][] = [];
  await show(bytes, { onOpenLink: (url, label) => void opened.push([url, label]) });
  document.getSelection()?.removeAllRanges();
  await press($(".wl"));
  expect(words.length).toBeGreaterThan(200);
  expect(opened).toEqual([["https://elsewhere.example/", words]]);
});

test("while a newer file is on its way no reply field takes words, and nothing is sent: Enter included", async () => {
  const sent: string[] = [];
  const comments = {
    reply: (id: string, text: string, _shown: unknown, drawn: string) =>
      void sent.push(`${id}:${text}:${drawn}`),
    resolve: noop,
    reopen: noop,
    busy: false,
    held: false,
  };
  const bytes = await twoHands();
  await show(bytes, { comments });
  // a newer version is known and its file not drawn yet: its load never ends
  await act(async () =>
    root!.render(
      <WordView {...BASE} version="2" comments={comments} load={() => new Promise(() => {})} />,
    ),
  );
  const field = $$("[data-testid=wv-reply-field]")[0] as HTMLInputElement;
  await type(field, "Agreed.");
  await act(async () =>
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(sent).toEqual([]);
  // the card may be another thread's once the page is whole: its field takes nothing until then
  expect(field.disabled).toBe(true);
  expect(field.value).toBe("");
});

test("a change whose paragraph a comment covers whole is in reach: a press opens the comment, a second press takes the change", async () => {
  const at = (id: number) => `w:id="${id}" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"`;
  const bytes = await docx({
    body:
      p(r("First ") + ins(1, "Asha Rao", r("added"))) +
      `<w:p><w:pPr><w:jc w:val="center"/><w:pPrChange ${at(2)}><w:pPr/></w:pPrChange></w:pPr><w:commentRangeStart w:id="9"/>${r("A centred clause, commented whole.")}<w:commentRangeEnd w:id="9"/><w:r><w:commentReference w:id="9"/></w:r></w:p>`,
    comments: `<w:comment w:id="9" w:author="Bina Shah" w:date="2026-12-05T20:39:00Z" w:initials="B"><w:p>${r("Why centred?")}</w:p></w:comment>`,
  });
  await show(bytes, { expanded: false });
  expect(said()).toBe("Change 1 of 2");
  const words = () =>
    $$("[data-cm]").find((e) => e.textContent === "A centred clause, commented whole.") ?? null;
  // the first press: the comment, which is what the words show
  document.getSelection()?.removeAllRanges();
  await press(words());
  expect($("[data-testid=wv-comment][data-open]")?.textContent).toContain("Why centred?");
  expect(said()).toBe("Change 1 of 2");
  // the second: the paragraph's change
  await press(words());
  expect(said()).toBe("Change 2 of 2");
});

test("after a write of its own, a second press waits for the file that write left: never sent against the bytes before it", async () => {
  const { sent, review } = recording();
  const bytes = await twoHands();
  await show(bytes, { review });
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([[1]]);
  // the write is done; the file it left has not come in: the next press sends nothing
  await press($("[data-testid=wv-reject]"));
  await press($("[data-testid=wv-accept-all]"));
  expect(sent).toEqual({ accept: [[1]], reject: [], all: 0, whole: [] });
  // the file the write left, drawn: the next press goes out, on it
  const seen: string[] = [];
  const counting: NonNullable<WordViewProps["review"]> = {
    ...review,
    reject: (shown, drawn) => (
      seen.push(`${shown.flatMap((x) => x.ids).join(",")} on ${drawn}`),
      Promise.resolve("done")
    ),
  };
  await show(bytes, { review: counting, version: "2" });
  await moved();
  await press($("[data-testid=wv-reject]"));
  expect(seen).toEqual(["1 on 2"]);
});

test("the tab's word that its write is not drawn yet holds every press, a new drawing or not, until it says it is", async () => {
  const { sent, review } = recording();
  const bytes = await twoHands();
  await show(bytes, { review, redrawing: true });
  await press($("[data-testid=wv-accept]"));
  await show(bytes, { review, redrawing: true, version: "2" });
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([]);
  await show(bytes, { review, redrawing: false, version: "2" });
  await moved();
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([[1]]);
});

test("a comment write done holds the next until its file is drawn, as a decision does", async () => {
  const written: string[] = [];
  const comments = {
    reply: (id: string, text: string) => (
      written.push(`reply ${id} ${text}`),
      Promise.resolve("done" as const)
    ),
    resolve: (id: string) => (written.push(`resolve ${id}`), Promise.resolve("done" as const)),
    reopen: noop,
    busy: false,
    held: false,
  };
  const bytes = await twoHands();
  await show(bytes, { comments });
  await press($$("[data-testid=wv-resolve]")[0] ?? null);
  await press($$("[data-testid=wv-resolve]")[1] ?? null);
  expect(written).toEqual(["resolve 20"]);
  await show(bytes, { comments, version: "2" });
  await press($$("[data-testid=wv-resolve]")[1] ?? null);
  expect(written).toEqual(["resolve 20", "resolve 21"]);
});

test("one change left is said as one", async () => {
  const { review } = recording();
  // two of Asha's changes: one accepted leaves one
  const two = await docx({
    body:
      p(r("A ") + ins(1, "Asha Rao", r("first"))) + p(r("B ") + ins(2, "Asha Rao", r("second"))),
  });
  await show(two, { review });
  await press($("[data-testid=wv-accept]"));
  expect(said()).toBe("Accepted. 1 change left");
});

test("with every change in a part the page doesn't draw, the bar says there are none here, never Change 1 of 0", async () => {
  const { review } = recording();
  const comments = `<w:comment w:id="5" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"><w:p><w:ins w:id="3" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z">${r("final ")}</w:ins>${r("wording.")}</w:p></w:comment>`;
  const hidden = await docx({
    body: p(
      `<w:commentRangeStart w:id="5"/>${r("Plain words.")}<w:commentRangeEnd w:id="5"/><w:r><w:commentReference w:id="5"/></w:r>`,
    ),
    comments,
  });
  await show(hidden, { review });
  expect(said()).toBe("No changes here · Changes not shown here: 1");
  expect($("[data-testid=wv-accept-all]")?.textContent).toBe("Accept all");
});

test("every button the view draws names its tab index, so Tab goes the same way in WebKit as in Chromium: the reply field, the card's buttons, then out", async () => {
  const comments = { reply: noop, resolve: noop, reopen: noop, busy: false, held: false };
  await show(await twoHands(), { comments });
  const field = $$("[data-testid=wv-reply-field]")[0] as HTMLInputElement;
  await type(field, "Draft");
  // (a key kept in its place with nothing to do is out of reach, tab index -1)
  const buttons = $$("button:not([data-away])");
  expect(buttons.length).toBeGreaterThan(10);
  expect(
    buttons.filter((b) => b.getAttribute("tabindex") !== "0").map((b) => b.outerHTML.slice(0, 80)),
  ).toEqual([]);
  // the card's own button comes right after its field in the order Tab takes
  const order = $$("input, button").filter(
    (e) => e.getAttribute("tabindex") === "0" || e.tagName === "INPUT",
  );
  const at = order.indexOf(field);
  expect(order[at + 1]?.dataset["testid"]).toBe("wv-reply-send");
});

/** A double click as the browser sends it: a click, then a click whose detail is 2. */
const doubleClick = async (el: Element | null) => {
  if (el === null) throw new Error("nothing to press");
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
  });
};

test("a double click on Accept or Reject is one decision, in the bar and on the change's card", async () => {
  const { sent, review } = recording();
  // the host says each write is drawn at once, so only the double click itself can hold the second press back
  await show(await twoHands(), { review, redrawing: false });
  await doubleClick($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([[1]]);
  await doubleClick($("[data-testid=wv-reject]"));
  expect(sent.reject).toHaveLength(1);
  const card = $("[data-testid=wv-change-card]");
  const cardAccept = [...(card?.querySelectorAll("button") ?? [])].find(
    (b) => b.textContent === "Accept",
  );
  await doubleClick(cardAccept ?? null);
  expect(sent.accept).toHaveLength(2);
  // two single clicks are two decisions
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toHaveLength(3);
});

test("the bar's keys keep their places: Undo's place is held when there is none, and keys with nothing to do stay, unseen", async () => {
  await show(await twoHands());
  const keys = () =>
    [...$("[data-testid=wv-review] .wv-review-keys")!.children].map((b) => b.textContent);
  const before = keys();
  expect(before).toEqual(["Undo", "‹", "›", "Reject", "Accept"]);
  // no Undo yet: its place is kept, unseen and out of reach
  const undo = $(".wv-review-keys > button:first-child")!;
  expect(undo.hasAttribute("data-away")).toBe(true);
  expect(undo.getAttribute("tabindex")).toBe("-1");
  // with a decision to take back, the same five in the same order
  await show(await twoHands(), { review: { ...REVIEW, decided: "accept" } });
  expect(keys()).toEqual(before);
  expect($(".wv-review-keys > button:first-child")?.hasAttribute("data-away")).toBe(false);
});
