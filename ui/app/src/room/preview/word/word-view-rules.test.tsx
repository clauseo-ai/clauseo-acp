// @vitest-environment happy-dom
// The two rules of deciding from the view, each tried from every way a press reaches a write: the bar's Accept and
// Reject, the change card's, a narrow pane's flag card, the A and R keys, and Accept all.
// Rule 1: a control sends a change only if the lawyer can see all of it now: every id it sends is a change whose own
// words are drawn and seen under the filter, by the filtered person only, and the host's group adds none beside them.
// Rule 2: nothing is in hand, and nothing can be decided, across a change of document: from the moment a newer
// version is known until its page is whole; after it, only an exact match is put back in hand, a press aimed before
// the reload is held, and a reply being typed stays with its thread, known by the thread's own content.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { del, ins, p, r } from "@clauseo/components/docx/samples.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { elsewhere, nested, twoHands } from "@clauseo/components/docx/samples-third.ts";
import { CALM_MS } from "./use-calm.ts";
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
  vi.restoreAllMocks();
});

const noop = () => {};
/** Every write, and the outcome the tab gives it: "cancelled" leaves the view free to send again, so each way is
 * tried on every step, not only on the first. */
function recording(outcome: WordOutcome = "cancelled") {
  const sent: { ids: number[][]; drawn: string[] } = { ids: [], drawn: [] };
  const write = (shown: readonly { ids: number[] }[], drawn: string) => {
    sent.ids.push(shown.flatMap((x) => x.ids));
    sent.drawn.push(drawn);
    return Promise.resolve(outcome);
  };
  const review: NonNullable<WordViewProps["review"]> = {
    accept: write,
    reject: write,
    acceptAll: () => Promise.resolve("done"),
    undo: noop,
    decided: null,
    busy: false,
    held: false,
  };
  return { sent, review };
}
const BASE: Omit<WordViewProps, "load"> = {
  name: "Lease.docx",
  version: "1",
  expanded: true,
  onExpand: noop,
  onCollapse: noop,
  onOpenInWord: noop,
  onAsk: noop,
};

async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((res) => setTimeout(res, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((res) => setTimeout(res, 20)));
}
async function show(
  load: Uint8Array | (() => Promise<ArrayBuffer>),
  more: Partial<WordViewProps> = {},
  wait = true,
) {
  if (root === null) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  }
  const loader =
    typeof load === "function" ? load : () => Promise.resolve(load.slice().buffer as ArrayBuffer);
  await act(async () => root!.render(<WordView {...BASE} load={loader} {...more} />));
  if (wait) await settle();
}

const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...host!.querySelectorAll<HTMLElement>(sel)];
const said = () => $("[data-testid=wv-review-said]")?.textContent ?? null;
const ringed = () => $$(".wv-ring").map((e) => e.textContent);
/** A press where there is something to press: a control that is not there sends nothing. */
const press = async (el: Element | null, detail = 1) => {
  if (el === null) return;
  await act(async () => {
    if ((el as HTMLButtonElement).disabled) return;
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
  });
};
const key = async (k: string) => {
  await act(async () =>
    $(".wv")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })),
  );
};
const moved = async () => {
  await act(async () => {
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 1, clientY: 1 }));
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 40, clientY: 40 }));
  });
};
const choose = async (person: string) => {
  const el = $("[data-testid=wv-only]") as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, person);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
};
const card = (label: "Accept" | "Reject") =>
  $$("[data-testid=wv-change-card] button").find((b) => b.textContent === label) ?? null;

