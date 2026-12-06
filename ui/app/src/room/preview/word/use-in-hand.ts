// The change in hand after a reload: the same change if it is still there (its ids, and its author, kind and words, so
// a change Word numbered again is found and a different change that took its id is not); where it is gone, the next
// one takes its place only after the lawyer's own decision, else nothing is in hand. Not a component: word-view.tsx
// uses it.
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import type { Said } from "./word-review.tsx";

export function useInHand(o: {
  doc: Doc | null;
  steps: readonly { c: Change; i: number }[];
  /** The change in hand now. */
  inHand: { c: Change; i: number } | null;
  was: RefObject<Change | null>;
  said: Said;
  setActive: Dispatch<SetStateAction<number>>;
  setSaid: Dispatch<SetStateAction<Said>>;
}) {
  const { doc, steps, setActive, setSaid } = o;
  useEffect(() => {
    if (doc === null) return;
    const was = o.was.current;
    if (was === null) {
      // the first change is in hand from the start, ringed but not scrolled to
      if (steps.length > 0) setActive((a) => (a < 0 ? 0 : a));
      return;
    }
    const same = (c: Change) =>
      c.author === was.author && c.kind === was.kind && c.text === was.text;
    let at = steps.findIndex((s) => same(s.c) && s.c.ids.some((x) => was.ids.includes(x)));
    if (at < 0) at = steps.findIndex((s) => same(s.c));
    if (at >= 0) setActive(at);
    else if (steps.length === 0 || o.said === null) setActive(-1);
    else setActive((a) => Math.min(Math.max(a, 0), steps.length - 1));
    setSaid((s) => (s === null || !("decision" in s) ? s : { ...s, left: steps.length }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, steps]);
  // whatever is in hand, however it came there (from the start, a step, a press): what a reload looks for; after the
  // search above, so a reload's search reads the change in hand before the reload
  const now = o.inHand?.c ?? null;
  useEffect(() => {
    if (now !== null) o.was.current = now;
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
}
