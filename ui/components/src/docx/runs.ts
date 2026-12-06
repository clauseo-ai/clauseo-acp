// A paragraph's content: runs and what holds them (tracked changes, links, fields, content controls, smart tags),
// read into the model's inlines. A field shows its stored result, as Word prints it until fields are updated; its
// instructions are read only for a HYPERLINK's target. Pictures are asked for by part name and filled in after the
// walk; a picture the file links to outside itself is never fetched and stands as its words.
import { sameRev } from "./revs.ts";
import type { Ctx } from "./ctx.ts";
import { partOf } from "./ctx.ts";
import { cropOf, floatOf, vmlFloat } from "./anchor.ts";
import type { Float, Inline, Rev } from "./model.ts";
import { mergeRun, runFmt, type RP } from "./props.ts";
import { mathOf, MAX_NODES } from "./math.ts";
import { child, kids, textOf, type El } from "./xml.ts";

export type Frame = { instr: string; result: boolean; link?: string; page?: boolean };

/** A page-number field's instruction (PAGE, NUMPAGES, SECTIONPAGES) as the page fills it: which number, and the
 * format its \* switch asks for. */
function pageField(
  instr: string,
): { what: "page" | "numpages" | "sectionpages"; fmt?: string } | null {
  const m = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b(.*)$/i.exec(instr);
  if (m === null) return null;
  const what = m[1]!.toLowerCase() as "page" | "numpages" | "sectionpages";
  const sw = /\\\*\s*(\w+)/.exec(m[2] ?? "")?.[1];
  const fmt =
    sw === "roman"
      ? "lowerRoman"
      : sw === "ROMAN"
        ? "upperRoman"
        : sw === "alphabetic"
          ? "lowerLetter"
          : sw === "ALPHABETIC"
            ? "upperLetter"
            : undefined;
  return fmt === undefined ? { what } : { what, fmt };
}

export type Para = {
  rp: RP;
  out: Inline[];
  rev: Rev | undefined;
  link: string | undefined;
  frames: Frame[];
  /** Where a tracked change gave the paragraph another style: its runs' base look before it, and that look's format,
   * so Original draws each run as the old style made it. */
  wasRp?: RP;
  wasRf?: number;
  /** Every change id met in the paragraph, and the ids of inserted and deleted content. */
  ids: Set<number>;
  insIds: Set<number>;
  delIds: Set<number>;
  content: number;
  ins: number;
  del: number;
  /** The label of the note being walked, for its own w:footnoteRef. */
  noteLabel?: string;
};

const SAFE_LINK = /^(https?:|mailto:)/i;

/** A link target the view may offer: the web, mail, or a bookmark in the file; anything else is not a link. */
export function linkOf(target: string | undefined, anchor: string | undefined): string | undefined {
  if (anchor !== undefined && anchor !== "") return `#${anchor}`;
  if (target === undefined) return undefined;
  const t = target.trim();
  return SAFE_LINK.test(t) ? t.slice(0, 2048) : undefined;
}

/** The branch of an mc:AlternateContent this reader understands: a Choice that needs only what it reads, else the
 * Fallback. */
export function chooseAlternate(el: El): El | undefined {
  for (const c of kids(el, "mc:Choice")) {
    const needs = (c.a["Requires"] ?? "").split(/\s+/);
    if (
      needs.every((n) =>
        ["wps", "wpg", "w14", "w15", "wp14", "a14", "w16se", "w16cid", "w16"].includes(n),
      )
    )
      return c;
  }
  return child(el, "mc:Fallback");
}

const visible = (p: Para) => p.frames.every((f) => f.result);

