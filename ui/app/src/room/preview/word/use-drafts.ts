// A reply being typed belongs to the thread it was typed on, known by the thread's own content: its first comment's
// author, date and words, and the words it is anchored to on the page. Never by the comment's w:id or its place,
// which a reload can give another thread. The drafts are held here, by the view, so a card going away (a filter, a
// narrow pane's card closed, a reload) never takes one with it. When a newer file's page is whole, a draft goes back
// to the one open thread whose content is its thread's; where no thread is (it went, it changed, it was resolved, or
// two threads are alike), the draft stays, unsent, shown apart with its words to copy (word-thread.tsx's
// LooseDrafts), and nothing sends it. While a newer file is drawn, a thread keeps its draft only where the comment now
// holding its w:id still has its author, date and words. Not a component: word-view.tsx uses it.
import { useEffect, useState, type RefObject } from "react";
import type { Comment, Doc } from "@clauseo/components/docx/model.ts";
import { wordsOf } from "./said.ts";

/** A thread's own content without what it is anchored to: read from the file alone. */
const headOf = (c: Comment) => JSON.stringify([c.author, c.at, wordsOf(c.blocks)]);

/** The words thread `id` is anchored to on the page: every piece marked with it, in order. */
function anchorOf(sheet: HTMLElement, id: string): string {
  const k = CSS.escape(id);
  return [...sheet.querySelectorAll(`[data-cm~="${k}"], [data-cm-at="${k}"]`)]
    .filter((el) => el.closest(".wv-lane") === null)
    .map((el) => el.textContent ?? "")
    .join("");
}

/** One drawing's threads: each open thread's key by its w:id, and the comment it was read from. */
type Bound = {
  doc: Doc;
  key: ReadonlyMap<string, string>;
  head: ReadonlyMap<string, string>;
  /** The keys of the threads a reply can be typed on (open ones). */
  open: ReadonlySet<string>;
};

export function useDrafts(o: {
  doc: Doc | null;
  /** The page of `doc` is whole (use-steps.ts's ready). */
  ready: boolean;
  sheet: RefObject<HTMLElement | null>;
  /** How many drawings have been whole: a key two alike threads share is this drawing's only. */
  arrived: number;
}) {
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(new Map());
  const [bound, setBound] = useState<Bound | null>(null);
  useEffect(() => {
    const s = o.sheet.current;
    if (!o.ready || o.doc === null || s === null) return;
    const sig = new Map<string, string>();
    const head = new Map<string, string>();
    const seen = new Map<string, number>();
    for (const c of o.doc.comments) {
      if (c.parent !== null) continue;
      const k = JSON.stringify([headOf(c), anchorOf(s, c.id)]);
      sig.set(c.id, k);
      head.set(c.id, headOf(c));
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    // two threads alike in every way: each one's key is its id in this drawing only, never found again
    const key = new Map<string, string>();
    for (const [id, k] of sig) key.set(id, seen.get(k) === 1 ? k : `${k}#${o.arrived}#${id}`);
    const open = new Set<string>();
    for (const c of o.doc.comments) if (c.parent === null && !c.done) open.add(key.get(c.id)!);
    setBound({ doc: o.doc, key, head, open });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [o.ready, o.doc, o.arrived]);

  /** Thread `id`'s key now; null where it has none (no drawing read yet, or, while a newer file is drawn, the comment
   * holding its id is another's). */
  const keyOf = (id: string): string | null => {
    if (bound === null || o.doc === null) return null;
    const k = bound.key.get(id);
    if (k === undefined) return null;
    if (bound.doc === o.doc) return k;
    const now = o.doc.comments.find((c) => c.id === id && c.parent === null);
    return now !== undefined && headOf(now) === bound.head.get(id) ? k : null;
  };
  const textOf = (id: string) => {
    const k = keyOf(id);
    return k === null ? "" : (drafts.get(k) ?? "");
  };
  const setText = (id: string, t: string | ((was: string) => string)) => {
    const k = keyOf(id);
    if (k === null) return;
    setDrafts((m) => {
      const next = new Map(m);
      const v = typeof t === "function" ? t(m.get(k) ?? "") : t;
      if (v === "") next.delete(k);
      else next.set(k, v);
      return next;
    });
  };
  /** The drafts no open thread on this page is theirs: shown apart, never sent. */
  const loose =
    bound === null || bound.doc !== o.doc || !o.ready
      ? []
      : [...drafts]
          .filter(([k, t]) => t.trim() !== "" && !bound.open.has(k))
          .map(([k, text]) => ({ k, text }));
  const drop = (k: string) =>
    setDrafts((m) => {
      const next = new Map(m);
      next.delete(k);
      return next;
    });
  return { textOf, setText, loose, drop };
}
