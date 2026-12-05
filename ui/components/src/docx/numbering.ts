// Lists and legal numbering: numbering.xml's abstract lists and their instances (overrides and style links
// followed), and the counters that turn a paragraph's list level into its number's text ("4.2(b)"), run once per view
// so Final and Original number the way they read. Counters belong to the abstract list, as Word keeps them across
// instances that share one; a startOverride restarts its instance the first time it is used.
import { child, kids, val, type El } from "./xml.ts";

export type Level = {
  start: number;
  fmt: string;
  text: string;
  jc?: "left" | "center" | "right";
  suff: "tab" | "space" | "nothing";
  pPr?: El;
  rPr?: El;
  legal: boolean;
  /** The level whose increment restarts this one: by default every level above it. */
  restart?: number;
};

type Instance = { abs: string; overrides: Map<number, { start?: number; level?: Level }> };

const roman = (n: number): string => {
  if (n <= 0 || n >= 4000) return String(n);
  const t: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let out = "";
  for (const [v, s] of t)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
};

const letters = (n: number, a: string): string => {
  if (n <= 0) return String(n);
  // Word repeats the letter: a … z, aa … zz, aaa …
  const ch = String.fromCharCode(a.charCodeAt(0) + ((n - 1) % 26));
  return ch.repeat(Math.floor((n - 1) / 26) + 1);
};

const DEVANAGARI = "०१२३४५६७८९";
const HINDI_VOWELS = "अआइईउऊऋएऐओऔअंअः";
const HINDI_CONSONANTS = "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह";

const ORDINAL = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
};

/** A number in a list format; a format this reader doesn't know counts in decimal, so it never vanishes. */
export function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case "decimal":
      return String(n);
    case "decimalZero":
      return n < 10 ? `0${n}` : String(n);
    case "upperRoman":
      return roman(n);
    case "lowerRoman":
      return roman(n).toLowerCase();
    case "upperLetter":
      return letters(n, "A");
    case "lowerLetter":
      return letters(n, "a");
    case "ordinal":
      return ORDINAL(n);
    case "none":
      return "";
    case "decimalEnclosedParen":
      return `(${n})`;
    case "decimalEnclosedCircle":
      return n >= 1 && n <= 20 ? String.fromCodePoint(0x245f + n) : String(n);
    case "hindiNumbers":
    case "devanagari":
      return String(n).replace(/[0-9]/g, (d) => DEVANAGARI[Number(d)]!);
    case "hindiVowels":
      return HINDI_VOWELS[(n - 1) % HINDI_VOWELS.length] ?? String(n);
    case "hindiConsonants":
      return HINDI_CONSONANTS[(n - 1) % HINDI_CONSONANTS.length] ?? String(n);
    default:
      return String(n);
  }
}

/** Private-use bullets from the Symbol and Wingdings fonts, as the characters they draw. */
const BULLETS: Readonly<Record<string, string>> = {
  "": "•",
  "": "▪",
  "": "➢",
  "": "✓",
  "": "❖",
  "": "□",
  "": "o",
  "": "➔",
  "": "⇨",
  "": "-",
  "": "●",
  "": "■",
  "": "❑",
  "": "®",
};

export const bulletOf = (text: string): string =>
  text.replace(/[\uF000-\uF0FF]/g, (c) => BULLETS[c] ?? "•");

function readLevel(el: El): Level {
  const jc = val(el, "w:lvlJc");
  const suff = val(el, "w:suff");
  const restart = val(el, "w:lvlRestart");
  const level: Level = {
    start: Number(val(el, "w:start") ?? "1") || 0,
    fmt: val(el, "w:numFmt") ?? "decimal",
    text: val(el, "w:lvlText") ?? "",
    suff: suff === "space" || suff === "nothing" ? suff : "tab",
    legal: child(el, "w:isLgl") !== undefined && val(el, "w:isLgl") !== "0",
  };
  if (jc === "center") level.jc = "center";
  else if (jc === "right" || jc === "end") level.jc = "right";
  const pPr = child(el, "w:pPr");
  const rPr = child(el, "w:rPr");
  if (pPr) level.pPr = pPr;
  if (rPr) level.rPr = rPr;
  if (restart !== undefined) level.restart = Number(restart) - 1;
  return level;
}

