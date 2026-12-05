// Find within the page: the words as the view shows them (Final leaves out what was deleted, Original what was
// inserted), matched without case and with curly and straight quotes alike, every hit marked through the CSS Custom
// Highlight API, which paints without touching the page's elements, and the hit in hand marked apart. Where the
// window lacks the API the hit in hand is selected instead.

const HIDDEN: Readonly<Record<string, string>> = {
  changes: ".wv-marks, .wn, sup.wnr",
  final:
    ".wv-marks, .r-del, .r-mf, .wp[data-gone='final'], tr.r-row-del, [data-off].r-del, [data-off].r-mf",
  original: ".wv-marks, .r-ins, .r-mt, .wp[data-gone='original'], tr.r-row-ins",
};

/** Words folded the way Find matches them. */
export const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/ /g, " ");

type Index = { text: string; nodes: Text[]; starts: number[] };

/** The page's words in one string, with where each text node starts in it. */
export function indexOf(scope: HTMLElement, view: string): Index {
  const hidden = HIDDEN[view] ?? HIDDEN["changes"]!;
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = "";
  let block: Element | null = null;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (parent === null || parent.closest(hidden) !== null) continue;
    if (parent.style.display === "none") continue;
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

function rangeOf(index: Index, from: number, to: number): Range | null {
  const a = locate(index, from, false);
  const b = locate(index, to, true);
  if (a === null || b === null) return null;
  const r = document.createRange();
  r.setStart(a[0], a[1]);
  r.setEnd(b[0], b[1]);
  return r;
}

type Highlights = { set: (name: string, h: unknown) => void; delete: (name: string) => void };

const registry = (): Highlights | null => {
  const css = (globalThis as { CSS?: { highlights?: Highlights } }).CSS;
  const Ctor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  return css?.highlights !== undefined && Ctor !== undefined ? css.highlights : null;
};

/** Marks every hit, and the one in hand apart; null clears. */
export function mark(hits: readonly Range[], now: number | null): void {
  const reg = registry();
  const Ctor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (reg === null || Ctor === undefined) {
    const sel = document.getSelection();
    const hit = now === null ? undefined : hits[now];
    if (sel !== null && hit !== undefined) {
      sel.removeAllRanges();
      sel.addRange(hit);
    }
    return;
  }
  if (hits.length === 0) {
    reg.delete("wv-find");
    reg.delete("wv-find-now");
    return;
  }
  reg.set("wv-find", new Ctor(...hits));
  const hit = now === null ? undefined : hits[now];
  if (hit === undefined) reg.delete("wv-find-now");
  else reg.set("wv-find-now", new Ctor(hit));
}