/** Every way a press reaches a decision. */
const WAYS: readonly { name: string; go: () => Promise<void> }[] = [
  { name: "the bar's Accept", go: () => press($("[data-testid=wv-accept]")) },
  { name: "the bar's Reject", go: () => press($("[data-testid=wv-reject]")) },
  { name: "the card's Accept", go: () => press(card("Accept")) },
  { name: "the card's Reject", go: () => press(card("Reject")) },
  { name: "the A key", go: () => key("a") },
  { name: "the R key", go: () => key("r") },
  { name: "Accept all", go: () => press($("[data-testid=wv-accept-all]")) },
];
/** Each way pressed on every step, the steps walked with the arrow keys: every id any of them sent. */
async function everyWay(steps: number) {
  for (const way of WAYS) {
    for (let k = 0; k < steps; k++) {
      await way.go();
      await key("ArrowDown");
    }
    for (let k = 0; k < steps; k++) await key("ArrowUp");
  }
}
const ids = (sent: { ids: number[][] }) => new Set(sent.ids.flat());

// ---------- rule 1: what is sent is what is seen ----------

test("rule 1: filtered to Asha, her insertion whose words Ben's deletion hides is no step, and no way sends it", async () => {
  const { sent, review } = recording();
  await show(await nested(), { review });
  await choose("Asha Rao");
  // the words of her first insertion are all inside Ben's deletion, which the filter hides: not a step, counted
  expect(said()).toMatch(/^Change 1 of \d · Changes not shown here: \d$/);
  await everyWay(4);
  expect(ids(sent).has(1)).toBe(false);
  // not empty: her move went out, from every way
  expect(sent.ids.filter((x) => x.includes(3)).length).toBeGreaterThanOrEqual(WAYS.length - 1);
});

test("rule 1: a change joining two people's revisions (a paragraph deleted whole) is a step only where both pass the filter", async () => {
  const mark = `<w:pPr><w:rPr><w:del w:id="2" w:author="Ben Cole" w:date="2026-12-05T20:39:00Z"/></w:rPr></w:pPr>`;
  const bytes = await docx({
    body:
      p(r("Keep this.")) +
      `<w:p>${mark}${del(1, "Asha Rao", "A whole paragraph taken out.")}</w:p>` +
      p(r("Next ") + ins(3, "Asha Rao", r("words"))),
  });
  const { sent, review } = recording();
  await show(bytes, { review });
  // everyone's: one change, both its ids, one press
  await press($("[data-testid=wv-accept]"));
  expect(sent.ids).toEqual([[1, 2]]);
  // Asha's: her insertion only; the paragraph is Ben's too, never sent from here
  sent.ids = [];
  await choose("Asha Rao");
  expect(said()).toBe("Change 1 of 1");
  await everyWay(1);
  expect([...ids(sent)]).toEqual([3]);
  // Ben's: the paragraph is Asha's too, and he has no other: nothing to decide here
  sent.ids = [];
  await choose("Ben Cole");
  await everyWay(1);
  expect(sent.ids).toEqual([]);
});

test("rule 1: what the host decides as one is one step, every piece of it ringed; a group reaching an id the step doesn't hold is never sent", async () => {
  const { sent, review } = recording();
  await show(await twoHands(), { review, revisions: [[1, 2], [3], [4], [5]] });
  // "shall" in, "may" out: one press decides both, so both are ringed and the count is of steps
  expect(said()).toBe("Change 1 of 4");
  expect(ringed()).toEqual(["shall", " may"]);
  await everyWay(1);
  expect(sent.ids.every((x) => x.length !== 1 || x[0] !== 1)).toBe(true);
  expect(sent.ids.filter((x) => x.join() === "1,2").length).toBe(6);
  // the host groups 4 with an id the page holds no change for: the page sends 4 as shown, never 77, and the host
  // refuses a change shown in part (word.not_as_shown)
  sent.ids = [];
  await show(await twoHands(), { review, revisions: [[1, 2], [3], [4, 77], [5]] });
  await everyWay(4);
  expect(ids(sent).has(77)).toBe(false);
});

