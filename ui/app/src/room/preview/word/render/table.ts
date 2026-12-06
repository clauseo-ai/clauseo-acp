// A Word table on the page: its columns as shares, its rows and cells, each cell's borders, shading and padding, and
// its blocks built by build.ts. A solid border thinner than a pixel across the table is drawn as a shadow inside the
// cell, its width added to the padding, so the row is as tall as Word makes it.
import type { Block, Side, Table } from "@clauseo/components/docx/model.ts";
import type { Env } from "./build.ts";

/** A border side as CSS. */
export const side = (s: { w: number; s: string; c: string } | undefined) =>
  s === undefined ? "none" : `${s.w}px ${s.s} ${s.c}`;

/** A solid border thinner than a pixel: drawn, not laid out. */
const hairline = (s: Side | undefined): s is Side => s !== undefined && s.s === "solid" && s.w < 1;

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
  if (t.ind) el.style.setProperty("margin-left", `${t.ind}px`);
  if (t.pageBefore) el.dataset["page"] = "";
  if (t.align === "center") el.style.setProperty("margin-inline", "auto");
  if (t.align === "right") el.style.setProperty("margin-left", "auto");
  if (t.rtl) el.style.setProperty("direction", "rtl");
  if (t.ch !== undefined && t.ch.length > 0) {
    el.dataset["ch"] = String(env.ink(t.ch[0]!));
    if (t.ch.some(env.own)) el.dataset["own"] = "";
    el.dataset["ids"] = t.ch.map(env.wid).join(" ");
    el.dataset["cs"] = t.ch.map(env.key).join(" ");
  }
  const body = document.createElement("tbody");
  const last = t.rows.length - 1;
  // per grid column, the bottom border of the cell that ends just above the row being built, and the row it ends in
  const above: ({ s: Side | undefined; at: number } | undefined)[] = [];
  for (const [r, row] of t.rows.entries()) {
    let col = 0;
    const tr = document.createElement("tr");
    if (row.h !== undefined) tr.style.setProperty("height", `${row.h}px`);
    if (row.rev !== undefined && row.rev.c >= 0) {
      tr.className = row.rev.t === "del" ? "r-row-del" : "r-row-ins";
      tr.dataset["c"] = env.key(row.rev.c);
      tr.dataset["r"] = String(env.wid(row.rev.c));
      tr.dataset["a"] = String(env.ink(row.rev.c));
    }
    for (const cell of row.cells) {
      const span = Math.max(cell.cs, 1);
      const at = col;
      col += span;
      if (cell.rs === 0) continue;
      const td = document.createElement("td");
      if (cell.cs > 1) td.colSpan = cell.cs;
      if (cell.rs > 1) td.rowSpan = cell.rs;
      const [pt0, pr, pb0, pl] = cell.pad ?? t.pad;
      if (cell.bg) td.style.setProperty("background-color", cell.bg);
      // a hairline across the table is drawn, not laid out as a border: a browser lays a border under a device pixel
      // out a whole device pixel wide, half a pixel and more a row past Word's. The cell below an edge draws it (its
      // own top, else the bottom of the cell above), the last row its own bottom, and its width goes into the
      // padding, so a row costs what it costs in Word at any zoom, in any engine.
      const fromAbove = above[at]?.at === r - 1 ? above[at]?.s : undefined;
      const top = cell.bd?.t ?? fromAbove;
      const ends = r + Math.max(cell.rs, 1) - 1;
      const bottom = cell.bd?.b;
      const shadows: string[] = [];
      let pt = pt0;
      let pb = pb0;
      if (hairline(top)) {
        shadows.push(`inset 0 ${top.w}px 0 0 ${top.c}`);
        pt += top.w;
        td.style.setProperty("border-top", "none");
      } else td.style.setProperty("border-top", side(cell.bd?.t));
      if (hairline(bottom)) {
        if (ends === last) {
          shadows.push(`inset 0 -${bottom.w}px 0 0 ${bottom.c}`);
          pb += bottom.w;
        }
        td.style.setProperty("border-bottom", "none");
      } else td.style.setProperty("border-bottom", side(bottom));
      for (let c = at; c < at + span; c++) above[c] = { s: bottom, at: ends };
      if (shadows.length > 0) td.style.setProperty("box-shadow", shadows.join(", "));
      td.style.setProperty("padding", `${pt}px ${pr}px ${pb}px ${pl}px`);
      td.style.setProperty("border-left", side(cell.bd?.l));
      td.style.setProperty("border-right", side(cell.bd?.r));
      if (cell.va) td.style.setProperty("vertical-align", cell.va);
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
