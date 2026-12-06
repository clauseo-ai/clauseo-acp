// The change in hand across a reload, by identity, never by place or likeness alone, and never across a change of
// document: from the moment a newer version is known until its page is whole there are no steps (use-steps.ts), so
// nothing is in hand. When the page is whole the change that was in hand is searched for once among the new steps:
// the step with a change alike in author, kind, date and all its words (by fingerprint) sharing one of its ids, or,
// with ids renumbered, the one alike. Only an exact, unique match puts it back; otherwise nothing is in hand and the
// bar says the file changed. Where the lawyer's own decision took it, the step that was next to it (remembered when
// they decided) is searched for the same way. Not until that search has run is anything in hand (`settled`), so no
// index remembered from before is ever read into the new steps. Not a component: word-view.tsx uses it.
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Change } from "@clauseo/components/docx/model.ts";
import type { Step } from "./use-steps.ts";
import type { Said } from "./word-review.tsx";

/** Where `was` is now among `steps`: its index, "none" where no step's change is it, "many" where more than one may
 * be. */
export function findAgain(
  was: Change,
  steps: readonly { c: Change; members?: readonly { c: Change }[] }[],
): number | "none" | "many" {
  const alike = (c: Change) =>
    c.author === was.author &&
    c.kind === was.kind &&
    c.at === was.at &&
    c.text === was.text &&
    c.sum === was.sum;
  const of = (s: { c: Change; members?: readonly { c: Change }[] }) =>
    s.members?.map((m) => m.c) ?? [s.c];
  const at = (pick: (c: Change) => boolean) =>
    steps.flatMap((s, i) => (of(s).some(pick) ? [i] : []));
  const same = at((c) => alike(c) && c.ids.some((x) => was.ids.includes(x)));
  const found = same.length > 0 ? same : at(alike);
  if (found.length === 1) return found[0]!;
  return found.length === 0 ? "none" : "many";
}

export function useInHand(o: {
  steps: readonly Step[];
  /** The steps are this drawing's, under this filter. */
  ready: boolean;
  /** The index of the step in hand (-1: none). */
  active: number;
  /** The change last in hand, and the step next to it when the lawyer decided it. */
  was: RefObject<Change | null>;
  after: RefObject<Change | null>;
  said: Said;
  setActive: Dispatch<SetStateAction<number>>;
  setSaid: Dispatch<SetStateAction<Said>>;
}) {
  const { steps, setActive, setSaid } = o;
  // the steps the search last ran on: anything is in hand only for these
  const [settled, setSettled] = useState<readonly Step[] | null>(null);
  useEffect(() => {
    if (!o.ready) return;
    const was = o.was.current;
    const decided = o.said !== null && "decision" in o.said;
    const pick = (at: number) => {
      setActive(at);
      setSettled(steps);
    };
    if (was === null) {
      // the first step is in hand from the start, ringed but not scrolled to; never after the bar said nothing is
      if (steps.length > 0 && !(o.said !== null && "lost" in o.said)) pick(0);
      else {
        setActive(-1);
        setSettled(steps);
      }
      return;
    }
    const at = findAgain(was, steps);
    if (typeof at === "number") pick(at);
    else {
      // the lawyer's own decision took it: the step that was next to it, by the same exact search
      const next =
        decided && at === "none" && o.after.current !== null
          ? findAgain(o.after.current, steps)
          : null;
      if (typeof next === "number") pick(next);
      else {
        setActive(-1);
        setSettled(steps);
        o.was.current = null;
        // the file changed under it (someone else's edit, or changes alike): nothing in hand, and the bar says so
        if (steps.length > 0 && !decided) setSaid({ lost: true });
      }
    }
    setSaid((s) => (s === null || !("decision" in s) ? s : { ...s, left: steps.length }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, o.ready]);
  // the step in hand: only once the search has run on these very steps
  const inHand = settled === steps && o.active >= 0 ? (steps[o.active] ?? null) : null;
  // whatever is in hand, however it came there (from the start, a step, a press): what the next search looks for
  const now = inHand?.c ?? null;
  useEffect(() => {
    if (now !== null) o.was.current = now;
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  return { inHand, settled };
}