export class Numbering {
  readonly #abstract = new Map<string, { levels: Level[]; styleLink?: string }>();
  readonly #instances = new Map<string, Instance>();
  /** numStyleLink: a list style's own numId, which the abstract list that names it stands for. */
  readonly #styleNum: (style: string) => string | undefined;

  constructor(numbering: El | undefined, styleNum: (style: string) => string | undefined) {
    this.#styleNum = styleNum;
    for (const a of kids(numbering, "w:abstractNum")) {
      const id = a.a["w:abstractNumId"];
      if (id === undefined) continue;
      const levels: Level[] = [];
      for (const l of kids(a, "w:lvl")) {
        const i = Number(l.a["w:ilvl"] ?? "0");
        if (i >= 0 && i < 9) levels[i] = readLevel(l);
      }
      const link = val(a, "w:numStyleLink");
      this.#abstract.set(id, link === undefined ? { levels } : { levels, styleLink: link });
    }
    for (const n of kids(numbering, "w:num")) {
      const id = n.a["w:numId"];
      const abs = val(n, "w:abstractNumId");
      if (id === undefined || abs === undefined) continue;
      const overrides = new Map<number, { start?: number; level?: Level }>();
      for (const o of kids(n, "w:lvlOverride")) {
        const i = Number(o.a["w:ilvl"] ?? "0");
        const start = val(o, "w:startOverride");
        const lvl = child(o, "w:lvl");
        overrides.set(i, {
          ...(start !== undefined && { start: Number(start) }),
          ...(lvl !== undefined && { level: readLevel(lvl) }),
        });
      }
      this.#instances.set(id, { abs, overrides });
    }
  }

  /** The abstract list an instance counts in, following numStyleLink once. */
  absOf(numId: string): string | undefined {
    const inst = this.#instances.get(numId);
    if (inst === undefined) return undefined;
    const abs = this.#abstract.get(inst.abs);
    if (abs?.styleLink !== undefined) {
      const linked = this.#styleNum(abs.styleLink);
      const target = linked === undefined ? undefined : this.#instances.get(linked);
      if (target !== undefined && target.abs !== inst.abs) return target.abs;
    }
    return inst.abs;
  }

  /** A level of an instance, its override applied. */
  level(numId: string, ilvl: number): Level | undefined {
    const inst = this.#instances.get(numId);
    const abs = this.absOf(numId);
    if (inst === undefined || abs === undefined) return undefined;
    return inst.overrides.get(ilvl)?.level ?? this.#abstract.get(abs)?.levels[ilvl];
  }

  startOverride(numId: string, ilvl: number): number | undefined {
    return this.#instances.get(numId)?.overrides.get(ilvl)?.start;
  }
}

/** One counting pass, for one view. */
export class Counter {
  readonly #n: Numbering;
  readonly #counts = new Map<string, Map<number, number>>();
  readonly #restarted = new Set<string>();

  constructor(n: Numbering) {
    this.#n = n;
  }

  /** The number's text for the next paragraph at this list level, or null where it has none. */
  next(numId: string, ilvl: number): string | null {
    if (numId === "0") return null;
    const abs = this.#n.absOf(numId);
    const level = this.#n.level(numId, ilvl);
    if (abs === undefined || level === undefined) return null;
    let counts = this.#counts.get(abs);
    if (counts === undefined) {
      counts = new Map();
      this.#counts.set(abs, counts);
    }
    const key = `${numId}:${ilvl}`;
    const over = this.#n.startOverride(numId, ilvl);
    if (over !== undefined && !this.#restarted.has(key)) {
      this.#restarted.add(key);
      counts.set(ilvl, over - 1);
    }
    counts.set(ilvl, (counts.get(ilvl) ?? level.start - 1) + 1);
    // every deeper level starts again, unless its lvlRestart names a level above this one
    for (let d = ilvl + 1; d < 9; d++) {
      const deeper = this.#n.level(numId, d);
      if (deeper?.restart !== undefined && deeper.restart < ilvl) continue;
      if (deeper?.restart === -1) continue;
      counts.delete(d);
    }
    if (level.fmt === "bullet") return bulletOf(level.text);
    return level.text.replace(/%([1-9])/g, (_m, d: string) => {
      const i = Number(d) - 1;
      const l = this.#n.level(numId, i);
      const v = counts.get(i) ?? l?.start ?? 1;
      const fmt = level.legal && l?.fmt !== "none" ? "decimal" : (l?.fmt ?? "decimal");
      return formatNumber(v, fmt);
    });
  }
}
