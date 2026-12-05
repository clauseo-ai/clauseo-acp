// Find within the preview: the field's state, the hits found in the view in front (render/find.ts), stepping through
// them, and finding them again when the view or the file changes. Not a component: word-view.tsx uses it.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { indexOf, mark, search, type Paint } from "./render/find.ts";
import type { View } from "./render/page.ts";
import type { FindState } from "./word-bar.tsx";

export function useFind(
  sheet: RefObject<HTMLDivElement | null>,
  root: RefObject<HTMLDivElement | null>,
  view: View,
  doc: Doc | null,
  scrollToRect: (r: DOMRect) => void,
  paint: Paint,
) {
  const field = useRef<HTMLInputElement>(null);
  const [find, setFind] = useState<FindState>({ open: false, query: "", hits: 0, now: 0 });
  const hits = useRef<Range[]>([]);
  const run = (query: string, at: number) => {
    const s = sheet.current;
    if (s === null) return;
    hits.current = query.trim() === "" ? [] : search(indexOf(s, view), query);
    const now = hits.current.length === 0 ? 0 : Math.min(at, hits.current.length - 1);
    mark(paint, hits.current, hits.current.length === 0 ? null : now);
    setFind({ open: true, query, hits: hits.current.length, now });
    const hit = hits.current[now];
    if (hit !== undefined) scrollToRect(hit.getBoundingClientRect());
  };
  /** Opens Find (with "" from the bar's button or the key), or finds what the field now holds. */
  const onFind = (query: string | null) => {
    if (query === null) return;
    if (!find.open) {
      setFind((f) => ({ ...f, open: true }));
      requestAnimationFrame(() => {
        field.current?.focus();
        field.current?.select();
      });
      if (find.query !== "") run(find.query, 0);
      return;
    }
    run(query, 0);
  };
  const onStep = (by: 1 | -1) => {
    const n = hits.current.length;
    if (n === 0) return;
    run(find.query, (find.now + by + n) % n);
  };
  const onClose = () => {
    mark(paint, [], null);
    hits.current = [];
    setFind((f) => ({ ...f, open: false, hits: 0, now: 0 }));
    root.current?.focus({ preventScroll: true });
  };
  // a new view or a reload reads different words: the hits are found again
  useEffect(() => {
    if (find.open && find.query !== "") run(find.query, find.now);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [view, doc]);
  return { find, field, onFind, onStep, onClose };
}
