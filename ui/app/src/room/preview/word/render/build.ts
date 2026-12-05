// The page's elements, built straight from the model: a block at a time, so the view can build a long file across
// frames and swap one block for another on a reload. Words go in as text nodes and nothing else: no markup string is
// ever parsed, and the file's own text can't become an element. Looks are set through each element's style object
// (CSSOM), which the app's CSP allows, never as a style attribute or a sheet. Tracked changes, comments, links, notes
// and page marks are classes and data attributes the view's sheet and code read; the three views differ in the sheet
// alone, apart from the few runs whose formatting changed.
import { sameRev } from "@clauseo/components/docx/revs.ts";
import type { MathNode } from "@clauseo/components/docx/math.ts";
import type {
  Block,
  Doc,
  Inline,
  Para,
  ParaFmt,
  Rev,
  RunFmt,
  Table,
} from "@clauseo/components/docx/model.ts";
import { cropped, floatAs } from "./float.ts";
import type { FontMap } from "./fonts.ts";
import { isSymbolFont, symbolText } from "./symbols.ts";

export type Env = {
  doc: Doc;
  /** The look of the paragraph being built, for a float's offsets inside it; set as each paragraph starts. */
  pfNow: ParaFmt;
  fonts: FontMap;
  /** Each change's ink (an index into the view's author colours), and whether it is Clauseo's own. */
  ink: (change: number) => number;
  own: (change: number) => boolean;
  /** A change's first w:id: what the host names it by (data-r, data-ids, data-mark). */
  wid: (change: number) => number;
  /** A change's key (model.ts's Change.key): what the view names it by on the page (data-c, data-cs, data-ck), the
   * same across reloads, so a block kept from the drawing before still names its changes rightly. */
  key: (change: number) => string;
  /** The words the page itself writes, in the display's language. */
  say: PageWords;
  /** Text's width in px in a CSS font, for words at a character scale; 0 where the window can't measure. */
  measure: (font: string, text: string) => number;
  /** Opens the file in Word, from a chart's or diagram's placeholder; null where the host offers none. */
  openInWord: (() => void) | null;
};

/** The few words the page writes into the document: a picture's and an object's placeholders. */
export type PageWords = {
  picture: string;
  chart: string;
  diagram: string;
  open: string;
};

type Css = readonly (readonly [string, string])[];

const UNDERLINE: Readonly<Record<string, string>> = {
  double: "double",
  dotted: "dotted",
  dottedHeavy: "dotted",
  dash: "dashed",
  dashedHeavy: "dashed",
  dashLong: "dashed",
  dotDash: "dashed",
  wave: "wavy",
  wavyHeavy: "wavy",
  wavyDouble: "wavy",
};

/** A run look as CSS, whole. */
function runCss(f: RunFmt, env: Env): Map<string, string> {
  const m = new Map<string, string>();
  m.set("font-family", env.fonts.stack(f.ff, f.ffcs));
  const sz = f.sz ?? 13.333;
  m.set("font-size", `${f.va === undefined ? sz : sz * 0.65}px`);
  // a face named by its weight ("Helvetica Light") drawn as its family at that weight, bold over it
  const named = env.fonts.weight(f.ff);
  m.set("font-weight", f.b ? String(Math.max(700, named ?? 0)) : String(named ?? 400));
  m.set("font-style", f.i ? "italic" : "normal");
  const lines: string[] = [];
  if (f.u !== undefined) lines.push("underline");
  if (f.s || f.ds) lines.push("line-through");
  m.set("text-decoration-line", lines.length === 0 ? "none" : lines.join(" "));
  m.set(
    "text-decoration-style",
    f.ds ? "double" : f.u !== undefined ? (UNDERLINE[f.u] ?? "solid") : "solid",
  );
  m.set("text-decoration-thickness", f.u === "thick" || f.u?.endsWith("Heavy") ? "2px" : "auto");
  m.set("text-decoration-color", f.uc ?? "currentcolor");
  m.set("text-transform", f.caps ? "uppercase" : "none");
  m.set("font-variant-caps", f.sc ? "small-caps" : "normal");
  m.set("color", f.col ?? "#000000");
  m.set("background-color", f.bg ?? "transparent");
  m.set(
    "vertical-align",
    f.va === "sup"
      ? "super"
      : f.va === "sub"
        ? "sub"
        : f.pos !== undefined
          ? `${f.pos}px`
          : "baseline",
  );
  m.set("letter-spacing", f.sp !== undefined ? `${f.sp}px` : "normal");
  m.set("display", f.hide ? "none" : "inline");
  if (f.rtl) m.set("direction", "rtl");
  // Word's effects, as near as type on a white page allows: outline hollow, a shadow below and right, emboss raised
  // (light above, shade below), engrave pressed in (the other way round); the words keep their colour so they stay
  // readable, where Word's emboss turns them white
  if (f.outline) {
    m.set("-webkit-text-stroke", "0.7px currentcolor");
    m.set("-webkit-text-fill-color", "#ffffff");
  }
  const shadows: string[] = [];
  if (f.shadow) shadows.push("1.5px 1.5px 0 rgba(0,0,0,.3)");
  if (f.emboss) shadows.push("-1px -1px 0 rgba(255,255,255,.9)", "1px 1px 0 rgba(0,0,0,.35)");
  if (f.imprint) shadows.push("1px 1px 0 rgba(255,255,255,.9)", "-1px -1px 0 rgba(0,0,0,.35)");
  if (shadows.length > 0) m.set("text-shadow", shadows.join(", "));
  if (f.em !== undefined) {
    m.set(
      "text-emphasis-style",
      f.em === "comma" ? "filled sesame" : f.em === "circle" ? "open circle" : "filled dot",
    );
    m.set("text-emphasis-position", f.em === "underDot" ? "under right" : "over right");
  }
  return m;
}

