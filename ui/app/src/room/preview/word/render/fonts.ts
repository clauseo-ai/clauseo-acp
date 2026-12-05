// The fonts a Word file names, mapped to families this computer has before the first paint. A family that is
// installed is used as named. One that is missing takes the installed family of its kind (serif, sans, mono,
// Devanagari) whose advance width over a fixed sample is closest to the original's, so lines break near where Word
// breaks them. Every family is a local one, so nothing loads late and no line moves after the page is drawn; the line
// pitch comes from the original font's own metrics (Word's single spacing), whatever face draws it.
//
// The widths are each face's advance over SAMPLE in em, and `line` its single line height in em, read from the fonts'
// own tables (hmtx, OS/2 and hhea) on 5 December 2026: Word for Mac's bundled faces, and macOS 27's system faces.
// Metric-compatible clones (Carlito, Caladea, Liberation, Tinos, Arimo, Cousine) carry their originals' numbers.

import { isSymbolFont } from "./symbols.ts";

type Kind = "serif" | "sans" | "mono" | "deva";
type Face = { kind: Kind; width: number; line: number };

/** The text the widths were measured over. */
export const SAMPLE =
  "The quick brown fox jumps over the lazy dog. Section 4.2(b) shall apply, 1234567890";

const FACES: Readonly<Record<string, Face>> = {
  "times new roman": { kind: "serif", width: 34.549, line: 1.15 },
  times: { kind: "serif", width: 34.549, line: 1.15 },
  tinos: { kind: "serif", width: 34.549, line: 1.15 },
  "liberation serif": { kind: "serif", width: 34.549, line: 1.15 },
  cambria: { kind: "serif", width: 36.316, line: 1.1724 },
  caladea: { kind: "serif", width: 36.316, line: 1.1724 },
  georgia: { kind: "serif", width: 37.384, line: 1.1362 },
  garamond: { kind: "serif", width: 32.996, line: 1.125 },
  "book antiqua": { kind: "serif", width: 37.159, line: 1.2427 },
  "palatino linotype": { kind: "serif", width: 37.159, line: 1.3491 },
  palatino: { kind: "serif", width: 37.159, line: 1.2427 },
  "century schoolbook": { kind: "serif", width: 38.916, line: 1.2017 },
  "bookman old style": { kind: "serif", width: 41.679, line: 1.125 },
  constantia: { kind: "serif", width: 36.342, line: 1.2207 },
  baskerville: { kind: "serif", width: 34.223, line: 1.17 },
  "hoefler text": { kind: "serif", width: 35.247, line: 1.25 },
  charter: { kind: "serif", width: 37.586, line: 1.1987 },
  "iowan old style": { kind: "serif", width: 38.107, line: 1.2749 },
  "pt serif": { kind: "serif", width: 37.418, line: 1.294 },
  athelas: { kind: "serif", width: 34.322, line: 1.134 },
  marion: { kind: "serif", width: 34.525, line: 1.133 },
  calibri: { kind: "sans", width: 34.289, line: 1.2207 },
  "calibri light": { kind: "sans", width: 33.915, line: 1.2207 },
  carlito: { kind: "sans", width: 34.289, line: 1.2207 },
  arial: { kind: "sans", width: 37.689, line: 1.15 },
  arimo: { kind: "sans", width: 37.689, line: 1.15 },
  "liberation sans": { kind: "sans", width: 37.689, line: 1.15 },
  helvetica: { kind: "sans", width: 37.689, line: 1.15 },
  "helvetica neue": { kind: "sans", width: 38.963, line: 1.192 },
  aptos: { kind: "sans", width: 35.975, line: 1.2207 },
  verdana: { kind: "sans", width: 43.475, line: 1.2153 },
  tahoma: { kind: "sans", width: 37.838, line: 1.207 },
  "segoe ui": { kind: "sans", width: 36.5, line: 1.33 },
  "trebuchet ms": { kind: "sans", width: 38.161, line: 1.1611 },
  "franklin gothic book": { kind: "sans", width: 36.122, line: 1.1338 },
  "gill sans mt": { kind: "sans", width: 34.458, line: 1.1597 },
  "gill sans": { kind: "sans", width: 34.458, line: 1.1484 },
  candara: { kind: "sans", width: 35.33, line: 1.2207 },
  corbel: { kind: "sans", width: 34.456, line: 1.2207 },
  "century gothic": { kind: "sans", width: 40.251, line: 1.1914 },
  "lucida sans": { kind: "sans", width: 41.856, line: 1.1387 },
  avenir: { kind: "sans", width: 37.826, line: 1.325 },
  optima: { kind: "sans", width: 37.131, line: 1.187 },
  "pt sans": { kind: "sans", width: 36.402, line: 1.295 },
  seravek: { kind: "sans", width: 35.505, line: 1.093 },
  "microsoft sans serif": { kind: "sans", width: 37.571, line: 1.1318 },
  "courier new": { kind: "mono", width: 49.808, line: 1.1328 },
  courier: { kind: "mono", width: 49.808, line: 1.1328 },
  cousine: { kind: "mono", width: 49.808, line: 1.1328 },
  "liberation mono": { kind: "mono", width: 49.808, line: 1.1328 },
  menlo: { kind: "mono", width: 49.97, line: 1.1641 },
  "pt mono": { kind: "mono", width: 49.8, line: 1.12 },
  consolas: { kind: "mono", width: 45.4, line: 1.1709 },
  mangal: { kind: "deva", width: 41.838, line: 1.6797 },
  "nirmala ui": { kind: "deva", width: 38.2, line: 1.33 },
  kokila: { kind: "deva", width: 33.6, line: 1.4 },
  aparajita: { kind: "deva", width: 35.2, line: 1.4 },
  utsaah: { kind: "deva", width: 36.0, line: 1.4 },
  "kohinoor devanagari": { kind: "deva", width: 37.586, line: 1.5 },
  "devanagari mt": { kind: "deva", width: 38.54, line: 1.603 },
  "shree devanagari 714": { kind: "deva", width: 39.554, line: 1.4435 },
  "itf devanagari": { kind: "deva", width: 50.042, line: 1.5 },
  "noto sans devanagari": { kind: "deva", width: 38.0, line: 1.5 },
};

