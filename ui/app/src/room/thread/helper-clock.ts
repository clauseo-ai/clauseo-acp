// The clock a helper's line and its pane read (helper-card.tsx, helper-pane-view.tsx): now, read again as each minute
// since the helper started turns over, while it works; no seconds tick.
import { useEffect, useState } from "react";
import { untilNextMinute } from "./helper-view.ts";

/** Now, read again as each minute since `started` turns over, while `live`. */
export function useMinuteClock(started: number, live: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => setNow(Date.now()), untilNextMinute(started, now));
    return () => clearTimeout(t);
  }, [started, live, now]);
  return now;
}
