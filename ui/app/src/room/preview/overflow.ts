// Whether a row of tabs holds more than it shows (room-pane.tsx's documents' menu, preview/doc-menu.tsx).
import { useEffect, useState } from "react";

/** Whether the row `row` names holds more than it shows, followed as it and its tabs change size. */
export function useOverflows(row: () => HTMLElement | null | undefined, count: number): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = row();
    if (el === null || el === undefined) return;
    const look = () => setOver(el.scrollWidth > el.clientWidth + 1);
    // the first look, and each after a size changes, comes from the observer itself
    const seen = new ResizeObserver(look);
    seen.observe(el);
    for (const child of el.children) seen.observe(child);
    return () => seen.disconnect();
  }, [row, count]);
  return over;
}