function push(p: Para, x: Inline, ctx: Ctx): void {
  const rev = p.rev;
  if (
    rev !== undefined &&
    "rev" in x === false &&
    x.k !== "pm" &&
    x.k !== "bm" &&
    x.k !== "cref" &&
    x.k !== "box"
  )
    (x as { rev?: Rev }).rev = rev;
  if (x.k !== "pm" && x.k !== "bm" && x.k !== "cref") {
    p.content++;
    let inserted = false;
    let deleted = false;
    for (let r = (x as { rev?: Rev }).rev; r !== undefined; r = r.under) {
      p.ids.add(r.c);
      if (r.t === "ins" || r.t === "mt") {
        inserted = true;
        p.insIds.add(r.c);
      } else {
        deleted = true;
        p.delIds.add(r.c);
      }
    }
    if (inserted) p.ins++;
    if (deleted) p.del++;
  }
  if (x.k === "t" || x.k === "tab") {
    if (ctx.open.size > 0) x.cm = [...ctx.open].sort((a, b) => a - b);
    if (x.k === "t" && p.link !== undefined) x.link = p.link;
  }
  const last = p.out[p.out.length - 1];
  if (
    x.k === "t" &&
    last?.k === "t" &&
    last.f === x.f &&
    sameRev(last.rev, x.rev) &&
    last.link === x.link &&
    last.fc === x.fc &&
    last.fw === x.fw &&
    last.fb === x.fb &&
    String(last.cm) === String(x.cm)
  ) {
    last.x += x.x;
    return;
  }
  p.out.push(x);
}

function text(
  p: Para,
  s: string,
  f: number,
  ctx: Ctx,
  extra?: Partial<Extract<Inline, { k: "t" }>>,
): void {
  if (s === "" || !visible(p)) return;
  // a page-number field's stored result is whatever page Word last saw it on: the page fills it in instead
  if (p.frames.some((fr) => fr.page === true && fr.result)) return;
  // C0 controls other than tab and line breaks never reach the page
  const clean = withoutControls(s);
  if (clean === "") return;
  for (let r = p.rev; r !== undefined; r = r.under) ctx.changes.words(r, clean);
  push(p, { k: "t", x: clean, f, ...extra }, ctx);
}

const EMU = 9525;

function extentOf(el: El | undefined): [number, number] {
  const cx = Number(el?.a["cx"] ?? "0") / EMU;
  const cy = Number(el?.a["cy"] ?? "0") / EMU;
  return [
    Number.isFinite(cx) ? Math.min(cx, 4000) : 0,
    Number.isFinite(cy) ? Math.min(cy, 6000) : 0,
  ];
}

/** How a drawing stands: a float, a crop. */
type Place = { fl?: Float; crop?: [number, number, number, number] };

function image(
  p: Para,
  ctx: Ctx,
  rid: string | undefined,
  w: number,
  h: number,
  alt: string,
  at: Place = {},
): void {
  const rel = rid === undefined ? undefined : ctx.rels.get(rid);
  const img: Extract<Inline, { k: "img" }> = { k: "img", src: null, w, h, alt, ...at };
  if (rel !== undefined && !rel.external)
    ctx.images.push({ img, part: partOf(ctx.dir, rel.target) });
  else if (rel?.external) ctx.degraded.add("linked picture");
  push(p, img, ctx);
}

function graphic(p: Para, el: El, ctx: Ctx, w: number, h: number, alt: string, fl?: Float): void {
  const at = fl === undefined ? {} : { fl };
  for (const c of kids(el)) {
    switch (c.n) {
      case "pic:pic": {
        const fill = child(c, "pic:blipFill");
        const blip = child(fill, "a:blip");
        const embed = blip?.a["r:embed"];
        if (embed === undefined && blip?.a["r:link"] !== undefined)
          ctx.degraded.add("linked picture");
        const crop = cropOf(fill);
        image(p, ctx, embed, w, h, alt, crop === undefined ? at : { ...at, crop });
        break;
      }
      case "wps:wsp": {
        const box = child(child(c, "wps:txbx"), "w:txbxContent");
        if (box !== undefined) textBox(p, box, ctx, w, h, fl);
        break;
      }
      case "wpg:wgp":
      case "wpg:grpSp":
      case "a:graphicData":
        graphic(p, c, ctx, w, h, alt, fl);
        break;
      case "mc:AlternateContent": {
        const pick = chooseAlternate(c);
        if (pick !== undefined) graphic(p, pick, ctx, w, h, alt, fl);
        break;
      }
      default:
        if (c.n.endsWith(":chart") || c.n.endsWith("chart")) {
          ctx.degraded.add("chart");
          object(p, ctx, "chart", c.a["r:id"], w, h, alt, fl);
        } else if (c.n.startsWith("dgm:") || c.n.endsWith(":relIds")) {
          ctx.degraded.add("SmartArt");
          object(p, ctx, "diagram", c.a["r:dm"], w, h, alt, fl);
        }
        break;
    }
  }
}

