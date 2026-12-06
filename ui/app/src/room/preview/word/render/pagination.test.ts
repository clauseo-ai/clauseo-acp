// @vitest-environment happy-dom
// Where pages fall, on blocks laid out by hand (happy-dom lays nothing out): Word's keeps and its spacing at a break.
import { expect, test } from "vitest";
import type { Section } from "@clauseo/components/docx/model.ts";
import { stackPages } from "./pagination.ts";

/** A block `h` px tall at `y`, its space before and after, its keeps. */
type B = { h: number; before?: number; after?: number; kn?: boolean; kl?: boolean; wc?: boolean };

/** A section of a page with 100 px of room for text, its blocks stacked from y = 0, lines 10 px. */
function panel(blocks: readonly B[]) {
  const body = document.createElement("div");
  let y = 0;
  for (const b of blocks) {
    const el = document.createElement("div");
    el.className = "wp";
    if (b.kn) el.dataset["kn"] = "";
    if (b.kl) el.dataset["kl"] = "";
    if (b.wc) el.dataset["wc"] = "";
    el.style.lineHeight = "10px";
    el.style.paddingTop = `${b.before ?? 0}px`;
    el.style.paddingBottom = `${b.after ?? 0}px`;
    const top = y;
    el.getBoundingClientRect = () => new DOMRect(0, top, 100, b.h);
    el.getClientRects = () => [new DOMRect(0, top, 100, b.h)] as unknown as DOMRectList;
    body.append(el);
    y += b.h;
  }
  body.getBoundingClientRect = () => new DOMRect(0, 0, 100, y);
  const el = document.createElement("div");
  el.append(body);
  // in the document, so its styles are computed
  document.body.append(el);
  const page = { w: 100, h: 140, ml: 0, mr: 0, mt: 20, mb: 20, hd: 0, fd: 0, rtl: false, tab: 48 };
  const s = {
    page,
    from: 0,
    to: blocks.length,
    cols: 1,
    gap: 0,
    sep: false,
    continuous: false,
  } as Section;
  return [{ el, body, s }];
}

const starts = (blocks: readonly B[]) => stackPages(panel(blocks), 1, 0).starts;

test("a heading kept with the paragraph after it goes over with it, not left alone at the foot of a page", () => {
  // 70 px of text, a 20 px heading, then a paragraph of 3 lines that can't split: the heading goes over too
  expect(starts([{ h: 70 }, { h: 20, kn: true }, { h: 30, kl: true }])).toEqual([70]);
  // without the keep, the heading stays and only the paragraph goes over
  expect(starts([{ h: 70 }, { h: 20 }, { h: 30, kl: true }])).toEqual([90]);
});

test("a paragraph kept whole goes over whole; otherwise it splits, a single line allowed unless widow control is on", () => {
  // 80 px used: 2 lines of a 5-line paragraph fit
  expect(starts([{ h: 80 }, { h: 50, kl: true }])).toEqual([80]);
  expect(starts([{ h: 80 }, { h: 50 }])).toEqual([100]);
  // 90 px used: one line fits; widow control won't leave it there alone
  expect(starts([{ h: 90 }, { h: 50 }])).toEqual([100]);
  expect(starts([{ h: 90 }, { h: 50, wc: true }])).toEqual([90]);
});

test("at a natural break a paragraph's space before is not drawn, and the page's last space after may hang below it", () => {
  // the second block fits only with its space after hanging past the foot
  expect(starts([{ h: 60 }, { h: 45, after: 10 }, { h: 10 }])).toEqual([105]);
  // after a natural break the next paragraph's 20 px before is dropped: 100 px of words fill the next page exactly
  expect(starts([{ h: 100 }, { h: 120, before: 20, kl: true }, { h: 10 }])).toEqual([100, 220]);
});

test("a page field takes the page it stands on: the last line of a paragraph, the last row of a table, run on over a page", () => {
  // 80 px used, then a 5-line paragraph that splits after 2 lines, a field in its last line
  const panels = panel([{ h: 80 }, { h: 50 }]);
  const para = panels[0]!.body.children[1] as HTMLElement;
  const field = document.createElement("span");
  field.className = "wpg";
  field.getBoundingClientRect = () => new DOMRect(0, 120, 10, 10);
  para.append(field);
  // a table from y = 130, rows of 40 px: the second page holds the paragraph's last 30 px and one row, the third two
  // rows, the fourth the last; a field in each row
  const table = document.createElement("table");
  const rowFields: HTMLElement[] = [];
  for (const y of [130, 170, 210, 250]) {
    const tr = table.insertRow();
    tr.getBoundingClientRect = () => new DOMRect(0, y, 100, 40);
    const f = document.createElement("span");
    f.className = "wpg";
    f.getBoundingClientRect = () => new DOMRect(0, y + 5, 10, 10);
    tr.insertCell().append(f);
    rowFields.push(f);
  }
  table.getBoundingClientRect = () => new DOMRect(0, 130, 100, 160);
  table.getClientRects = () => [new DOMRect(0, 130, 100, 160)] as unknown as DOMRectList;
  panels[0]!.body.append(table);
  panels[0]!.body.getBoundingClientRect = () => new DOMRect(0, 0, 100, 290);
  const { at, starts: s } = stackPages(panels, 1, 0);
  expect(s).toEqual([100, 170, 250]);
  expect(at.get(field)).toBe(2);
  expect(rowFields.map((f) => at.get(f))).toEqual([2, 3, 3, 4]);
});