/** The families a missing face may become, by kind, each with its width. */
const STAND_INS: Readonly<Record<Kind, readonly string[]>> = {
  serif: [
    "Tinos",
    "Liberation Serif",
    "Caladea",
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

/** Open faces the app carries (word-view.css declares them, from public/fonts), drawn to the same numbers as the two
 * families most Word files use, Calibri and Cambria, which a Mac has only inside Office. They count as installed. */
export const CARRIED: readonly string[] = ["Carlito", "Caladea"];

/** `installed`, with the carried faces counted in. */
export function withCarried(installed: (family: string) => boolean): (family: string) => boolean {
  const carried = new Set(CARRIED.map((f) => f.toLowerCase()));
  return (family) => carried.has(family.toLowerCase()) || installed(family);
}

/** Loads the carried faces a file's stacks use, in the four styles, before the page is laid out: a face that arrives
 * later would move every line. Resolves at once where the window has no font loading (tests). */
export async function loadCarried(stacks: readonly string[]): Promise<void> {
  const set = (
    globalThis.document as { fonts?: { load: (font: string) => Promise<unknown> } } | undefined
  )?.fonts;
  if (set === undefined) return;
  const used = CARRIED.filter((f) => stacks.some((s) => s.startsWith(`"${f}"`)));
  await Promise.all(
    used.flatMap((f) =>
      ["", "bold ", "italic ", "italic bold "].map((st) =>
        set.load(`${st}16px "${f}"`).catch(() => []),
      ),
    ),
  );
}

/** The families for one file, decided once: every face it names is looked up before the page is drawn. */
export function fontMap(installed: (family: string) => boolean): FontMap {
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
      const stand = STAND_INS[kind]
        .filter((f) => installed(f))
        .map((f) => ({ f, d: Math.abs((FACES[f.toLowerCase()]?.width ?? width) - width) }))
        .sort((a, b) => a.d - b.d)[0];
      out = stand === undefined ? GENERIC[kind] : quote(stand.f);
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
    line: (ff) => FACES[(ff ?? "times new roman").toLowerCase()]?.line ?? 1.17,
  };
}
