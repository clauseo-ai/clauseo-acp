// Office Math (OMML, m:oMath) as a MathML tree the page builds element by element: fractions, scripts, radicals, sums
// and integrals with their limits, delimiters, matrices and equation arrays, accents, bars, functions, limits. A
// structure this reader doesn't know keeps its words, in order, so an equation never loses what it says. A paragraph's
// equations together have at most MAX_NODES nodes, counting the ones their letters make (the page builds a paragraph
// at once): one that would pass what is left is not drawn as one (its words stand in).
import { child, kids, textOf, type El } from "./xml.ts";

/** A MathML element: its name, attributes, and children or text. */
export type MathNode = { t: string; a?: Record<string, string>; c?: MathNode[]; x?: string };

export const MAX_NODES = 20_000;

const row = (c: MathNode[]): MathNode => (c.length === 1 ? c[0]! : { t: "mrow", c });
const op = (x: string, a?: Record<string, string>): MathNode => ({ t: "mo", x, ...(a && { a }) });

/** Words as MathML tokens: numbers as mn, each letter as mi (italic, as Word sets them), the rest as mo. */
function tokens(text: string, plain: boolean): MathNode[] {
  if (plain) return text === "" ? [] : [{ t: "mtext", x: text }];
  const out: MathNode[] = [];
  const re = /(\d+(?:[.,]\d+)*)|(\p{L})|(\s+)|(.)/gu;
  for (const m of text.matchAll(re)) {
    if (m[1] !== undefined) out.push({ t: "mn", x: m[1] });
    else if (m[2] !== undefined) out.push({ t: "mi", x: m[2] });
    else if (m[4] !== undefined) out.push(op(m[4]));
  }
  return out;
}

class Convert {
  count = 0;
  constructor(readonly most: number = MAX_NODES) {}

  /** A sequence of OMML elements (an m:e, an m:num, a whole m:oMath) as one row. */
  seq(el: El | undefined): MathNode {
    const out: MathNode[] = [];
    for (const c of el?.c ?? []) if (typeof c !== "string") out.push(...this.one(c));
    return row(out);
  }

  arg(el: El | undefined, name: string): MathNode {
    return this.seq(child(el, name));
  }