test("rule 1, in a narrow pane: the flag's card sends what the bar would, and never an id the page does not show", async () => {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 480,
  });
  try {
    const { sent, review } = recording();
    // the host groups Bina's insertion (3) with an id the page holds no change for
    const revisions = [[1, 2], [3, 77], [4], [5]];
    await show(await twoHands(), { review, expanded: false, revisions });
    const flag = () =>
      $$("[data-testid=wv-flag]").find((f) => f.dataset["anchor"]?.startsWith("c")) ?? null;
    // the first step: its flag's card decides both its changes
    await press(flag());
    expect($("[data-testid=wv-change-card]")).not.toBeNull();
    await press(card("Accept"));
    expect(sent.ids).toEqual([[1, 2]]);
    // the next, grouped by the host with 77: sent as the page shows it, 3 alone
    await key("ArrowDown");
    await press(flag());
    expect($("[data-testid=wv-change-card]")).not.toBeNull();
    await press(card("Accept"));
    expect(sent.ids[1]).toEqual([3]);
    expect(sent.ids.flat()).not.toContain(77);
  } finally {
    if (width !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", width);
  }
});

test("rule 1: the bar never says no changes are left while the file holds one, by anyone, drawn or not", async () => {
  const { review } = recording("done");
  await show(await elsewhere(), { review });
  await choose("Asha Rao");
  expect(said()).toBe("Change 1 of 1 · Changes not shown here: 1");
  await press($("[data-testid=wv-accept]"));
  expect(said()).toBe("Accepted. No changes left from Asha Rao · Changes not shown here: 1");
  // the file back without hers: Ben's, in a header the page doesn't draw, is still counted
  await show(await elsewhere(false), { review, version: "2" });
  expect(said()).not.toMatch(/^(Accepted\. )?No changes left( ·|$)/);
  expect(said()).toContain("Changes not shown here: 1");
  // everyone's: never "No changes left" either
  root?.unmount();
  root = null;
  await show(await elsewhere(), { review });
  await press($("[data-testid=wv-accept]"));
  expect(said()).toBe("Accepted. No changes left here · Changes not shown here: 1");
});

test("review 8, blocker 6: filtered, with one of the person's own in a part the page doesn't draw, never 'No changes left from' them", async () => {
  const { review } = recording("done");
  await show(await elsewhere(true, "Asha Rao", true), { review });
  await choose("Asha Rao");
  await press($("[data-testid=wv-accept]"));
  expect(said()).toBe("Accepted. No changes left here from Asha Rao · Changes not shown here: 1");
  // and Accept all is off: the host would refuse a set the page did not show whole
  expect(($("[data-testid=wv-accept-all]") as HTMLButtonElement | null)?.disabled ?? true).toBe(
    true,
  );
});

// ---------- rule 2: nothing across a change of document ----------

test("rule 2: from the moment a newer version is known until its page is whole, nothing is in hand and no way sends", async () => {
  const { sent, review } = recording();
  const first = await twoHands();
  let release: (b: ArrayBuffer) => void = noop;
  let n = 0;
  const load = () => {
    n++;
    return n === 1
      ? Promise.resolve(first.slice().buffer as ArrayBuffer)
      : new Promise<ArrayBuffer>((res) => (release = res));
  };
  await show(load, { review });
  expect(said()).toBe("Change 1 of 5");
  await show(load, { review, version: "2" }, false);
  await settle();
  // no ring, no card, the keys off, the bar's words as they were (never "No changes here")
  expect(ringed()).toEqual([]);
  expect($("[data-testid=wv-change-card]")).toBeNull();
  expect(($("[data-testid=wv-accept]") as HTMLButtonElement).disabled).toBe(true);
  expect(said()).toBe("Change 1 of 5");
  await moved();
  await everyWay(5);
  expect(sent.ids).toEqual([]);
  // drawn: nothing pressed before goes out after; a new press does, naming the new version
  await act(async () => release(first.slice().buffer as ArrayBuffer));
  await settle();
  expect(sent.ids).toEqual([]);
  await moved();
  await press($("[data-testid=wv-accept]"));
  expect(sent.ids).toEqual([[1]]);
  expect(sent.drawn).toEqual(["2"]);
});

