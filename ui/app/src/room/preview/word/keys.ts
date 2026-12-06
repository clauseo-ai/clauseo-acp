// When a key may act on the file: the review keys (A, R, the arrows) accept and reject changes, so they act only on a
// press made on the page itself. Never while the focus is in a field, a button, a link, a menu, a dialog, a card or
// the comment lane, never with a modifier held, never while an input method is composing, and never for a key that
// started outside the view (React passes a portal's keys up to it). viewKeys is the view's key handler, asking
// before any of them acts.
import type { KeyboardEvent, RefObject } from "react";

/** Where the focus takes keys for itself: what is typed or pressed there is never a review key. */
const TAKES_KEYS = [
  "input",
  "textarea",
  "select",
  "button",
  "a[href]",
  "[contenteditable]:not([contenteditable='false'])",
  "[role='menu']",
  "[role='menuitem']",
  "[role='dialog']",
  "[role='listbox']",
  "[role='textbox']",
  ".wv-card",
  ".wv-lane",
  ".wv-pop",
  ".wv-bar",
  ".wv-review",
].join(", ");

/** Whether a key press may act as a review key: made on the page, plain, and whole. `pressed` is where the last
 * pointer press inside the view landed: a press on words that take no focus (a card's, the lane's) leaves the focus on
 * the view itself, and the key is judged by where that press was. */
export function onPage(e: KeyboardEvent<HTMLElement>, pressed: Element | null = null): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  // an input method's composition: its keys are letters on their way into a word
  if (e.nativeEvent.isComposing || e.key === "Process" || e.keyCode === 229) return false;
  const t = e.target;
  if (!(t instanceof Element) || !e.currentTarget.contains(t)) return false;
  const from =
    t === e.currentTarget && pressed !== null && e.currentTarget.contains(pressed) ? pressed : t;
  return from.closest(TAKES_KEYS) === null;
}

/** The view's keys: Command or Control F opens Find (or goes to its field); Escape closes what is open, the innermost
 * first (`escape` says whether it closed anything), but never a card whose field holds words; on the page, the arrows
 * step through the changes and A and R accept and reject the one in hand, once per press. */
export function viewKeys(o: {
  pressed: RefObject<Element | null>;
  openFind: () => void;
  escape: (draft: boolean) => boolean;
  /** The review keys may act: the Changes view, with changes to step through and a way to decide them. */
  review: boolean;
  step: (by: 1 | -1) => void;
  decide: (d: "accept" | "reject") => void;
}) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      o.openFind();
      return;
    }
    if (e.key === "Escape") {
      // a reply being written anywhere in the view, wherever the focus is (in its card, on another of its controls,
      // or out of it): Escape still closes a pop-up or Find, but never the card or the expanded view, which would
      // throw the words away
      const draft = [
        ...e.currentTarget.querySelectorAll<HTMLInputElement>(".wv-card input, .wv-card textarea"),
      ].some((f) => f.value.trim() !== "");
      if (o.escape(draft)) e.preventDefault();
      return;
    }
    if (!o.review || !onPage(e, o.pressed.current)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      o.step(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.repeat) {
      // a held key decides nothing: one press, one change
    } else if (e.key === "a" || e.key === "A") {
      e.preventDefault();
      o.decide("accept");
    } else if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      o.decide("reject");
    }
  };
}

/** A press that decides or writes: the second click of a double click (the system's own count, within its own time
 * and at the same spot) does nothing, so a double click is one decision, never a second one on whatever the first
 * brought under the pointer. */
export const single =
  (act: () => void) =>
  (e: { detail: number }): void => {
    if (e.detail > 1) return;
    act();
  };
