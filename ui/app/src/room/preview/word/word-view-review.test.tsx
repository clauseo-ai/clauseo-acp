// @vitest-environment happy-dom
// The Word preview at its interface, the review under a filter and after a write: what the bar says when the person
// filtered to has no change left, the change in hand always one the filter shows, the sentence each outcome of a
// comment write is given, a file with no tracked changes, and where focus goes on Expand and back.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { twoHands } from "@clauseo/components/docx/samples-third.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { p, r } from "@clauseo/components/docx/samples.ts";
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
  expect(await sentence()).toBe(
    "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
  );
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
  await show(await twoHands(), { review: { ...REVIEW, accept: () => Promise.resolve("changed") } });
  await press($("[data-testid=wv-accept]"));
  expect(said()).toBe(
    "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
  );
  expect($("[data-testid=wv-refused-way]")).toBeNull();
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
