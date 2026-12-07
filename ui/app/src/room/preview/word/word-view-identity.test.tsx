// @vitest-environment happy-dom
// The Word preview at its interface, identity from the file: the change in hand found again after a reload only where
// exactly one change is it, never the first of several alike; two header parts that use the same w:id are two
// changes; and a block kept across a reload only where everything it carries from the file is the same.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { base, ins, p, r } from "@clauseo/components/docx/samples.ts";
import { docx, NAMESPACES } from "@clauseo/components/docx/samples-build.ts";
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
const sent: { accept: number[][]; resolve: string[] } = { accept: [], resolve: [] };
const REVIEW: NonNullable<WordViewProps["review"]> = {
  accept: (shown) => (sent.accept.push(shown.flatMap((x) => x.ids)), Promise.resolve("done")),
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
beforeEach(() => {
  sent.accept = [];
  sent.resolve = [];
});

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
  for (let i = 0; i < 6; i++) await act(async () => new Promise((res) => setTimeout(res, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((res) => setTimeout(res, 20)));
}
const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);
const ringed = () => [...host!.querySelectorAll<HTMLElement>(".wv-ring")];
const said = () => $("[data-testid=wv-review-said]")?.textContent ?? null;
const press = async (el: Element | null) => {
  if (el === null) throw new Error("nothing to press");
  await act(async () => (el as HTMLElement).click());
};
const key = async (k: string) => {
  await act(async () =>
    $("[data-testid=word-view]")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: k, bubbles: true }),
    ),
  );
};

/** Two clauses, each with the same insertion by the same person at the same time, under the ids given. */
const twins = (a: number, b: number, words = "30 days") =>
  docx({
    body:
      p(r("Notice: ") + ins(a, "Asha Rao", r(words)) + r(" before the term ends.")) +
      p(r("Payment: ") + ins(b, "Asha Rao", r(words)) + r(" after the invoice.")),
  });

test("the second of two changes alike, in hand, is found again while it keeps its id, and is no one's once the ids are renumbered", async () => {
  await show(await twins(1, 2));
  await press($("[data-testid=wv-next]"));
  expect(said()).toBe("Change 2 of 2");
  const second = ringed()[0]!.closest(".wp")!.textContent;
  // a reload with the ids as they were: the same clause stays in hand
  await show(await twins(1, 2), { version: "2" });
  expect(said()).toBe("Change 2 of 2");
  expect(ringed()[0]?.closest(".wp")?.textContent).toBe(second);
  // the ids renumbered: two changes are alike, neither is known to be it, so none is in hand and A sends nothing
  await show(await twins(11, 12), { version: "3" });
  expect(ringed()).toEqual([]);
  expect(said()).toBe("This file changed, so no change is in hand.");
  await key("a");
  expect(sent.accept).toEqual([]);
});

test("a reload that renumbers the changes puts none in hand: never one found by likeness", async () => {
  const head = "x".repeat(210);
  const pair = (a: number, b: number) =>
    docx({
      body:
        p(r("One ") + ins(a, "Asha Rao", r(`${head} first`))) +
        p(r("Two ") + ins(b, "Asha Rao", r(`${head} second`))),
    });
  await show(await pair(1, 2));
  await press($("[data-testid=wv-next]"));
  await show(await pair(21, 22), { version: "2" });
  expect(said()).toBe("This file changed, so no change is in hand.");
  expect(ringed()).toEqual([]);
});