const cache = new WeakMap<Env, Map<string, Css>>();

/** What a paragraph leaves to its runs: decorations, a run's background and Word's text effects never sit on the
 * paragraph, since a run inside can't take an ancestor's underline away, and a shadow or outline would pass down to
 * every run. Their values with nothing set. */
const RUN_ONLY: ReadonlyMap<string, string> = new Map([
  ["text-decoration-line", "none"],
  ["text-decoration-style", "solid"],
  ["text-decoration-thickness", "auto"],
  ["text-decoration-color", "currentcolor"],
  ["background-color", "transparent"],
  ["display", "inline"],
  ["text-shadow", "none"],
  ["-webkit-text-stroke", "0"],
  ["-webkit-text-fill-color", "currentcolor"],
  ["text-emphasis-style", "none"],
  ["text-emphasis-position", "over right"],
]);

/** The CSS that turns look `base` into look `f`: the properties that differ, so a run sets only what it changes. */
function diff(env: Env, base: number, f: number): Css {
  let m = cache.get(env);
  if (m === undefined) {
    m = new Map();
    cache.set(env, m);
  }
  const key = `${base}:${f}`;
  let css = m.get(key);
  if (css === undefined) {
    const a = runCss(env.doc.fmts[base] ?? {}, env);
    for (const [k, v] of RUN_ONLY) a.set(k, v);
    const b = runCss(env.doc.fmts[f] ?? {}, env);
    css = [...b].filter(([k, v]) => a.get(k) !== v);
    m.set(key, css);
  }
  return css;
}

export const apply = (el: HTMLElement, css: Css) => {
  for (const [k, v] of css) el.style.setProperty(k, v);
};

/** The paragraph's own line height: Word's single line of its face, times its spacing. */
function lineHeight(pf: ParaFmt, env: Env): string {
  const f = env.doc.fmts[pf.rf] ?? {};
  const single = env.fonts.line(f.ff);
  if (pf.lh === undefined) return String(single);
  if (pf.lhExact) return `${pf.lh}px`;
  if (pf.lhMin) return `${Math.max(pf.lh, (f.sz ?? 13.333) * single)}px`;
  return String(pf.lh * single);
}

const side = (s: { w: number; s: string; c: string } | undefined) =>
  s === undefined ? "none" : `${s.w}px ${s.s} ${s.c}`;

type Box = Para["box"];

/** A paragraph's own look. A bordered paragraph is drawn as Word draws its box: the spacing before and after falls
 * outside the border (margins), the border's own distance inside it, and in a run of paragraphs boxed together
 * (`box`) the top border goes above the first, the bottom below the last, and only the between border in between. */
