// Where the room stands. Wide (640 px and up, every desktop window): the work is its own surface, the thread
// scrolling inside it, and the wall stands beside it (from 1000 px) or as a panel over it, so cards grow out of it and
// a provenance line can cross the gap. Narrow (a phone's width): one column, cards sit against what was tapped.
import { useSyncExternalStore } from "react";

const query = typeof matchMedia === "function" ? matchMedia("(min-width: 640px)") : null;
const subscribe = (l: () => void) => {
  query?.addEventListener("change", l);
  return () => query?.removeEventListener("change", l);
};
const snap = () => query?.matches ?? true;

/** Whether the wall stands beside the work. */
export const isWide = snap;
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, snap, snap);
}
