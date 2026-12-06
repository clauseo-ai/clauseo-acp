// A press aimed before a reload never lands after it. Each time a newer file's page is whole with a change in hand
// (a reload: not the first file, which no press can have been aimed at), the decision keys and their keyboard keys
// take no press until the pointer has moved from where it was then (more than a few pixels: a layout moving under a
// still pointer is not a move) or CALM_MS have passed. Not a component: word-view.tsx uses it.
import { useEffect, useRef, type RefObject } from "react";

/** How long after a reload a press is held off without the pointer moving. */
export const CALM_MS = 600;
const MOVE_PX = 4;

export function useCalm(
  root: RefObject<HTMLElement | null>,
  inHand: unknown,
  ready: boolean,
  /** The file the steps are read from. */
  doc: unknown,
): () => boolean {
  const until = useRef(0);
  const from = useRef<{ x: number; y: number } | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  // the file whose page was last whole with a change in hand
  const held = useRef<unknown>(null);
  useEffect(() => {
    const move = (e: MouseEvent) => {
      last.current = { x: e.clientX, y: e.clientY };
      const f = from.current;
      // where the pointer was when the hold began, not known then: its first place seen now
      if (f !== null && Number.isNaN(f.x)) from.current = last.current;
      else if (f !== null && Math.hypot(e.clientX - f.x, e.clientY - f.y) > MOVE_PX) {
        until.current = 0;
        from.current = null;
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("mousemove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("mousemove", move);
    };
  }, [root]);
  useEffect(() => {
    if (!ready || inHand === null || held.current === doc) return;
    // a newer file's steps, a change in hand on them: calm from now
    if (held.current !== null) {
      until.current = performance.now() + CALM_MS;
      from.current = last.current ?? { x: Number.NaN, y: Number.NaN };
    }
    held.current = doc;
  }, [ready, inHand, doc]);
  return () => {
    if (until.current === 0) return true;
    if (performance.now() >= until.current) {
      until.current = 0;
      return true;
    }
    return false;
  };
}