function paraCss(el: HTMLElement, pf: ParaFmt, env: Env, box: Box): void {
  const s = el.style;
  if (pf.ml) s.setProperty("margin-left", `${pf.ml}px`);
  if (pf.mr) s.setProperty("margin-right", `${pf.mr}px`);
  if (pf.ti) s.setProperty("text-indent", `${pf.ti}px`);
  const bd = pf.bd !== undefined && Object.keys(pf.bd).length > 0 ? pf.bd : undefined;
  const opens = box === undefined || box === "first";
  const closes = box === undefined || box === "last";
  const top = bd === undefined ? undefined : opens ? bd.t : bd.between;
  const bottom = bd === undefined || !closes ? undefined : bd.b;
  if (pf.mt) s.setProperty(bd !== undefined && opens ? "margin-top" : "padding-top", `${pf.mt}px`);
  if (pf.mb)
    s.setProperty(bd !== undefined && closes ? "margin-bottom" : "padding-bottom", `${pf.mb}px`);
  if (pf.align) s.setProperty("text-align", pf.align);
  if (pf.rtl) s.setProperty("direction", "rtl");
  if (pf.bg) s.setProperty("background-color", pf.bg);
  if (bd !== undefined) {
    s.setProperty("border-top", side(top));
    s.setProperty("border-bottom", side(bottom));
    s.setProperty("border-left", side(bd.l));
    s.setProperty("border-right", side(bd.r));
    // the border's distance from the words, inside the box (added to any spacing that is inside it too)
    if (top?.p) s.setProperty("padding-top", `${top.p + (opens ? 0 : (pf.mt ?? 0))}px`);
    if (bottom?.p) s.setProperty("padding-bottom", `${bottom.p}px`);
  }
  s.setProperty("line-height", lineHeight(pf, env));
  for (const [k, v] of runCss(env.doc.fmts[pf.rf] ?? {}, env))
    if (!RUN_ONLY.has(k)) s.setProperty(k, v);
}

const REV_CLASS: Readonly<Record<Rev["t"], string>> = {
  ins: "r-ins",
  del: "r-del",
  mt: "r-mt",
  mf: "r-mf",
};

/** The marks of a stack of changes, one inside another as they nest: the outermost to place, the innermost to fill.
 * Each change has its own element, so each can be the change in hand and each view hides what it leaves out. */
function revWrap(rev: Rev, env: Env): { outer: HTMLElement; inner: HTMLElement } {
  let outer: HTMLElement | null = null;
  let inner: HTMLElement | null = null;
  for (let r: Rev | undefined = rev; r !== undefined; r = r.under) {
    const w = document.createElement(r.t === "ins" || r.t === "mt" ? "ins" : "del");
    w.className = REV_CLASS[r.t];
    if (r.c >= 0) {
      // the change's key (data-c) for the view's own lookups; its w:id (data-r) for the host's
      w.dataset["c"] = env.key(r.c);
      w.dataset["r"] = String(env.wid(r.c));
      w.dataset["a"] = String(env.ink(r.c));
    }
    if (outer !== null) w.append(outer);
    inner ??= w;
    outer = w;
  }
  return { outer: outer!, inner: inner! };
}

/** A run's words as drawn: a symbol font's characters drawn in it, or mapped where the computer lacks it. */
function wordsOf(text: string, f: number, env: Env, bullet = false): string {
  const ff = env.doc.fmts[f]?.ff;
  return ff !== undefined && isSymbolFont(ff) ? symbolText(text, ff, env.fonts.has, bullet) : text;
}

/** Words at a character scale (w:w): each word drawn narrower or wider in place, the space it takes made to match,
 * so the line breaks near where Word's does; the spaces between stay words, so the line can still break there. */
function scaled(span: HTMLElement, words: string, k: number, f: number, env: Env): void {
  const css = runCss(env.doc.fmts[f] ?? {}, env);
  const font = `${css.get("font-style") ?? "normal"} ${css.get("font-weight") ?? "400"} ${css.get("font-size") ?? "13.333px"} ${css.get("font-family") ?? "serif"}`;
  for (const piece of words.split(/(\s+)/)) {
    if (piece === "") continue;
    if (/^\s+$/.test(piece)) {
      span.append(piece);
      continue;
    }
    const w = document.createElement("span");
    w.className = "wsc";
    w.style.setProperty("transform", `scaleX(${k})`);
    const natural = env.measure(font, piece);
    if (natural > 0) w.style.setProperty("margin-right", `${((k - 1) * natural).toFixed(2)}px`);
    w.append(piece);
    span.append(w);
  }
}

/** A run's words: a text node where it looks as its paragraph does, else a span (always one where the paragraph's
 * size gave way, `sized`, so the words keep it). */
