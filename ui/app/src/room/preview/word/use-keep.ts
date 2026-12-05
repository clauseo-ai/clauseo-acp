// The view's place, kept by the tab that holds it (word-props.ts's `kept` and `onKeep`): which view reads, the
// lawyer's zoom (or fit), and where the reading stands: the paragraph at the window's top and how far below the top it
// sits on screen, with the paragraphs around it, so the same paragraph comes back to the same place, or, in a file
// that changed while the tab was away, the nearest one that survived. Reported as it changes, a scroll once it
// settles, and as the view goes, never while the view is hidden (a hidden page reads as scrolled to its top); taken
// back once the page is all there after a mount. Not a component: word-view.tsx uses it.
import { useEffect, useRef, type RefObject } from "react";
import type { Page, View } from "./render/page.ts";

/** The place: the view, the lawyer's zoom (null: fit the width), the scroll in page px, and, where known, the block at
 * the window's top (`i`), its hash (`h`), its distance below the top in screen px (`o`) and the hashes of the blocks
 * just before (`b`, nearest first) and after it (`a`). */
export type Kept = {
  v: View;
  z: number | null;
  y: number;
  i?: number;
  h?: string;
  o?: number;
  b?: string[];
  a?: string[];
};

const VIEWS: readonly View[] = ["changes", "final", "original"];
const AROUND = 4;

const strings = (x: unknown): string[] | undefined =>
  Array.isArray(x)
    ? x.filter((s): s is string => typeof s === "string").slice(0, AROUND)
    : undefined;

/** The kept place, if it is one this view wrote. */
export function keptOf(kept: unknown): Kept | null {
  const k = kept as Partial<Kept> | null | undefined;
  if (k == null || typeof k !== "object") return null;
  if (!VIEWS.includes(k.v as View) || typeof k.y !== "number" || !Number.isFinite(k.y)) return null;
  const z = typeof k.z === "number" && k.z >= 0.3 && k.z <= 3 ? k.z : null;
  const out: Kept = { v: k.v as View, z, y: Math.max(0, k.y) };
  if (typeof k.i === "number" && Number.isInteger(k.i) && k.i >= 0 && typeof k.h === "string") {
    out.i = k.i;
    out.h = k.h;
    out.o = typeof k.o === "number" && Number.isFinite(k.o) ? k.o : 0;
    out.b = strings(k.b) ?? [];
    out.a = strings(k.a) ?? [];
  }
  return out;
}

/** The block the kept place stood at in `hashes`: the same paragraph nearest where it was; else the nearest of the
 * paragraphs around it that survived (after it first, as the reading went on down); else the same index. Null for a
 * place kept without one. */
export function blockOf(k: Kept, hashes: readonly string[]): number | null {
  if (k.i === undefined || k.h === undefined || hashes.length === 0) return null;
  const near = (h: string, at: number): number | null => {
    for (let d = 0; at - d >= 0 || at + d < hashes.length; d++) {
      if (hashes[at + d] === h) return at + d;
      if (d > 0 && hashes[at - d] === h) return at - d;
    }
    return null;
  };
  const at = Math.min(k.i, hashes.length - 1);
  const same = near(k.h, at);
  if (same !== null) return same;
  for (const [n, h] of (k.a ?? []).entries()) {
    const j = near(h, Math.min(at + n + 1, hashes.length - 1));
    if (j !== null) return j;
  }
  for (const [n, h] of (k.b ?? []).entries()) {
    const j = near(h, Math.max(at - n - 1, 0));
    if (j !== null) return j;
  }
  return at;
}

export function useKeep(o: {
  kept: unknown;
  onKeep: ((place: unknown) => void) | undefined;
  desk: RefObject<HTMLDivElement | null>;
  page: RefObject<Page | null>;
  hashes: readonly string[] | null;
  view: View;
  zoom: { now: number; fit: boolean };
  arrived: number;
  onView: (v: View) => void;
  onZoom: (to: number | "fit") => void;
  /** A press asked where to open (word-props.ts's openAt): it wins over the kept view and scroll. */
  asked: boolean;
}) {
  const start = useRef(keptOf(o.kept));
  const askedAtMount = useRef(o.asked);
  const report = useRef(o.onKeep);
  report.current = o.onKeep;
  const place = useRef<Kept | null>(null);
  // the props as they now are, for a report made later (a settled scroll, the view going)
  const live = useRef(o);
  live.current = o;
  // the page's zoom as last seen, for the report as the view goes (the page may be gone by then)
  const scale = useRef(1);
  // a kept place still being taken back: nothing is reported over it until it stands
  const taking = useRef(false);
  const tell = () => {
    const now = live.current;
    const d = now.desk.current;
    const p = now.page.current;
    if (p !== null) scale.current = p.zoom;
    if (d === null || now.arrived === 0 || taking.current) return;
    // hidden (a tab put away): its scroll reads 0, which is not where the reading is
    if (d.clientHeight === 0 || d.getClientRects().length === 0) return;
    const next: Kept = {
      v: now.view,
      z: now.zoom.fit ? null : now.zoom.now,
      y: Math.round((d.scrollTop / scale.current) * 10) / 10,
    };
    const at = p?.place() ?? null;
    const hashes = now.hashes;
    const h = at === null ? undefined : hashes?.[at.i];
    if (at !== null && hashes !== null && h !== undefined) {
      next.i = at.i;
      next.h = h;
      next.o = Math.round(at.o);
      next.b = hashes.slice(Math.max(0, at.i - AROUND), at.i).reverse();
      next.a = hashes.slice(at.i + 1, at.i + 1 + AROUND);
    }
    const last = place.current;
    if (
      last !== null &&
      last.v === next.v &&
      last.z === next.z &&
      last.y === next.y &&
      last.i === next.i &&
      last.o === next.o
    )
      return;
    place.current = next;
    report.current?.(next);
  };
  // taken back once, when the page first stands: the view and zoom, then the place two frames later, once laid out
  useEffect(() => {
    const k = start.current;
    if (o.arrived !== 1 || k === null) return;
    start.current = null;
    if (k.z !== null) o.onZoom(k.z);
    // a new press (Tracked changes, an answer's words) took the view where it asked: the kept place yields to it
    if (askedAtMount.current) return;
    taking.current = true;
    if (k.v !== o.view) o.onView(k.v);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const d = o.desk.current;
        const p = o.page.current;
        const i = blockOf(k, live.current.hashes ?? []);
        if (d !== null && p !== null && !(i !== null && p.toBlock(i, k.o ?? 0)))
          d.scrollTop = k.y * p.zoom;
        taking.current = false;
        tell();
      }),
    );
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
