// The fonts a Word file names, mapped to families this computer has before the first paint. A family that is
// installed is used as named. One that is missing takes the installed family of its kind (serif, sans, mono,
// Devanagari) whose advance width over a fixed sample is closest to the original's, so lines break near where Word
// breaks them. Every family is a local one, so nothing loads late and no line moves after the page is drawn; the line
// pitch comes from the original font's own metrics (Word's single spacing), whatever face draws it.
//
// The widths are each face's advance over SAMPLE in em as macOS's CoreText sets it, kerning included as a browser sets
// it (6 December 2026: Word for Mac's bundled faces, and macOS 27's system faces), and `line` its single line height
// in em from the font's own tables (OS/2 and hhea). Faces neither has (Segoe UI, Nirmala UI, Consolas's kin) keep the
// numbers read from their tables. Metric-compatible clones (Carlito, Liberation, Tinos, Arimo, Cousine) carry
// their originals' numbers.

import { isSymbolFont } from "./symbols.ts";

type Kind = "serif" | "sans" | "mono" | "deva";
/** A face: its kind, its width over SAMPLE (em), its single line (em), and for a Devanagari face its width over
 * HINDI (em), which is what a Devanagari stand-in is matched by. */
type Face = { kind: Kind; width: number; line: number; dw?: number };

/** The text the widths were measured over. */
export const SAMPLE =
  "The quick brown fox jumps over the lazy dog. Section 4.2(b) shall apply, 1234567890";

const FACES: Readonly<Record<string, Face>> = {
  "times new roman": { kind: "serif", width: 34.484, line: 1.15 },
  times: { kind: "serif", width: 34.484, line: 1.15 },
  tinos: { kind: "serif", width: 34.484, line: 1.15 },
  "liberation serif": { kind: "serif", width: 34.484, line: 1.15 },
  cambria: { kind: "serif", width: 36.132, line: 1.1724 },
  caladea: { kind: "serif", width: 36.132, line: 1.1724 },
  georgia: { kind: "serif", width: 37.384, line: 1.1362 },
  garamond: { kind: "serif", width: 32.807, line: 1.125 },
  "book antiqua": { kind: "serif", width: 37.159, line: 1.2427 },
  "palatino linotype": { kind: "serif", width: 37.142, line: 1.3491 },
  palatino: { kind: "serif", width: 37.031, line: 1.2427 },
  "century schoolbook": { kind: "serif", width: 38.916, line: 1.2017 },
  "bookman old style": { kind: "serif", width: 41.679, line: 1.125 },
  constantia: { kind: "serif", width: 35.739, line: 1.2207 },
  baskerville: { kind: "serif", width: 33.924, line: 1.17 },
  "hoefler text": { kind: "serif", width: 35.13, line: 1.25 },
  charter: { kind: "serif", width: 37.453, line: 1.1987 },
  "iowan old style": { kind: "serif", width: 38.021, line: 1.2749 },
  "pt serif": { kind: "serif", width: 37.297, line: 1.294 },
  athelas: { kind: "serif", width: 34.069, line: 1.134 },
  marion: { kind: "serif", width: 34.376, line: 1.133 },
  calibri: { kind: "sans", width: 34.122, line: 1.2207 },
  "calibri light": { kind: "sans", width: 33.915, line: 1.2207 },
  carlito: { kind: "sans", width: 34.122, line: 1.2207 },
  arial: { kind: "sans", width: 37.615, line: 1.15 },
  arimo: { kind: "sans", width: 37.615, line: 1.15 },
  "liberation sans": { kind: "sans", width: 37.615, line: 1.15 },
  // Helvetica's ascent and descent fill its em with no gap: a single line is its size (CoreText, and Word's lines)
  helvetica: { kind: "sans", width: 37.615, line: 1.0 },
  "helvetica neue": { kind: "sans", width: 37.862, line: 1.192 },
  aptos: { kind: "sans", width: 35.842, line: 1.2207 },
  verdana: { kind: "sans", width: 43.356, line: 1.2153 },
  tahoma: { kind: "sans", width: 37.708, line: 1.207 },
  "segoe ui": { kind: "sans", width: 36.5, line: 1.33 },
  "trebuchet ms": { kind: "sans", width: 38.039, line: 1.1611 },
  "franklin gothic book": { kind: "sans", width: 35.96, line: 1.1338 },
  "gill sans mt": { kind: "sans", width: 34.069, line: 1.1597 },
  "gill sans": { kind: "sans", width: 34.069, line: 1.1484 },
  candara: { kind: "sans", width: 35.33, line: 1.2207 },
  corbel: { kind: "sans", width: 34.314, line: 1.2207 },
  "century gothic": { kind: "sans", width: 40.251, line: 1.1914 },
  "lucida sans": { kind: "sans", width: 41.856, line: 1.1387 },
  avenir: { kind: "sans", width: 37.716, line: 1.325 },
  optima: { kind: "sans", width: 36.94, line: 1.187 },
  "pt sans": { kind: "sans", width: 35.982, line: 1.295 },
  seravek: { kind: "sans", width: 35.376, line: 1.093 },
  "microsoft sans serif": { kind: "sans", width: 37.571, line: 1.1318 },
  "courier new": { kind: "mono", width: 49.808, line: 1.1328 },
  courier: { kind: "mono", width: 49.808, line: 1.1328 },
  cousine: { kind: "mono", width: 49.808, line: 1.1328 },
  "liberation mono": { kind: "mono", width: 49.808, line: 1.1328 },
  menlo: { kind: "mono", width: 49.97, line: 1.1641 },
  "pt mono": { kind: "mono", width: 49.8, line: 1.12 },
  consolas: { kind: "mono", width: 45.634, line: 1.1709 },
  "anek devanagari": { kind: "deva", width: 37.217, line: 1.7055, dw: 130.438 },
  mangal: { kind: "deva", width: 41.838, line: 1.6797, dw: 163.225 },
  "nirmala ui": { kind: "deva", width: 38.2, line: 1.33 },
  kokila: { kind: "deva", width: 33.6, line: 1.4 },
  aparajita: { kind: "deva", width: 35.2, line: 1.4 },
  utsaah: { kind: "deva", width: 36.0, line: 1.4 },
  "kohinoor devanagari": { kind: "deva", width: 37.505, line: 1.5, dw: 138.507 },
  "devanagari mt": { kind: "deva", width: 35.923, line: 1.603, dw: 142.915 },
  "shree devanagari 714": { kind: "deva", width: 39.554, line: 1.4435 },
  "itf devanagari": { kind: "deva", width: 34.122, line: 1.5, dw: 131.029 },
  "noto sans devanagari": { kind: "deva", width: 38.0, line: 1.5, dw: 124.924 },
};

