// Find within the page: the words as the view shows them (Final leaves out what was deleted, Original what was
// inserted), matched without case and with curly and straight quotes alike, every hit marked through the CSS Custom
// Highlight API, which paints without touching the page's elements, and the hit in hand marked apart. Where the
// window lacks the API the hit in hand is selected instead.

export const HIDDEN: Readonly<Record<string, string>> = {
  // filtered to one person, the others' deletions are gone from Changes as from Final
  changes:
    ".wv-marks, .wv-pins, .wn, sup.wnr, .wobj-kind, .wobj-open, rt, [data-off].r-del, [data-off].r-mf, .wn-tab-off",
  final:
    ".wv-marks, .wv-pins, .wobj-kind, .wobj-open, rt, .r-del, .r-mf, .wp[data-gone~='final'], tr.r-row-del, .wn-tab-off",
  original:
    ".wv-marks, .wv-pins, .wobj-kind, .wobj-open, .r-ins, .r-mt, .wp[data-gone~='original'], tr.r-row-ins, .wn-tab-off",
};

/** Words folded the way Find matches them. */
export const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/ /g, " ");

export type Index = { text: string; nodes: Text[]; starts: number[] };

/** The page's words in one string, with where each text node starts in it. */
export function indexOf(scope: HTMLElement, view: string): Index {
  const hidden = HIDDEN[view] ?? HIDDEN["changes"]!;
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = "";
  let block: Element | null = null;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    // a line break is a space between the words on its two sides
    if (n.nodeType === Node.ELEMENT_NODE) {
      if ((n as Element).tagName === "BR" && text !== "" && !text.endsWith(" ")) text += " ";
      continue;
    }
    const parent = n.parentElement;
    if (parent === null || parent.closest(hidden) !== null) continue;
    // (an equation's elements are MathML, which may have no inline style)
    if ((parent as Partial<HTMLElement>).style?.display === "none") continue;
    // a space between blocks, so words in two paragraphs never run together into a false hit
    const p = parent.closest(".wp");
    if (p !== block && text !== "") text += " ";
    block = p;
    nodes.push(n as Text);
    starts.push(text.length);
    text += fold((n as Text).data);
  }
  return { text, nodes, starts };
}

/** The ranges where `query` stands, at most `max`. */
export function search(index: Index, query: string, max = 5000): Range[] {
  const q = fold(query.trim());
  if (q === "") return [];
  const out: Range[] = [];
  let at = index.text.indexOf(q);
  while (at >= 0 && out.length < max) {
    const r = rangeOf(index, at, at + q.length);
    if (r !== null) out.push(r);
    at = index.text.indexOf(q, at + q.length);
  }
  return out;
}

function locate(index: Index, offset: number, end: boolean): [Text, number] | null {
  // the last node starting at or before the offset (for an end, strictly before it)
  let lo = 0;
  let hi = index.starts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = index.starts[mid]!;
    if (end ? s < offset : s <= offset) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found < 0) return null;
  const node = index.nodes[found]!;
  return [node, Math.min(offset - index.starts[found]!, node.data.length)];
}

export function rangeOf(index: Index, from: number, to: number): Range | null {
  const a = locate(index, from, false);
  const b = locate(index, to, true);
  if (a === null || b === null) return null;
  const r = document.createRange();
  r.setStart(a[0], a[1]);
  r.setEnd(b[0], b[1]);
  return r;
}

type Setlike = { add: (r: Range) => void; delete: (r: Range) => boolean };
type Highlights = {
  get: (name: string) => Setlike | undefined;
  set: (name: string, h: unknown) => void;
};
type HighlightCtor = new (...r: Range[]) => Setlike;

const registry = (): { reg: Highlights; Ctor: HighlightCtor } | null => {
  const css = (globalThis as { CSS?: { highlights?: Highlights } }).CSS;
  const Ctor = (globalThis as { Highlight?: HighlightCtor }).Highlight;
  return css?.highlights !== undefined && Ctor !== undefined ? { reg: css.highlights, Ctor } : null;
};

/** One view's painted ranges, by highlight name. The page-wide highlights are shared by every open view, so each
 * view adds and takes back only its own ranges, and a closed view leaves none behind (a range holds its page). */
export class Paint {
  readonly #own = new Map<string, readonly Range[]>();

  /** Paints `ranges` under `name` (::highlight(name) in the sheet), in place of what this view painted there. */
  set(name: string, ranges: readonly Range[]): void {
    const api = registry();
    if (api === null) {
      // no highlights in this window: the find in hand is selected instead
      const hit = ranges[0];
      if (name === "wv-find-now" && hit !== undefined) {
        const sel = document.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(hit);
      }
      return;
    }
    let h = api.reg.get(name);
    if (h === undefined) {
      h = new api.Ctor();
      api.reg.set(name, h);
    }
    for (const r of this.#own.get(name) ?? []) h.delete(r);
    for (const r of ranges) h.add(r);
    this.#own.set(name, ranges);
  }

  /** Takes back everything this view painted. */
  /** The ranges painted under `name`, for whoever must check they still stand on the page. */
  get(name: string): readonly Range[] {
    return this.#own.get(name) ?? [];
  }

  clear(): void {
    for (const name of this.#own.keys()) this.set(name, []);
    this.#own.clear();
  }
}

/** Marks every hit, and the one in hand apart; none clears. */
export function mark(paint: Paint, hits: readonly Range[], now: number | null): void {
  paint.set("wv-find", hits);
  const hit = now === null ? undefined : hits[now];
  paint.set("wv-find-now", hit === undefined ? [] : [hit]);
}
