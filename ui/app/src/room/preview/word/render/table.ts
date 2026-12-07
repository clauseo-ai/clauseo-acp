// A Word table on the page: its columns as shares, its rows and cells, each cell's borders, shading and padding, and
// its blocks built by build.ts. A solid border thinner than a pixel across the table is drawn as a shadow inside the
// cell, its width added to the padding, so the row is as tall as Word makes it.
import type { Block, Side, Table } from "@clauseo/components/docx/model.ts";
import type { Env } from "./build.ts";

/** A border side as CSS. */
export const side = (s: { w: number; s: string; c: string } | undefined) =>
  s === undefined ? "none" : `${s.w}px ${s.s} ${s.c}`;

/** A side and whether it is its cell's own setting. */
type Edge = { s: Side | undefined; own: boolean };

const STYLE = ["double", "solid", "dashed", "dotted"];
const luminance = (c: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (m === null) return 0;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x!, 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b!;
};

/** Which of two borders that meet is drawn, as Word decides (measured on a gridded table): a line over none, the
 * cell's own setting over the table's, then the heavier, then the style (double, single, dashed, dotted), then the
 * darker; a tie, the first. */
export function winner(a: Edge, b: Edge): Side | undefined {
  if (a.s === undefined) return b.s;
  if (b.s === undefined) return a.s;
  if (a.own !== b.own) return a.own ? a.s : b.s;
  const weight = (x: Side) => x.w * (x.s === "double" ? 3 : 1);
  if (weight(a.s) !== weight(b.s)) return weight(a.s) > weight(b.s) ? a.s : b.s;
  const rank = (x: Side) => (STYLE.indexOf(x.s) + 5) % 5;
  if (rank(a.s) !== rank(b.s)) return rank(a.s) < rank(b.s) ? a.s : b.s;
  return luminance(b.s.c) < luminance(a.s.c) ? b.s : a.s;
}

/** A solid border thinner than a pixel: drawn, not laid out. */
const hairline = (s: Side | undefined): s is Side => s !== undefined && s.s === "solid" && s.w < 1;

type Look = (e: HTMLElement) => void;

/** Draws an element's look in each view that has its own: Changes the look now; Final the look now with the table's
 * last row its last shown (a deleted last row is gone); Original the look before a tracked change of its formatting,
 * with the last row its last shown there. Where a view's differs from now's, every one is kept on the element
 * (data-look-now, -final, -was) for the view to put on (render/page.ts's relook); the look now is drawn. */
function looks(el: HTMLElement, now: Look, final?: Look, was?: Look) {
  const base = el.style.cssText;
  const css = (look: Look) => {
    const copy = document.createElement(el.tagName);
    copy.style.cssText = base;
    look(copy);
    return copy.style.cssText;
  };
  const f = final === undefined ? undefined : css(final);
  const w = was === undefined ? undefined : css(was);
  now(el);
  const n = el.style.cssText;
  if (f !== undefined && f !== n) el.dataset["lookFinal"] = f;
  if (w !== undefined && w !== n) el.dataset["lookWas"] = w;
  if (el.dataset["lookFinal"] !== undefined || el.dataset["lookWas"] !== undefined)
    el.dataset["lookNow"] = n;
}

/** An element drawn with a look per view, in `view`: only the properties the looks set are touched; what the page
 * set since (its breaks) stays. */
export function relook(el: HTMLElement, view: "changes" | "final" | "original"): void {
  const parse = (css: string | undefined) => {
    const e = document.createElement("div");
    e.style.cssText = css ?? "";
    return e.style;
  };
  const { lookNow, lookFinal, lookWas } = el.dataset;
  const want = parse(
    view === "original"
      ? (lookWas ?? lookNow)
      : view === "final"
        ? (lookFinal ?? lookNow)
        : lookNow,
  );
  for (const css of [lookNow, lookFinal, lookWas]) {
    const s = parse(css);
    for (let i = 0; i < s.length; i++) el.style.removeProperty(s.item(i));
  }
  for (let i = 0; i < want.length; i++) {
    const k = want.item(i);
    el.style.setProperty(k, want.getPropertyValue(k));
  }
}

