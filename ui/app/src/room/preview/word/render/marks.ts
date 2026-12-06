// Marks the host asks for over quoted words (an answer's citations): each found in the view in front, loosely, since a
// quote comes back with its quotes straightened, its dashes changed, its line breaks and spaces run together; painted
// through the CSS Custom Highlight API, so the file's own elements are never touched; and numbered with a pin by its
// first line that the lawyer can press. A mark that isn't found draws nothing.
import type { Index } from "./find.ts";
import { rangeOf } from "./find.ts";

/** One mark: its number and the words it marks. */
export type MarkAsk = { n: number; words: string };

const DASH = /[‐-―−⸺⸻﹘﹣－]/g;
const GONE = /[­​-‍⁠﻿]/;

/** The words as a mark matches them: case, quotes and dashes alike, any run of spaces and line breaks one space. */
export function loose(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‛′`´]/g, "'")
    .replace(/[“”‟″«»„]/g, '"')
    .replace(DASH, "-")
    .replace(/[­​-‍⁠﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The index's text made loose, with each loose character's place in the index's text. */
export function looseIndex(index: Index): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  let space = false;
  const src = index.text;
  for (let i = 0; i < src.length; i++) {
    let ch = src[i]!;
    if (GONE.test(ch)) continue;
    if (/\s/.test(ch)) {
      if (space || text === "") continue;
      space = true;
      text += " ";
      at.push(i);
      continue;
    }
    space = false;
    ch = loose(ch) || ch;
    text += ch;
    at.push(i);
  }
  return { text, at };
}

/** Where each mark stands in the view: its first match's range, or none. */
export function findMarks(index: Index, marks: readonly MarkAsk[]): Map<number, Range> {
  const out = new Map<number, Range>();
  if (marks.length === 0) return out;
  const li = looseIndex(index);
  for (const m of marks) {
    // the quote marks and ellipses an answer puts round a quotation are not the file's words
    const q = loose(m.words).replace(/^["'.…\s]+|["'.…\s]+$/g, "");
    if (q === "") continue;
    const from = li.text.indexOf(q);
    if (from < 0) continue;
    const start = li.at[from]!;
    const end = li.at[from + q.length - 1]! + 1;
    const r = rangeOf(index, start, end);
    if (r !== null) out.set(m.n, r);
  }
  return out;
}

/** The pins: one per mark found, a button with its number in the left margin beside the mark's first line (two on
 * one line step left of each other), in sheet units. */
export function placePins(
  layer: HTMLElement,
  sheet: HTMLElement,
  zoom: number,
  found: ReadonlyMap<number, Range>,
  now: number | null,
  label: (n: number) => string,
  /** Where the tab takes a press on a mark; null: each pin is a label, never a key that does nothing. */
  press: ((n: number) => void) | null,
): void {
  const box = sheet.getBoundingClientRect();
  const pins: HTMLElement[] = [];
  const taken: { top: number; left: number }[] = [];
  for (const [n, r] of [...found].sort((a, b) => a[0] - b[0])) {
    // a found mark is of words the view shows, so it has a first line; a window without layout has none, and the
    // pin then stands at the mark's box
    const first = r.getClientRects()[0] ?? r.getBoundingClientRect();
    const at = r.startContainer.parentElement;
    const panel = at?.closest<HTMLElement>(".wv-panel");
    const body = at?.closest<HTMLElement>(".wv-sbody") ?? panel;
    // the text's left edge, less a step for each pin already on this line
    const edge = ((body?.getBoundingClientRect().left ?? first.left) - box.left) / zoom;
    const top = (first.top - box.top) / zoom;
    const same = taken.filter((t) => Math.abs(t.top - top) < 4).length;
    const left = edge - 14 - same * 20;
    taken.push({ top, left });
    const pin = document.createElement(press === null ? "span" : "button");
    if (pin instanceof HTMLButtonElement) pin.type = "button";
    else pin.setAttribute("role", "img");
    pin.className = "wv-pin";
    pin.dataset["n"] = String(n);
    if (n === now) pin.dataset["now"] = "";
    pin.setAttribute("aria-label", label(n));
    pin.append(String(n));
    pin.style.setProperty("left", `${left.toFixed(1)}px`);
    pin.style.setProperty("top", `${top.toFixed(1)}px`);
    if (press !== null) pin.addEventListener("click", () => press(n));
    pins.push(pin);
  }
  layer.replaceChildren(...pins);
}