test("two header parts that use the same w:id hold two changes; the drawn one is sent as shown, its id alone", async () => {
  const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const later = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NAMESPACES}>${p(r("Later pages ") + ins(2, "Asha Rao", r("Alpha")))}</w:hdr>`;
  const bytes = await docx({
    ...base(""),
    body:
      p(r("Body ") + ins(1, "Asha Rao", r("clause"))) +
      `<w:sectPr><w:headerReference w:type="first" r:id="rIdH"/><w:headerReference w:type="default" r:id="rIdH2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/><w:titlePg/></w:sectPr>`,
    header: p(r("First page ") + ins(2, "Asha Rao", r("Beta"))),
    rels: `<Relationship Id="rIdH" Type="${T}/header" Target="header1.xml"/><Relationship Id="rIdH2" Type="${T}/header" Target="header2.xml"/>`,
    extra: [{ name: "word/header2.xml", data: later }],
  });
  await show(bytes);
  // Alpha, in the later pages' header, is its own change and not drawn: counted, never one step with Beta
  expect(said()).toBe("Change 1 of 2 · Changes not shown here: 1");
  await press($("[data-testid=wv-next]"));
  expect(ringed().map((e) => e.textContent)).toEqual(["Beta"]);
  // the page sends what it shows: Beta, id 2; the host refuses an id two changes share (word.change_id_shared, its
  // test in crates/host/tests/host/revisions_all.rs), so Alpha is never decided with it
  await press($("[data-testid=wv-accept]"));
  expect(sent.accept).toEqual([[2]]);
});

test("comments whose ids swap, in the same order and words, are anchored by their new ids after a reload: Resolve beside a clause names that clause's thread", async () => {
  const covered = (id: string, words: string) =>
    `<w:commentRangeStart w:id="${id}"/>${r(words)}<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
  const note = (id: string, words: string) =>
    `<w:comment w:id="${id}" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z" w:initials="A"><w:p>${r(words)}</w:p></w:comment>`;
  /** Clause A's comment first in the comments part, then clause B's, under the ids given. */
  const file = (a: string, b: string) =>
    docx({
      body: p(covered(a, "Clause A.")) + p(covered(b, "Clause B.")),
      comments: note(a, "On A.") + note(b, "On B."),
    });
  const resolved: string[] = [];
  const comments = {
    reply: noop,
    resolve: (id: string) => void resolved.push(id),
    reopen: noop,
    busy: false,
    held: false,
  };
  await show(await file("1", "2"), { comments });
  const a = () => host!.querySelector<HTMLElement>(".wv-sbody > .wp:nth-child(1) [data-cm]");
  expect(a()?.dataset["cm"]).toBe("1");
  // the same clauses and words, the ids swapped: clause A's comment is now id 2
  await show(await file("2", "1"), { comments, version: "2" });
  expect(a()?.dataset["cm"]).toBe("2");
  // its thread's card, opened from clause A, resolves id 2
  await press(a());
  const card = [...host!.querySelectorAll<HTMLElement>("[data-testid=wv-comment]")].find((c) =>
    c.textContent?.includes("On A."),
  );
  await press(card?.querySelector("[data-testid=wv-resolve]") ?? null);
  expect(resolved).toEqual(["2"]);
});

test("a block kept across a reload names its move by the move as it is now: the other side's w:id changing redraws it", async () => {
  const at = `w:author="Asha" w:date="2026-12-05T20:39:00Z"`;
  // the move's two sides, its destination's w:id lower than its source's: the move is named by its source
  const move = (from: number) =>
    docx({
      body:
        p(
          r("Old: ") +
            `<w:moveFromRangeStart w:id="20" w:name="move1" ${at}/><w:moveFrom w:id="${from}" ${at}>${r("Thirty days.")}</w:moveFrom><w:moveFromRangeEnd w:id="20"/>`,
        ) +
        p(
          r("New: ") +
            `<w:moveToRangeStart w:id="21" w:name="move1" ${at}/><w:moveTo w:id="3" ${at}>${r("Thirty days.")}</w:moveTo><w:moveToRangeEnd w:id="21"/>`,
        ),
    });
  const named = () =>
    new Set(
      [...host!.querySelectorAll<HTMLElement>("[data-c]:not(.wn)")].map((e) => e.dataset["c"]),
    );
  await show(await move(5));
  expect(named().size).toBe(1);
  // Word numbers the source again; the destination's paragraph is the same in every word and w:id
  await show(await move(7), { version: "2" });
  // every piece of the move names the move the file now holds: one change, one step; renumbered, it is not in hand
  // until taken, and then both sides are ringed
  expect(named().size).toBe(1);
  expect(said()).toBe("This file changed, so no change is in hand.");
  await press($("[data-c]:not(.wn)"));
  expect(said()).toBe("Change 1 of 1");
  expect(ringed().map((e) => e.textContent)).toEqual(["Thirty days.", "Thirty days."]);
});