/** A chart or diagram's placeholder; its part is read after the walk for its title and words. */
function object(
  p: Para,
  ctx: Ctx,
  what: "chart" | "diagram",
  rid: string | undefined,
  w: number,
  h: number,
  alt: string,
  fl: Float | undefined,
): void {
  const obj: Extract<Inline, { k: "obj" }> = {
    k: "obj",
    what,
    title: alt,
    words: [],
    w,
    h,
    ...(fl !== undefined && { fl }),
  };
  const rel = rid === undefined ? undefined : ctx.rels.get(rid);
  if (rel !== undefined && !rel.external)
    ctx.objects.push({ obj, part: partOf(ctx.dir, rel.target) });
  push(p, obj, ctx);
}

function placeholder(p: Para, ctx: Ctx, x: string): void {
  push(p, { k: "ph", x, f: ctx.fmt(runFmt(p.rp, ctx.styles.theme)) }, ctx);
}

function textBox(
  p: Para,
  content: El,
  ctx: Ctx,
  w: number | null,
  h?: number,
  fl?: Float | null,
): void {
  if (ctx.depth >= 12) return;
  ctx.depth++;
  const blocks = ctx.walkBlocks(content.c, ctx);
  ctx.depth--;
  push(
    p,
    { k: "box", blocks, w, ...(h !== undefined && h > 0 && { h }), ...(fl != null && { fl }) },
    ctx,
  );
}

function drawing(p: Para, el: El, ctx: Ctx): void {
  for (const d of kids(el)) {
    if (d.n !== "wp:inline" && d.n !== "wp:anchor") continue;
    const [w, h] = extentOf(child(d, "wp:extent"));
    const doc = child(d, "wp:docPr");
    const alt = (doc?.a["descr"] ?? doc?.a["title"] ?? "").slice(0, 300);
    const g = child(d, "a:graphic");
    if (g !== undefined)
      graphic(p, g, ctx, w, h, alt, d.n === "wp:anchor" ? floatOf(d, w) : undefined);
  }
}

const PT_PX = 4 / 3;

/** A VML shape's size from its style ("width:120pt;height:40pt"). */
function vmlSize(style: string | undefined): [number, number] {
  const get = (k: string) => {
    const m = new RegExp(`${k}:\\s*([\\d.]+)(pt|px|in)?`).exec(style ?? "");
    if (m === null) return 0;
    const v = Number(m[1]);
    return Math.min(m[2] === "in" ? v * 96 : m[2] === "px" ? v : v * PT_PX, 4000);
  };
  return [get("width"), get("height")];
}

function vml(p: Para, el: El, ctx: Ctx): void {
  for (const s of kids(el)) {
    if (s.n === "v:shape" || s.n === "v:rect" || s.n === "v:roundrect") {
      const [w, h] = vmlSize(s.a["style"]);
      const fl = vmlFloat(s.a["style"]);
      const data = child(s, "v:imagedata");
      if (data !== undefined)
        image(p, ctx, data.a["r:id"], w, h, data.a["o:title"] ?? "", fl === null ? {} : { fl });
      const box = child(child(s, "v:textbox"), "w:txbxContent");
      if (box !== undefined) textBox(p, box, ctx, w || null, h, fl);
    } else if (s.n === "v:group") vml(p, s, ctx);
  }
}

function note(p: Para, el: El, ctx: Ctx, kind: "foot" | "end", f: number): void {
  const id = el.a["w:id"] ?? "";
  const source = (kind === "foot" ? ctx.noteParts.foot : ctx.noteParts.end).get(id);
  const custom = el.a["w:customMarkFollows"] === "1" || el.a["w:customMarkFollows"] === "true";
  const n = ++ctx.noteCount[kind];
  const label = custom ? "" : kind === "foot" ? String(n) : romanLower(n);
  const index = ctx.notes.length;
  ctx.notes.push({ kind, label, blocks: [] });
  if (source !== undefined && ctx.depth < 12) {
    const place = ctx.changes.place;
    const part = ctx.changes.part;
    ctx.changes.place = "note";
    ctx.changes.part = `notes:${kind}`;
    ctx.depth++;
    const saved = ctx.noteLabel;
    ctx.noteLabel = label;
    ctx.notes[index]!.blocks = ctx.walkBlocks(source.c, ctx);
    ctx.noteLabel = saved;
    ctx.depth--;
    ctx.changes.place = place;
    ctx.changes.part = part;
  }
  if (!visible(p)) return;
  push(p, { k: "note", n: index, label, f }, ctx);
}

