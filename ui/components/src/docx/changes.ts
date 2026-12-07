// The file's tracked changes, gathered as the walk meets them and grouped as the host's revisions list groups them
// (stetdoc's check): each w:id is its own change, a change inside another included, except a paragraph inserted or
// deleted whole (its runs and its mark), a table row inserted or deleted whole (the row and everything in it) and a
// move (its source and its landing, paired by their range's name), which are one change carrying every id in them.
// A decision names a change's ids, so the view's changes and the host's line up one to one.
import type { Block, Change, Inline, Rev } from "./model.ts";

type Place = Change["place"];

type Proto = {
  /** The file's w:ids, as the host names them. */
  ids: Set<number>;
  /** The handles its revision elements carry (Rev.c until renumbered): one per part and w:id. */
  handles: Set<number>;
  kind: Change["kind"];
  author: string;
  /** Every author whose revision is in it: a paragraph inserted whole by one person may hold runs another inserted. */
  authors: Set<string>;
  at: string | null;
  place: Place;
  text: string;
  /** All its words' fingerprint, not only the first 200 characters'. */
  sum: number;
  /** The order it was first met in. */
  order: number;
};

const MAX_TEXT = 200;

/** FNV-1a over `s`, from `h`. */
function mix(h: number, s: string): number {
  let x = h;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return x;
}

export class Changes {
  /** A part and w:id (a body change and a header's with the same id are two changes) to its handle, and each
   * handle's change. */
  readonly #byKey = new Map<string, number>();
  readonly #keys: string[] = [];
  readonly #byHandle = new Map<number, Proto>();
  readonly #protos: Proto[] = [];
  /** A change element with no usable w:id gets one of these, past any id a file can hold. */
  #spare = 2 ** 32;
  place: Place = null;
  /** The part the walk is in where the place has several (a header part, the footnotes or the endnotes): a w:id is
   * the file's within its part, so two header parts that use the same id hold two changes. */
  part: string | null = null;
  /** The move ranges open where the walk is (a range's w:id to its w:name), and each move's ids by name: a move's
   * two sides, its source and its landing, are one change, as Word decides them and the host lists them. */
  readonly #moving = new Map<string, string>();
  readonly #moves = new Map<string, Set<number>>();