function textEl(
  x: Extract<Inline, { k: "t" | "ph" }>,
  base: number,
  env: Env,
  sized = false,
): Node {
  const css = diff(env, base, x.f);
  const words = wordsOf(x.x, x.f, env);
  const scale = env.doc.fmts[x.f]?.w;
  const plain =
    !sized &&
    css.length === 0 &&
    scale === undefined &&
    x.k === "t" &&
    x.cm === undefined &&
    x.link === undefined &&
    x.fc === undefined;
  if (plain) return document.createTextNode(words);
  const span = document.createElement("span");
  apply(span, css);
  if (scale !== undefined && scale !== 100) scaled(span, words, scale / 100, x.f, env);
  else span.append(words);
  if (x.k === "ph") span.className = "wph";
  else {
    if (x.cm !== undefined)
      span.dataset["cm"] = x.cm.map((i) => env.doc.comments[i]?.id ?? "").join(" ");
    if (x.link !== undefined) {
      span.classList.add("wl");
      span.dataset["href"] = x.link;
      span.title = x.link.startsWith("#") ? "" : x.link;
    }
    if (x.fc !== undefined && x.fc >= 0) {
      span.classList.add("r-fmt");
      span.dataset["c"] = env.key(x.fc);
      span.dataset["r"] = String(env.wid(x.fc));
      span.dataset["a"] = String(env.ink(x.fc));
      if (x.fw !== undefined) span.dataset["fw"] = String(x.fw);
      span.dataset["fn"] = String(x.f);
      span.dataset["base"] = String(base);
    }
  }
  return span;
}

function inlineEl(x: Inline, base: number, env: Env, sized = false): Node | null {
  switch (x.k) {
    case "t":
    case "ph":
      return textEl(x, base, env, sized);
    case "tab": {
      const t = document.createElement("span");
      t.className = "wt";
      t.append("\t");
      apply(t, diff(env, base, x.f));
      if (x.cm !== undefined)
        t.dataset["cm"] = x.cm.map((i) => env.doc.comments[i]?.id ?? "").join(" ");
      return t;
    }
    case "br": {
      if (x.type === "line") return document.createElement("br");
      const f = document.createDocumentFragment();
      f.append(document.createElement("br"));
      const m = document.createElement("span");
      m.className = "wpm";
      // a column break moves on to the next column where the section is drawn in columns (word-view.css), and is a
      // page break in a section of one column, as in Word
      m.dataset["kind"] = x.type === "column" ? "column" : "break";
      f.append(m);
      return f;
    }
    case "pm": {
      const m = document.createElement("span");
      m.className = "wpm";
      m.dataset["kind"] = "rendered";
      return m;
    }
    case "img": {
      if (x.src === null) {
        const ph = document.createElement("span");
        ph.className = "wpic";
        ph.style.setProperty("width", `${Math.max(Math.min(x.w, 600), 60)}px`);
        ph.style.setProperty("height", `${Math.max(Math.min(x.h, 400), 24)}px`);
        ph.append(x.alt === "" ? env.say.picture : x.alt);
        if (x.fl !== undefined) floatAs(ph, x.fl, x.w, env.pfNow, env.doc.page);
        return ph;
      }
      const img = document.createElement("img");
      img.className = "wimg";
      img.alt = x.alt;
      img.decoding = "async";
      img.draggable = false;
      // its size from the file, held by its aspect ratio, so a narrowed page shrinks it without changing its shape
      if (x.w > 0) img.style.setProperty("width", `${x.w}px`);
      if (x.w > 0 && x.h > 0) img.style.setProperty("aspect-ratio", `${x.w} / ${x.h}`);
      img.src = x.src;
      const shown =
        x.crop === undefined || x.w <= 0 || x.h <= 0 ? img : cropped(img, x.crop, x.w, x.h);
      if (x.fl !== undefined) floatAs(shown, x.fl, x.w, env.pfNow, env.doc.page);
      return shown;
    }
    case "note": {
      const s = document.createElement("sup");
      s.className = "wnr";
      s.dataset["note"] = String(x.n);
      s.append(x.label === "" ? "*" : x.label);
      return s;
    }
    case "cref": {
      const id = env.doc.comments[x.cm]?.id;
      if (id === undefined) return null;
      const s = document.createElement("span");
      s.className = "wcr";
      s.dataset["cmAt"] = id;
      return s;
    }
    case "box": {
      const d = document.createElement("span");
      d.className = "wbox";
      if (x.w !== null && x.w > 0) d.style.setProperty("width", `${Math.min(x.w, 1200)}px`);
      if (x.h !== undefined && x.fl !== undefined)
        d.style.setProperty("min-height", `${Math.min(x.h, 2000)}px`);
      const outer = env.pfNow;
      for (const b of x.blocks) d.append(buildBlock(b, env));
      env.pfNow = outer;
      if (x.fl !== undefined) floatAs(d, x.fl, x.w ?? 0, outer, env.doc.page);
      return d;
    }
    case "bm": {
      const s = document.createElement("span");
      s.dataset["bm"] = x.name;
      return s;
    }
    case "obj":
      return objectEl(x, env);
    case "math":
      return mathEl(x.m, x.display);
    case "pg": {
      // a page number: render/pagination.ts fills it in once the page is laid out
      const span = document.createElement("span");
      span.className = "wpg";
      span.dataset["what"] = x.what;
      if (x.fmt !== undefined) span.dataset["fmt"] = x.fmt;
      apply(span, diff(env, base, x.f));
      return span;
    }
    case "ruby": {
      // the base as the paragraph's own runs (a changed one in its change's mark), the ruby's words over it
      const r = document.createElement("ruby");
      r.dataset["align"] = x.align;
      for (const b of x.base) {
        const node = inlineEl(b, base, env);
        if (node === null) continue;
        const rev = "rev" in b ? b.rev : undefined;
        if (rev === undefined) r.append(node);
        else {
          const w = revWrap(rev, env);
          w.inner.append(node);
          r.append(w.outer);
        }
      }
      const rt = document.createElement("rt");
      apply(rt, diff(env, base, x.f));
      rt.append(x.text);
      r.append(rt);
      return r;
    }
  }
}

