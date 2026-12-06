// What the walk over a part carries: the styles, lists and changes of the whole file, the part's relationships, and
// the shared tables of looks (each look sent once, by index).
import type { Frame } from "./runs.ts";
import type { Changes } from "./changes.ts";
import type { Inline, Note, Para, ParaFmt, RunFmt } from "./model.ts";
import type { Numbering } from "./numbering.ts";
import type { RP } from "./props.ts";
import type { Styles } from "./styles.ts";
import type { El } from "./xml.ts";

export type Rel = { target: string; external: boolean; type: string };

/** The most blocks one file may make, past which the rest is cut with a note: a bound on hostile files. */
export const MAX_BLOCKS = 250_000;
/** Tables and text boxes inside each other, at most. */
export const MAX_NEST = 12;

export type ImageAsk = { img: Extract<Inline, { k: "img" }>; part: string };
/** A chart's or a diagram's part, read after the walk for its title and words. */
export type ObjectAsk = { obj: Extract<Inline, { k: "obj" }>; part: string };

export type Ctx = {
  styles: Styles;
  numbering: Numbering;
  changes: Changes;
  rels: Map<string, Rel>;
  /** The folder of the part being walked, for its relationships' targets ("word/"). */
  dir: string;
  images: ImageAsk[];
  objects: ObjectAsk[];
  comments: Map<string, number>;
  /** The comments whose range the walk is inside. */
  open: Set<number>;
  /** Comments whose range the walk met: a comment with none stands at its mark. */
  ranged: Set<number>;
  noteParts: { foot: Map<string, El>; end: Map<string, El> };
  notes: Note[];
  noteCount: { foot: number; end: number };
  /** The label of the note being walked, for its own w:footnoteRef. */
  noteLabel?: string | undefined;
  /** Each numbered paragraph's list level now and before a tracked change to its properties (null: none). */
  /** Paragraphs whose spacing gives way next to one of the same style (w:contextualSpacing, from any level). */
  contextual: WeakSet<Para>;
  /** A table of contents field still open at the end of the paragraph before: its result goes on into the next
   * paragraphs (only TOC fields are carried; a page field left open would swallow the words after it). */
  carry: Frame[];
  numRefs: Map<
    Para,
    {
      now: { numId: string; ilvl: number } | null;
      before: { numId: string; ilvl: number } | null;
      mark: RP;
      /** The number's look at its list level before a tracked change of it, where it had another. */
      markBefore?: RP;
    }
  >;
  autoSpacing: boolean;
  degraded: Set<string>;
  blocks: number;
  depth: number;
  /** The nodes the equations of the top-level block being read have so far (math.ts's MAX_NODES a block). */
  mathNodes: number;
  fonts: Set<string>;
  fmt: (f: RunFmt) => number;
  pfmt: (f: ParaFmt) => number;
  pfmtOf: (i: number) => ParaFmt;
  fmtOf: (i: number) => RunFmt;
  /** The paragraph walker, so inline content (a text box, a note) can walk blocks without a cycle of imports. */
  walkBlocks: (els: readonly (El | string)[], ctx: Ctx) => import("./model.ts").Block[];
};

/** A dedupe table: each value's index, by its JSON. */
export function table<T>(list: T[]): (v: T) => number {
  const seen = new Map<string, number>();
  return (v: T) => {
    const key = JSON.stringify(v);
    let i = seen.get(key);
    if (i === undefined) {
      i = list.length;
      list.push(v);
      seen.set(key, i);
    }
    return i;
  };
}

/** A relationship's target as a part name: relative to `dir`, "../" and "./" resolved, never above the root. */
export function partOf(dir: string, target: string): string {
  const parts = (target.startsWith("/") ? target.slice(1) : dir + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}
