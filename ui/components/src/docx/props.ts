// Run and paragraph properties as OOXML states them, merged layer by layer (document defaults, the style chain, the
// numbering level, direct formatting) and turned into the model's looks. Direct formatting sets a toggle outright.
// A style level (a paragraph style's based-on chain, a character style's) is resolved on its own, each later style
// setting what it states, and a toggle it sets on then flips what the level below gave (ECMA-376 17.7.3), as Word
// draws it: a heading based on a bold heading that sets bold again is bold; a bold character style in a bold
// paragraph style is not.
import type { Borders, ParaFmt, RunFmt, Side, TabStop } from "./model.ts";
import { child, kids, val, type El } from "./xml.ts";

/** Twips to px. */
export const tw = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n / 15 : undefined;
};

/** An on/off property: present and not "0", "false" or "off". */
const on = (el: El | undefined): boolean | undefined => {
  if (el === undefined) return undefined;
  const v = el.a["w:val"];
  return !(v === "0" || v === "false" || v === "off" || v === "none");
};

export type Theme = {
  major: Record<string, string>;
  minor: Record<string, string>;
  colors: Record<string, string>;
};

export const NO_THEME: Theme = { major: {}, minor: {}, colors: {} };

/** Raw run properties. */
export type RP = {
  ascii?: string | undefined;
  cs?: string | undefined;
  ea?: string | undefined;
  asciiTheme?: string | undefined;
  csTheme?: string | undefined;
  sz?: number | undefined;
  szCs?: number | undefined;
  b?: boolean | undefined;
  i?: boolean | undefined;
  bCs?: boolean | undefined;
  iCs?: boolean | undefined;
  u?: string | undefined;
  uc?: string | undefined;
  strike?: boolean | undefined;
  dstrike?: boolean | undefined;
  caps?: boolean | undefined;
  smallCaps?: boolean | undefined;
  color?: string | undefined;
  highlight?: string | undefined;
  shd?: string | undefined;
  va?: string | undefined;
  spacing?: number | undefined;
  position?: number | undefined;
  rtl?: boolean | undefined;
  csFlag?: boolean | undefined;
  vanish?: boolean | undefined;
  w?: number | undefined;
  outline?: boolean | undefined;
  shadow?: boolean | undefined;
  emboss?: boolean | undefined;
  imprint?: boolean | undefined;
  em?: string | undefined;
  rStyle?: string | undefined;
};

/** A colour attribute as #rrggbb, or undefined for auto and nonsense. */
export function hex(v: string | undefined): string | undefined {
  if (v === undefined || !/^[0-9a-fA-F]{6}$/.test(v)) return undefined;
  return `#${v.toLowerCase()}`;
}

