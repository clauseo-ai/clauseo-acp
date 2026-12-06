// Deciding changes from the view: which ids a decision names, which document it was decided on, and what the bar says
// after. A decision carries `drawn`, the version string the document on screen was loaded with; from the moment a
// newer version is known until its document is drawn, nothing is sent. The bar speaks only from the outcome the tab
// reports ("done"), never from the press itself. Under a filter to one person, Accept all names that person's
// changes only. Not a component: word-view.tsx uses it.
import { useState, type Dispatch, type SetStateAction } from "react";
import type { Change } from "@clauseo/components/docx/model.ts";
import type { WordOutcome, WordReviewProps } from "./word-props.ts";
import type { Said } from "./word-review.tsx";

type Step = { c: Change; i: number };

export function useDecide(o: {
  review: WordReviewProps | null | undefined;
  /** The host's list of changes as each Revision's ids, when it has been read. */
  revisions: readonly (readonly number[])[] | null | undefined;
  /** The changes the bar steps through (filtered to `only`, where set), and the one in hand. */
  steps: readonly Step[];
  inHand: Step | null;
  only: string | null;
  /** How many changes the file has, every author's. */
  total: number;
  version: string;
  setSaid: Dispatch<SetStateAction<Said>>;
}) {
  // the version of the document on screen: set once its document is drawn
  const [drawn, setDrawn] = useState<string | null>(null);
  const stale = drawn === null || drawn !== o.version;
  const { review } = o;

  /** The ids a decision names: the change's own, and every id of each host revision it touches. */
  const idsOf = (c: Change): number[] => {
    const out = new Set(c.ids);
    if (o.revisions != null)
      for (const g of o.revisions) if (g.some((id) => out.has(id))) for (const id of g) out.add(id);
    return [...out].sort((a, b) => a - b);
  };
  /** What the bar says, once the tab says the write was done. */
  const tell = (r: void | Promise<WordOutcome>, said: Said) => {
    void Promise.resolve(r).then(
      (outcome) => {
        if (outcome === "done") o.setSaid(said);
        // refused because the file changed: the bar says so, and that the page now shows it as it is
        else if (outcome === "changed") o.setSaid({ changed: true });
      },
      () => {},
    );
  };
  const ready = review != null && !review.busy && !stale && drawn !== null;

  const decide = (d: "accept" | "reject") => {
    if (!ready || review == null || o.inHand === null || drawn === null) return;
    const ids = idsOf(o.inHand.c);
    // a change the file gave no usable id can't be named to the host: nothing is sent
    if (ids.length === 0) return;
    // every step the host's revisions cover goes with it
    const covered = o.steps.filter((s) => s.c.ids.some((id) => ids.includes(id))).length;
    const left = o.steps.length - Math.max(covered, 1);
    tell(d === "accept" ? review.accept(ids, drawn) : review.reject(ids, drawn), {
      decision: d,
      left,
    });
  };
  const acceptAll = () => {
    if (!ready || review == null || drawn === null) return;
    if (o.only === null) {
      tell(review.acceptAll(drawn), { decision: "accept", left: 0 });
      return;
    }
    // filtered to one person: that person's changes, and no one else's
    const ids = [...new Set(o.steps.flatMap((s) => idsOf(s.c)))].sort((a, b) => a - b);
    if (ids.length === 0) return;
    // none of the person's left; how many of everyone else's are, the bar counts as it says it
    tell(review.accept(ids, drawn), { decision: "accept", left: 0 });
  };
  return {
    drawn,
    setDrawn,
    stale,
    decide,
    acceptAll,
    /** Accept all's own words under a filter: how many, and whose. */
    from: o.only === null ? null : { n: o.steps.length, name: o.only },
  };
}