const MATHML = "http://www.w3.org/1998/Math/MathML";

/** An equation, built element by element from its MathML tree (docx/math.ts): never parsed from markup. */
function mathEl(m: MathNode, display: boolean): Element {
  const make = (n: MathNode): Element => {
    const el = document.createElementNS(MATHML, n.t);
    for (const [k, v] of Object.entries(n.a ?? {})) el.setAttribute(k, v);
    if (n.x !== undefined) el.append(n.x);
    for (const c of n.c ?? []) el.append(make(c));
    return el;
  };
  const root = document.createElementNS(MATHML, "math");
  root.setAttribute("class", "wmath");
  if (display) {
    root.setAttribute("display", "block");
    root.setAttribute("displaystyle", "true");
  }
  root.append(make(m));
  return root;
}

/** A chart's or diagram's placeholder: its size in the file, what it is, its title and words, and Open in Word. */
function objectEl(x: Extract<Inline, { k: "obj" }>, env: Env): HTMLElement {
  const d = document.createElement("span");
  d.className = "wobj";
  d.dataset["what"] = x.what;
  d.setAttribute("role", "group");
  const kind = x.what === "chart" ? env.say.chart : env.say.diagram;
  d.setAttribute("aria-label", x.title === "" ? kind : `${kind}: ${x.title}`);
  if (x.w > 0) d.style.setProperty("width", `${Math.min(x.w, 1200)}px`);
  if (x.h > 0) d.style.setProperty("min-height", `${Math.min(x.h, 1600)}px`);
  const k = document.createElement("span");
  k.className = "wobj-kind";
  k.append(kind);
  d.append(k);
  if (x.title !== "") {
    const t = document.createElement("span");
    t.className = "wobj-title";
    t.append(x.title);
    d.append(t);
  }
  if (x.words.length > 0) {
    const w = document.createElement("span");
    w.className = "wobj-words";
    w.append(x.words.join(" · "));
    d.append(w);
  }
  const open = env.openInWord;
  if (open !== null) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "wobj-open";
    b.append(env.say.open);
    b.addEventListener("click", () => open());
    d.append(b);
  }
  if (x.fl !== undefined) floatAs(d, x.fl, x.w, env.pfNow, env.doc.page);
  return d;
}

