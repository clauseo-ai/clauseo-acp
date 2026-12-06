// The margin lane's cards (or, folded, its flags) placed beside their anchors, and the marks' pins, after every layout
// of the page (its onLayout) and whenever what places them changes; never for a render that moves nothing on the page
// (a key typed in Find). Not a component: word-view.tsx uses it.
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import { changeAnchor, commentAnchors, placeCards, placeFlags } from "./render/lane.ts";
import type { Page, View } from "./render/page.ts";

export function useLane(o: {
  lane: RefObject<HTMLDivElement | null>;
  sheet: RefObject<HTMLDivElement | null>;
  page: RefObject<Page | null>;
  doc: Doc | null;
  arrived: number;
  view: View;
  threads: readonly number[];
  inHand: { c: Change; i: number } | null;
  note: number | null;
  folded: boolean;
  flag: string | null;
  compact: boolean;
  placeMarks: () => void;
  /** More of what places them: the zoom, the lane shown, what the cards hold, the marks, what the bar says. */
  zoom: unknown;
  showLane: boolean;
  cards: unknown;
  marks: unknown;
  hand: unknown;
  said: unknown;
}) {
  const anchorsOf = useRef<{ key: string; all: Map<string, HTMLElement> } | null>(null);
  const layoutLane = () => {
    const { doc, arrived, view, threads, inHand, note, folded, flag, compact } = o;
    const l = o.lane.current;
    const s = o.sheet.current;
    if (l === null || s === null || doc === null) return;
    // every comment's anchor found in one pass, again only when the drawing or the view changes
    const key = `${arrived}|${view}|${s.childElementCount}`;
    if (anchorsOf.current?.key !== key) anchorsOf.current = { key, all: commentAnchors(s) };
    const all = anchorsOf.current.all;
    const anchors = new Map<string, HTMLElement | null>();
    for (const i of threads) {
      const c = doc.comments[i]!;
      anchors.set(`m${c.id}`, all.get(c.id) ?? null);
    }
    if (inHand !== null) anchors.set(`c${inHand.i}`, changeAnchor(s, CSS.escape(inHand.c.key)));
    const openCard = note === null ? null : `m${doc.comments[note]?.id ?? ""}`;
    if (folded) placeFlags(l, s, anchors, flag);
    else placeCards(l, anchors, !compact && inHand !== null ? `c${inHand.i}` : openCard);
    for (const el of s.querySelectorAll(".wv-cm-on")) el.classList.remove("wv-cm-on");
    const id = note === null ? undefined : doc.comments[note]?.id;
    if (id !== undefined)
      for (const el of s.querySelectorAll(`[data-cm~="${CSS.escape(id)}"]`))
        el.classList.add("wv-cm-on");
  };
  // the latest closures, for the page's onLayout to call
  const now = useRef({ layoutLane, placeMarks: o.placeMarks });
  now.current = { layoutLane, placeMarks: o.placeMarks };
  useLayoutEffect(() => {
    const both = () => {
      now.current.layoutLane();
      now.current.placeMarks();
    };
    if (o.page.current !== null) o.page.current.onLayout = both;
    both();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    o.arrived,
    o.view,
    o.doc,
    o.threads,
    o.inHand,
    o.note,
    o.folded,
    o.flag,
    o.compact,
    o.zoom,
    o.showLane,
    o.cards,
    o.marks,
    o.hand,
    o.said,
  ]);
}
