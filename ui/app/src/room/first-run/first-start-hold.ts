// First start holds the room until it ends (first-start-step.ts): with no matter of the lawyer's yet, and until
// Matter's quick question keeps `done`. Meanwhile Skills and connectors and Quick questions open as they always do,
// with no first screen over them (`away`), and Home goes back to the step the lawyer was on instead of opening Home.
import { useState, useSyncExternalStore } from "react";
import type { MattersView } from "../matters.ts";
import { readMarks, subscribeMarks } from "./first-start-step.ts";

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

/** Whether first start holds the room; `setup` is the host's setup wire (first-run.tsx loads only with it). */
export function useFirstStartHold(setup: boolean, view: MattersView): FirstStartHold {
  const marks = useSyncExternalStore(subscribeMarks, readMarks, readMarks);
  const [away, setAway] = useState(false);
  const held =
    setup &&
    view.phase === "ready" &&
    view.matters.every((m) => m.kind === "scratch") &&
    (view.open === null || marks.done !== true);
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
