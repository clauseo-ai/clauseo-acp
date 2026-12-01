// First start holds the room until it ends (first-start-step.ts): with no matter of the lawyer's yet, and until
// Matter's quick question keeps `done`. Meanwhile Skills and connectors and Quick questions open as they always do,
// with no first screen over them (`away`), and Home goes back to the step the lawyer was on instead of opening Home.
// Work already there ends it too, and keeps `done` so it stays ended: a matter of the lawyer's, or a conversation in
// any matter (the app feed's lists, all-threads.ts), as after an upgrade, page storage reset or refused, or the only
// matter deleted. Storage that refuses `done` keeps it for this window (keepMarks); the work still ends first start.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AllThreads } from "../all-threads.ts";
import type { MattersView } from "../matters.ts";
import { keepMarks, readMarks, subscribeMarks } from "./first-start-step.ts";

export type FirstStartHold = {
  /** First start isn't over: the first screen is the room's, whenever the lawyer isn't elsewhere. */
  held: boolean;
  /** Held, and the lawyer went to another place (the rail's Quick questions). */
  away: boolean;
  /** The lawyer opened another place from the rail. */
  leave: () => void;
  /** Home was pressed: back to the step. */
  back: () => void;
};

/** Whether first start holds the room; `setup` is the host's setup wire (first-run.tsx loads only with it), `threads`
 * every matter's threads (the room's AllThreads). */
export function useFirstStartHold(
  setup: boolean,
  view: MattersView,
  threads: AllThreads,
): FirstStartHold {
  const marks = useSyncExternalStore(subscribeMarks, readMarks, readMarks);
  const { lists } = useSyncExternalStore(threads.subscribe, threads.view, threads.view);
  const [away, setAway] = useState(false);
  const worked =
    view.phase === "ready" &&
    (view.matters.some((m) => m.kind !== "scratch") ||
      [...lists.values()].some((list) => list.length > 0));
  const keep = setup && worked && marks.done !== true;
  useEffect(() => {
    if (keep) keepMarks({ ...readMarks(), done: true });
  }, [keep]);
  const held = setup && view.phase === "ready" && !worked && marks.done !== true;
  if (!held && away) setAway(false);
  return {
    held,
    away: held && away,
    leave: () => {
      if (held) setAway(true);
    },
    back: () => setAway(false),
  };
}
