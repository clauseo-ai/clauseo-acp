// Paragraphs that join the next in a view: a paragraph whose mark alone was deleted reads as one with the next in
// Final, and one whose mark alone was inserted in Original, as Word's accept and reject leave them (checked against
// stetdoc's accept and reject of every change). The joining paragraph's words move into the start of the paragraph
// they join, which keeps its own look and number as Word's surviving mark does, and move back when the view changes.
// Nothing is built again; the words keep their elements.
import type { View } from "./page.ts";

type Joined = { from: HTMLElement; into: HTMLElement; nodes: Node[] };

/** Whether `p` stays a paragraph of its own in `view`. */
const stays = (p: Element, view: View) =>
  p.classList.contains("wp") &&
  !in_((p as HTMLElement).dataset["join"], view) &&
  !in_((p as HTMLElement).dataset["gone"], view);

/** Whether a paragraph's views (one, or "final original") include `view`. */
const in_ = (views: string | undefined, view: View) => views?.split(" ").includes(view) === true;

export class Joins {
  #done: Joined[] = [];

  /** Every join undone: each paragraph's words back in it. */
  undo(): HTMLElement[] {
    const touched: HTMLElement[] = [];
    for (const j of this.#done.reverse()) {
      const mark = j.from.querySelector(":scope > .wm");
      for (const n of j.nodes) j.from.insertBefore(n, mark);
      delete j.from.dataset["joined"];
      touched.push(j.into);
    }
    this.#done = [];
    return touched;
  }

  /** Joins every paragraph that joins the next in `view`, within `scope`; returns the paragraphs that took words. */
  apply(scope: HTMLElement, view: View): HTMLElement[] {
    if (view === "changes") return [];
    const list = [...scope.querySelectorAll<HTMLElement>(`.wp[data-join~="${view}"]`)];
    const touched: HTMLElement[] = [];
    // from the last, so a run of joining paragraphs lands in the one they all join, in order
    for (const from of list.reverse()) {
      let into = from.nextElementSibling;
      while (into !== null && into.classList.contains("wp") && !stays(into, view))
        into = into.nextElementSibling;
      if (into === null || !into.classList.contains("wp")) continue;
      const target = into as HTMLElement;
      const nodes = [...from.childNodes].filter(
        (n) =>
          !(
            n instanceof HTMLElement &&
            (n.classList.contains("wn") ||
              n.classList.contains("wn-tab") ||
              n.classList.contains("wm"))
          ),
      );
      // after the number the paragraph joined keeps, before its own words
      let at: Node | null = target.firstChild;
      while (
        at instanceof HTMLElement &&
        (at.classList.contains("wn") || at.classList.contains("wn-tab"))
      )
        at = at.nextSibling;
      for (const n of nodes) target.insertBefore(n, at);
      from.dataset["joined"] = "";
      this.#done.push({ from, into: target, nodes });
      touched.push(target);
    }
    return touched;
  }
}
