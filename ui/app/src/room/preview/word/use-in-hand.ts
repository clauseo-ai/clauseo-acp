// The change in hand after a reload, by identity, never by place or likeness alone: the change on screen with the
// same author, kind, date and words (all of them, by fingerprint) that shares one of its ids, or, with its ids
// renumbered, the one change alike in all of that. Where that is not exactly one change, nothing is in hand and the
// bar says the file changed. Where it is gone after the lawyer's own decision, the next takes its place. Not a
// component: word-view.tsx uses it.
import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import type { Said } from "./word-review.tsx";

/** Where `was` is now among `steps`: its index, "none" where no change is it, "many" where more than one may be. */
export function findAgain(was: Change, steps: readonly { c: Change }[]): number | "none" | "many" {
  const alike = (c: Change) =>
    c.author === was.author &&
    c.kind === was.kind &&
    c.at === was.at &&
    c.text === was.text &&
    c.sum === was.sum;
  const at = (pick: (c: Change) => boolean) => steps.flatMap((s, i) => (pick(s.c) ? [i] : []));
  const same = at((c) => alike(c) && c.ids.some((x) => was.ids.includes(x)));
  const found = same.length > 0 ? same : at(alike);
  if (found.length === 1) return found[0]!;
  return found.length === 0 ? "none" : "many";
}

export function useInHand(o: {
  doc: Doc | null;
  steps: readonly { c: Change; i: number }[];
  /** The change in hand now. */
  inHand: { c: Change; i: number } | null;
  was: RefObject<Change | null>;
  said: Said;
  setActive: Dispatch<SetStateAction<number>>;
  setSaid: Dispatch<SetStateAction<Said>>;
  /** The steps are this file's drawing's: never searched against the drawing before. */
  ready: boolean;
}) {
  const { doc, steps, setActive, setSaid } = o;
  useEffect(() => {
    if (doc === null || !o.ready) return;
    const was = o.was.current;
    if (was === null) {
      // the first change is in hand from the start, ringed but not scrolled to; never after the bar said nothing is
      if (steps.length > 0 && !(o.said !== null && "lost" in o.said))
        setActive((a) => (a < 0 ? 0 : a));
      return;
    }
    const at = findAgain(was, steps);
    const decided = o.said !== null && "decision" in o.said;
    if (typeof at === "number") setActive(at);
    else if (at === "none" && decided && steps.length > 0)
      // the lawyer's own decision took it: the next takes its place
      setActive((a) => Math.min(Math.max(a, 0), steps.length - 1));
    else {
      setActive(-1);
      o.was.current = null;
      // the file changed under it (someone else's edit, or changes alike): nothing in hand, and the bar says so
      if (steps.length > 0 && (at === "many" || !decided)) setSaid({ lost: true });
      return;
    }
    setSaid((s) => (s === null || !("decision" in s) ? s : { ...s, left: steps.length }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, steps, o.ready]);
  // whatever is in hand, however it came there (from the start, a step, a press): what a reload looks for; after the
  // search above, so a reload's search reads the change in hand before the reload
  const now = o.inHand?.c ?? null;
  useEffect(() => {
    if (now !== null) o.was.current = now;
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
}