const romanLower = (n: number): string => {
  const t: [number, string][] = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let out = "";
  for (const [v, s] of t)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
};

/** One w:r. */
/** Whether Word draws a run here without its Hyperlink style: a link inside a table of contents (TOC) field, or
 * anything inside a page reference (PAGEREF). Measured in Word: other character styles and direct formatting still
 * apply there, and a cross reference (REF) or a HYPERLINK field keeps the Hyperlink style's look. */
const plainLink = (p: Para): boolean =>
  p.frames.some(
    (f) =>
      f.result &&
      (/^\s*PAGEREF\b/i.test(f.instr) || (p.link !== undefined && /^\s*TOC\b/i.test(f.instr))),
  );

function run(p: Para, r: El, ctx: Ctx): void {
  const rPr = child(r, "w:rPr");
  const rStyle = rPr === undefined ? undefined : child(rPr, "w:rStyle")?.a["w:val"];
  const styled = ctx.styles.run(
    p.rp,
    ctx.styles.isLink(rStyle) && plainLink(p) ? undefined : rStyle,
  );
  const rp = mergeRun(styled, rPr, ctx.styles.theme);
  const fmt = runFmt(rp, ctx.styles.theme);
  if (fmt.ff !== undefined) ctx.fonts.add(fmt.ff);
  if (fmt.ffcs !== undefined) ctx.fonts.add(fmt.ffcs);
  const f = ctx.fmt(fmt);
  let extra: { fc?: number; fw?: number; fb?: number } | undefined;
  const change = child(rPr, "w:rPrChange");
  // the paragraph's base before a change of its style, where there was one
  const before = { ...(p.wasRf !== undefined && { fb: p.wasRf }) };
  if (change !== undefined) {
    const rev = ctx.changes.rev("ins", change.a, "format");
    const old = child(change, "w:rPr");
    const oldStyled = ctx.styles.run(
      p.wasRp ?? p.rp,
      old === undefined ? undefined : child(old, "w:rStyle")?.a["w:val"],
    );
    extra = {
      fc: rev.c,
      fw: ctx.fmt(runFmt(mergeRun(oldStyled, old, ctx.styles.theme), ctx.styles.theme)),
      ...before,
    };
    p.ids.add(rev.c);
  } else if (p.wasRp !== undefined) {
    // its own formatting as it is, over the old style's: the look the paragraph's change of style takes back
    const oldStyled = ctx.styles.run(p.wasRp, rStyle);
    extra = {
      fw: ctx.fmt(runFmt(mergeRun(oldStyled, rPr, ctx.styles.theme), ctx.styles.theme)),
      ...before,
    };
  }
  for (const c of r.c) {
    if (typeof c === "string") continue;
    switch (c.n) {
      case "w:t":
      case "w:delText":
        text(p, textOf(c), f, ctx, extra);
        break;
      case "w:instrText":
      case "w:delInstrText": {
        const top = p.frames[p.frames.length - 1];
        if (top !== undefined && !top.result) top.instr += textOf(c);
        break;
      }
      case "w:fldChar": {
        const t = c.a["w:fldCharType"];
        if (t === "begin") {
          if (p.frames.length < 32) p.frames.push({ instr: "", result: false });
        } else if (t === "separate") {
          const top = p.frames[p.frames.length - 1];
          if (top !== undefined) {
            top.result = true;
            const pg = pageField(top.instr);
            if (pg !== null && visible(p)) {
              top.page = true;
              push(p, { k: "pg", ...pg, f }, ctx);
            }
            const link = hyperlinkInstr(top.instr);
            if (link !== undefined) {
              top.link = link;
              p.link = link;
            }
          }
        } else if (t === "end") {
          const top = p.frames.pop();
          if (top?.link !== undefined)
            p.link = [...p.frames].reverse().find((fr) => fr.link !== undefined)?.link;
        }
        break;
      }
      case "w:tab":
      case "w:ptab":
        if (visible(p)) push(p, { k: "tab", f }, ctx);
        break;
      case "w:br":
      case "w:cr": {
        if (!visible(p)) break;
        const type = c.a["w:type"];
        push(
          p,
          { k: "br", type: type === "page" ? "page" : type === "column" ? "column" : "line" },
          ctx,
        );
        break;
      }
      case "w:lastRenderedPageBreak":
        if (visible(p)) push(p, { k: "pm" }, ctx);
        break;
      case "w:noBreakHyphen":
        text(p, "‑", f, ctx, extra);
        break;
      case "w:softHyphen":
        text(p, "­", f, ctx, extra);
        break;
      case "w:sym": {
        // the character in its own font, as the file has it; the page draws it in that font where the computer
        // has it, and maps it only where it does not (render/symbols.ts)
        const raw = Number.parseInt(c.a["w:char"] ?? "", 16);
        const code = raw > 0 && raw < 0x100 ? raw + 0xf000 : raw;
        const font = c.a["w:font"];
        if (Number.isFinite(code) && code > 0 && code < 0x110000) {
          const sf = font === undefined ? f : ctx.fmt({ ...ctx.fmtOf(f), ff: font });
          if (font !== undefined) ctx.fonts.add(font);
          text(p, String.fromCodePoint(code), sf, ctx, extra);
        }
        break;
      }
      case "w:drawing":
        if (visible(p)) drawing(p, c, ctx);
        break;
      case "w:pict":
      case "w:object":
        if (visible(p)) vml(p, c, ctx);
        break;
      case "w:footnoteReference":
        note(p, c, ctx, "foot", f);
        break;
      case "w:endnoteReference":
        note(p, c, ctx, "end", f);
        break;
      case "w:footnoteRef":
      case "w:endnoteRef":
        if (ctx.noteLabel) text(p, ctx.noteLabel, f, ctx);
        break;
      case "w:commentReference": {
        // a comment with a range is drawn on its words; one without stands at its mark
        const cm = ctx.comments.get(c.a["w:id"] ?? "");
        if (cm !== undefined && !ctx.ranged.has(cm)) push(p, { k: "cref", cm }, ctx);
        break;
      }
      case "w:ruby": {
        // the base's runs as the paragraph's own, gathered apart; the ruby's words over them in their own look
        const out = p.out;
        p.out = [];
        inline(p, child(c, "w:rubyBase")?.c ?? [], ctx);
        const base = p.out;
        p.out = out;
        const rt = child(c, "w:rt");
        const words = kids(rt, "w:r")
          .flatMap((r) => kids(r, "w:t").map(textOf))
          .join("");
        const first = kids(rt, "w:r")[0];
        const look = runFmt(
          mergeRun(p.rp, child(first, "w:rPr"), ctx.styles.theme),
          ctx.styles.theme,
        );
        const ra = child(child(c, "w:rubyPr"), "w:rubyAlign")?.a["w:val"] ?? "center";
        const align =
          ra === "distributeLetter" || ra === "distributeSpace"
            ? "spread"
            : ra === "left"
              ? "start"
              : ra === "right"
                ? "end"
                : "center";
        if (base.length > 0 || words !== "")
          push(p, { k: "ruby", base, text: withoutControls(words), f: ctx.fmt(look), align }, ctx);
        break;
      }
      case "mc:AlternateContent": {
        const pick = chooseAlternate(c);
        if (pick !== undefined)
          run(p, { n: "w:r", a: r.a, c: rPr === undefined ? pick.c : [rPr, ...pick.c] }, ctx);
        break;
      }
      default:
        break;
    }
  }
}

