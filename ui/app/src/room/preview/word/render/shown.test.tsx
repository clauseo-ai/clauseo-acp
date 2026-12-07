// @vitest-environment happy-dom
// What the page says it shows of a change (shown.ts), read from the page as drawn: a change's own words, as stetdoc's
// ledger lists them (not a change's inside it, a move's landing side only, none for formatting), and only the ids of
// marks drawn and seen: a move whose source is in a merged cell's hidden half names its landing alone, so the host
// refuses it (review 8, blocker 1), and a filter's hidden marks give no words.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { parseDocx } from "@clauseo/components/docx/docx.ts";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { p, r } from "@clauseo/components/docx/samples.ts";
import { docx } from "@clauseo/components/docx/samples-build.ts";
import { nested, twoHands } from "@clauseo/components/docx/samples-third.ts";
import { WordView } from "../word-view.tsx";
import { readFileSync } from "node:fs";
import { MAX_SHOWN, setBoxes, shownOf } from "./shown.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});
afterEach(async () => {
  setBoxes(() => ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 }));
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const noop = () => {};

async function draw(bytes: Uint8Array): Promise<Doc> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <WordView
        name="Lease.docx"
        version="1"
        expanded
        onExpand={noop}
        onCollapse={noop}
        onOpenInWord={noop}
        load={() => Promise.resolve(bytes.slice().buffer)}
      />,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => new Promise((res) => setTimeout(res, 20)));
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++)
    await act(async () => new Promise((res) => setTimeout(res, 20)));
  return parseDocx(bytes.slice());
}

/** Each change as the page shows it, by its ids. */
const shown = (doc: Doc) =>
  doc.changes.map((c) => {
    const s = shownOf(host!, c);
    return s === null ? null : [s.ids.join(","), s.kind, s.text];
  });

test("each change's own words, as the host's ledger lists them: nested, moved and formatting", async () => {
  const doc = await draw(await nested());
  expect(shown(doc)).toEqual([
    // an insertion whose words another deleted has none of its own; the deletion has them
    ["1", "insert", ""],
    ["2", "delete", "plus interest "],
    // a move: both sides' ids, its words where it lands, without the words a change inside it holds
    ["3,4", "move", "Notice period of days."],
    ["5", "insert", ""],
    ["6", "delete", "thirty "],
    ["7", "insert", ""],
    ["8", "delete", ""],
    ["9", "insert", "Bold insert."],
    ["10", "format", ""],
  ]);
});

test("a move whose source sits in a merged cell's hidden half names its landing alone", async () => {
  const at = `w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"`;
  const from = `<w:moveFromRangeStart w:id="20" w:name="move1" ${at}/><w:moveFrom w:id="3" ${at}>${r("Thirty days.")}</w:moveFrom><w:moveFromRangeEnd w:id="20"/>`;
  const tc = (body: string, pr = "") =>
    `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${pr}</w:tcPr>${body}</w:tc>`;
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="6000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
    `<w:tr>${tc(p(r("Term")), `<w:vMerge w:val="restart"/>`)}${tc(p(r("One")))}</w:tr>` +
    `<w:tr>${tc(`<w:p>${from}</w:p>`, "<w:vMerge/>")}${tc(p(r("Two")))}</w:tr></w:tbl>`;
  const to = `<w:moveToRangeStart w:id="21" w:name="move1" ${at}/><w:moveTo w:id="4" ${at}>${r("Thirty days.")}</w:moveTo><w:moveToRangeEnd w:id="21"/>`;
  const doc = await draw(await docx({ body: table + `<w:p>${to}</w:p>` }));
  const move = doc.changes.find((c) => c.kind === "move")!;
  // the reader joins both sides into one change; the page draws the landing only
  expect(move.ids).toEqual([3, 4]);
  expect(shownOf(host!, move)?.ids).toEqual([4]);
});

test("a person's insertion with another's deletion inside it, under the filter: the hidden words are no one's shown words", async () => {
  const doc = await draw(await twoHands());
  const all = shown(doc);
  expect(all).toContainEqual(["1", "insert", "shall"]);
  expect(all).toContainEqual(["2", "delete", " may"]);
});

test("words a box clips (an exact-height row, a hidden overflow) or with no size are not shown: the first review's blocker", async () => {
  const doc = await draw(await twoHands());
  const shall = doc.changes.find((c) => c.text === "shall")!;
  const mark = host!.querySelector<HTMLElement>(`[data-c="${shall.key}"]`)!;
  const box = (top: number, bottom: number) => ({
    left: 0,
    right: 100,
    top,
    bottom,
    width: 100,
    height: bottom - top,
  });
  // the mark drawn below the bottom of a box that hides what overflows it
  mark.parentElement!.style.overflow = "hidden";
  setBoxes((el) => (el === mark ? box(20, 34) : box(0, 18)));
  expect(shownOf(host!, shall)).toBeNull();
  // inside it: shown
  setBoxes((el) => (el === mark ? box(2, 16) : box(0, 18)));
  expect(shownOf(host!, shall)?.ids).toEqual([1]);
  // no size at all
  setBoxes((el) => (el === mark ? box(4, 4) : box(0, 18)));
  expect(shownOf(host!, shall)).toBeNull();
});

test("the page cuts what it sends where the protocol does: MAX_SHOWN is MAX_SHOWN_TEXT_CHARS", () => {
  // vitest runs from ui/app
  const rust = readFileSync(`${process.cwd()}/../../crates/protocol/src/revisions.rs`, "utf8");
  const at = /pub const MAX_SHOWN_TEXT_CHARS: usize = ([\d_]+);/.exec(rust);
  expect(Number(at?.[1]?.replaceAll("_", ""))).toBe(MAX_SHOWN);
});

test("a change with one mark cut off is not shown at all, though its other marks are seen", async () => {
  const doc = await draw(await nested());
  const move = doc.changes.find((c) => c.kind === "move")!;
  const marks = [...host!.querySelectorAll<HTMLElement>(`[data-c="${move.key}"]`)];
  expect(marks.length).toBeGreaterThan(1);
  const cut = marks[1]!;
  setBoxes((el) =>
    el === cut
      ? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
      : { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 },
  );
  expect(shownOf(host!, move)).toBeNull();
});
