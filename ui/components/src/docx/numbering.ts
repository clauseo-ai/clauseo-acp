// Lists and legal numbering: numbering.xml's abstract lists and their instances (overrides and style links
// followed), and the counters that turn a paragraph's list level into its number's text ("4.2(b)"), run once per view
// so Final and Original number the way they read. Counters belong to the abstract list, as Word keeps them across
// instances that share one; a startOverride restarts its instance the first time it is used.
import { formatNumber } from "./numfmt.ts";
import { child, kids, val, type El } from "./xml.ts";

export type Level = {
  start: number;
  fmt: string;
  /** A custom format's sample ("001, 002, 003, ..."), where fmt is "custom". */
  format?: string;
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

/** A list's start, as Word takes it: a whole number from 0 to 32767, so no label can grow past what Word draws (a
 * start of millions in letters made one label of millions of characters). */
const startOf = (raw: string): number => Math.min(Math.max(Math.trunc(Number(raw)) || 0, 0), 32767);

function readLevel(el: El): Level {
  const jc = val(el, "w:lvlJc");
  const suff = val(el, "w:suff");
  const restart = val(el, "w:lvlRestart");
  const level: Level = {
    start: startOf(val(el, "w:start") ?? "1"),
    fmt: val(el, "w:numFmt") ?? "decimal",
    text: val(el, "w:lvlText") ?? "",
    suff: suff === "space" || suff === "nothing" ? suff : "tab",
    legal: child(el, "w:isLgl") !== undefined && val(el, "w:isLgl") !== "0",
  };
  // Word 2010's custom formats sit in a Choice, with a plain format as the Fallback
  for (const alt of kids(el, "mc:AlternateContent")) {
    const nf = kids(alt, "mc:Choice")
      .map((c) => child(c, "w:numFmt"))
      .find((f) => f?.a["w:val"] === "custom" && f.a["w:format"] !== undefined);
    if (nf !== undefined) {
      level.fmt = "custom";
      level.format = nf.a["w:format"]!;
    } else if (child(el, "w:numFmt") === undefined) {
      level.fmt = child(child(alt, "mc:Fallback"), "w:numFmt")?.a["w:val"] ?? level.fmt;
    }
  }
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
          ...(start !== undefined && { start: startOf(start) }),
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
    // a level above that has had no paragraph yet stands at its start here, and counts as used: Word numbers a 1.1
    // with no 1. before it, and the next first-level paragraph 2. (measured)
    for (let up = 0; up < ilvl; up++)
      if (!counts.has(up)) counts.set(up, this.#n.level(numId, up)?.start ?? 1);
    // every deeper level starts again, unless its lvlRestart names a level above this one
    for (let d = ilvl + 1; d < 9; d++) {
      const deeper = this.#n.level(numId, d);
      if (deeper?.restart !== undefined && deeper.restart < ilvl) continue;
      if (deeper?.restart === -1) continue;
      counts.delete(d);
    }
    // a bullet is kept as the file has it, in the level's font: the page decides how to draw it
    if (level.fmt === "bullet") return level.text;
    return level.text.replace(/%([1-9])/g, (_m, d: string) => {
      const i = Number(d) - 1;
      const l = this.#n.level(numId, i);
      const v = counts.get(i) ?? l?.start ?? 1;
      const fmt = level.legal && l?.fmt !== "none" ? "decimal" : (l?.fmt ?? "decimal");
      return formatNumber(v, fmt, l?.format);
    });
  }
}