/** The size of a paragraph's smallest words (superscripts aside), where it is below the paragraph's own: null else. */
function smallest(p: Para, pf: ParaFmt, env: Env): number | null {
  const size = (f: number) => env.doc.fmts[f]?.sz ?? 13.333;
  const own = size(pf.rf);
  let lo = own;
  for (const x of p.r)
    if ((x.k === "t" || x.k === "tab") && env.doc.fmts[x.f]?.va === undefined)
      lo = Math.min(lo, size(x.f));
  return lo < own - 0.01 ? lo : null;
}

const giveWay = (el: HTMLElement) => {
  el.style.setProperty("--wfs", el.style.getPropertyValue("font-size"));
  el.style.setProperty("font-size", `${el.dataset["lo"]}px`);
};

function paragraph(p: Para, env: Env): HTMLElement {
  const el = document.createElement("div");
  el.className = "wp";
  const pf = env.doc.pfmts[p.pf] ?? { rf: 0 };
  env.pfNow = pf;
  if (p.box !== undefined) el.dataset["box"] = p.box;
  paraCss(el, pf, env, p.box);
  // words all smaller than the paragraph's own size: Word sets each line by the words on it and the last by its mark,
  // so the paragraph's own size gives way (CSS would hold every line to it), kept for what it holds through --wfs
  const lo = smallest(p, pf, env);
  if (lo !== null) {
    el.dataset["lo"] = String(lo);
    giveWay(el);
  }
  if (pf.lvl !== undefined) {
    el.setAttribute("role", "heading");
    el.setAttribute("aria-level", String(Math.min(pf.lvl + 1, 6)));
  }
  if (pf.ml) el.style.setProperty("--ml", `${pf.ml}px`);
  if (pf.tabs !== undefined) el.dataset["tabs"] = JSON.stringify(pf.tabs);
  if (p.pageBefore) el.dataset["page"] = "";
  if (p.gone !== undefined) el.dataset["gone"] = p.gone;
  if (p.join !== undefined) el.dataset["join"] = p.join;
  if (p.pfw !== undefined) {
    el.dataset["pfw"] = String(p.pfw);
    el.dataset["pfn"] = String(p.pf);
  }
  const changes = p.ch ?? [];
  if (changes.length > 0) {
    el.dataset["ch"] = String(env.ink(changes[0]!));
    if (changes.some(env.own)) el.dataset["own"] = "";
    el.dataset["ids"] = changes.map(env.wid).join(" ");
    el.dataset["cs"] = changes.map(env.key).join(" ");
  }
  // the mark's changes, every one where they nest (inserted, then deleted)
  const marks: number[] = [];
  for (let r = p.mark; r !== undefined; r = r.under) if (r.c >= 0) marks.push(r.c);
  if (marks.length > 0) {
    el.dataset["mark"] = marks.map(env.wid).join(" ");
    el.dataset["ck"] = marks.map(env.key).join(" ");
  }
  if (p.num !== undefined) {
    const n = document.createElement("span");
    n.className = "wn";
    const { c, f, o } = p.num.text;
    const space = p.num.suff === "space" ? " " : "";
    const said = (t: string) => wordsOf(t, p.num!.rf, env, true) + space;
    if (c !== null) n.dataset["c"] = said(c);
    if (f !== null) n.dataset["f"] = said(f);
    if (o !== null) n.dataset["o"] = said(o);
    apply(n, diff(env, pf.rf, p.num.rf));
    el.append(n);
    // in a hanging indent the number fills the hang and the words start at the indent, as Word's tab there sets them:
    // a width CSS can give without measuring
    if (p.num.suff === "tab" && pf.ti !== undefined && pf.ti < 0) {
      n.classList.add("wnh");
      n.style.setProperty("min-width", `${-pf.ti}px`);
    } else if (p.num.suff === "tab") {
      const t = document.createElement("span");
      t.className = "wt wn-tab";
      t.append("\t");
      el.append(t);
    }
  }
  let wrap: HTMLElement | null = null;
  let wrapRev: Rev | undefined;
  for (const x of p.r) {
    const node = inlineEl(x, pf.rf, env, lo !== null);
    if (node === null) continue;
    const rev = "rev" in x ? x.rev : undefined;
    if (rev === undefined) {
      wrap = null;
      wrapRev = undefined;
      el.append(node);
      continue;
    }
    if (wrap === null || !sameRev(wrapRev, rev)) {
      const w = revWrap(rev, env);
      wrap = w.inner;
      wrapRev = rev;
      el.append(w.outer);
    }
    wrap.append(node);
  }
  // the paragraph mark: it holds the line's height when the paragraph is empty, as Word's mark does; beside words it
  // adds nothing to their line's height (measured in Word: a 9 pt line under a 10 pt mark stands 9 pt high)
  const mark = document.createElement("span");
  mark.className = "wm";
  const worded = p.r.some((x) => (x.k === "t" && x.x !== "") || x.k === "tab");
  const markCss = diff(env, pf.rf, p.mf ?? pf.rf);
  apply(mark, worded ? markCss.filter(([k]) => k !== "font-size") : markCss);
  if (worded && lo !== null) mark.style.setProperty("font-size", `${lo}px`);
  el.append(mark);
  // pictures and boxes wrapped to a side or on a line of their own stand from the top of their paragraph
  const lifted = [...el.querySelectorAll<HTMLElement>(":scope .wfl")].filter(
    (f) =>
      f.dataset["wrap"] !== "behind" && f.dataset["wrap"] !== "front" && f.closest(".wp") === el,
  );
  if (lifted.length > 0) el.prepend(...lifted);
  // a bar tab stop is a line down the paragraph at its place
  for (const t of pf.tabs ?? []) {
    if (t.align !== "bar") continue;
    const bar = document.createElement("span");
    bar.className = "wbar";
    bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("left", `${t.pos - (pf.ml ?? 0)}px`);
    el.append(bar);
  }
  return el;
}