/** A table, its cells' blocks built by `block`. */
export function tableEl(
  t: Table,
  env: Env,
  block: (b: Block, env: Env) => HTMLElement,
): HTMLElement {
  const el = document.createElement("table");
  el.className = "wtbl";
  const width = t.cols.reduce((n, c) => n + c, 0);
  if (width > 0) {
    const cg = document.createElement("colgroup");
    // columns as shares of the table, so a table wider than a narrowed page keeps its proportions
    for (const c of t.cols) {
      const col = document.createElement("col");
      col.style.setProperty("width", `${(c / width) * 100}%`);
      cg.append(col);
    }
    el.append(cg);
    el.style.setProperty("width", `${width}px`);
    el.style.setProperty("table-layout", "fixed");
  }
  if (t.pageBefore) el.dataset["page"] = "";
  if (t.rtl) el.style.setProperty("direction", "rtl");
  const place = (l: { ind?: number; align?: Table["align"] }) => (e: HTMLElement) => {
    if (l.ind) e.style.setProperty("margin-left", `${l.ind}px`);
    if (l.align === "center") e.style.setProperty("margin-inline", "auto");
    if (l.align === "right") e.style.setProperty("margin-left", "auto");
  };
  looks(el, place(t), undefined, t.was === undefined ? undefined : place(t.was));
  if (t.ch !== undefined && t.ch.length > 0) {
    el.dataset["ch"] = String(env.ink(t.ch[0]!));
    if (t.ch.some(env.own)) el.dataset["own"] = "";
    el.dataset["ids"] = t.ch.map(env.wid).join(" ");
    el.dataset["cs"] = t.ch.map(env.key).join(" ");
  }
  const body = document.createElement("tbody");
  const last = t.rows.length - 1;
  // the last row each view shows: Final leaves out deleted rows, Original inserted ones
  const lastShown = (gone: "del" | "ins") => {
    for (let i = last; i >= 0; i--) if (t.rows[i]?.rev?.t !== gone) return i;
    return last;
  };
  const lastFinal = lastShown("del");
  const lastOriginal = lastShown("ins");
  // per grid column, the bottom border of the cell that ends just above the row being built, and the row it ends in
  // (and, for Original, its bottom before a tracked change of its formatting)
  const above: (
    | { s: Side | undefined; was: Side | undefined; own: boolean; at: number }
    | undefined
  )[] = [];
  for (const [r, row] of t.rows.entries()) {
    let col = 0;
    const tr = document.createElement("tr");
    const height = (l: { h?: number }) => (e: HTMLElement) => {
      if (l.h !== undefined) e.style.setProperty("height", `${l.h}px`);
    };
    looks(tr, height(row), undefined, row.was === undefined ? undefined : height(row.was));
    if (row.rev !== undefined && row.rev.c >= 0) {
      tr.className = row.rev.t === "del" ? "r-row-del" : "r-row-ins";
      tr.dataset["c"] = env.key(row.rev.c);
      tr.dataset["r"] = String(row.rev.w ?? env.wid(row.rev.c));
      tr.dataset["a"] = String(env.ink(row.rev.c));
    }
    // the cells drawn in this row, for the sides two of them share
    const drawn = row.cells.filter((c) => c.rs !== 0);
    for (const cell of row.cells) {
      const span = Math.max(cell.cs, 1);
      const at = col;
      col += span;
      if (cell.rs === 0) continue;
      const td = document.createElement("td");
      if (cell.cs > 1) td.colSpan = cell.cs;
      if (cell.rs > 1) td.rowSpan = cell.rs;
      // a hairline across the table is drawn, not laid out as a border: a browser lays a border under a device pixel
      // out a whole device pixel wide, half a pixel and more a row past Word's. The cell below an edge draws it (its
      // own top, else the bottom of the cell above), the last row its own bottom, and its width goes into the
      // padding, so a row costs what it costs in Word at any zoom, in any engine.
      // every edge two cells share is drawn once, by the cell below or right of it, with the border that wins there;
      // the cell above or left draws none on that side
      const up = above[at]?.at === r - 1 ? above[at] : undefined;
      const k = drawn.indexOf(cell);
      const before = drawn[k - 1];
      const after = drawn[k + 1];
      const owns = (c: typeof cell | undefined, side: string) => c?.own?.includes(side) === true;
      const ends = r + Math.max(cell.rs, 1) - 1;
      let pt = 0;
      let pb = 0;
      type CellLook = Pick<typeof cell, "bg" | "bd" | "va" | "pad">;
      const cellLook =
        (l: CellLook, lastRow: number, original = false) =>
        (e: HTMLElement) => {
          const [pt0, pr, pb0, pl] = l.pad ?? cell.pad ?? t.pad;
          if (l.bg) e.style.setProperty("background-color", l.bg);
          const top = winner(
            { s: l.bd?.t, own: owns(cell, "t") },
            { s: original ? up?.was : up?.s, own: up?.own === true },
          );
          // a bottom only at the foot of the table in this view; else the row below draws the edge
          const bottom = ends === lastRow ? l.bd?.b : undefined;
          const shadows: string[] = [];
          pt = pt0;
          pb = pb0;
          if (hairline(top)) {
            shadows.push(`inset 0 ${top.w}px 0 0 ${top.c}`);
            pt += top.w;
            e.style.setProperty("border-top", "none");
          } else e.style.setProperty("border-top", side(top));
          if (hairline(bottom)) {
            shadows.push(`inset 0 -${bottom.w}px 0 0 ${bottom.c}`);
            pb += bottom.w;
            e.style.setProperty("border-bottom", "none");
          } else e.style.setProperty("border-bottom", side(bottom));
          if (shadows.length > 0) e.style.setProperty("box-shadow", shadows.join(", "));
          e.style.setProperty("padding", `${pt}px ${pr}px ${pb}px ${pl}px`);
          // a side shared with the cell before is drawn here, with the winner; one shared with the cell after, there
          e.style.setProperty(
            "border-left",
            side(
              before === undefined
                ? l.bd?.l
                : winner(
                    {
                      s: ((original ? before.was?.bd : undefined) ?? before.bd)?.r,
                      own: owns(before, "r"),
                    },
                    { s: l.bd?.l, own: owns(cell, "l") },
                  ),
            ),
          );
          e.style.setProperty("border-right", side(after === undefined ? l.bd?.r : undefined));
          if (l.va) e.style.setProperty("vertical-align", l.va);
        };
      // in a table with tracked changes every cell has a look per view (kept only where it differs from now's): a
      // cell's edges are its neighbours' doing too, and a neighbour's may change between views
      const tracked = t.ch !== undefined && t.ch.length > 0;
      looks(
        td,
        cellLook(cell, last),
        tracked || lastFinal !== last ? cellLook(cell, lastFinal) : undefined,
        tracked || cell.was !== undefined || lastOriginal !== last
          ? cellLook(cell.was ?? cell, lastOriginal, true)
          : undefined,
      );
      for (let c = at; c < at + span; c++)
        above[c] = {
          s: cell.bd?.b,
          was: cell.was === undefined ? cell.bd?.b : cell.was.bd?.b,
          own: owns(cell, "b"),
          at: ends,
        };
      if (row.h !== undefined && row.hExact) {
        // an exact row's height holds whatever its cells hold, as Word cuts them off
        const box = document.createElement("div");
        box.className = "wcell";
        box.style.setProperty("height", `${Math.max(row.h - pt - pb, 1)}px`);
        for (const b of cell.blocks) box.append(block(b, env));
        td.append(box);
      } else for (const b of cell.blocks) td.append(block(b, env));
      tr.append(td);
    }
    body.append(tr);
  }
  el.append(body);
  return el;
}