  /** A move range's start (w:moveFromRangeStart, w:moveToRangeStart) or end, as the walk meets it. */
  moveRange(start: boolean, a: Readonly<Record<string, string>>): void {
    const id = a["w:id"] ?? "";
    const name = a["w:name"];
    if (!start) this.#moving.delete(id);
    else if (name !== undefined && name !== "" && this.#moving.size < 64)
      this.#moving.set(id, name);
  }

  /** The change a revision element stands for: one per part and w:id, the first meeting setting its author and
   * date. Its Rev carries the change's handle, never the w:id: a file that uses an id again in another part (the body
   * and a header) has two changes, each drawn, inked and decided as its own. */
  rev(t: Rev["t"], a: Readonly<Record<string, string>>, kind?: Change["kind"]): Rev {
    const raw = a["w:id"];
    const id = raw !== undefined && /^\d{1,10}$/.test(raw) ? Number(raw) : this.#spare++;
    const key = `${this.part ?? this.place ?? "body"}:${id}`;
    let h = this.#byKey.get(key);
    if (h === undefined) {
      h = this.#byKey.size;
      this.#byKey.set(key, h);
      this.#keys.push(key);
      const p: Proto = {
        ids: new Set([id]),
        handles: new Set([h]),
        kind: kind ?? (t === "ins" ? "insert" : t === "del" ? "delete" : "move"),
        author: (a["w:author"] ?? "").slice(0, 200),
        authors: new Set([(a["w:author"] ?? "").slice(0, 200)]),
        at: a["w:date"] ?? null,
        place: this.place,
        text: "",
        sum: 0x811c9dc5,
        order: this.#protos.length,
      };
      this.#byHandle.set(h, p);
      this.#protos.push(p);
    }
    if ((t === "mf" || t === "mt") && this.#moving.size > 0) {
      const name = [...this.#moving.values()].at(-1)!;
      const handles = this.#moves.get(name) ?? new Set<number>();
      if (handles.size < 10_000) handles.add(h);
      this.#moves.set(name, handles);
    }
    return id < 2 ** 32 ? { t, c: h, w: id } : { t, c: h };
  }

  /** Adds words to a change's text, and to the fingerprint of all of them. */
  words(rev: Rev, text: string): void {
    const p = this.#byHandle.get(rev.c);
    if (p === undefined) return;
    if (p.text.length < MAX_TEXT) p.text = (p.text + text).slice(0, MAX_TEXT);
    p.sum = mix(p.sum, text);
  }

  /** Makes the changes these handles stand for one change: a paragraph or row inserted or deleted whole, a move. */
  join(handles: readonly number[]): void {
    const groups = [
      ...new Set(
        handles.map((h) => this.#byHandle.get(h)).filter((p): p is Proto => p !== undefined),
      ),
    ];
    const [first, ...rest] = groups.sort((x, y) => x.order - y.order);
    if (first === undefined) return;
    for (const p of rest) {
      for (const id of p.ids) first.ids.add(id);
      for (const a of p.authors) first.authors.add(a);
      for (const h of p.handles) {
        first.handles.add(h);
        this.#byHandle.set(h, first);
      }
      if (first.text.length < MAX_TEXT && p.text !== "")
        first.text = `${first.text} ${p.text}`.trim().slice(0, MAX_TEXT);
      first.sum = mix(first.sum, `\u0000${p.sum}`);
      p.ids.clear();
      p.handles.clear();
    }
  }

  /** A handle's part and w:id: what a block's hash names a change by, so it stays the same when changes elsewhere
   * come or go. */
  keyOf(h: number): string {
    return this.#keys[h] ?? String(h);
  }

  /** The author of the change a handle belongs to. */
  authorOf(h: number): string | undefined {
    return this.#byHandle.get(h)?.author;
  }

  /** The changes in the order they were met, and each id's index among them. */
  finish(): { list: Change[]; index: Map<number, number> } {
    for (const ids of this.#moves.values()) if (ids.size > 1) this.join([...ids]);
    const list: Change[] = [];
    const index = new Map<number, number>();
    for (const p of this.#protos) {
      if (p.handles.size === 0) continue;
      const ids = [...p.ids].filter((id) => id < 2 ** 32).sort((x, y) => x - y);
      for (const h of p.handles) index.set(h, list.length);
      const key = this.keyOf([...p.handles][0] ?? 0);
      list.push({
        key,
        ids,
        kind: p.kind,
        author: p.author,
        authors: [...p.authors],
        at: p.at,
        place: p.place,
        text: p.text,
        sum: `${p.sum.toString(36)}`,
      });
    }
    return { list, index };
  }
}

/** Every Rev in `blocks` and the changes lists on blocks re-pointed from handles to change indexes. */
export function renumber(
  blocks: Block[],
  index: Map<number, number>,
  done: WeakSet<Rev> = new WeakSet(),
): void {
  // one Rev is shared by every run of its w:ins, and stands under every change nested in it: each re-pointed once
  const fix = (r: Rev | undefined) => {
    for (; r !== undefined && !done.has(r); r = r.under) {
      done.add(r);
      r.c = index.get(r.c) ?? -1;
    }
  };
  const inline = (x: Inline) => {
    if ("rev" in x) fix(x.rev);
    if (x.k === "t" && x.fc !== undefined) x.fc = index.get(x.fc) ?? -1;
    if (x.k === "box") renumber(x.blocks, index, done);
    if (x.k === "ruby") for (const b of x.base) inline(b);
  };
  for (const b of blocks) {
    if (b.k === "p") {
      fix(b.mark);
      if (b.pc !== undefined) b.pc = index.get(b.pc) ?? -1;
      for (const x of b.r) inline(x);
      if (b.ch !== undefined)
        b.ch = [...new Set(b.ch.map((c) => index.get(c) ?? -1))].filter((c) => c >= 0);
    } else {
      for (const row of b.rows) {
        fix(row.rev);
        for (const cell of row.cells) renumber(cell.blocks, index, done);
      }
      if (b.ch !== undefined)
        b.ch = [...new Set(b.ch.map((c) => index.get(c) ?? -1))].filter((c) => c >= 0);
    }
  }
}
