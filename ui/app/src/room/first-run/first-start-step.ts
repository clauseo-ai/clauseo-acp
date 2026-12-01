// First start's step (run 3): Welcome, then Plan, then Skills and tools (Rohan, 1 Dec), then Matter, one screen each.
// Three marks in the page's storage say how far the lawyer got: Get started pressed (`welcomed`), Continue pressed on
// Plan with a plan that can answer (`connected`), and Continue pressed on Skills and tools (`extras`). The step is
// what they leave: Welcome until the first, Plan until the second, Skills and tools until the third, then Matter, which stands until the first matter is made or the scratch matter opened (the room's
// welcome, room.tsx). A fourth, `done`, is kept when Matter's quick question opens the scratch matter: until then the
// scratch matter opened from the rail (Quick questions) doesn't end first start, and Home goes back to the step
// (first-start-hold.ts). Storage that can't be read or written (a private window) costs only the marks: first start
// then begins at Welcome again next time, never stuck. The screen hears each change kept in this window
// (subscribeMarks), so a step moves the moment its mark is kept.

/** The step the first screen shows. */
export type FirstStep = "welcome" | "plan" | "extras" | "matter";

/** How far the lawyer got, as kept. */
export type FirstMarks = { welcomed: boolean; connected: boolean; extras: boolean; done?: true };

/** The page storage's key. */
export const FIRST_STEP_KEY = "clauseo.first-start";

const NONE: FirstMarks = { welcomed: false, connected: false, extras: false };

/** The marks as last read or kept, so a read gives the same object until they change. */
let held: { raw: string | null; marks: FirstMarks } | null = null;
/** Storage refused a write: this window's marks are the ones held, whatever storage still says. */
let refused = false;
const listeners = new Set<() => void>();

/** The marks kept, or none. */
export function readMarks(): FirstMarks {
  if (refused && held !== null) return held.marks;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FIRST_STEP_KEY);
  } catch {
    // unreadable storage: what this window kept, if anything
    return held?.marks ?? NONE;
  }
  if (held !== null && held.raw === raw) return held.marks;
  held = { raw, marks: parse(raw) };
  return held.marks;
}

function parse(raw: string | null): FirstMarks {
  if (raw === null) return NONE;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return NONE;
    const marks = parsed as Partial<FirstMarks>;
    return {
      welcomed: marks.welcomed === true,
      connected: marks.connected === true,
      extras: marks.extras === true,
      ...(marks.done === true ? { done: true as const } : {}),
    };
  } catch {
    return NONE;
  }
}

/** Keeps `marks` and tells the screen; storage that refuses them keeps them for this window alone. */
export function keepMarks(marks: FirstMarks): void {
  const raw = JSON.stringify(marks);
  try {
    localStorage.setItem(FIRST_STEP_KEY, raw);
    refused = false;
  } catch {
    // a private window: the marks last as long as this window
    refused = true;
  }
  held = { raw, marks };
  for (const listener of listeners) listener();
}

/** Hears each change kept here; answers the unsubscribe. */
export function subscribeMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The step `marks` leave. */
export const stepOf = (marks: FirstMarks): FirstStep =>
  !marks.welcomed ? "welcome" : !marks.connected ? "plan" : !marks.extras ? "extras" : "matter";
