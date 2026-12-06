// The host's marks over the page (render/marks.ts): found again whenever the view, the file or the marks change, once
// the page is all there; painted, the one in hand stronger and brought into view; their pins placed again after every
// layout. Not a component: word-view.tsx uses it.
import { useEffect, useRef, type RefObject } from "react";
import type { Doc } from "@clauseo/components/docx/model.ts";
import { indexOf, type Paint } from "./render/find.ts";
import { findMarks, placePins, type MarkAsk } from "./render/marks.ts";
import type { Page, View } from "./render/page.ts";

export function useMarks(o: {
  sheet: RefObject<HTMLDivElement | null>;
  page: RefObject<Page | null>;
  view: View;
  doc: Doc | null;
  /** Counts each time the page is all there. */
  arrived: number;
  marks: readonly MarkAsk[] | undefined;
  now: number | null | undefined;
  onMark: ((n: number) => void) | undefined;
  paint: Paint;
  scrollToRect: (r: DOMRect) => void;
  label: (n: number) => string;
  /** Counts each press that asked the view to go somewhere: the mark in hand comes into view again on each. */
  asked: number;
}) {
  const found = useRef<Map<number, Range>>(new Map());
  const key = JSON.stringify(o.marks?.map((m) => [m.n, m.words]) ?? []);
  const now = o.now ?? null;
  const pressable = o.onMark !== undefined;
  const press = useRef(o.onMark);
  press.current = o.onMark;

  /** The pins where the marks now stand. */
  const place = () => {
    const s = o.sheet.current;
    const p = o.page.current;
    if (s === null || p === null) return;
    const take = press.current === undefined ? null : (n: number) => press.current?.(n);
    placePins(p.pins, s, p.zoom, found.current, now, o.label, take);
  };

  useEffect(() => {
    const s = o.sheet.current;
    if (s === null || o.doc === null || o.arrived === 0) return;
    found.current = findMarks(indexOf(s, o.view), o.marks ?? []);
    const all = [...found.current.values()];
    o.paint.set("wv-quote", all);
    const held = now === null ? undefined : found.current.get(now);
    o.paint.set("wv-quote-now", held === undefined ? [] : [held]);
    place();
    // a tab that comes to take presses on marks, or stops: the pins become keys, or labels
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [o.view, o.doc, o.arrived, key, now, pressable]);

  // the mark in hand comes into view when it is taken
  useEffect(() => {
    if (now === null || o.arrived === 0) return;
    const r = found.current.get(now);
    if (r !== undefined) o.scrollToRect(r.getBoundingClientRect());
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [now, o.arrived, key, o.asked]);

  return { placePins: place };
}
