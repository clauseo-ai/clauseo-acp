// Deciding changes from the view. One rule, in one function (idsToSend), that every path sending ids goes through
// (the bar's keys, the change card's, a flag's card, the A and R keys, Accept all): a decision sends a step's ids only
// where the lawyer can see all of what it decides now. Every id it would send, and every id the host's revision
// group of one of them holds, must belong to a change of the same step: one whose own words are seen on the page
// now, under the filter, by the filtered person only (use-steps.ts builds no other step). Where one does not (a change in a
// part the page doesn't draw, another's under the filter, one whose words the filter hides, another header part
// using the same w:id), nothing is sent, the keys are off, and the bar says why. Accept all sends the ids of every
// step that passes, never "every change in the file". A decision carries `drawn`, the version the page on screen was
// drawn from; nothing is sent while the steps are not this drawing's (use-steps.ts's ready), while the tab or the
// view waits for the file its own write left, or in the moment after a reload put a change in hand (`armed`). The bar
// speaks only from the outcome the tab reports. Not a component: word-view.tsx uses it.
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Change } from "@clauseo/components/docx/model.ts";
import type { Step } from "./use-steps.ts";
import type { WordCommentProps, WordOutcome, WordReviewProps } from "./word-props.ts";
import type { Said } from "./word-review.tsx";

/** The ids a decision on `step` sends, or null where it may not be sent: the host's group of one of its ids holds an
 * id that is not the step's own (a change not seen, another person's, or none the page reads at all), an id it
 * would send is carried by a change that is not one of its own (another part using the same w:id), or it has no id
 * to send. */
export function idsToSend(
  step: Step,
  all: readonly Change[],
  revisions: readonly (readonly number[])[] | null | undefined,
): number[] | null {
  const own = new Set(step.members.map((m) => m.c));
  const ids = new Set(step.members.flatMap((m) => m.c.ids));
  if (ids.size === 0) return null;
  for (const g of revisions ?? [])
    if (g.some((id) => ids.has(id)) && g.some((id) => !ids.has(id))) return null;
  for (const c of all) if (!own.has(c) && c.ids.some((id) => ids.has(id))) return null;
  return [...ids].sort((a, b) => a - b);
}

export function useDecide(o: {
  review: WordReviewProps | null | undefined;
  revisions: readonly (readonly number[])[] | null | undefined;
  /** The steps (use-steps.ts), whether they are this drawing's, and the one in hand. */
  steps: readonly Step[];
  ready: boolean;
  inHand: Step | null;
  /** Every change in the file. */
  all: readonly Change[];
  only: string | null;
  version: string;
  /** The version whose page is whole. */
  drawn: string | null;
  setSaid: Dispatch<SetStateAction<Said>>;
  /** The tab's word that a write of its own is not drawn yet (word-props.ts). */
  redrawing?: boolean | undefined;
  /** False in the moment after a reload put a change in hand, until the pointer moves or the moment passes. */
  armed: () => boolean;
  /** Told the step next to the one decided, which takes its place once the file the decision left is drawn. */
  remember: (next: Change | null) => void;
}) {
  const { drawn, review } = o;
  // the drawing a write of ours was done on: until another is drawn, the file it left is still to come
  const [wrote, setWrote] = useState<string | null>(null);
  // a decision on its way: no other is sent until the tab says how it went (a press repeated from the keyboard, or
  // a second one before the tab's busy comes, included), read at once, not at the next render
  const flying = useRef(false);
  const [going, setGoing] = useState(false);
  const waiting = going || (o.redrawing ?? (wrote !== null && wrote === drawn));
  const stale = !o.ready || drawn === null || drawn !== o.version || waiting;
  /** A write of ours came back done, decided on `on`: the view waits for the file it left. */
  const written = (on: string | null) => setWrote(on);
  const send = (s: Step) => idsToSend(s, o.all, o.revisions);
  /** What Accept all decides: every step that may be sent, and how many it leaves. */
  const all = () => {
    const ids = new Set<number>();
    let n = 0;
    for (const s of o.steps) {
      const got = send(s);
      if (got === null) continue;
      n++;
      for (const id of got) ids.add(id);
    }
    return { ids: [...ids].sort((a, b) => a - b), left: o.steps.length - n, n };
  };
  /** What the bar says, once the tab says the write was done; or that the file changed meanwhile (`on`: the drawing
   * it was refused on, so the bar says the page shows the file as it is only once another is drawn). */
  const tell = (send: () => void | Promise<WordOutcome>, said: Said) => {
    const on = drawn;
    flying.current = true;
    setGoing(true);
    const landed = () => {
      flying.current = false;
      setGoing(false);
    };
    let r: void | Promise<WordOutcome>;
    try {
      r = send();
    } catch {
      landed();
      return;
    }
    void Promise.resolve(r).then((outcome) => {
      landed();
      if (outcome === "done") {
        written(on);
        o.setSaid(said);
      } else if (outcome === "changed") o.setSaid({ changed: true, on });
    }, landed);
  };
  const ready = review != null && !review.busy && !stale && drawn !== null;
  /** Whether the change in hand may be decided now: the keys are off where it may not. */
  const canDecide = ready && o.inHand !== null && send(o.inHand) !== null;

  const decide = (d: "accept" | "reject") => {
    if (!ready || review == null || o.inHand === null || drawn === null || flying.current) return;
    if (!o.armed()) return;
    const ids = send(o.inHand);
    const k = o.steps.indexOf(o.inHand);
    o.remember((o.steps[k + 1] ?? o.steps[k - 1])?.c ?? null);
    // tied to a change the lawyer can't see: nothing is sent, and the bar says why
    if (ids === null) {
      o.setSaid({ tied: true });
      return;
    }
    tell(() => (d === "accept" ? review.accept(ids, drawn) : review.reject(ids, drawn)), {
      decision: d,
      left: o.steps.length - 1,
    });
  };
  const acceptAll = () => {
    if (!ready || review == null || drawn === null || flying.current || !o.armed()) return;
    const { ids, left } = all();
    if (ids.length === 0) {
      if (o.steps.length > 0) o.setSaid({ tied: true });
      return;
    }
    tell(() => review.accept(ids, drawn), { decision: "accept", left });
  };
  const { n } = all();
  return {
    stale,
    written,
    decide,
    acceptAll,
    canDecide,
    /** The change in hand can never be decided here: the bar says why. */
    tied: o.ready && o.inHand !== null && send(o.inHand) === null,
    /** How many Accept all decides, and whose under a filter. */
    from: o.only === null ? null : { n, name: o.only },
    /** How many steps Accept all decides. */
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
