// The file's tracked changes, gathered as the walk meets them and grouped as the host's revisions list groups them
// (stetdoc's check): each w:id is its own change, except a paragraph inserted or deleted whole (its runs and its mark)
// and a table row inserted or deleted whole (the row and everything in it), which are one change carrying every id
// in them. A decision names a change's ids, so the view's changes and the host's line up one to one.
import type { Block, Change, Inline, Rev } from "./model.ts";

type Place = Change["place"];

type Proto = {
  ids: Set<number>;
  kind: Change["kind"];
  author: string;
  at: string | null;
  place: Place;
  text: string;
  /** The order it was first met in. */
  order: number;
};

const MAX_TEXT = 200;

export class Changes {
  readonly #byId = new Map<number, Proto>();
  readonly #protos: Proto[] = [];
  /** A change element with no usable w:id gets one of these, past any id a file can hold. */
  #spare = 2 ** 32;
  place: Place = null;

  /** The change a revision element stands for: one per w:id, the first meeting setting its author and date. */
  rev(t: Rev["t"], a: Readonly<Record<string, string>>, kind?: Change["kind"]): Rev {
    const raw = a["w:id"];
    const id = raw !== undefined && /^\d{1,10}$/.test(raw) ? Number(raw) : this.#spare++;
    let p = this.#byId.get(id);
    if (p === undefined) {
      p = {
        ids: new Set([id]),
        kind: kind ?? (t === "ins" ? "insert" : t === "del" ? "delete" : "move"),
        author: (a["w:author"] ?? "").slice(0, 200),
        at: a["w:date"] ?? null,
        place: this.place,
        text: "",
        order: this.#protos.length,
      };
      this.#byId.set(id, p);
      this.#protos.push(p);
    }
    return { t, c: id };
  }

  /** Adds words to a change's text. */
  words(rev: Rev, text: string): void {
    const p = this.#byId.get(rev.c);
    if (p !== undefined && p.text.length < MAX_TEXT) p.text = (p.text + text).slice(0, MAX_TEXT);
  }

  /** Makes the changes these ids stand for one change: a paragraph or row inserted or deleted whole. */
  join(ids: readonly number[]): void {
    const groups = [
      ...new Set(ids.map((id) => this.#byId.get(id)).filter((p): p is Proto => p !== undefined)),
    ];
    const [first, ...rest] = groups.sort((x, y) => x.order - y.order);
    if (first === undefined) return;
    for (const p of rest) {
      for (const id of p.ids) {
        first.ids.add(id);
        this.#byId.set(id, first);
      }
      if (first.text.length < MAX_TEXT && p.text !== "")
        first.text = `${first.text} ${p.text}`.trim().slice(0, MAX_TEXT);
      p.ids.clear();
    }
  }

  /** The author of the change an id belongs to. */
  authorOf(id: number): string | undefined {
    return this.#byId.get(id)?.author;
  }

  /** The changes in the order they were met, and each id's index among them. */
  finish(): { list: Change[]; index: Map<number, number> } {
    const list: Change[] = [];
    const index = new Map<number, number>();
    for (const p of this.#protos) {
      if (p.ids.size === 0) continue;
      const ids = [...p.ids].filter((id) => id < 2 ** 32).sort((x, y) => x - y);
      for (const id of p.ids) index.set(id, list.length);
      list.push({ ids, kind: p.kind, author: p.author, at: p.at, place: p.place, text: p.text });
    }
    return { list, index };
  }
}

/** Every Rev in `blocks` and the changes lists on blocks re-pointed from w:ids to change indexes. */
export function renumber(blocks: Block[], index: Map<number, number>): void {
  const fix = (r: Rev | undefined) => {
    if (r !== undefined) r.c = index.get(r.c) ?? -1;
  };
  const inline = (x: Inline) => {
    if ("rev" in x) fix(x.rev);
    if (x.k === "t" && x.fc !== undefined) x.fc = index.get(x.fc) ?? -1;
    if (x.k === "box") renumber(x.blocks, index);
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
        for (const cell of row.cells) renumber(cell.blocks, index);
      }
      if (b.ch !== undefined)
        b.ch = [...new Set(b.ch.map((c) => index.get(c) ?? -1))].filter((c) => c >= 0);
    }
  }
}
