// Paragraphs and tables: each paragraph's look resolved (style, list level, direct formatting), its runs walked, and
// whether it is inserted or deleted whole (then it is one change with its mark, and hidden in the view that drops
// it); each table's grid, borders, shading and merged cells resolved per cell, so the renderer draws what it is given.
import type { Ctx } from "./ctx.ts";
import { MAX_BLOCKS, MAX_NEST } from "./ctx.ts";
import type { Block, Borders, Cell, Para, Rev, Row, Side, Table } from "./model.ts";
import {
  mergePara,
  mergeRun,
  paraFmt,
  runFmt,
  shade,
  side,
  tw,
  type PP,
  type RP,
} from "./props.ts";
import { chooseAlternate, inline, type Para as State } from "./runs.ts";
import type { Layer } from "./styles.ts";
import { child, kids, val, type El } from "./xml.ts";

const MARK = ["w:ins", "w:del", "w:moveFrom", "w:moveTo"] as const;
const MARK_T = { "w:ins": "ins", "w:del": "del", "w:moveFrom": "mf", "w:moveTo": "mt" } as const;

type CellLayer = Layer;

/** A list level as a paragraph's properties name it, or null where it has none. */
function listOf(pp: PP, ctx: Ctx): { numId: string; ilvl: number } | null {
  const numId = pp.numId;
  if (numId === undefined || numId === "0") return null;
  const ilvl = Math.min(Math.max(pp.ilvl ?? 0, 0), 8);
  return ctx.numbering.level(numId, ilvl) === undefined ? null : { numId, ilvl };
}

/** A paragraph's own properties over its style, with its list level's indents between them, as Word layers them. */
function layered(
  base: PP,
  pPr: El | undefined,
  ctx: Ctx,
): { pp: PP; list: { numId: string; ilvl: number } | null } {
  const theme = ctx.styles.theme;
  const merged = mergePara(base, pPr, theme);
  const list = listOf(merged, ctx);
  const level = list === null ? undefined : ctx.numbering.level(list.numId, list.ilvl);
  const pp =
    level?.pPr === undefined ? merged : mergePara(mergePara(base, level.pPr, theme), pPr, theme);
  return { pp, list };
}

