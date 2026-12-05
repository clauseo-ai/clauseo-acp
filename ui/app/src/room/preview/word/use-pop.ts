// Selected words on the page: once a selection settles (the pointer lifted, or Shift released) the preview offers
// Ask about this and Copy beside its end; a selection that collapses or leaves the page takes the offer away. Not a
// component: word-view.tsx uses it.
import { useEffect, useState, type RefObject } from "react";

export type Pop = { x: number; y: number; text: string };

export function usePop(
  root: RefObject<HTMLDivElement | null>,
  sheet: RefObject<HTMLDivElement | null>,
) {
  const [pop, setPop] = useState<Pop | null>(null);
  useEffect(() => {
    const settle = () => {
      const s = document.getSelection();
      const box = root.current;
      const page = sheet.current;
      if (s === null || box === null || page === null || s.isCollapsed || s.rangeCount === 0) {
        setPop(null);
        return;
      }
      const r = s.getRangeAt(0);
      // the paragraph marks' zero-width spaces are layout, not words
      const text = s.toString().replace(/​/g, "").trim();
      if (!page.contains(r.commonAncestorContainer) || text === "") {
        setPop(null);
        return;
      }
      const rects = r.getClientRects();
      const end = rects[rects.length - 1] ?? r.getBoundingClientRect();
      const base = box.getBoundingClientRect();
      setPop({
        x: Math.min(Math.max(end.right - base.left - 90, 8), Math.max(base.width - 200, 8)),
        y: end.bottom - base.top + 8,
        text: text.slice(0, 8000),
      });
    };
    const gone = () => {
      const s = document.getSelection();
      if (s === null || s.isCollapsed) setPop(null);
    };
    const up = () => requestAnimationFrame(settle);
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Shift" || e.key === "a") up();
    };
    const s = sheet.current;
    s?.addEventListener("pointerup", up);
    s?.addEventListener("keyup", keys);
    document.addEventListener("selectionchange", gone);
    return () => {
      s?.removeEventListener("pointerup", up);
      s?.removeEventListener("keyup", keys);
      document.removeEventListener("selectionchange", gone);
    };
  }, [root, sheet]);
  return [pop, setPop] as const;
}
