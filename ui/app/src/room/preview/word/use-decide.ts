// Deciding changes from the view: which ids a decision names, which document it was decided on, and what the bar says
// after. One source of truth: the steps, the changes on screen now, in this view, under the filter. Every decision,
// Accept all included, names ids from them and nothing else: Accept all never means "every change in the file", and
// a change whose host revision reaches one the view doesn't show (in a part it doesn't draw, or someone else's under
// the filter) is not decided here, for that would decide what the lawyer can't see. A decision carries `drawn`, the
// version string the document on screen was loaded with; from the moment a newer version is known until its document
// is drawn, nothing is sent. The bar speaks only from the outcome the tab reports, never from the press itself. Not a
// component: word-view.tsx uses it.
import { useState, type Dispatch, type SetStateAction } from "react";
import type { Change } from "@clauseo/components/docx/model.ts";
import type { WordCommentProps, WordOutcome, WordReviewProps } from "./word-props.ts";
import type { Said } from "./word-review.tsx";

type Step = { c: Change; i: number };

export function useDecide(o: {
  review: WordReviewProps | null | undefined;
  /** The host's list of changes as each Revision's ids, when it has been read. */
  revisions: readonly (readonly number[])[] | null | undefined;
  /** The changes the bar steps through: drawn, and the filter's (where set); and the one in hand. */
  steps: readonly Step[];
  inHand: Step | null;
  /** Every change in the file: an id one of them carries that is not on screen is never sent. */
  all: readonly Change[];
  only: string | null;
  version: string;
  setSaid: Dispatch<SetStateAction<Said>>;
  /** The tab's word that a write of its own is not drawn yet (word-props.ts). */
  redrawing?: boolean | undefined;
}) {
  // the version of the document on screen: set once its document is drawn
  const [drawn, setDrawn] = useState<string | null>(null);
  // the drawing a write of ours was done on: until another is drawn, the file it left is still to come
  const [wrote, setWrote] = useState<string | null>(null);
  const waiting = o.redrawing ?? (wrote !== null && wrote === drawn);
  const stale = drawn === null || drawn !== o.version || waiting;
  /** A write of ours came back done, decided on `on`: the view waits for the file it left. */
  const written = (on: string | null) => setWrote(on);
  const { review } = o;
  const shown = new Set(o.steps.flatMap((s) => s.c.ids));
  // ids a change not on screen also carries (a header part the page doesn't draw that uses the same w:id)
  const onScreen = new Set(o.steps.map((s) => s.c));
  const unseen = new Set(o.all.filter((c) => !onScreen.has(c)).flatMap((c) => c.ids));

  /** The ids deciding `c` writes: its own and every id of each host revision it touches; null where one of them is
   * not a change on screen, or where it has none. */
  const idsOf = (c: Change): number[] | null => {
    const out = new Set(c.ids);
    if (o.revisions != null)
      for (const g of o.revisions) if (g.some((id) => out.has(id))) for (const id of g) out.add(id);
    if (out.size === 0 || [...out].some((id) => !shown.has(id) || unseen.has(id))) return null;
    return [...out].sort((a, b) => a - b);
  };
  /** What Accept all decides: every step it can, and how many it leaves. */
  const all = () => {
    const ids = new Set<number>();
    for (const s of o.steps) for (const id of idsOf(s.c) ?? []) ids.add(id);
    const left = o.steps.filter((s) => !s.c.ids.some((id) => ids.has(id))).length;
    return { ids: [...ids].sort((a, b) => a - b), left, n: o.steps.length - left };
  };
  /** What the bar says, once the tab says the write was done; or that the file changed meanwhile. */
  const tell = (r: void | Promise<WordOutcome>, said: Said) => {
    const on = drawn;
    void Promise.resolve(r).then(
      (outcome) => {
        if (outcome === "done") {
          written(on);
          o.setSaid(said);
        }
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
    // tied to a change the view doesn't show, or with no id to name: nothing is sent, and the bar says why
    if (ids === null) {
      if (o.inHand.c.ids.length > 0) o.setSaid({ tied: true });
      return;
    }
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
    // the ids of the changes on screen, through Accept: never the host's every change in the file
    const { ids, left } = all();
    if (ids.length === 0) {
      if (o.steps.length > 0) o.setSaid({ tied: true });
      return;
    }
    tell(review.accept(ids, drawn), { decision: "accept", left });
  };
  const { n } = all();
  return {
    drawn,
    setDrawn,
    stale,
    written,
    decide,
    acceptAll,
    /** How many Accept all decides, and whose under a filter. */
    from: o.only === null ? null : { n, name: o.only },
    /** How many changes Accept all decides. */
    count: n,
  };
}

/** The comment writes, each telling `done` once the tab says it was written, so the view waits for the file it
 * left as it does after a decision. */
export function doneWrites(
  acts: WordCommentProps,
  done: () => void,
): Pick<WordCommentProps, "reply" | "resolve" | "reopen" | "undo"> {
  const watch = (r: Promise<void | WordOutcome> | void) => {
    void Promise.resolve(r).then(
      (outcome) => {
        if (outcome === "done") done();
      },
      () => {},
    );
    return r;
  };
  return {
    reply: (id, text, drawn) => watch(acts.reply(id, text, drawn)),
    resolve: (id, drawn) => watch(acts.resolve(id, drawn)),
    reopen: (id, drawn) => watch(acts.reopen(id, drawn)),
    ...(acts.undo !== undefined && { undo: () => watch(acts.undo?.()) }),
  };
}