function paragraph(el: El, ctx: Ctx, layer: CellLayer | null): Para {
  const pPr = child(el, "w:pPr");
  const theme = ctx.styles.theme;
  const pStyle = val(pPr, "w:pStyle");
  const base = ctx.styles.para(pStyle, layer);
  const baseRp: RP = base.rp;
  const { pp, list } = layered(base.pp, pPr, ctx);
  const rf = ctx.fmt(runFmt(baseRp, theme));
  const markPr = child(pPr, "w:rPr");
  const markRp = mergeRun(baseRp, markPr, theme);
  const para: Para = { k: "p", pf: ctx.pfmt(paraFmt(pp, rf, ctx.autoSpacing)), r: [] };
  if (pp.contextual === true) ctx.contextual.add(para);
  const mf = ctx.fmt(runFmt(markRp, theme));
  if (mf !== rf) para.mf = mf;
  const state: State = {
    rp: baseRp,
    out: para.r,
    rev: undefined,
    link: undefined,
    frames: ctx.carry.slice(),
    ids: new Set(),
    insIds: new Set(),
    delIds: new Set(),
    content: 0,
    ins: 0,
    del: 0,
  };
  // a mark inserted and then deleted keeps both: the deletion under the insertion
  for (const m of MARK) {
    const e = child(markPr, m);
    if (e === undefined) continue;
    const r = ctx.changes.rev(MARK_T[m], e.a);
    const was = para.mark;
    const out = r.t === "del" || r.t === "mf";
    para.mark = was === undefined ? r : out ? { ...r, under: was } : { ...was, under: r };
    state.ids.add(r.c);
  }
  const markChange = child(markPr, "w:rPrChange");
  if (markChange !== undefined) state.ids.add(ctx.changes.rev("ins", markChange.a, "format").c);
  // before a tracked change to the paragraph's own properties: its look, and its list, as Original draws them
  let before = list;
  const pChange = child(pPr, "w:pPrChange");
  if (pChange !== undefined) {
    const rev = ctx.changes.rev("ins", pChange.a, "format");
    para.pc = rev.c;
    state.ids.add(rev.c);
    const old = child(pChange, "w:pPr");
    const oldStyle = val(old, "w:pStyle") ?? (old === undefined ? undefined : null);
    const oldBase = ctx.styles.para(oldStyle === null ? undefined : (oldStyle ?? pStyle), layer);
    const was = layered(oldBase.pp, old, ctx);
    before = was.list;
    // another style before: its runs' look, and the paragraph's, as it made them
    const oldRf = ctx.fmt(runFmt(oldBase.rp, theme));
    if (oldRf !== rf) {
      state.wasRp = oldBase.rp;
      state.wasRf = oldRf;
    }
    para.pfw = ctx.pfmt(paraFmt(was.pp, oldRf, ctx.autoSpacing));
  }
  if (pp.pageBreakBefore) para.pageBefore = true;
  inline(state, el.c, ctx);
  ctx.carry = state.frames.filter((f) => f.result && /^\s*TOC\b/i.test(f.instr));
  // a paragraph inserted or deleted whole is one change, its mark's and its runs' ids together, as the host lists it;
  // a mark alone deleted joins the paragraph to the next in Final, a mark alone inserted joins it in Original
  const mark = para.mark;
  if (mark !== undefined) {
    const kinds = new Set<string>();
    for (let r: Rev | undefined = mark; r !== undefined; r = r.under) kinds.add(r.t);
    const deleted = kinds.has("del") || kinds.has("mf");
    const inserted = kinds.has("ins") || kinds.has("mt");
    const markIds = (out: boolean) => {
      const ids: number[] = [];
      for (let r: Rev | undefined = mark; r !== undefined; r = r.under)
        if ((r.t === "del" || r.t === "mf") === out) ids.push(r.c);
      return ids;
    };
    const goneFinal = deleted && state.del === state.content;
    const goneOriginal = inserted && state.ins === state.content;
    if (goneFinal) ctx.changes.join([...markIds(true), ...state.delIds]);
    if (goneOriginal) ctx.changes.join([...markIds(false), ...state.insIds]);
    const views = (f: boolean, o: boolean) =>
      f && o ? "final original" : f ? "final" : o ? "original" : undefined;
    const gone = views(goneFinal, goneOriginal);
    if (gone !== undefined) para.gone = gone;
    const join = views(deleted && !goneFinal, inserted && !goneOriginal);
    if (join !== undefined) para.join = join;
  }
  if (state.ids.size > 0) para.ch = [...state.ids];
  const shown = list ?? before;
  const level = shown === null ? undefined : ctx.numbering.level(shown.numId, shown.ilvl);
  if (shown !== null && level !== undefined)
    ctx.numRefs.set(para, {
      now: list,
      before,
      mark: level.rPr === undefined ? markRp : mergeRun(markRp, level.rPr, theme),
      ...(before !== null &&
        before !== list && {
          markBefore: mergeRun(markRp, ctx.numbering.level(before.numId, before.ilvl)?.rPr, theme),
        }),
    });
  return para;
}

const DEFAULT_PAD: [number, number, number, number] = [0, 108 / 15, 0, 108 / 15];

function margins(
  el: El | undefined,
  into: [number, number, number, number],
): [number, number, number, number] {
  if (el === undefined) return into;
  const out: [number, number, number, number] = [...into];
  const read = (n: string) => {
    const e = child(el, n);
    return e === undefined || (e.a["w:type"] !== undefined && e.a["w:type"] !== "dxa")
      ? undefined
      : tw(e.a["w:w"]);
  };
  out[0] = read("w:top") ?? out[0];
  out[1] = read("w:right") ?? read("w:end") ?? out[1];
  out[2] = read("w:bottom") ?? out[2];
  out[3] = read("w:left") ?? read("w:start") ?? out[3];
  return out;
}

type Edges = { t?: Side; r?: Side; b?: Side; l?: Side; h?: Side; v?: Side };

function edges(el: El | undefined, ctx: Ctx, into: Edges): Edges {
  if (el === undefined) return into;
  const out = { ...into };
  const theme = ctx.styles.theme;
  for (const [n, k] of [
    ["w:top", "t"],
    ["w:bottom", "b"],
    ["w:left", "l"],
    ["w:start", "l"],
    ["w:right", "r"],
    ["w:end", "r"],
    ["w:insideH", "h"],
    ["w:insideV", "v"],
  ] as const) {
    const e = child(el, n);
    if (e !== undefined) {
      const s = side(e, theme);
      if (s === undefined) delete out[k];
      else out[k] = s;
    }
  }
  return out;
}