/** The families a missing face may become, by kind, each with its width. */
const STAND_INS: Readonly<Record<Kind, readonly string[]>> = {
  serif: [
    "Tinos",
    "Liberation Serif",
    "Times New Roman",
    "Times",
    "Cambria",
    "Georgia",
    "Baskerville",
    "Hoefler Text",
    "Charter",
    "Palatino",
    "PT Serif",
    "Iowan Old Style",
    "Athelas",
    "Marion",
    "Garamond",
    "Constantia",
    "Book Antiqua",
  ],
  sans: [
    "Carlito",
    "Arimo",
    "Liberation Sans",
    "Calibri",
    "Arial",
    "Helvetica",
    "Gill Sans",
    "Seravek",
    "Optima",
    "PT Sans",
    "Avenir",
    "Helvetica Neue",
    "Tahoma",
    "Trebuchet MS",
    "Segoe UI",
    "Corbel",
    "Candara",
    "Verdana",
  ],
  mono: ["Cousine", "Liberation Mono", "Courier New", "Menlo", "PT Mono", "Consolas", "Courier"],
  // the Mac's older Devanagari faces (Devanagari MT, Shree Devanagari 714, ITF Devanagari) are left out: Shree's rupee
  // sign overprints the digit after it, and Kohinoor is the system's own face for the script
  deva: ["Nirmala UI", "Mangal", "Kohinoor Devanagari", "Noto Sans Devanagari"],
};

const GENERIC: Readonly<Record<Kind, string>> = {
  serif: "serif",
  sans: "sans-serif",
  mono: "monospace",
  deva: "sans-serif",
};

/** A face this table doesn't know, by its name. */
function kindOf(name: string): Kind {
  const n = name.toLowerCase();
  if (/mono|courier|consola|typewriter|code/.test(n)) return "mono";
  if (/devanagari|mangal|kokila|nirmala|hindi|aparajita|utsaah|kruti|chanakya/.test(n))
    return "deva";
  if (
    /serif|times|roman|garamond|book|georgia|cambria|minion|caslon|baskerville|palat|century|bodoni|antiqua|cheltenham/.test(
      n,
    ) &&
    !/sans/.test(n)
  )
    return "serif";
  return "sans";
}

