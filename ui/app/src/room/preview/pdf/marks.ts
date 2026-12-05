// An answer's marks over a PDF (decision record 0068): every passage one answer links in the document, drawn at once
// over its page in the relied tone, the one whose link was pressed in hand (deeper, with its line), each numbered when
// there are two or more. Drawn over the page only: the file is never changed. A number pressed goes back to the
// answer's sentence (`onMark`).
//
// The words are found in the page's text layer as pdf.js draws it, compared loosely (match.ts's loose, character by
// character, so each kept character still knows its node), and drawn as boxes in fractions of the page's box, so a
// zoom keeps them on their words until the layer is drawn again. pdf.js clears a page's box when it draws it afresh;
// each text layer drawn draws its page's marks again.
import type { AnswerMark } from "../view.ts";
import { loose } from "./match.ts";

/** What the layer needs of the stage: each text layer as it is drawn, a page's box, and a page's words. */
export type MarkStage = {
  readonly box: HTMLElement;
  readonly pages: number;
  readonly pageBox: (page: number) => HTMLElement | null;
  readonly textOf: (page: number) => Promise<string>;
  readonly goToPage: (page: number) => void;
};

/** A character as loose compares it, or null for one it drops. */
const looseChar = (c: string): string => loose(c) || " ";

/** Where `want` (already loose) stands in the text of `layer`: the first and the last text node and offsets, or null. */
export function rangeIn(layer: Element, want: string): Range | null {
  const walk = layer.ownerDocument.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  let text = "";
  const at: { node: Text; i: number }[] = [];
  for (
    let node = walk.nextNode() as Text | null;
    node !== null;
    node = walk.nextNode() as Text | null
  ) {
    const value = node.data;
    // the text layer's items are apart, as getTextContent's are joined: one space between
    if (text !== "" && !text.endsWith(" ")) {
      text += " ";
      at.push({ node, i: 0 });
    }
    for (let i = 0; i < value.length; i++) {
      const c = looseChar(value[i] ?? "");
      if (c === " " && (text === "" || text.endsWith(" "))) continue;
      text += c;
      for (let k = 0; k < c.length; k++) at.push({ node, i });
    }
  }
  const from = text.indexOf(want);
  if (from === -1) return null;
  const start = at[from];
  const end = at[from + want.length - 1];
  if (start === undefined || end === undefined) return null;
  const range = layer.ownerDocument.createRange();
  range.setStart(start.node, start.i);
  range.setEnd(end.node, Math.min(end.node.data.length, end.i + 1));
  return range;
}

export class MarkLayer {
  readonly #stage: MarkStage;
  readonly #onMark: (n: number) => void;
  readonly #label: (n: number) => string;
  #marks: readonly AnswerMark[] = [];
  /** Each mark's page, found once. */
  #pages = new Map<number, number>();
  #hand = 0;
  /** The mark in hand still to be brought into view, once its page's layer is drawn. */
  #bring = false;
  #asked = 0;

  constructor(stage: MarkStage, onMark: (n: number) => void, label: (n: number) => string) {
    this.#stage = stage;
    this.#onMark = onMark;
    this.#label = label;
  }

  /** Shows `marks`, `hand` in hand; with `go`, brings it into view. Answers whether the one in hand's words stand
   * on its page ("found"), do not ("missing": the caller marks it as a find would), or whether a later `set` or
   * `clear` took over before it was known ("superseded": the caller does nothing, the later one decides). */
  async set(
    marks: readonly AnswerMark[],
    hand: number,
    go: boolean,
  ): Promise<"found" | "missing" | "superseded"> {
    const asked = ++this.#asked;
    this.#marks = marks;
    this.#hand = hand;
    this.#pages = new Map();
    let handFound = false;
    for (const mark of marks) {
      // a page the link names counts only where its words stand on it; with none named, the first that holds them
      const page = mark.page ?? (await this.#find(mark.words));
      const there =
        page !== null &&
        (mark.page === undefined ||
          loose(await this.#stage.textOf(page)).includes(loose(mark.words)));
      if (asked !== this.#asked) return "superseded";
      if (page !== null && there) this.#pages.set(mark.n, page);
      if (mark.n === hand) handFound = there;
    }
    for (let p = 1; p <= this.#stage.pages; p++) {
      const box = this.#stage.pageBox(p);
      if (box !== null) this.drawn(p, box);
    }
    const page = this.#pages.get(hand);
    if (page === undefined || !handFound) return "missing";
    if (!go) return "found";
    this.#bring = true;
    this.#stage.goToPage(page);
    const box = this.#stage.pageBox(page);
    if (box !== null) this.drawn(page, box);
    return "found";
  }

  /** The first page whose words hold `words`, or null. */
  async #find(words: string): Promise<number | null> {
    const want = loose(words);
    for (let p = 1; p <= this.#stage.pages; p++)
      if (loose(await this.#stage.textOf(p)).includes(want)) return p;
    return null;
  }

  /** Page `page`'s text layer is drawn in `box`: its marks drawn again. */
  drawn(page: number, box: HTMLElement): void {
    box.querySelector(":scope > .pv-marks")?.remove();
    const here = this.#marks.filter((m) => this.#pages.get(m.n) === page);
    const layer = box.querySelector(":scope > .textLayer");
    if (here.length === 0 || layer === null || layer.childNodes.length === 0) return;
    const size = box.getBoundingClientRect();
    if (size.width === 0 || size.height === 0) return;
    const out = box.ownerDocument.createElement("div");
    out.className = "pv-marks";
    const numbered = this.#marks.length > 1;
    let held: Element | null = null;
    for (const mark of here) {
      const range = rangeIn(layer, loose(mark.words));
      if (range === null) continue;
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      rects.forEach((r, i) => {
        const div = box.ownerDocument.createElement("div");
        div.className = "pv-mark";
        if (mark.n === this.#hand) div.dataset["hand"] = "";
        div.style.left = `${((r.left - size.left) / size.width) * 100}%`;
        div.style.top = `${((r.top - size.top) / size.height) * 100}%`;
        div.style.width = `${(r.width / size.width) * 100}%`;
        div.style.height = `${(r.height / size.height) * 100}%`;
        out.append(div);
        if (i !== 0) return;
        if (mark.n === this.#hand) held = div;
        if (!numbered) return;
        const badge = box.ownerDocument.createElement("button");
        badge.type = "button";
        badge.className = "pv-mark-n";
        if (mark.n === this.#hand) badge.dataset["hand"] = "";
        badge.textContent = String(mark.n);
        badge.setAttribute("aria-label", this.#label(mark.n));
        // in the page's margin, level with the passage's first line, clear of the words
        badge.style.top = `${((r.top + r.height / 2 - size.top) / size.height) * 100}%`;
        badge.addEventListener("click", () => this.#onMark(mark.n));
        out.append(badge);
      });
    }
    box.append(out);
    if (this.#bring && held !== null) {
      this.#bring = false;
      const scroller = this.#stage.box;
      const top = (held as HTMLElement).getBoundingClientRect().top;
      scroller.scrollTop += top - scroller.getBoundingClientRect().top - scroller.clientHeight / 3;
    }
  }

  /** The marks gone. */
  clear(): void {
    this.#asked += 1;
    this.#marks = [];
    this.#bring = false;
    for (const layer of this.#stage.box.querySelectorAll(".pv-marks")) layer.remove();
  }
}
