// The kit's pure helpers (kit.ts puts them on window.clauseo): a date in the room's language, lanes for labels that
// would collide, and a word-level difference between two texts. No DOM.
import type { ViewLang } from "./protocol.ts";

/** A date-only ISO string ("2026-03-04"): read as that calendar day, never shifted by the computer's zone. */
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** `iso` as the room says a date in `lang`: "4 March 2026" by default (en-IN, hi-IN), `opts` as Intl's options.
 * A date-only string is that day wherever the computer is; anything Date can't read comes back as given. */
export function formatDate(
  iso: string,
  lang: ViewLang,
  opts: Intl.DateTimeFormatOptions = {},
): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const shape: Intl.DateTimeFormatOptions =
    Object.keys(opts).length === 0 ? { day: "numeric", month: "long", year: "numeric" } : opts;
  const zone = DAY_ONLY.test(iso) && shape.timeZone === undefined ? { timeZone: "UTC" } : {};
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { ...shape, ...zone }).format(
    at,
  );
}

/** One item to place: where it starts and ends along the axis, in any unit. */
export type Span = { start: number; end: number };

/** The lane of each item, in the order given: the lowest lane whose last item ends at least `gap` before it starts,
 * taking the items by where they start. A timeline's labels so placed never collide; the lanes used are the
 * largest + 1. */
export function lanes(items: readonly Span[], opts: { gap?: number } = {}): number[] {
  const gap = opts.gap ?? 0;
  const order = items.map((_, i) => i).sort((a, b) => items[a]!.start - items[b]!.start || a - b);
  const ends: number[] = [];
  const out = Array.from({ length: items.length }, () => 0);
  for (const i of order) {
    const { start, end } = items[i]!;
    let lane = ends.findIndex((e) => e + gap <= start);
    if (lane < 0) lane = ends.length;
    ends[lane] = Math.max(start, end);
    out[i] = lane;
  }
  return out;
}

/** One run of a difference: words both texts share, words only the second has, words only the first had. */
export type DiffPart = { op: "same" | "ins" | "del"; text: string };

/** The most words compared word by word; past it the difference is the whole of one against the other. */
const CELLS_MAX = 1_000_000;

/** The difference from `a` to `b`, word by word (spaces kept with the words they follow), as runs. */
export function diff(a: string, b: string): DiffPart[] {
  const x = a.match(/\s+|[^\s]+/g) ?? [];
  const y = b.match(/\s+|[^\s]+/g) ?? [];
  const parts: DiffPart[] = [];
  const push = (op: DiffPart["op"], text: string) => {
    const last = parts[parts.length - 1];
    if (last !== undefined && last.op === op) last.text += text;
    else if (text !== "") parts.push({ op, text });
  };
  if (x.length * y.length > CELLS_MAX) {
    push("del", a);
    push("ins", b);
    return parts;
  }
  // the longest common subsequence, from the ends, in one flat table
  const w = y.length + 1;
  const lcs = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i -= 1)
    for (let j = y.length - 1; j >= 0; j -= 1)
      lcs[i * w + j] =
        x[i] === y[j]
          ? lcs[(i + 1) * w + j + 1]! + 1
          : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      push("same", x[i]!);
      i += 1;
      j += 1;
    } else if (lcs[(i + 1) * w + j]! >= lcs[i * w + j + 1]!) {
      push("del", x[i]!);
      i += 1;
    } else {
      push("ins", y[j]!);
      j += 1;
    }
  }
  for (; i < x.length; i += 1) push("del", x[i]!);
  for (; j < y.length; j += 1) push("ins", y[j]!);
  return parts;
}