/** A HYPERLINK field's target: its URL, or its \l bookmark. */
function hyperlinkInstr(instr: string): string | undefined {
  const m = /^\s*HYPERLINK\s+(.*)$/i.exec(instr);
  if (m === null) return undefined;
  const args = m[1] ?? "";
  const anchor = /\\l\s+"([^"]*)"/.exec(args)?.[1];
  const url = /^"([^"]*)"/.exec(args.trim())?.[1];
  return linkOf(url, anchor);
}

function withRev(p: Para, rev: Rev, els: readonly (El | string)[], ctx: Ctx): void {
  const saved = p.rev;
  // a change inside another keeps it: the stack, innermost first, is what each view is drawn from
  p.rev = saved === undefined ? rev : { ...rev, under: saved };
  inline(p, els, ctx);
  p.rev = saved;
}

/** A C0 control character other than tab, line feed and carriage return. */
const isControl = (c: number) => c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d;

/** `s` without its C0 controls; `s` itself, unscanned twice, when it has none (nearly always). */
function withoutControls(s: string): string {
  for (let i = 0; i < s.length; i++) {
    if (!isControl(s.charCodeAt(i))) continue;
    let out = s.slice(0, i);
    for (let j = i + 1; j < s.length; j++) if (!isControl(s.charCodeAt(j))) out += s[j];
    return out;
  }
  return s;
}