/** A cell's border sides and the elements that set each. */
const CELL_SIDES: readonly (readonly [string, readonly string[]])[] = [
  ["t", ["w:top"]],
  ["b", ["w:bottom"]],
  ["l", ["w:left", "w:start"]],
  ["r", ["w:right", "w:end"]],
];

/** The table conditions a cell is under, weakest first, as tblLook turns them on, in Word's order: the whole table,
 * column bands, row bands, the last column, the first, the last row, the first, then the corner cells. Bands count
 * past the header rows and the first column, in runs of the style's band sizes. */
function conditions(
  look: El | undefined,
  at: { row: number; rows: number; col: number; span: number; cols: number; header: number },
  band: { rows: number; cols: number },
): string[] {
  const { row, rows, col, span, cols, header } = at;
  const a = look?.a ?? {};
  const bits = Number.parseInt(a["w:val"] ?? "0", 16) || 0;
  const flag = (name: string, bit: number, dflt: boolean) => {
    const v = a[`w:${name}`];
    return v !== undefined
      ? v === "1" || v === "true"
      : look === undefined
        ? dflt
        : (bits & bit) !== 0;
  };
  const firstRow = flag("firstRow", 0x20, true);
  const lastRow = flag("lastRow", 0x40, false);
  const firstCol = flag("firstColumn", 0x80, true);
  const lastCol = flag("lastColumn", 0x100, false);
  const hBand = !flag("noHBand", 0x200, false);
  const vBand = !flag("noVBand", 0x400, true);
  const top = firstRow && row < header;
  const bottom = lastRow && row === rows - 1;
  const left = firstCol && col === 0;
  // a cell spanning into the last column is in it, as Word shades it
  const right = lastCol && col + span >= cols;
  const out = ["wholeTable"];
  const dataCol = col - (firstCol ? 1 : 0);
  const dataRow = row - (firstRow ? header : 0);
  if (vBand && dataCol >= 0)
    out.push(Math.floor(dataCol / band.cols) % 2 === 0 ? "band1Vert" : "band2Vert");
  if (hBand && dataRow >= 0)
    out.push(Math.floor(dataRow / band.rows) % 2 === 0 ? "band1Horz" : "band2Horz");
  if (right) out.push("lastCol");
  if (left) out.push("firstCol");
  if (bottom) out.push("lastRow");
  if (top) out.push("firstRow");
  if (bottom && left) out.push("swCell");
  if (bottom && right) out.push("seCell");
  if (top && left) out.push("nwCell");
  if (top && right) out.push("neCell");
  return out;
}