export type FontMap = {
  /** The CSS font-family for a run's Latin face and its complex-script face. */
  stack: (ff: string | undefined, ffcs: string | undefined) => string;
  /** The single line height, in em, of the face the file names. */
  line: (ff: string | undefined) => number;
  /** Whether this computer has a font, for a symbol font's private-use characters (render/symbols.ts). */
  has: (family: string) => boolean;
  /** The weight a face's name carries ("Helvetica Light": 300), where the face is drawn as its family at that
   * weight; undefined for any other. */
  weight: (ff: string | undefined) => number | undefined;
};

const WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  book: 400,
  regular: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  demi: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  heavy: 900,
  black: 900,
};

/** A face named by its weight split into its family and the weight: "Helvetica Light" is Helvetica at 300. */
export function byWeight(name: string): { family: string; weight: number } | null {
  const m =
    /^(.+?)[\s-]+(thin|hairline|extra ?light|ultra ?light|light|book|regular|medium|semi ?bold|demi ?bold|demi|bold|extra ?bold|ultra ?bold|heavy|black)$/i.exec(
      name.trim(),
    );
  if (m === null) return null;
  const weight = WEIGHTS[m[2]!.toLowerCase().replace(" ", "")];
  return weight === undefined ? null : { family: m[1]!, weight };
}

const quote = (f: string) => `"${f.replace(/["\\]/g, "")}"`;

/** Whether `family` is installed: text set in it measures differently from the generic fallbacks. */
export function installedBy(
  measure: (font: string, text: string) => number,
  same: (font: string, a: string, b: string) => boolean = () => false,
): (family: string) => boolean {
  const base = new Map<string, number>();
  const generic = (g: string, text: string) => {
    const key = `${g}\u0000${text}`;
    let v = base.get(key);
    if (v === undefined) {
      v = measure(`72px ${g}`, text);
      base.set(key, v);
    }
    return v;
  };
  const cache = new Map<string, boolean>();
  return (family) => {
    const key = family.toLowerCase();
    let v = cache.get(key);
    if (v === undefined) {
      const q = quote(family);
      const text = isSymbolFont(family) ? PUA : TEXT;
      v = ["monospace", "serif", "sans-serif"].some(
        (g) => measure(`72px ${q}, ${g}`, text) !== generic(g, text),
      );
      // a symbol font must draw its codes as glyphs of their own, not one empty box for all
      if (v && isSymbolFont(family))
        v = !same(`40px ${q}`, "\uF0B7", "\uF0D8") && !same(`40px ${q}`, "\uF06C", "\uF0FC");
      cache.set(key, v);
    }
    return v;
  };
}

/** The canvas measurer the window has; tests pass their own. */
export function canvasMeasure(): (font: string, text: string) => number {
  const ctx = document.createElement("canvas").getContext("2d");
  if (ctx === null) return () => 0;
  return (font, text) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

/** Whether two characters draw the same picture in `font`: a font that lacks both draws its empty box for each. */
export function canvasSame(): (font: string, a: string, b: string) => boolean {
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx === null) return () => true;
  const draw = (font: string, ch: string) => {
    ctx.clearRect(0, 0, 48, 48);
    ctx.font = font;
    ctx.fillText(ch, 4, 36);
    return ctx.getImageData(0, 0, 48, 48).data;
  };
  return (font, a, b) => {
    const x = draw(font, a);
    const y = draw(font, b);
    for (let i = 3; i < x.length; i += 4) if (x[i] !== y[i]) return false;
    return true;
  };
}

/** What a face is measured over: words in Latin and Devanagari; for a symbol font, the private-use codes a file
 * stores in it, which is what it must draw (macOS's own Symbol has the Latin and Greek letters but not those codes). */
const TEXT = `${SAMPLE} ॐ क्ष`;
const PUA = "\uF0B7\uF0FC\uF06C\uF0A7\uF0D8\uF061";

/** Open faces the app carries (word-view.css declares them, from public/fonts): Carlito and Caladea, drawn to Calibri's
 * and Cambria's numbers, which a Mac has only inside Office; PT Sans, the nearest to Aptos (PREFER), which a Mac has and
 * Windows hasn't. They count as installed. Caladea is the Chrome OS release (1.002): every advance Cambria's, so every
 * line break; Google Fonts' later Caladea (1.001 by its name table) is 4.5% narrower, which is the one measured short
 * before. */