/** An equation as MathML (math.ts); one that can't be read so stays as its words, set apart. */
function math(p: Para, el: El, ctx: Ctx): void {
  // the equations of a top-level block (a paragraph, a table, what boxes it holds) share one budget of nodes: the page
  // builds a block at once
  const drawn = mathOf(el, MAX_NODES - ctx.mathNodes);
  if (drawn !== null) {
    ctx.mathNodes += drawn.nodes;
    push(
      p,
      { k: "math", m: drawn.m, display: drawn.display, f: ctx.fmt(runFmt(p.rp, ctx.styles.theme)) },
      ctx,
    );
    return;
  }
  const parts: string[] = [];
  const walk = (e: El) => {
    for (const c of e.c) {
      if (typeof c === "string") continue;
      if (c.n === "m:t") parts.push(textOf(c));
      else walk(c);
    }
  };
  walk(el);
  ctx.degraded.add("equation");
  if (parts.length > 0) placeholder(p, ctx, parts.join(""));
}

/** A paragraph's inline content. */
export function inline(p: Para, els: readonly (El | string)[], ctx: Ctx): void {
  for (const c of els) {
    if (typeof c === "string") continue;
    switch (c.n) {
      case "w:r":
        run(p, c, ctx);
        break;
      case "w:ins":
        withRev(p, ctx.changes.rev("ins", c.a), c.c, ctx);
        break;
      case "w:del":
        withRev(p, ctx.changes.rev("del", c.a), c.c, ctx);
        break;
      case "w:moveFrom":
        withRev(p, ctx.changes.rev("mf", c.a), c.c, ctx);
        break;
      case "w:moveTo":
        withRev(p, ctx.changes.rev("mt", c.a), c.c, ctx);
        break;
      case "w:hyperlink": {
        const rel = ctx.rels.get(c.a["r:id"] ?? "");
        const saved = p.link;
        p.link = linkOf(rel?.external ? rel.target : undefined, c.a["w:anchor"]) ?? saved;
        inline(p, c.c, ctx);
        p.link = saved;
        break;
      }
      case "w:fldSimple": {
        const pg = pageField(c.a["w:instr"] ?? "");
        if (pg !== null) {
          if (visible(p))
            push(p, { k: "pg", ...pg, f: ctx.fmt(runFmt(p.rp, ctx.styles.theme)) }, ctx);
          break;
        }
        const saved = p.link;
        p.link = hyperlinkInstr(c.a["w:instr"] ?? "") ?? saved;
        inline(p, c.c, ctx);
        p.link = saved;
        break;
      }
      case "w:sdt":
        inline(p, child(c, "w:sdtContent")?.c ?? [], ctx);
        break;
      case "w:smartTag":
      case "w:customXml":
      case "w:dir":
      case "w:bdo":
        inline(p, c.c, ctx);
        break;
      case "w:bookmarkStart": {
        const name = c.a["w:name"];
        if (name !== undefined && name !== "_GoBack") push(p, { k: "bm", name }, ctx);
        break;
      }
      case "w:moveFromRangeStart":
      case "w:moveToRangeStart":
        ctx.changes.moveRange(true, c.a);
        break;
      case "w:moveFromRangeEnd":
      case "w:moveToRangeEnd":
        ctx.changes.moveRange(false, c.a);
        break;
      case "w:commentRangeStart": {
        const cm = ctx.comments.get(c.a["w:id"] ?? "");
        if (cm !== undefined) {
          ctx.open.add(cm);
          ctx.ranged.add(cm);
        }
        break;
      }
      case "w:commentRangeEnd": {
        const cm = ctx.comments.get(c.a["w:id"] ?? "");
        if (cm !== undefined) ctx.open.delete(cm);
        break;
      }
      case "m:oMath":
      case "m:oMathPara":
        math(p, c, ctx);
        break;
      case "mc:AlternateContent": {
        const pick = chooseAlternate(c);
        if (pick !== undefined) inline(p, pick.c, ctx);
        break;
      }
      default:
        break;
    }
  }
}
