// Deciding changes from the view. A decision sends, for each change it decides, what the page shows of it at the
// moment of the press, read from the page itself (render/shown.ts: the w:ids its drawn, unhidden marks carry, and
// the words in them); the host decides only where the file lists exactly that for those ids, and refuses the whole
// decision otherwise (decision record 0068), so the view's own model never chooses what is written. Accept all sends
// every step it shows with its set (everyone's, or the filtered person's), which the host refuses unless it is the
// whole set; the page offers it only where no change of that set is missing here. A decision carries `drawn`, the
// version the page on screen was drawn from; nothing is sent while the steps are not this drawing's (use-steps.ts's
// ready), while the tab or the view waits for the file its own write left, or in the moment after a reload
// (`armed`). The bar speaks only from the outcome the tab reports. Not a component: word-view.tsx uses it.
import { useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { shownOf, type ShownChange, type ShownThread } from "./render/shown.ts";
import type { Step } from "./use-steps.ts";
import type { WordCommentProps, WordOutcome, WordReviewProps } from "./word-props.ts";
import type { Said } from "./word-review.tsx";
import type { CardActs } from "./word-thread.tsx";

/** What the page shows now of every change a decision on `step` decides; null where one of them shows nothing. */
export function shownOfStep(sheet: ParentNode, step: Step): ShownChange[] | null {
  const out: ShownChange[] = [];
  for (const m of step.members) {
    const s = shownOf(sheet, m.c);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}

export function useDecide(o: {
  review: WordReviewProps | null | undefined;
  sheet: RefObject<HTMLElement | null>;
  /** The steps (use-steps.ts), whether they are this drawing's, and the one in hand. */
  steps: readonly Step[];
  ready: boolean;
  inHand: Step | null;
  only: string | null;
  /** Changes of Accept all's set that are no step here (use-steps.ts's missing). */
  missing: number;
  version: string;
  /** The version whose page is whole. */
  drawn: string | null;
  setSaid: Dispatch<SetStateAction<Said>>;
  /** The tab's word that a write of its own is not drawn yet (word-props.ts). */
  redrawing?: boolean | undefined;
  /** False in the moment after a reload, until the pointer moves or the moment passes. */
  armed: () => boolean;
  /** Told the step next to the one decided, which takes its place once the file the decision left is drawn. */
  remember: (next: Step | null) => void;
  /** The page drawn again, and nothing in hand: what was shown was not what the file holds. */
  drop: () => void;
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
  /** What the bar says, once the tab says the write was done; or that the file changed meanwhile, or did not hold
   * what was shown (`on`: the drawing it was refused on, so the bar says the page shows the file as it is only once
   * another is drawn). */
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
      else if (outcome === "unlike") {
        o.drop();
        o.setSaid({ unlike: true, on });
      }
    }, landed);
  };
  const ready = review != null && !review.busy && !stale && drawn !== null;
  /** Whether the change in hand may be decided now: the keys are off where it may not. */
  const canDecide = ready && o.inHand !== null;
  /** Accept all may go: every change of its set is a step here. */
  const allHere = o.missing === 0;

  const decide = (d: "accept" | "reject") => {
    const sheet = o.sheet.current;
    if (!ready || review == null || o.inHand === null || drawn === null || flying.current) return;
    if (!o.armed() || sheet === null) return;
    const shown = shownOfStep(sheet, o.inHand);
    // a change in hand with nothing of it on the page: nothing is sent, and the bar says why
    if (shown === null) {
      o.setSaid({ tied: true });
      return;
    }
    const k = o.steps.indexOf(o.inHand);
    o.remember(o.steps[k + 1] ?? o.steps[k - 1] ?? null);
    tell(() => (d === "accept" ? review.accept(shown, drawn) : review.reject(shown, drawn)), {
      decision: d,
      left: o.steps.length - 1,
    });
  };
  const acceptAll = () => {
    const sheet = o.sheet.current;
    if (!ready || review == null || drawn === null || flying.current || !o.armed()) return;
    if (sheet === null || !allHere || o.steps.length === 0) return;
    const shown: ShownChange[] = [];
    for (const s of o.steps) {
      const got = shownOfStep(sheet, s);
      if (got === null) {
        o.setSaid({ tied: true });
        return;
      }
      shown.push(...got);
    }
    o.remember(null);
    tell(() => review.acceptAll(shown, o.only, drawn), { decision: "accept", left: 0 });
  };
  return {
    stale,
    written,
    decide,
    acceptAll,
    canDecide,
    allHere,
    /** How many Accept all decides, and whose under a filter. */
    from: o.only === null ? null : { n: o.steps.length, name: o.only },
  };
}

/** The comment writes as a thread card calls them, each with its thread as the page shows it now (`thread`:
 * render/shown.ts's shownThread; nothing is sent where the page shows none) and each telling `done` once the tab says
 * it was written, so the view waits for the file it left as it does after a decision. */
export function doneWrites(
  acts: WordCommentProps,
  thread: (id: string) => ShownThread | null,
  done: () => void,
): Pick<CardActs, "reply" | "resolve" | "reopen" | "undo"> {
  const watch = (r: Promise<void | WordOutcome> | void) => {
    void Promise.resolve(r).then(
      (outcome) => {
        if (outcome === "done") done();
      },
      () => {},
    );
    return r;
  };
  const withShown = (id: string, go: (shown: ShownThread) => ReturnType<typeof watch>) => {
    const shown = thread(id);
    return shown === null ? Promise.resolve("not-sent" as const) : watch(go(shown));
  };
  return {
    reply: (id, text, drawn) => withShown(id, (s) => acts.reply(id, text, s, drawn)),
    resolve: (id, drawn) => withShown(id, (s) => acts.resolve(id, s, drawn)),
    reopen: (id, drawn) => withShown(id, (s) => acts.reopen(id, s, drawn)),
    ...(acts.undo !== undefined && { undo: () => watch(acts.undo?.()) }),
  };
}