test("rule 2: a reload that changes the changes puts none in hand, never the one now at its old place", async () => {
  const { sent, review } = recording();
  const rest =
    p(r("The tenant ") + ins(1, "Asha", r("shall"))) +
    p(r("Rent ") + ins(2, "Asha", r("due monthly"))) +
    p(r("Notice ") + ins(3, "Asha", r("in writing")));
  // long enough that the page is filled in slices
  const filler = Array.from({ length: 120 }, (_, i) => p(r(`Clause ${i + 1}.`))).join("");
  await show(await docx({ body: rest + filler }), { review });
  await key("ArrowDown");
  expect(ringed()).toEqual(["due monthly"]);
  // Ben adds a change before it: its old place (the second) is now "shall"
  await show(
    await docx({ body: p(r("Preamble ") + ins(4, "Ben", r("new words"))) + rest + filler }),
    {
      review,
      version: "2",
    },
  );
  expect(ringed()).toEqual([]);
  expect(said()).toBe("This file changed, so no change is in hand.");
  // and it is gone: still nothing in hand, the bar says the file changed, no way sends
  await show(
    await docx({ body: p(r("Preamble ") + ins(4, "Ben", r("new words"))) + p(r("Rent")) + filler }),
    { review, version: "3" },
  );
  expect(ringed()).toEqual([]);
  expect(said()).toBe("This file changed, so no change is in hand.");
  await moved();
  for (const way of WAYS.slice(0, 6)) await way.go();
  expect(sent.ids).toEqual([]);
});

test("rule 2: after a reload puts a change in hand, a press aimed before it is held until the pointer moves or a moment passes", async () => {
  const { sent, review } = recording();
  const bytes = await twoHands();
  await show(bytes, { review });
  await show(bytes, { review, version: "2" });
  expect(ringed()).toEqual(["shall"]);
  for (const way of WAYS) await way.go();
  // the second click of a double click begun before the reload, too
  await press($("[data-testid=wv-accept]"), 2);
  expect(sent.ids).toEqual([]);
  // a moment later, unmoved: it goes
  const now = performance.now();
  vi.spyOn(performance, "now").mockReturnValue(now + CALM_MS + 1);
  await press($("[data-testid=wv-accept]"));
  expect(sent.ids).toEqual([[1]]);
  vi.restoreAllMocks();
  // another reload: held again; a move of the pointer lets the next press go
  await show(bytes, { review, version: "3" });
  await key("a");
  expect(sent.ids).toEqual([[1]]);
  await moved();
  await key("a");
  expect(sent.ids).toEqual([[1], [1]]);
});

test("rule 2: a decision on its way holds every other: a press repeated from the keyboard, the card's, Accept all", async () => {
  let finish: (o: WordOutcome) => void = noop;
  const calls: number[][] = [];
  const write = (shown: readonly { ids: number[] }[]) => {
    calls.push(shown.flatMap((x) => x.ids));
    return new Promise<WordOutcome>((res) => (finish = res));
  };
  const review = { ...recording().review, accept: write, reject: write };
  await show(await twoHands(), { review });
  // Enter held on a focused Accept: clicks with no count, one after another
  await press($("[data-testid=wv-accept]"), 0);
  await press($("[data-testid=wv-accept]"), 0);
  await press(card("Accept"), 0);
  await key("r");
  await press($("[data-testid=wv-accept-all]"));
  expect(calls).toEqual([[1]]);
  // refused: the next press goes
  await act(async () => finish("refused"));
  await press($("[data-testid=wv-accept]"), 0);
  expect(calls).toEqual([[1], [1]]);
});

// ---------- rule 2: a reply belongs to its thread ----------

const cm = (id: string, who: string, words: string) =>
  `<w:comment w:id="${id}" w:author="${who}" w:date="2026-12-05T20:39:00Z" w:initials="${who[0]}"><w:p>${r(words)}</w:p></w:comment>`;