  one(e: El): MathNode[] {
    if (++this.count > this.most) return [];
    const pr = (name: string) => child(e, name);
    switch (e.n) {
      case "m:r": {
        const rPr = child(e, "m:rPr");
        const plain = child(rPr, "m:nor") !== undefined || child(rPr, "m:sty")?.a["m:val"] === "p";
        const text = kids(e, "m:t").map(textOf).join("");
        // a run's own Word text (w:t) inside math, as some files write it
        const words = text !== "" ? text : kids(e, "w:t").map(textOf).join("");
        // every letter is a node of its own: counted, so one run of many letters can't pass the cap by being one run
        const out = tokens(words.slice(0, this.most), plain);
        this.count += out.length;
        return this.count > this.most ? [] : out;
      }
      case "m:f": {
        const type = child(pr("m:fPr"), "m:type")?.a["m:val"];
        const num = this.arg(e, "m:num");
        const den = this.arg(e, "m:den");
        if (type === "lin") return [num, op("/"), den];
        return [
          { t: "mfrac", c: [num, den], ...(type === "noBar" && { a: { linethickness: "0" } }) },
        ];
      }
      case "m:sSup":
        return [{ t: "msup", c: [this.arg(e, "m:e"), this.arg(e, "m:sup")] }];
      case "m:sSub":
        return [{ t: "msub", c: [this.arg(e, "m:e"), this.arg(e, "m:sub")] }];
      case "m:sSubSup":
        return [
          { t: "msubsup", c: [this.arg(e, "m:e"), this.arg(e, "m:sub"), this.arg(e, "m:sup")] },
        ];
      case "m:sPre":
        return [
          {
            t: "mmultiscripts",
            c: [
              this.arg(e, "m:e"),
              { t: "mprescripts" },
              this.arg(e, "m:sub"),
              this.arg(e, "m:sup"),
            ],
          },
        ];
      case "m:rad": {
        const hide = child(pr("m:radPr"), "m:degHide");
        const deg = child(e, "m:deg");
        const empty = deg === undefined || deg.c.every((c) => typeof c === "string");
        if ((hide !== undefined && (hide.a["m:val"] ?? "1") !== "0") || empty)
          return [{ t: "msqrt", c: [this.arg(e, "m:e")] }];
        return [{ t: "mroot", c: [this.arg(e, "m:e"), this.seq(deg)] }];
      }
      case "m:nary": {
        const p = pr("m:naryPr");
        const chr = child(p, "m:chr")?.a["m:val"] ?? "∫";
        const under =
          (child(p, "m:limLoc")?.a["m:val"] ?? (chr === "∫" ? "subSup" : "undOvr")) === "undOvr";
        const hidden = (name: string) => {
          const h = child(p, name);
          return h !== undefined && (h.a["m:val"] ?? "1") !== "0";
        };
        const big = op(chr, { largeop: "true", movablelimits: "false" });
        const sub = hidden("m:subHide") ? null : this.arg(e, "m:sub");
        const sup = hidden("m:supHide") ? null : this.arg(e, "m:sup");
        let head: MathNode = big;
        if (sub !== null && sup !== null)
          head = { t: under ? "munderover" : "msubsup", c: [big, sub, sup] };
        else if (sub !== null) head = { t: under ? "munder" : "msub", c: [big, sub] };
        else if (sup !== null) head = { t: under ? "mover" : "msup", c: [big, sup] };
        return [head, this.arg(e, "m:e")];
      }
      case "m:d": {
        const p = pr("m:dPr");
        const at = (name: string, d: string) => child(p, name)?.a["m:val"] ?? d;
        const beg = at("m:begChr", "(");
        const end = at("m:endChr", ")");
        const sep = at("m:sepChr", "|");
        const parts: MathNode[] = [];
        if (beg !== "") parts.push(op(beg, { fence: "true", stretchy: "true" }));
        kids(e, "m:e").forEach((x, i) => {
          if (i > 0) parts.push(op(sep, { separator: "true" }));
          parts.push(this.seq(x));
        });
        if (end !== "") parts.push(op(end, { fence: "true", stretchy: "true" }));
        return [{ t: "mrow", c: parts }];
      }
      case "m:m":
        return [
          {
            t: "mtable",
            c: kids(e, "m:mr").map((r) => ({
              t: "mtr",
              c: kids(r, "m:e").map((x) => ({ t: "mtd", c: [this.seq(x)] })),
            })),
          },
        ];
      case "m:eqArr":
        return [
          {
            t: "mtable",
            a: { columnalign: "left" },
            c: kids(e, "m:e").map((x) => ({ t: "mtr", c: [{ t: "mtd", c: [this.seq(x)] }] })),
          },
        ];
      case "m:acc": {
        const chr = child(pr("m:accPr"), "m:chr")?.a["m:val"] ?? "̂";
        return [
          {
            t: "mover",
            a: { accent: "true" },
            c: [this.arg(e, "m:e"), op(chr, { stretchy: "true" })],
          },
        ];
      }
      case "m:bar": {
        const top = child(pr("m:barPr"), "m:pos")?.a["m:val"] === "top";
        return [
          {
            t: top ? "mover" : "munder",
            a: { [top ? "accent" : "accentunder"]: "true" },
            c: [this.arg(e, "m:e"), op(top ? "‾" : "_", { stretchy: "true" })],
          },
        ];
      }
      case "m:groupChr": {
        const p = pr("m:groupChrPr");
        const chr = child(p, "m:chr")?.a["m:val"] ?? "⏟";
        const top = child(p, "m:pos")?.a["m:val"] === "top";
        return [
          { t: top ? "mover" : "munder", c: [this.arg(e, "m:e"), op(chr, { stretchy: "true" })] },
        ];
      }
      case "m:limLow":
        return [{ t: "munder", c: [this.arg(e, "m:e"), this.arg(e, "m:lim")] }];
      case "m:limUpp":
        return [{ t: "mover", c: [this.arg(e, "m:e"), this.arg(e, "m:lim")] }];
      case "m:func": {
        // a function's name is one upright word (sin, log, lim), a thin space after it, as Word sets it
        const name = this.arg(e, "m:fName");
        const letters = name.t === "mrow" && name.c?.every((n) => n.t === "mi") === true;
        const word: MathNode = letters
          ? { t: "mi", x: (name.c ?? []).map((n) => n.x ?? "").join("") }
          : name;
        return [word, op("\u2061"), { t: "mspace", a: { width: "0.17em" } }, this.arg(e, "m:e")];
      }
      case "m:borderBox":
        return [{ t: "menclose", a: { notation: "box" }, c: [this.arg(e, "m:e")] }];
      case "m:box":
        return [this.arg(e, "m:e")];
      case "m:phant": {
        const show = child(pr("m:phantPr"), "m:show")?.a["m:val"];
        return [
          show === "0" || show === "off"
            ? { t: "mphantom", c: [this.arg(e, "m:e")] }
            : this.arg(e, "m:e"),
        ];
      }
      case "m:oMath":
        return [this.seq(e)];
      default:
        // properties carry no words; anything else keeps its words in order
        if (e.n.endsWith("Pr")) return [];
        return e.n.startsWith("m:") ? [this.seq(e)] : [];
    }
  }
}

/** An m:oMath or m:oMathPara as MathML: the tree, whether it stands as its own line (a display equation), and how
 * many nodes it has; null where it would have more than `most` (what its paragraph has left). */
export function mathOf(
  el: El,
  most: number = MAX_NODES,
): { m: MathNode; display: boolean; nodes: number } | null {
  const conv = new Convert(most);
  if (el.n === "m:oMathPara") {
    const lines = kids(el, "m:oMath").map((m) => conv.seq(m));
    if (lines.length === 0) return null;
    const m: MathNode =
      lines.length === 1
        ? lines[0]!
        : { t: "mtable", c: lines.map((l) => ({ t: "mtr", c: [{ t: "mtd", c: [l] }] })) };
    return conv.count > most ? null : { m, display: true, nodes: conv.count };
  }
  const m = conv.seq(el);
  return conv.count > most ? null : { m, display: false, nodes: conv.count };
}

/** The words of a MathML tree, in reading order, for Find and the text a placeholder keeps. */
export function wordsOfMath(m: MathNode): string {
  return (m.x ?? "") + (m.c ?? []).map(wordsOfMath).join("");
}