export const CARRIED: readonly string[] = ["Carlito", "Caladea", "PT Sans"];

/** `installed`, with the carried faces counted in. */
export function withCarried(installed: (family: string) => boolean): (family: string) => boolean {
  const carried = new Set(CARRIED.map((f) => f.toLowerCase()));
  return (family) => carried.has(family.toLowerCase()) || installed(family);
}

/** Loads the carried faces and scaled stand-ins a file's stacks use, in the four styles, before the page is laid out:
 * a face that arrives later would move every line. Resolves at once where the window has no font loading (tests). */
export async function loadCarried(stacks: readonly string[]): Promise<void> {
  const set = (
    globalThis.document as { fonts?: { load: (font: string) => Promise<unknown> } } | undefined
  )?.fonts;
  if (set === undefined) return;
  // the carried faces and the scaled stand-ins (aliases, "wv …") the stacks name
  const named = new Set(stacks.flatMap((s) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)));
  const used = [...named].filter((f) => CARRIED.includes(f) || f.startsWith("wv "));
  await Promise.all(
    used.flatMap((f) =>
      ["", "bold ", "italic ", "italic bold "].map((st) =>
        set.load(`${st}16px "${f}"`).catch(() => []),
      ),
    ),
  );
}

/** The stand-ins that, scaled to the original's width, put most line breaks where Word puts them, measured on long
 * paragraphs from the kit by breaking them as Word does (first fit, 11 pt over 6.5 in) in the original and in each
 * candidate (6 December 2026). Share of the original's line starts kept: Cambria by Caladea all of them (by Georgia
 * 85%; swept over three sizes and twelve measures, 98%), Aptos by PT Sans
 * 73% (the next, Avenir,
 * 66%; Helvetica 49%), Garamond by Baskerville 77% (over the sweep 94%, where EB Garamond kept 92% and Cormorant
 * Garamond 89%, so neither is carried), Book Antiqua by Palatino 92%, Century Schoolbook by PT Serif 75%,
 * Mangal's Devanagari by Devanagari MT 92% (Anek Devanagari, which the app carries, 77%). Calibri has a clone of its
 * own (CARRIED). A face named here that is missing too falls to the width rule. */
const PREFER: Readonly<Record<string, readonly string[]>> = {
  aptos: ["PT Sans", "Avenir", "Seravek"],
  cambria: ["Caladea", "Georgia", "Charter"],
  "aptos display": ["PT Sans", "Avenir"],
  garamond: ["Baskerville", "Times New Roman"],
  "book antiqua": ["Palatino", "Palatino Linotype"],
  "century schoolbook": ["PT Serif", "Georgia"],
  mangal: ["Devanagari MT", "Anek Devanagari", "Kohinoor Devanagari"],
};

/** How much a stand-in is scaled to its original's width (CSS size-adjust), by the widths above: over HINDI for
 * Devanagari faces, over SAMPLE for the rest; 1 where either is unknown or they already match. */
export function scaleOf(original: string, stand: string): number {
  const o = FACES[original.toLowerCase()];
  const t = FACES[stand.toLowerCase()];
  if (o === undefined || t === undefined) return 1;
  // Palatino is Book Antiqua's own design: scaled, it kept fewer of Word's line breaks (89% against 92%)
  if (original.toLowerCase() === "book antiqua") return 1;
  const k = o.dw !== undefined && t.dw !== undefined ? o.dw / t.dw : o.width / t.width;
  return k > 0.8 && k < 1.35 && Math.abs(k - 1) > 0.002 ? Math.round(k * 1000) / 1000 : 1;
}

/** Where the window can declare a face (FontFace, with size-adjust): a stand-in scaled to its original's width,
 * under an alias of its own ("wv Aptos"), drawn from the installed family's four styles; false where it can't, and
 * the stand-in is then used as it is. */
export type Scaler = (alias: string, family: string, k: number) => boolean;

const STYLES: readonly [string, string, string][] = [
  ["normal", "400", ""],
  ["normal", "700", " Bold"],
  ["italic", "400", " Italic"],
  ["italic", "700", " Bold Italic"],
];
const declared = new Set<string>();

