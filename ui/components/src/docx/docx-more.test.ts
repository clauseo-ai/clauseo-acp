// The reader at its interface, second round: what each view reads (checked against stetdoc's own accept and reject),
// numbering changed by tracked changes, the order styles stack in, sections with their own pages, headers and
// columns, floating pictures and their crops, and symbol fonts kept as the file has them.
import { expect, test } from "vitest";
import { parseDocx } from "./docx.ts";
import type { Block, Inline, Para } from "./model.ts";
import { floats, order, sections, symbols, views } from "./samples-more.ts";

const paras = (blocks: readonly Block[]): Para[] =>
  blocks.flatMap((b) =>
    b.k === "p" ? [b] : b.rows.flatMap((row) => row.cells.flatMap((c) => paras(c.blocks))),
  );
const text = (p: Para) => p.r.map((x: Inline) => (x.k === "t" ? x.x : "")).join("");

test("a mark alone deleted joins its paragraph to the next in Final; one inserted, in Original; numbers follow each view", async () => {
  const doc = await parseDocx(await views());
  const ps = paras(doc.body);
  expect(ps.map((p) => p.join ?? null)).toEqual([
    null,
    "final",
    null,
    "original",
    null,
    null,
    null,
    null,
    null,
  ]);
  // the change ids as stetdoc lists them: mark_deleted 1, mark_inserted 2, paragraph_format 3 and 4
  expect(doc.changes.map((c) => [c.ids, c.kind])).toEqual([
    [[1], "delete"],
    [[2], "insert"],
    [[3], "format"],
    [[4], "format"],
  ]);
  expect(ps.slice(5).map((p) => [text(p), p.num?.text.f ?? null, p.num?.text.o ?? null])).toEqual([
    ["Numbered by a tracked change.", "1.", null],
    ["Always numbered.", "2.", "1."],
    ["Taken out of the list by a tracked change.", null, "2."],
    ["Numbered again.", "3.", "3."],
  ]);
});

test("styles stack as Word stacks them: a toggle flips, the table style gives way to the paragraph style", async () => {
  const doc = await parseDocx(await order());
  const heading = paras(doc.body)[0]!;
  const look = (w: string) => {
    const x = paras(doc.body)
      .flatMap((p) => p.r)
      .find((y) => y.k === "t" && y.x === w);
    return x?.k === "t" ? doc.fmts[x.f] : undefined;
  };
  // Strong is bold, the heading is bold: Strong inside the heading is not
  expect(doc.fmts[doc.pfmts[heading.pf]!.rf]?.b).toBe(true);
  expect(look("Strong")?.b).toBeFalsy();
  // the table style's 8 pt italic, under a paragraph style that sets 14 pt: 14 pt, still italic
  const cell = paras(doc.body).find((p) => text(p) === "Cell style, 14 pt")!;
  expect(doc.fmts[doc.pfmts[cell.pf]!.rf]?.sz).toBeCloseTo(18.667, 2);
  expect(doc.fmts[doc.pfmts[cell.pf]!.rf]?.i).toBe(true);
  const plain = paras(doc.body).find((p) => text(p) === "Table style, 8 pt italic")!;
  expect(doc.fmts[doc.pfmts[plain.pf]!.rf]?.sz).toBeCloseTo(10.667, 2);
  expect(doc.fmts[doc.pfmts[plain.pf]!.rf]?.i).toBe(true);
  const t = doc.body.find((b) => b.k === "tbl");
  expect(t?.k === "tbl" && t.rows.map((r) => [r.h, r.hExact ?? false])).toEqual([
    [20, true],
    [60, false],
  ]);
});

test("each section has its own page from where it starts, the header where it starts to apply, columns kept", async () => {
  const doc = await parseDocx(await sections());
  expect(
    doc.sections.map((s) => [s.from, s.to, Math.round(s.page.w), s.cols, s.continuous]),
  ).toEqual([
    [0, 3, 794, 1, false],
    [3, 5, 794, 2, true],
    [5, 8, 1123, 1, false],
    [8, 9, 794, 1, false],
  ]);
  const words = (b: readonly Block[] | null) => (b === null ? null : paras(b).map(text).join(" "));
  // the letter's first page has its first-page header; the continuous section none; the schedule its own; the
  // letter going on its default one again; the even-page header is never drawn
  expect(doc.sections.map((s) => words(s.header))).toEqual([
    "NORTHGATE ESTATES LLP · 12 Quay Street",
    null,
    "Schedule 1: payments",
    "Northgate Estates LLP",
  ]);
  expect(doc.sections.map((s) => words(s.footer))).toEqual([
    null,
    null,
    null,
    "Registered in England, OC123456",
  ]);
  // a page starts where each section but the continuous one starts
  expect([3, 5, 8].map((i) => doc.body[i]?.pageBefore ?? false)).toEqual([false, true, true]);
});

test("floating pictures keep their side, wrap, offsets and crop; a box its float", async () => {
  const doc = await parseDocx(await floats());
  const drawn = paras(doc.body)
    .flatMap((p) => p.r)
    .filter((x) => x.k === "img" || x.k === "box");
  expect(
    drawn.map((x) =>
      x.k === "img" || x.k === "box"
        ? [x.fl?.wrap ?? null, x.fl?.hAlign ?? null, x.fl?.xFrom ?? null, x.fl?.yFrom ?? null]
        : null,
    ),
  ).toEqual([
    ["front", "right", "page", "page"],
    ["left", "left", "column", "para"],
    ["block", "center", "column", "para"],
    ["behind", null, "column", "para"],
    [null, null, null, null],
    ["right", "right", "column", "para"],
    ["front", null, "column", "line"],
  ]);
  const behind = drawn[3];
  expect(behind?.k === "img" && [behind.fl?.x, behind.fl?.y]).toEqual([120, -10]);
  const crop = drawn[4];
  expect(crop?.k === "img" && crop.crop).toEqual([0.5, 0.5, 0, 0]);
});

test("a symbol is kept as the file has it, in its own font, for the page to draw or map", async () => {
  const doc = await parseDocx(await symbols());
  const ps = paras(doc.body);
  expect(ps.slice(0, 4).map((p) => [p.num?.text.f, doc.fmts[p.num!.rf]?.ff])).toEqual([
    ["", "Wingdings"],
    ["", "Wingdings"],
    ["", "Symbol"],
    ["", "Webdings"],
  ]);
  const syms = ps[4]!.r.filter((x) => x.k === "t" && x.x.length === 1 && x.x >= "");
  expect(syms.map((x) => x.k === "t" && [x.x, doc.fmts[x.f]?.ff])).toEqual([
    ["", "Wingdings"],
    ["", "Wingdings"],
    ["", "Symbol"],
    ["", "Symbol"],
  ]);
});
