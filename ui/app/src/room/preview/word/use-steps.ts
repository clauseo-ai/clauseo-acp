// The changes on screen, the one source every step, count and decision takes its changes from: the keys the page
// draws once it is all there (render/drawn.ts), read from this file's drawing only (a set read from another drawing
// says nothing of this one: its keys may be other changes'), and under a filter, that person's. Beside them, what is
// counted and never decided: everyone else's under the filter (`others`), and the changes the page doesn't draw
// (`unshown`, the person's under a filter). Not a component: word-view.tsx uses it.
import { useMemo, useState } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";

export function useSteps(doc: Doc | null, only: string | null) {
  const [shown, setShown] = useState<{ doc: Doc; keys: ReadonlySet<string> } | null>(null);
  return useMemo(() => {
    const drawnHere = (c: Change) => shown === null || shown.doc !== doc || shown.keys.has(c.key);
    const mine = (c: Change) => only === null || c.author === only;
    const all = doc?.changes ?? [];
    const steps = all.map((c, i) => ({ c, i })).filter((x) => mine(x.c) && drawnHere(x.c));
    const others = only === null ? 0 : all.filter((c) => !mine(c) && drawnHere(c)).length;
    const unshown = all.filter((c) => mine(c) && !drawnHere(c)).length;
    return { shown, setShown, steps, others, unshown };
  }, [doc, only, shown]);
}
