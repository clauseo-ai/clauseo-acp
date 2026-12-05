// The view's place, kept by the tab that holds it (word-props.ts's `kept` and `onKeep`): which view reads, the
// lawyer's zoom (or fit), and how far down the page stands, in the page's own units so a new width keeps the words in
// place. Reported as it changes, a scroll once it settles, and as the view goes; taken back once the page is all
// there after a mount. Not a component: word-view.tsx uses it.
import { useEffect, useRef, type RefObject } from "react";
import type { Page, View } from "./render/page.ts";

/** The place: the view, the lawyer's zoom (null: fit the width), and the scroll in page px. */
export type Kept = { v: View; z: number | null; y: number };

const VIEWS: readonly View[] = ["changes", "final", "original"];

/** The kept place, if it is one this view wrote. */
export function keptOf(kept: unknown): Kept | null {
  const k = kept as Partial<Kept> | null | undefined;
  if (k == null || typeof k !== "object") return null;
  if (!VIEWS.includes(k.v as View) || typeof k.y !== "number" || !Number.isFinite(k.y)) return null;
  const z = typeof k.z === "number" && k.z >= 0.3 && k.z <= 3 ? k.z : null;
  return { v: k.v as View, z, y: Math.max(0, k.y) };
}

export function useKeep(o: {
  kept: unknown;
  onKeep: ((place: unknown) => void) | undefined;
  desk: RefObject<HTMLDivElement | null>;
  page: RefObject<Page | null>;
  view: View;
  zoom: { now: number; fit: boolean };
  arrived: number;
  onView: (v: View) => void;
  onZoom: (to: number | "fit") => void;
}) {
  const start = useRef(keptOf(o.kept));
  const report = useRef(o.onKeep);
  report.current = o.onKeep;
  const place = useRef<Kept | null>(null);
  // the props as they now are, for a report made later (a settled scroll, the view going)
  const live = useRef(o);
  live.current = o;
  // the page's zoom as last seen, for the report as the view goes (the page may be gone by then)
  const scale = useRef(1);
  const tell = () => {
    const now = live.current;
    const d = now.desk.current;
    const p = now.page.current;
    if (p !== null) scale.current = p.zoom;
    if (d === null || now.arrived === 0) return;
    const next: Kept = {
      v: now.view,
      z: now.zoom.fit ? null : now.zoom.now,
      y: Math.round((d.scrollTop / scale.current) * 10) / 10,
    };
    const last = place.current;
    if (last !== null && last.v === next.v && last.z === next.z && last.y === next.y) return;
    place.current = next;
    report.current?.(next);
  };
  // taken back once, when the page first stands: the view and zoom, then the scroll a frame later, once laid out
  useEffect(() => {
    const k = start.current;
    if (o.arrived !== 1 || k === null) return;
    start.current = null;
    if (k.v !== o.view) o.onView(k.v);
    if (k.z !== null) o.onZoom(k.z);
    requestAnimationFrame(() => {
      const d = o.desk.current;
      const p = o.page.current;
      if (d !== null && p !== null) d.scrollTop = k.y * p.zoom;
    });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [o.arrived]);
  // reported when the view or zoom changes, a scroll once it settles, and as the view goes
  useEffect(tell);
  useEffect(() => {
    const d = o.desk.current;
    if (d === null) return;
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(tell, 200);
    };
    d.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      d.removeEventListener("scroll", onScroll);
      tell();
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [o.arrived > 0]);
}
