// The change in hand, never carried across a newer file by likeness. From the moment a newer version is known until
// its page is whole there are no steps (use-steps.ts), so nothing is in hand. When a newer file's page is whole with
// every change as it was (each change's key, author, kind, date and words, in order), the step in hand stays. Where
// the changes are not all as they were: after the lawyer's own decision, the step that was next to it (remembered when
// they decided) is put in hand only where its change has the same key and content, and the page brings it into view;
// after any other reload nothing is in hand and the bar says so. On the first file, and after a filter, the first
// step is in hand. A decision always says what the page shows at the press (use-decide.ts), and the host refuses one the file
// does not hold as shown: what is put in hand here is the change the ring shows, brought into view. Not a component:
// word-view.tsx uses it.
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import type { Step } from "./use-steps.ts";
import type { Said } from "./word-review.tsx";

/** Whether `a` is `b`'s change in a newer file: the same key and the same content. */
const same = (a: Change, b: Change) =>
  a.key === b.key &&
  a.author === b.author &&
  a.kind === b.kind &&
  a.at === b.at &&
  a.text === b.text &&
  a.sum === b.sum;

/** Whether `b` holds every change `a` does, as it was, in the same order. */
const sameChanges = (a: Doc, b: Doc) =>
  a.changes.length === b.changes.length && a.changes.every((c, i) => same(c, b.changes[i]!));

export function useInHand(o: {
  doc: Doc | null;
  steps: readonly Step[];
  /** The steps are this drawing's, under this filter. */
  ready: boolean;
  /** The index of the step in hand (-1: none). */
  active: number;
  /** The step next to the one the lawyer decided, while its file is to come. */
  after: { current: Change | null };
  said: Said;
  setActive: Dispatch<SetStateAction<number>>;
  setSaid: Dispatch<SetStateAction<Said>>;
  /** Brings the step put in hand after a decision into view. */
  reveal: () => void;
}) {
  const { steps, setActive, setSaid } = o;
  // the steps anything may be in hand for, and the file they were read from
  const [settled, setSettled] = useState<readonly Step[] | null>(null);
  const file = useRef<Doc | null>(null);
  useEffect(() => {
    if (!o.ready) return;
    const was = file.current;
    file.current = o.doc;
    const decided = o.said !== null && "decision" in o.said;
    const keep = (at: number) => {
      setActive(at);
      setSettled(steps);
    };
    const lost = o.said !== null && ("lost" in o.said || "unlike" in o.said);
    if (was === null || was === o.doc) {
      // the first file, or the same one (a filter, the page marked again): the step in hand stays while it is one,
      // else the first is in hand, ringed but not scrolled to; never after the bar said nothing is
      keep(
        o.active >= 0 && o.active < steps.length ? o.active : steps.length > 0 && !lost ? 0 : -1,
      );
      return;
    }
    if (o.doc !== null && sameChanges(was, o.doc)) {
      // every change as it was: the one in hand stays
      keep(o.active < steps.length ? o.active : -1);
      return;
    }
    const next = o.after.current;
    o.after.current = null;
    if (decided && next !== null) {
      // the lawyer's own decision: the step next to it, the same change, brought into view
      const at = steps.findIndex((s) => same(s.c, next));
      keep(at);
      if (at >= 0) o.reveal();
    } else if (o.active >= 0 && !decided) {
      // the file changed under the change in hand: nothing in hand, and the bar says so
      keep(-1);
      if (!lost) setSaid({ lost: true });
    } else keep(o.active < 0 && !decided && !lost && steps.length > 0 ? 0 : -1);
    setSaid((s) => (s === null || !("decision" in s) ? s : { ...s, left: steps.length }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, o.ready]);
  // the step in hand: only once this effect has run on these very steps
  const inHand = settled === steps && o.active >= 0 ? (steps[o.active] ?? null) : null;
  return { inHand };
}