/** The window's scaler: a FontFace per style, from local() sources only, so nothing is fetched. */
export function fontFaceScaler(): Scaler {
  const g = globalThis as {
    FontFace?: new (family: string, src: string, d: Record<string, string>) => unknown;
    document?: { fonts?: { add: (f: unknown) => void } };
  };
  const Face = g.FontFace;
  const set = g.document?.fonts;
  if (Face === undefined || set === undefined) return () => false;
  return (alias, family, k) => {
    if (declared.has(alias)) return true;
    for (const [style, weight, suffix] of STYLES) {
      const names = [
        `${family}${suffix}`,
        `${family.replace(/\s+/g, "")}-${suffix.trim() === "" ? "Regular" : suffix.trim().replace(/\s+/g, "")}`,
      ];
      if (suffix === " Italic" || suffix === " Bold Italic")
        names.push(`${family}${suffix.replace("Italic", "Oblique")}`);
      const src = names.map((n) => `local("${n.replace(/["\\]/g, "")}")`).join(", ");
      set.add(new Face(alias, src, { style, weight, sizeAdjust: `${(k * 100).toFixed(1)}%` }));
    }
    declared.add(alias);
    return true;
  };
}

/** The families for one file, decided once: every face it names is looked up before the page is drawn. A missing
 * face takes its measured stand-in (PREFER), else the installed one of its kind nearest its width, scaled to its
 * width where the window can (`scale`). */
export function fontMap(
  installed: (family: string) => boolean,
  scale: Scaler = () => false,
): FontMap {
  const chosen = new Map<string, string>();
  const weights = new Map<string, number>();
  const pick = (name: string): string => {
    const key = name.toLowerCase();
    const hit = chosen.get(key);
    if (hit !== undefined) return hit;
    let out: string;
    if (isSymbolFont(name)) {
      // a symbol font has no stand-in: missing, its characters are mapped and drawn in the text's own face
      out = installed(name) ? quote(name) : "sans-serif";
      chosen.set(key, out);
      return out;
    }
    const face = FACES[key];
    const kind = face?.kind ?? kindOf(name);
    const split = byWeight(name);
    if (installed(name)) out = quote(name);
    else if (split !== null && installed(split.family)) {
      out = quote(split.family);
      weights.set(key, split.weight);
    } else {
      const width = face?.width ?? (kind === "mono" ? 49.8 : kind === "serif" ? 35 : 37);
      const preferred = PREFER[key]?.find((f) => installed(f));
      const stand =
        preferred ??
        STAND_INS[kind]
          .filter((f) => installed(f))
          .map((f) => ({ f, d: Math.abs((FACES[f.toLowerCase()]?.width ?? width) - width) }))
          .sort((a, b) => a.d - b.d)[0]?.f;
      if (stand === undefined) out = GENERIC[kind];
      else {
        // scaled to the original's width under an alias, the stand-in as it is behind it
        const k = scaleOf(name, stand);
        const alias = `wv ${name}`;
        out = k !== 1 && scale(alias, stand, k) ? `${quote(alias)}, ${quote(stand)}` : quote(stand);
      }
    }
    chosen.set(key, out);
    return out;
  };
  const deva = STAND_INS.deva.find((f) => installed(f));
  const stacks = new Map<string, string>();
  return {
    stack: (ff, ffcs) => {
      const key = `${ff ?? ""}\u0000${ffcs ?? ""}`;
      let s = stacks.get(key);
      if (s === undefined) {
        const parts = [pick(ff ?? "Times New Roman")];
        if (ffcs !== undefined) parts.push(pick(ffcs));
        if (deva !== undefined) parts.push(quote(deva));
        const kind = FACES[(ff ?? "times new roman").toLowerCase()]?.kind ?? kindOf(ff ?? "");
        parts.push(GENERIC[kind === "deva" ? "sans" : kind]);
        s = [...new Set(parts)].join(", ");
        stacks.set(key, s);
      }
      return s;
    },
    has: (family) => installed(family),
    weight: (ff) => {
      if (ff === undefined) return undefined;
      pick(ff);
      return weights.get(ff.toLowerCase());
    },
    // a face named by its weight ("Helvetica Light") sets lines as its family does
    line: (ff) => {
      const name = (ff ?? "times new roman").toLowerCase();
      const family = byWeight(name)?.family.toLowerCase();
      return FACES[name]?.line ?? (family === undefined ? undefined : FACES[family]?.line) ?? 1.17;
    },
  };
}