function table(t: Table, env: Env): HTMLElement {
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
  for (const row of t.rows) {
    const tr = document.createElement("tr");
    if (row.h !== undefined) tr.style.setProperty("height", `${row.h}px`);
    if (row.rev !== undefined && row.rev.c >= 0) {
      tr.className = row.rev.t === "del" ? "r-row-del" : "r-row-ins";
      tr.dataset["c"] = env.key(row.rev.c);
      tr.dataset["r"] = String(env.wid(row.rev.c));
      tr.dataset["a"] = String(env.ink(row.rev.c));
    }
    for (const cell of row.cells) {
      if (cell.rs === 0) continue;
      const td = document.createElement("td");
      if (cell.cs > 1) td.colSpan = cell.cs;
      if (cell.rs > 1) td.rowSpan = cell.rs;
      const [pt, pr, pb, pl] = cell.pad ?? t.pad;
      td.style.setProperty("padding", `${pt}px ${pr}px ${pb}px ${pl}px`);
      if (cell.bg) td.style.setProperty("background-color", cell.bg);
      td.style.setProperty("border-top", side(cell.bd?.t));
      td.style.setProperty("border-bottom", side(cell.bd?.b));
      td.style.setProperty("border-left", side(cell.bd?.l));
      td.style.setProperty("border-right", side(cell.bd?.r));
      if (cell.va) td.style.setProperty("vertical-align", cell.va);
      if (row.h !== undefined && row.hExact) {
        // an exact row's height holds whatever its cells hold, as Word cuts them off
        const box = document.createElement("div");
        box.className = "wcell";
        box.style.setProperty("height", `${Math.max(row.h - pt - pb, 1)}px`);
        for (const b of cell.blocks) box.append(buildBlock(b, env));
        td.append(box);
      } else for (const b of cell.blocks) td.append(buildBlock(b, env));
      tr.append(td);
    }
    body.append(tr);
  }
  el.append(body);
  return el;
}

/** One block's element. */
export function buildBlock(b: Block, env: Env): HTMLElement {
  return b.k === "p" ? paragraph(b, env) : table(b, env);
}

/** The look a run with a formatting change has in a view: its look now, or (Original) the look before the change. */
export function restyle(el: HTMLElement, env: Env, original: boolean): void {
  const base = Number(el.dataset["base"]);
  const f = Number(original ? el.dataset["fw"] : el.dataset["fn"]);
  if (Number.isFinite(base) && Number.isFinite(f)) apply(el, diff(env, base, f));
}

/** A paragraph whose own formatting changed, in a view. */
export function repara(el: HTMLElement, env: Env, original: boolean): void {
  const f = Number(original ? el.dataset["pfw"] : el.dataset["pfn"]);
  const pf = env.doc.pfmts[f];
  if (pf === undefined) return;
  // every look of the other view goes, borders and line spacing too: only paraCss sets a paragraph's style
  el.style.cssText = "";
  paraCss(el, pf, env, el.dataset["box"] as Box);
  if (el.dataset["lo"] !== undefined) giveWay(el);
}