/** A theme colour with its tint or shade applied, as Word does: a shade darkens toward black, a tint lightens. */
function themed(theme: Theme, el: El): string | undefined {
  const name = el.a["w:themeColor"] ?? el.a["w:themeFill"];
  if (name === undefined) return undefined;
  const key =
    {
      text1: "dk1",
      text2: "dk2",
      background1: "lt1",
      background2: "lt2",
      dark1: "dk1",
      dark2: "dk2",
      light1: "lt1",
      light2: "lt2",
    }[name] ?? name;
  const base = theme.colors[key];
  if (base === undefined) return undefined;
  const shade = el.a["w:themeShade"] ?? el.a["w:themeFillShade"];
  const tint = el.a["w:themeTint"] ?? el.a["w:themeFillTint"];
  let [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(base.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  if (shade !== undefined) {
    const k = Number.parseInt(shade, 16) / 255;
    [r, g, b] = [r * k, g * k, b * k];
  } else if (tint !== undefined) {
    const k = Number.parseInt(tint, 16) / 255;
    [r, g, b] = [r * k + 255 * (1 - k), g * k + 255 * (1 - k), b * k + 255 * (1 - k)];
  }
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** w:shd's fill (or its pattern colour for a solid pattern) as #rrggbb. */
export function shade(theme: Theme, el: El | undefined): string | undefined {
  if (el === undefined) return undefined;
  const pattern = el.a["w:val"];
  if (pattern === "solid") return hex(el.a["w:color"]) ?? "#000000";
  const fill = el.a["w:fill"];
  if (el.a["w:themeFill"] !== undefined) return themed(theme, el);
  return hex(fill);
}

const HIGHLIGHT: Readonly<Record<string, string>> = {
  yellow: "#ffff00",
  green: "#00ff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  blue: "#0000ff",
  red: "#ff0000",
  darkBlue: "#000080",
  darkCyan: "#008080",
  darkGreen: "#008000",
  darkMagenta: "#800080",
  darkRed: "#800000",
  darkYellow: "#808000",
  darkGray: "#808080",
  lightGray: "#c0c0c0",
  black: "#000000",
  white: "#ffffff",
};

/** `base` with the run properties of `rPr` laid over it. */
const TOGGLES = [
  "b",
  "i",
  "bCs",
  "iCs",
  "strike",
  "dstrike",
  "caps",
  "smallCaps",
  "vanish",
  "outline",
  "shadow",
  "emboss",
  "imprint",
] as const;

/** A style level's run properties (`rPrs`, its chain root first) laid over `base`: each later style sets what it
 * states, as direct formatting does, and then every toggle the level sets on flips what `base` gave; one it sets off
 * changes nothing. Measured in Word: H2 based on a bold H1 that sets bold again is bold, a bold character style in a
 * bold paragraph style is not. */
export function styleLevel(base: RP, rPrs: readonly (El | undefined)[], theme: Theme): RP {
  let all = base;
  let own: RP = {};
  for (const el of rPrs) {
    all = mergeRun(all, el, theme);
    own = mergeRun(own, el, theme);
  }
  const out: RP = { ...all };
  for (const k of TOGGLES) out[k] = own[k] === true ? !(base[k] ?? false) : base[k];
  return out;
}

export function mergeRun(base: RP, rPr: El | undefined, theme: Theme): RP {
  if (rPr === undefined) return base;
  const r: RP = { ...base };
  for (const p of rPr.c) {
    if (typeof p === "string") continue;
    switch (p.n) {
      case "w:rStyle":
        r.rStyle = p.a["w:val"];
        break;
      case "w:rFonts": {
        const a = p.a;
        if (a["w:ascii"] !== undefined || a["w:hAnsi"] !== undefined) {
          r.ascii = a["w:ascii"] ?? a["w:hAnsi"];
          delete r.asciiTheme;
        }
        if (a["w:asciiTheme"] !== undefined) r.asciiTheme = a["w:asciiTheme"];
        if (a["w:cs"] !== undefined) {
          r.cs = a["w:cs"];
          delete r.csTheme;
        }
        if (a["w:cstheme"] !== undefined) r.csTheme = a["w:cstheme"];
        if (a["w:eastAsia"] !== undefined) r.ea = a["w:eastAsia"];
        break;
      }
      case "w:sz":
        r.sz = Number(p.a["w:val"]) / 2;
        break;
      case "w:szCs":
        r.szCs = Number(p.a["w:val"]) / 2;
        break;
      case "w:b":
        r.b = on(p);
        break;
      case "w:i":
        r.i = on(p);
        break;
      case "w:bCs":
        r.bCs = on(p);
        break;
      case "w:iCs":
        r.iCs = on(p);
        break;
      case "w:u": {
        r.u = p.a["w:val"] ?? "single";
        const c = hex(p.a["w:color"]);
        if (c !== undefined) r.uc = c;
        break;
      }
      case "w:strike":
        r.strike = on(p);
        break;
      case "w:dstrike":
        r.dstrike = on(p);
        break;
      case "w:caps":
        r.caps = on(p);
        break;
      case "w:smallCaps":
        r.smallCaps = on(p);
        break;
      case "w:color": {
        const c = themed(theme, p) ?? hex(p.a["w:val"]);
        if (c !== undefined || p.a["w:val"] === "auto") r.color = c;
        break;
      }
      case "w:highlight":
        r.highlight = HIGHLIGHT[p.a["w:val"] ?? ""];
        break;
      case "w:shd":
        r.shd = shade(theme, p);
        break;
      case "w:vertAlign":
        r.va = p.a["w:val"];
        break;
      case "w:spacing":
        r.spacing = tw(p.a["w:val"]);
        break;
      case "w:position":
        r.position = Number(p.a["w:val"]) / 2;
        break;
      case "w:rtl":
        r.rtl = on(p);
        break;
      case "w:cs":
        r.csFlag = on(p);
        break;
      case "w:vanish":
        r.vanish = on(p);
        break;
      case "w:w":
        r.w = Number(p.a["w:val"]);
        break;
      case "w:outline":
        r.outline = on(p);
        break;
      case "w:shadow":
        r.shadow = on(p);
        break;
      case "w:emboss":
        r.emboss = on(p);
        break;
      case "w:imprint":
        r.imprint = on(p);
        break;
      case "w:em":
        r.em = p.a["w:val"];
        break;
      default:
        break;
    }
  }
  return r;
}

const PT = 4 / 3;

/** The font a theme name stands for: `minorHAnsi` is the minor font's Latin face. */
function themeFont(
  theme: Theme,
  name: string | undefined,
  script: "latin" | "cs",
): string | undefined {
  if (name === undefined) return undefined;
  const set = name.startsWith("major") ? theme.major : theme.minor;
  return script === "cs" ? set.cs || set.Deva || undefined : set.latin;
}

/** The look a run's resolved properties give. */
export function runFmt(r: RP, theme: Theme): RunFmt {
  const f: RunFmt = {};
  const complex = r.csFlag === true || r.rtl === true;
  const ff = themeFont(theme, r.asciiTheme, "latin") ?? r.ascii;
  const ffcs = themeFont(theme, r.csTheme, "cs") ?? r.cs;
  if (ff !== undefined) f.ff = ff;
  if (ffcs !== undefined && ffcs !== ff) f.ffcs = ffcs;
  const size = complex ? (r.szCs ?? r.sz) : r.sz;
  if (size !== undefined && Number.isFinite(size) && size > 0) f.sz = Math.min(size, 1638) * PT;
  if (complex ? (r.bCs ?? r.b) : r.b) f.b = true;
  if (complex ? (r.iCs ?? r.i) : r.i) f.i = true;
  if (r.u !== undefined && r.u !== "none") f.u = r.u;
  if (r.uc !== undefined) f.uc = r.uc;
  if (r.strike) f.s = true;
  if (r.dstrike) f.ds = true;
  if (r.caps) f.caps = true;
  else if (r.smallCaps) f.sc = true;
  if (r.color !== undefined) f.col = r.color;
  const bg = r.highlight ?? r.shd;
  if (bg !== undefined) f.bg = bg;
  if (r.va === "superscript") f.va = "sup";
  else if (r.va === "subscript") f.va = "sub";
  if (r.spacing !== undefined && r.spacing !== 0) f.sp = r.spacing;
  if (r.position !== undefined && r.position !== 0 && Number.isFinite(r.position))
    f.pos = r.position * PT;
  if (r.rtl) f.rtl = true;
  if (r.vanish) f.hide = true;
  if (r.w !== undefined && r.w !== 100 && Number.isFinite(r.w))
    f.w = Math.min(600, Math.max(1, r.w));
  if (r.outline) f.outline = true;
  if (r.shadow) f.shadow = true;
  if (r.emboss) f.emboss = true;
  else if (r.imprint) f.imprint = true;
  if (r.em === "dot" || r.em === "comma" || r.em === "circle" || r.em === "underDot") f.em = r.em;
  return f;
}

/** Raw paragraph properties. */
export type PP = {
  jc?: string | undefined;
  left?: number | undefined;
  right?: number | undefined;
  first?: number | undefined;
  hanging?: number | undefined;
  before?: number | undefined;
  after?: number | undefined;
  line?: number | undefined;
  lineRule?: string | undefined;
  beforeAuto?: boolean | undefined;
  afterAuto?: boolean | undefined;
  contextual?: boolean | undefined;
  bidi?: boolean | undefined;
  shd?: string | undefined;
  bd?: Borders | undefined;
  tabs?: TabStop[] | undefined;
  numId?: string | undefined;
  ilvl?: number | undefined;
  outline?: number | undefined;
  keepNext?: boolean | undefined;
  keepLines?: boolean | undefined;
  widowControl?: boolean | undefined;
  pageBreakBefore?: boolean | undefined;
  pStyle?: string | undefined;
};

const BORDER: Readonly<Record<string, string>> = {
  single: "solid",
  thick: "solid",
  double: "double",
  dotted: "dotted",
  dashed: "dashed",
  dotDash: "dashed",
  dotDotDash: "dotted",
  triple: "double",
  wave: "solid",
  dashSmallGap: "dashed",
  thinThickSmallGap: "double",
  thickThinSmallGap: "double",
  inset: "inset",
  outset: "outset",
};

/** One border side, or undefined for none. */
export function side(el: El | undefined, theme: Theme): Side | undefined {
  if (el === undefined) return undefined;
  const v = el.a["w:val"] ?? "none";
  if (v === "nil" || v === "none") return undefined;
  const sz = Number(el.a["w:sz"] ?? "4");
  // eighths of a point, a quarter point at the least, as Word draws them: a hairline stays a hairline where whole
  // pixels would stand every table row a little taller than Word's
  const eighths = Math.max(Number.isFinite(sz) ? sz : 4, 2);
  const w = Math.round((eighths / 8) * PT * (v === "double" || v === "triple" ? 3 : 1) * 100) / 100;
  const color = themed(theme, el) ?? hex(el.a["w:color"]) ?? "#000000";
  const out: Side = { w: Math.min(w, 24), s: BORDER[v] ?? "solid", c: color };
  const space = Number(el.a["w:space"]);
  if (Number.isFinite(space) && space > 0) out.p = Math.round(Math.min(space, 31) * PT * 100) / 100;
  return out;
}

/** A border set: pBdr, tblBorders or tcBorders. */
export function borders(el: El | undefined, theme: Theme): Borders | undefined {
  if (el === undefined) return undefined;
  const out: Borders = {};
  const t = side(child(el, "w:top"), theme);
  const b = side(child(el, "w:bottom"), theme);
  const l = side(child(el, "w:left") ?? child(el, "w:start"), theme);
  const r = side(child(el, "w:right") ?? child(el, "w:end"), theme);
  const between = side(child(el, "w:between"), theme);
  if (t) out.t = t;
  if (b) out.b = b;
  if (l) out.l = l;
  if (r) out.r = r;
  if (between) out.between = between;
  return out;
}

/** `base` with the paragraph properties of `pPr` laid over it. */
export function mergePara(base: PP, pPr: El | undefined, theme: Theme): PP {
  if (pPr === undefined) return base;
  const p: PP = { ...base };
  for (const e of pPr.c) {
    if (typeof e === "string") continue;
    const a = e.a;
    switch (e.n) {
      case "w:pStyle":
        p.pStyle = a["w:val"];
        break;
      case "w:jc":
        p.jc = a["w:val"];
        break;
      case "w:ind": {
        const left = tw(a["w:start"] ?? a["w:left"]);
        const right = tw(a["w:end"] ?? a["w:right"]);
        if (left !== undefined) p.left = left;
        if (right !== undefined) p.right = right;
        if (a["w:hanging"] !== undefined) {
          p.hanging = tw(a["w:hanging"]);
          delete p.first;
        } else if (a["w:firstLine"] !== undefined) {
          p.first = tw(a["w:firstLine"]);
          delete p.hanging;
        }
        break;
      }
      case "w:spacing": {
        if (a["w:before"] !== undefined) p.before = tw(a["w:before"]);
        if (a["w:after"] !== undefined) p.after = tw(a["w:after"]);
        if (a["w:line"] !== undefined) p.line = Number(a["w:line"]);
        if (a["w:lineRule"] !== undefined) p.lineRule = a["w:lineRule"];
        if (a["w:beforeAutospacing"] !== undefined) p.beforeAuto = on(e);
        if (a["w:afterAutospacing"] !== undefined) p.afterAuto = a["w:afterAutospacing"] !== "0";
        break;
      }
      case "w:contextualSpacing":
        p.contextual = on(e);
        break;
      case "w:bidi":
        p.bidi = on(e);
        break;
      case "w:shd":
        p.shd = shade(theme, e);
        break;
      case "w:pBdr":
        p.bd = borders(e, theme);
        break;
      case "w:tabs":
        p.tabs = mergeTabs(p.tabs ?? [], e);
        break;
      case "w:numPr": {
        const id = val(e, "w:numId");
        const lvl = val(e, "w:ilvl");
        if (id !== undefined) p.numId = id;
        if (lvl !== undefined) p.ilvl = Number(lvl);
        break;
      }
      case "w:outlineLvl":
        p.outline = Number(a["w:val"]);
        break;
      case "w:keepNext":
        p.keepNext = on(e);
        break;
      case "w:keepLines":
        p.keepLines = on(e);
        break;
      case "w:widowControl":
        p.widowControl = on(e);
        break;
      case "w:pageBreakBefore":
        p.pageBreakBefore = on(e);
        break;
      default:
        break;
    }
  }
  return p;
}

function mergeTabs(base: TabStop[], el: El): TabStop[] {
  let out = [...base];
  for (const t of kids(el, "w:tab")) {
    const pos = tw(t.a["w:pos"]);
    if (pos === undefined) continue;
    out = out.filter((s) => Math.abs(s.pos - pos) > 0.5);
    const v = t.a["w:val"] ?? "left";
    if (v === "clear") continue;
    const align =
      v === "center" || v === "right" || v === "decimal" || v === "bar"
        ? v
        : v === "end"
          ? "right"
          : "left";
    const leader = t.a["w:leader"];
    out.push(leader !== undefined && leader !== "none" ? { pos, align, leader } : { pos, align });
  }
  return out.sort((x, y) => x.pos - y.pos).slice(0, 64);
}

/** The look a paragraph's resolved properties give, with `rf` its run look's index. */
export function paraFmt(p: PP, rf: number, autoSpacing: boolean): ParaFmt {
  const f: ParaFmt = { rf };
  const jc = p.jc;
  if (jc === "center") f.align = "center";
  else if (jc === "right" || jc === "end") f.align = p.bidi ? "left" : "right";
  else if (
    jc === "both" ||
    jc === "distribute" ||
    jc === "lowKashida" ||
    jc === "mediumKashida" ||
    jc === "highKashida"
  )
    f.align = "justify";
  else if (p.bidi) f.align = "right";
  if (p.left) f.ml = p.left;
  if (p.right) f.mr = p.right;
  if (p.hanging) f.ti = -p.hanging;
  else if (p.first) f.ti = p.first;
  const before = p.beforeAuto && autoSpacing ? 14 * PT : p.before;
  const after = p.afterAuto && autoSpacing ? 14 * PT : p.after;
  if (before) f.mt = before;
  if (after) f.mb = after;
  if (p.line !== undefined && Number.isFinite(p.line) && p.line > 0) {
    if (p.lineRule === "exact" || p.lineRule === "atLeast") {
      f.lh = Math.min(p.line / 15, 2000);
      if (p.lineRule === "exact") f.lhExact = true;
      else f.lhMin = true;
    } else f.lh = Math.min(p.line / 240, 20);
  }
  if (p.bidi) f.rtl = true;
  if (p.shd !== undefined) f.bg = p.shd;
  if (p.bd !== undefined && Object.keys(p.bd).length > 0) f.bd = p.bd;
  if (p.tabs !== undefined && p.tabs.length > 0) f.tabs = p.tabs;
  if (p.outline !== undefined && p.outline >= 0 && p.outline < 9) f.lvl = p.outline;
  if (p.keepNext) f.keepNext = true;
  if (p.keepLines) f.keepLines = true;
  if (p.widowControl) f.widows = true;
  return f;
}
