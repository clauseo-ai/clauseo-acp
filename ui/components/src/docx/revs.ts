// Stacks of tracked changes (model.ts's Rev, one inside another through `under`), shared by the reader and the page.
import type { Rev } from "./model.ts";

/** The same stack of changes, change for change. */
export function sameRev(a: Rev | undefined, b: Rev | undefined): boolean {
  for (; a !== undefined && b !== undefined; a = a.under, b = b.under)
    if (a.c !== b.c || a.t !== b.t || a.w !== b.w) return false;
  return a === b;
}
