// Find within the preview: the field's state, the hits found in the view in front (render/find.ts), stepping through
// them, and finding them again when the view or the file changes. Not a component: word-view.tsx uses it.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { indexOf, mark, search, type Index, type Paint } from "./render/find.ts";
import type { View } from "./render/page.ts";
import type { FindState } from "./word-bar.tsx";

export function useFind(
  sheet: RefObject<HTMLDivElement | null>,
  root: RefObject<HTMLDivElement | null>,
  view: View,
  doc: Doc | null,
  scrollToRect: (r: DOMRect) => void,
  paint: Paint,
  /** Changes each time the page is all there (word-view.tsx's arrived), or reads other words (a filter by person):
   * what was indexed before may be half of it. */
  drawn: number | string,
) {
  const field = useRef<HTMLInputElement>(null);
  const [find, setFind] = useState<FindState>({ open: false, query: "", hits: 0, now: 0 });
  const hits = useRef<Range[]>([]);
  // the page's words, indexed once for a view of a drawing, not again for every key typed or every Next
  const index = useRef<{
    view: View;
    doc: Doc | null;
    drawn: number | string;
    words: Index;
  } | null>(null);
  const words = (s: HTMLElement): Index => {
    const i = index.current;
    if (i !== null && i.view === view && i.doc === doc && i.drawn === drawn) return i.words;
    const fresh = indexOf(s, view);
    index.current = { view, doc, drawn, words: fresh };
    return fresh;
  };
  const show = (query: string, now: number) => {
    mark(paint, hits.current, hits.current.length === 0 ? null : now);
    setFind({ open: true, query, hits: hits.current.length, now });
    const hit = hits.current[now];
    if (hit !== undefined) scrollToRect(hit.getBoundingClientRect());
  };
  const run = (query: string, at: number) => {
    const s = sheet.current;
    if (s === null) return;
    hits.current = query.trim() === "" ? [] : search(words(s), query);
    show(query, hits.current.length === 0 ? 0 : Math.min(at, hits.current.length - 1));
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
  /** Find's key and button: opens Find, or, open already, takes the focus to its field with its words selected, so
   * the key pressed again never throws away what was typed. */
  const onOpen = () => {
    if (!find.open) {
      onFind("");
      return;
    }
    field.current?.focus();
    field.current?.select();
  };
  // the next hit of those found: nothing is searched again
  const onStep = (by: 1 | -1) => {
    const n = hits.current.length;
    if (n === 0) return;
    show(find.query, (find.now + by + n) % n);
  };
  const onClose = () => {
    mark(paint, [], null);
    hits.current = [];
    setFind((f) => ({ ...f, open: false, hits: 0, now: 0 }));
    root.current?.focus({ preventScroll: true });
  };
  // a new view, a reload, or the page all there reads different words: the hits are found again
  useEffect(() => {
    if (find.open && find.query !== "") run(find.query, find.now);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [view, doc, drawn]);
  return { find, field, onFind, onOpen, onStep, onClose };
}