function table(el: El, ctx: Ctx): Table {
  const theme = ctx.styles.theme;
  const tblPr = child(el, "w:tblPr");
  const style = ctx.styles.table(val(tblPr, "w:tblStyle"));
  const layers = [...style.tblPr, ...(tblPr === undefined ? [] : [tblPr])];
  let e: Edges = {};
  let pad = DEFAULT_PAD;
  let ind: number | undefined;
  let jc: string | undefined;
  let fixed = false;
  /** The indent and alignment `own` (the table's w:tblPr, or the one before a tracked change) gives over its style. */
  const placeOf = (own: El | undefined) => {
    let i: number | undefined;
    let j: string | undefined;
    for (const l of [...style.tblPr, ...(own === undefined ? [] : [own])]) {
      const x = child(l, "w:tblInd");
      if (x !== undefined && (x.a["w:type"] ?? "dxa") === "dxa") i = tw(x.a["w:w"]);
      j = val(l, "w:jc") ?? j;
    }
    const align: Table["align"] =
      j === "center" ? "center" : j === "right" || j === "end" ? "right" : undefined;
    return { ...(i ? { ind: i } : {}), ...(align ? { align } : {}) };
  };
  for (const l of layers) {
    e = edges(child(l, "w:tblBorders"), ctx, e);
    pad = margins(child(l, "w:tblCellMar"), pad);
    const i = child(l, "w:tblInd");
    if (i !== undefined && (i.a["w:type"] ?? "dxa") === "dxa") ind = tw(i.a["w:w"]);
    jc = val(l, "w:jc") ?? jc;
    if (val(l, "w:tblLayout") === "fixed") fixed = true;
  }
  const look = child(tblPr, "w:tblLook");
  // the style's band sizes (rows and columns each band takes), the table's own over its style's
  const bandOf = (name: string) =>
    Math.min(
      Math.max(
        Number(
          layers
            .map((l) => val(l, name))
            .filter((v) => v !== undefined)
            .pop() ?? "1",
        ) || 1,
        1,
      ),
      50,
    );
  const band = { rows: bandOf("w:tblStyleRowBandSize"), cols: bandOf("w:tblStyleColBandSize") };
  const cols = kids(child(el, "w:tblGrid"), "w:gridCol").map((g) =>
    Math.min(tw(g.a["w:w"]) ?? 0, 3000),
  );
  const t: Table = { k: "tbl", rows: [], cols, pad };
  if (ind) t.ind = ind;
  if (jc === "center") t.align = "center";
  else if (jc === "right" || jc === "end") t.align = "right";
  if (fixed) t.fixed = true;
  if (child(tblPr, "w:bidiVisual") !== undefined) t.rtl = true;
  const ids = new Set<number>();
  const tChange = child(tblPr, "w:tblPrChange");
  if (tChange !== undefined) {
    ids.add(ctx.changes.rev("ins", tChange.a, "format").c);
    t.was = placeOf(child(tChange, "w:tblPr"));
  }
  const trs = kids(el).flatMap((r) =>
    r.n === "w:tr"
      ? [r]
      : r.n === "w:sdt" || r.n === "w:customXml"
        ? kids(child(r, "w:sdtContent") ?? r, "w:tr")
        : [],
  );
  let header = 0;
  for (const tr of trs) {
    if (child(child(tr, "w:trPr"), "w:tblHeader") === undefined) break;
    header++;
  }
  header = Math.max(header, 1);
  /** Per grid column, the restart cell a vertical merge continues. */
  const open = new Map<number, Cell>();
  ctx.depth++;
  trs.forEach((tr, ri) => {
    const trPr = child(tr, "w:trPr");
    const row: Row = { cells: [] };
    for (const m of ["w:ins", "w:del"] as const) {
      const c = child(trPr, m);
      if (c !== undefined) {
        row.rev = ctx.changes.rev(m === "w:ins" ? "ins" : "del", c.a);
        ids.add(row.rev.c);
      }
    }
    const heightOf = (pr: El | undefined): { h?: number; hExact?: boolean } => {
      const h = child(pr, "w:trHeight");
      const v = h === undefined ? undefined : tw(h.a["w:val"]);
      if (h === undefined || !v) return {};
      return { h: Math.min(v, 2000), ...(h.a["w:hRule"] === "exact" && { hExact: true }) };
    };
    Object.assign(row, heightOf(trPr));
    const trChange = child(trPr, "w:trPrChange");
    if (trChange !== undefined) {
      ids.add(ctx.changes.rev("ins", trChange.a, "format").c);
      row.was = heightOf(child(trChange, "w:trPr"));
    }
    if (child(trPr, "w:tblHeader") !== undefined) row.header = true;
    let col = Number(val(trPr, "w:gridBefore") ?? "0") || 0;
    const tcs = kids(tr).flatMap((c) =>
      c.n === "w:tc"
        ? [c]
        : c.n === "w:sdt" || c.n === "w:customXml"
          ? kids(child(c, "w:sdtContent") ?? c, "w:tc")
          : [],
    );
    const rowIds: number[] = [];
    let whole = row.rev !== undefined;
    tcs.forEach((tc) => {
      const tcPr = child(tc, "w:tcPr");
      const span = Math.min(Math.max(Number(val(tcPr, "w:gridSpan") ?? "1") || 1, 1), 64);
      const vm = child(tcPr, "w:vMerge");
      const cont = vm !== undefined && (vm.a["w:val"] ?? "continue") === "continue";
      const conds = conditions(
        look,
        { row: ri, rows: trs.length, col, span, cols: Math.max(cols.length, 1), header },
        band,
      );
      const rPr: El[] = [];
      const pPr: El[] = [];
      let cellEdges: Edges = { ...e };
      let bg: string | undefined;
      let cpad = pad;
      // the sides a cell's own borders set (its style's, its conditions', its own), which beat the table's inside lines
      const own = new Set<string>();
      const note = (tcBorders: El | undefined) => {
        for (const [side, names] of CELL_SIDES)
          if (names.some((n) => child(tcBorders, n) !== undefined)) own.add(side);
      };
      for (const layer of style.tcPr) {
        bg = shade(theme, child(layer, "w:shd")) ?? bg;
        cellEdges = edges(child(layer, "w:tcBorders"), ctx, cellEdges);
        note(child(layer, "w:tcBorders"));
      }
      for (const name of conds) {
        const c = style.cond.get(name);
        if (c === undefined) continue;
        if (c.rPr) rPr.push(c.rPr);
        if (c.pPr) pPr.push(c.pPr);
        bg = shade(theme, child(c.tcPr, "w:shd")) ?? bg;
        cellEdges = edges(child(c.tcPr, "w:tcBorders"), ctx, cellEdges);
        note(child(c.tcPr, "w:tcBorders"));
      }
      // the cell's own layer over its style's and conditions': on its w:tcPr, and on the one a tracked change of
      // its formatting replaced (w:tcPrChange), for Original
      const styled = { bg, cellEdges, own: new Set(own), cpad };
      const ownLayer = (pr: El | undefined) => {
        const o = new Set(styled.own);
        for (const [side, names] of CELL_SIDES)
          if (names.some((n) => child(child(pr, "w:tcBorders"), n) !== undefined)) o.add(side);
        const va = val(pr, "w:vAlign");
        return {
          bg: shade(theme, child(pr, "w:shd")) ?? styled.bg,
          cellEdges: edges(child(pr, "w:tcBorders"), ctx, styled.cellEdges),
          own: o,
          cpad: margins(child(pr, "w:tcMar"), styled.cpad),
          va:
            va === "center"
              ? ("middle" as const)
              : va === "bottom"
                ? ("bottom" as const)
                : undefined,
        };
      };
      const mine = ownLayer(tcPr);
      ({ bg, cellEdges, cpad } = mine);
      for (const s of mine.own) own.add(s);
      const tcChange = child(tcPr, "w:tcPrChange");
      const before = tcChange === undefined ? undefined : ownLayer(child(tcChange, "w:tcPr"));
      if (tcChange !== undefined) ids.add(ctx.changes.rev("ins", tcChange.a, "format").c);
      if (cont) {
        const above = open.get(col);
        if (above !== undefined) above.rs++;
        row.cells.push({ blocks: [], cs: span, rs: 0 });
        // a covered cell's own text is rare and is not drawn; its changes still count
        walk(tc.c, ctx, { rPr: [...style.rPr, ...rPr], pPr: [...style.pPr, ...pPr] });
      } else {
        const blocks = walk(tc.c, ctx, {
          rPr: [...style.rPr, ...rPr],
          pPr: [...style.pPr, ...pPr],
        });
        const lastRow = ri === trs.length - 1;
        const bordersOf = (ce: Edges, mineSides: ReadonlySet<string>): Borders => {
          const out: Borders = {};
          const top = ri === 0 || mineSides.has("t") ? ce.t : (ce.h ?? ce.t);
          const bottom = lastRow || mineSides.has("b") ? ce.b : (ce.h ?? ce.b);
          const left = col === 0 || mineSides.has("l") ? ce.l : (ce.v ?? ce.l);
          const right = col + span >= cols.length || mineSides.has("r") ? ce.r : (ce.v ?? ce.r);
          if (top) out.t = top;
          if (bottom) out.b = bottom;
          if (left) out.l = left;
          if (right) out.r = right;
          return out;
        };
        const bd = bordersOf(cellEdges, own);
        const cell: Cell = { blocks, cs: span, rs: 1, pad: cpad };
        if (own.size > 0) cell.own = [...own].sort().join("");
        const w = child(tcPr, "w:tcW");
        if (w !== undefined && (w.a["w:type"] ?? "dxa") === "dxa") {
          const px = tw(w.a["w:w"]);
          if (px) cell.w = px;
        }
        if (bg !== undefined) cell.bg = bg;
        if (Object.keys(bd).length > 0) cell.bd = bd;
        if (mine.va !== undefined) cell.va = mine.va;
        if (before !== undefined) {
          const wbd = bordersOf(before.cellEdges, before.own);
          cell.was = {
            ...(before.bg !== undefined && { bg: before.bg }),
            ...(Object.keys(wbd).length > 0 && { bd: wbd }),
            ...(before.va !== undefined && { va: before.va }),
            pad: before.cpad,
          };
        }
        if (vm !== undefined) open.set(col, cell);
        else open.delete(col);
        row.cells.push(cell);
        for (const b of blocks) {
          if (b.k === "p") {
            for (const c of b.ch ?? []) rowIds.push(c);
            if (b.gone !== (row.rev?.t === "del" ? "final" : "original")) whole = false;
          } else whole = false;
        }
      }
      col += span;
    });
    if (row.rev !== undefined && whole) ctx.changes.join([row.rev.c, ...rowIds]);
    // the table's margin bar stands for every change inside it
    for (const id of rowIds) ids.add(id);
    t.rows.push(row);
  });
  ctx.depth--;
  if (ids.size > 0) t.ch = [...ids];
  if (cols.length === 0) {
    const width = Math.max(...t.rows.map((r) => r.cells.reduce((n, c) => n + c.cs, 0)), 1);
    t.cols = Array.from({ length: width }, () => 0);
  }
  return t;
}

