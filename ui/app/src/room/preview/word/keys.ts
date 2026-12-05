// When a key may act on the file: the review keys (A, R, the arrows) accept and reject changes, so they act only on a
// press made on the page itself. Never while the focus is in a field, a button, a link, a menu, a dialog, a card or
// the comment lane, never with a modifier held, never while an input method is composing, and never for a key that
// started outside the view (React passes a portal's keys up to it). word-view.tsx asks before any of them acts.
import type { KeyboardEvent } from "react";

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
