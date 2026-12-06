// Presses on the Word page: a link opens (one inside the file goes to its bookmark), a note's number goes to the note,
// a press on a change takes it in hand (and so does pointing at one a moment), a press on a comment's words opens its
// thread. Not a component: word-view.tsx uses it.
import {
  useEffect,
  useRef,
  type Dispatch,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import { HIDDEN } from "./render/find.ts";
import type { View } from "./render/page.ts";
import type { Said } from "./word-review.tsx";

/** A link's words as the view shows them: every run of it, however its formatting or a tracked change cut it into
 * spans, so the address check reads the whole of what the lawyer sees on it, never a fragment. */
export function labelOf(link: HTMLElement, view: View): string {
  const scope = link.closest(".wp") ?? link.parentElement ?? link;
  const hidden = HIDDEN[view] ?? "";
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  let words = "";
  let at: string | null = null;
  let mine = false;
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const el = n.parentElement;
    if (el === null || (hidden !== "" && el.closest(hidden) !== null)) continue;
    const wl = el.closest<HTMLElement>(".wl");
    const href = wl?.dataset["href"] ?? null;
    if (href !== at) {
      // the link pressed ended: its words are all there
      if (mine) break;
      words = "";
      at = href;
    }
    if (href !== null) words += n.textContent ?? "";
    if (wl === link) mine = true;
  }
  return words.trim();
}

export function usePress(o: {
  sheet: RefObject<HTMLDivElement | null>;
  view: View;
  doc: Doc | null;
  steps: readonly { c: Change; i: number; members: readonly { c: Change }[] }[];
  active: number;
  setActive: Dispatch<SetStateAction<number>>;
  setSaid: Dispatch<SetStateAction<Said>>;
  hold: (c: Change) => void;
  scrollToRect: (r: DOMRect) => void;
  onOpenLink: ((url: string, label?: string) => void) | undefined;
  setNote: Dispatch<SetStateAction<number | null>>;
  /** The thread open now. */
  note: number | null;
}) {
  const onPress = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const link = t.closest<HTMLElement>(".wl");
    const href = link?.dataset["href"];
    if (href !== undefined && document.getSelection()?.isCollapsed !== false) {
      if (href.startsWith("#")) {
        const to = o.sheet.current?.querySelector(`[data-bm="${CSS.escape(href.slice(1))}"]`);
        if (to) o.scrollToRect(to.getBoundingClientRect());
      } else o.onOpenLink?.(href, labelOf(link!, o.view));
      return;
    }
    const ref = t.closest<HTMLElement>(".wnr");
    if (ref !== null) {
      const to = o.sheet.current?.querySelector(`[data-note-at="${ref.dataset["note"] ?? ""}"]`);
      if (to) o.scrollToRect(to.getBoundingClientRect());
      return;
    }
    // a press on a change's own words takes it in hand, then one on a comment's words opens its thread, then one
    // elsewhere in a changed paragraph or table takes its change; a selection being made is left alone
    const pressing = o.view === "changes" && document.getSelection()?.isCollapsed !== false;
    if (pressing && t.closest("[data-c]") !== null && take(t)) return;
    const cm = t.closest<HTMLElement>("[data-cm], [data-cm-at]");
    const id = cm?.dataset["cm"]?.split(" ")[0] ?? cm?.dataset["cmAt"];
    if (id !== undefined && o.doc !== null && o.view === "changes") {
      const i = o.doc.comments.findIndex((c) => c.id === id);
      const thread = i >= 0 ? (o.doc.comments[i]!.parent ?? i) : null;
      // pressed again with its thread open: the paragraph's change, where it has one, is taken in hand, so a change
      // whose paragraph a comment covers whole is never out of reach
      if (pressing && thread !== null && thread === o.note && take(t)) return;
      o.setNote(thread);
      return;
    }
    if (pressing) take(t);
  };

  /** Takes in hand the change drawn at `t`, if any: its run, or the paragraph or table it changed. */
  const take = (t: HTMLElement): boolean => {
    const el = t.closest<HTMLElement>("[data-c], .wp[data-cs], .wtbl[data-cs]");
    const k = el?.dataset["c"] ?? el?.dataset["cs"]?.split(" ")[0];
    if (k === undefined) return false;
    // the step this change is one of: a press on any change a decision decides takes that decision in hand
    const at = o.steps.findIndex((s) => s.members.some((m) => m.c.key === k));
    if (at < 0 || at === o.active) return at >= 0;
    o.setSaid(null);
    o.setActive(at);
    o.hold(o.steps[at]!.c);
    return true;
  };
  // pointing at a change for a moment takes it in hand too; a pointer passing over the text moves nothing
  const dwell = useRef(0);
  const onPoint = (e: PointerEvent) => {
    window.clearTimeout(dwell.current);
    if (o.view !== "changes" || e.pointerType === "touch") return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-c]") === null) return;
    dwell.current = window.setTimeout(() => take(t), 450);
  };
  useEffect(() => () => window.clearTimeout(dwell.current), []);
  return { onPress, onPoint, offPoint: () => window.clearTimeout(dwell.current) };
}