const around = (id: string, runs: string) =>
  `<w:commentRangeStart w:id="${id}"/>${runs}<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
/** Asha's thread on the first clause and Bina's on the second, by the w:ids given. */
const threads = (asha: string, bina: string, words = "Check the date.") =>
  docx({
    body: p(around(asha, r("First clause."))) + p(around(bina, r("Second clause."))),
    comments: cm(asha, "Asha Rao", words) + cm(bina, "Bina Shah", "Agreed."),
  });
const field = (who: string) => $(`[aria-label="Reply to ${who}"]`) as HTMLInputElement | null;
const typeIn = async (el: HTMLInputElement | null, words: string) => {
  if (el === null) throw new Error("no field");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, words);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

test("rule 2: a reply being typed stays with its thread when a reload gives its w:id to another, and through its card going away", async () => {
  const replies: string[] = [];
  const comments = {
    reply: (id: string, text: string) => void replies.push(`${id}:${text}`),
    resolve: noop,
    reopen: noop,
    busy: false,
    held: false,
  };
  await show(await threads("20", "21"), { comments });
  await typeIn(field("Asha Rao"), "Done, see clause 4.");
  // the ids swap: Asha's thread is 21 now, Bina's 20
  await show(await threads("21", "20"), { comments, version: "2" });
  expect(field("Asha Rao")?.value).toBe("Done, see clause 4.");
  expect(field("Bina Shah")?.value).toBe("");
  // her card hidden by the filter and back: the words are still there
  await choose("Bina Shah");
  expect(field("Asha Rao")).toBeNull();
  await choose("");
  expect(field("Asha Rao")?.value).toBe("Done, see clause 4.");
  // sent, it names her thread's id as the file now has it
  await act(async () =>
    field("Asha Rao")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(replies).toEqual(["21:Done, see clause 4."]);
});

test("rule 2: a reply whose thread changed in the file is kept apart, unsent, its words to copy; nothing sends it", async () => {
  const replies: string[] = [];
  const comments = {
    reply: (id: string, text: string) => void replies.push(`${id}:${text}`),
    resolve: noop,
    reopen: noop,
    busy: false,
    held: false,
  };
  await show(await threads("20", "21"), { comments });
  await typeIn(field("Asha Rao"), "Done, see clause 4.");
  // Asha's comment says something else now: the reply was to the words before
  await show(await threads("20", "21", "Check the date and the rent."), { comments, version: "2" });
  expect(field("Asha Rao")?.value).toBe("");
  const loose = $$("[data-testid=wv-loose-draft]");
  expect(loose.map((d) => d.querySelector(".wv-loose-words")?.textContent)).toEqual([
    "Done, see clause 4.",
  ]);
  expect(loose[0]?.textContent).toContain(
    "Not sent. The comment this reply was for changed in the file.",
  );
  expect($("[data-testid=wv-loose-copy]")).not.toBeNull();
  // Enter anywhere sends nothing
  await act(async () =>
    field("Asha Rao")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await key("Enter");
  expect(replies).toEqual([]);
  // let go of: gone
  await press($("[data-testid=wv-loose-drop]"));
  expect($("[data-testid=wv-loose]")).toBeNull();
});

test("rule 2: a comment write on its way holds a second press, from its key or Enter, until it is done and its file is drawn", async () => {
  let finish: (o: WordOutcome) => void = noop;
  const calls: string[] = [];
  const write = (id: string) => {
    calls.push(id);
    return new Promise<WordOutcome>((res) => (finish = res));
  };
  const comments = { reply: write, resolve: write, reopen: write, busy: false, held: false };
  const bytes = await threads("20", "21");
  await show(bytes, { comments });
  const resolve = () => $$("[data-testid=wv-resolve]")[0] ?? null;
  await press(resolve());
  await press(resolve(), 0);
  await typeIn(field("Asha Rao"), "And this.");
  await act(async () =>
    field("Asha Rao")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(calls).toEqual(["20"]);
  // done: still held until the file it left is drawn
  await act(async () => finish("done"));
  await press($("[data-testid=wv-reply-send]"));
  expect(calls).toEqual(["20"]);
  await show(bytes, { comments, version: "2" });
  await press($("[data-testid=wv-reply-send]"));
  expect(calls).toEqual(["20", "20"]);
});
