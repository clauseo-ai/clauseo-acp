// What the review bar said, and how long it holds: the decision's own write comes back and keeps it, the next change
// on disk (someone else's, or Word's) drops it, and a refusal from the host drops it at once. Not a component:
// word-view.tsx uses it.
import { useState } from "react";
import type { Said } from "./word-review.tsx";

export function useSaid(version: string, refused: unknown) {
  const [said, setSaid] = useState<Said>(null);
  // the version and the refusal last seen: a new one changes what is said, in the render that sees it
  const [seen, setSeen] = useState({ version, refused });
  if (seen.version !== version || seen.refused !== refused) {
    setSeen({ version, refused });
    if (refused !== null && refused !== seen.refused) setSaid(null);
    else if (seen.version !== version)
      setSaid((s) => (s === null || s.kept === true ? null : { ...s, kept: true }));
  }
  return [said, setSaid] as const;
}

/** `now` while the page is whole; while a newer version is drawn, what it was before, so the bar neither comes nor
 * goes mid-reload. */
export function useHeld(ready: boolean, now: boolean): boolean {
  const [was, setWas] = useState(false);
  if (ready && was !== now) setWas(now);
  return ready ? now : was;
}