/** The blocks of a story (the body, a cell, a note, a comment, a text box), with section breaks as page marks. */
export function walk(
  els: readonly (El | string)[],
  ctx: Ctx,
  layer: CellLayer | null = null,
  /** The body's section ends, where the body is walked: each paragraph that ends a section, and its w:sectPr. */
  ends: { at: number; sect: El }[] | null = null,
): Block[] {
  const out: Block[] = [];
  let prevStyle: string | undefined;
  let prev: Para | undefined;
  const visit = (list: readonly (El | string)[]) => {
    for (const c of list) {
      if (typeof c === "string") continue;
      if (ctx.blocks >= MAX_BLOCKS) {
        ctx.degraded.add("cut: the file has more blocks than the view draws");
        return;
      }
      switch (c.n) {
        case "w:p": {
          ctx.blocks++;
          if (ctx.depth === 0) ctx.mathNodes = 0;
          const p = paragraph(c, ctx, layer);
          const style = val(child(c, "w:pPr"), "w:pStyle");
          // contextual spacing (set on the paragraph or its style): between two paragraphs of the same style, the
          // one that has it drops its own space on that side
          if (prev !== undefined && style === prevStyle) {
            const a = ctx.pfmtOf(prev.pf);
            const b = ctx.pfmtOf(p.pf);
            if (a.mb && ctx.contextual.has(prev)) prev.pf = ctx.pfmt({ ...a, mb: 0 });
            if (b.mt && ctx.contextual.has(p)) p.pf = ctx.pfmt({ ...b, mt: 0 });
          }
          // where one paragraph's space after meets the next one's space before, Word leaves the larger of the two,
          // not their sum (measured in Word: 24 pt after and 6 pt before stand 24 pt apart, 12 and 12 stand 12)
          if (prev !== undefined) {
            const after = ctx.pfmtOf(prev.pf).mb ?? 0;
            const b = ctx.pfmtOf(p.pf);
            if (after > 0 && b.mt) p.pf = ctx.pfmt({ ...b, mt: Math.max(b.mt - after, 0) });
          }
          out.push(p);
          prev = p;
          prevStyle = style;
          const sect = child(child(c, "w:pPr"), "w:sectPr");
          if (sect !== undefined) {
            ends?.push({ at: out.length - 1, sect });
            const change = child(sect, "w:sectPrChange");
            if (change !== undefined)
              (p.ch ??= []).push(ctx.changes.rev("ins", change.a, "format").c);
          }
          break;
        }
        case "w:moveFromRangeStart":
        case "w:moveToRangeStart":
        case "w:moveFromRangeEnd":
        case "w:moveToRangeEnd":
          ctx.changes.moveRange(c.n.endsWith("Start"), c.a);
          break;
        case "w:tbl":
          ctx.blocks++;
          if (ctx.depth === 0) ctx.mathNodes = 0;
          prev = undefined;
          if (ctx.depth < MAX_NEST) out.push(table(c, ctx));
          else ctx.degraded.add("tables nested too deep");
          break;
        case "w:sdt":
          visit(child(c, "w:sdtContent")?.c ?? []);
          break;
        case "w:customXml":
        case "w:ins":
        case "w:del":
        case "w:moveFrom":
        case "w:moveTo":
          visit(c.c);
          break;
        case "mc:AlternateContent": {
          const pick = chooseAlternate(c);
          if (pick !== undefined) visit(pick.c);
          break;
        }
        case "w:altChunk":
          ctx.degraded.add("imported content (altChunk)");
          break;
        default:
          break;
      }
    }
  };
  visit(els);
  return out;
}
