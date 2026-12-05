// The page on screen, kept outside React: a long file's blocks are built a few milliseconds at a time across frames
// (typing in the composer never waits on them), a reload keeps every block whose hash it already drew and swaps the
// rest in one task, and each switch of view, zoom or file keeps the paragraph at the top of the window where it was.
// Not a component: word-view.tsx owns one per open file.
import type { Doc, Page as PageSize } from "@clauseo/components/docx/model.ts";
import { buildBlock, repara, restyle, type Env } from "./build.ts";
import { layoutTabs } from "./tabs.ts";

export type View = "changes" | "final" | "original";

/** How long one frame may spend building, ms, and how many blocks at most: the style and layout of what was built
 * land in the same frame and cost several times the building (measured: about 6 to 1 in Chromium), so a frame's
 * whole bill stays near 10 ms and the rest of the frame is the window's. */
const SLICE_MS = 3;
const SLICE_BLOCKS = 60;

type Anchor = { el: HTMLElement; top: number } | null;

export class Page {
  readonly #root: HTMLElement;
  readonly #desk: HTMLElement;
  readonly #sheet: HTMLElement;
  readonly #head: HTMLElement;
  readonly #body: HTMLElement;
  readonly #notes: HTMLElement;
  readonly #foot: HTMLElement;
  readonly #marks: HTMLElement;
  #env: Env | null = null;
  #els: HTMLElement[] = [];
  #hashes: string[] = [];
  #frame = 0;
  #zoom = 1;
  /** The sheet's width when the pane is too narrow for the page at a readable size, else null (the file's own). */
  #width: number | null = null;
  #size: PageSize | null = null;
  #view: View = "changes";
  /** Runs after the page changed shape: the view lays out its margin lane again. */
  onLayout: () => void = () => {};

  constructor(root: HTMLElement, desk: HTMLElement, sheet: HTMLElement) {
    this.#root = root;
    this.#desk = desk;
    this.#sheet = sheet;
    const part = (cls: string) => {
      const el = document.createElement("div");
      el.className = cls;
      sheet.append(el);
      return el;
    };
    this.#head = part("wv-head");
    this.#body = part("wv-body");
    this.#notes = part("wv-notes");
    this.#foot = part("wv-foot");
    this.#marks = part("wv-marks");
    this.#marks.setAttribute("aria-hidden", "true");
    root.dataset["view"] = this.#view;
  }

  get zoom(): number {
    return this.#zoom;
  }

  /** The block element for body block `i`, once built. */
  block(i: number): HTMLElement | undefined {
    return this.#els[i];
  }

  /** Whether every block of the file is on the page. */
  get done(): boolean {
    return (
      this.#env !== null && this.#els.length === this.#env.doc.body.length && this.#frame === 0
    );
  }

  /** The first body block whose bottom is below the window's top, and how far its top is from it. */
  #anchor(skipGone = false): Anchor {
    const top = this.#desk.getBoundingClientRect().top;
    // a binary search: blocks are in order down the page
    let lo = 0;
    let hi = this.#els.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = this.#els[mid]!.getBoundingClientRect();
      if (r.bottom > top || (r.height === 0 && r.top > top)) {
        found = mid;
        hi = mid - 1;
      } else lo = mid + 1;
    }
    if (found < 0) return null;
    for (let i = found; i < this.#els.length; i++) {
      const el = this.#els[i]!;
      if (skipGone && el.dataset["gone"] !== undefined) continue;
      return { el, top: el.getBoundingClientRect().top - top };
    }
    return null;
  }

  #restore(a: Anchor): void {
    if (a === null || !a.el.isConnected) return;
    const now = a.el.getBoundingClientRect().top - this.#desk.getBoundingClientRect().top;
    this.#desk.scrollTop += now - a.top;
  }

  /** Draws `doc`: the first time, block by block from the top; after a reload, in place, keeping each block it already
   * drew when `reuse` (false when the authors' inks moved, so every block takes its new ink). `ready` runs once every
   * block is on the page. */
  show(doc: Doc, env: Env, reuse: boolean, ready: () => void): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const first = this.#env === null;
    this.#env = env;
    this.#size = doc.page;
    this.#geometry();
    this.#sheet.style.setProperty("direction", doc.page.rtl ? "rtl" : "ltr");
    const stories = () => {
      this.#head.replaceChildren(...(doc.header ?? []).map((b) => buildBlock(b, env)));
      this.#foot.replaceChildren(...(doc.footer ?? []).map((b) => buildBlock(b, env)));
      this.#head.hidden = doc.header === null;
      this.#foot.hidden = doc.footer === null;
      this.#notes.replaceChildren(
        ...doc.notes.map((n, i) => {
          const row = document.createElement("div");
          row.className = "wv-note";
          row.dataset["noteAt"] = String(i);
          // the note's own text begins with its number (w:footnoteRef), as Word draws it
          const body = document.createElement("div");
          body.append(...n.blocks.map((b) => buildBlock(b, env)));
          row.append(body);
          return row;
        }),
      );
      this.#notes.hidden = doc.notes.length === 0;
    };
    if (first) {
      stories();
      this.#build(doc, env, 0, ready);
      return;
    }
    // a reload: every block whose hash is on the page stays; the rest is built now, and all of it lands in one task
    const a = this.#anchor();
    const old = new Map<string, HTMLElement[]>();
    this.#hashes.forEach((h, i) => {
      const el = this.#els[i];
      if (el === undefined) return;
      const list = old.get(h);
      if (list === undefined) old.set(h, [el]);
      else list.push(el);
    });
    const els = doc.body.map(
      (b, i) => (reuse ? old.get(doc.hashes[i] ?? "")?.shift() : undefined) ?? buildBlock(b, env),
    );
    this.#body.replaceChildren(...els);
    this.#els = els;
    this.#hashes = doc.hashes;
    stories();
    this.#applyView(this.#sheet);
    this.#tabs([this.#sheet]);
    this.#restore(a);
    this.#paintMarks();
    this.onLayout();
    ready();
  }

  #build(doc: Doc, env: Env, from: number, ready: () => void): void {
    const step = (start: number) => {
      const until = performance.now() + SLICE_MS;
      const frag = document.createDocumentFragment();
      const made: HTMLElement[] = [];
      let i = start;
      while (
        i < doc.body.length &&
        made.length < SLICE_BLOCKS &&
        (made.length === 0 || performance.now() < until)
      ) {
        const el = buildBlock(doc.body[i]!, env);
        made.push(el);
        frag.append(el);
        i++;
      }
      this.#body.append(frag);
      this.#els.push(...made);
      this.#hashes.push(...doc.hashes.slice(start, i));
      if (this.#view === "original") for (const el of made) this.#applyView(el);
      this.#tabs(made);
      if (i < doc.body.length) this.#frame = requestAnimationFrame(() => step(i));
      else {
        this.#frame = 0;
        this.#applyView(this.#head);
        this.#applyView(this.#notes);
        this.#tabs([this.#head, this.#notes, this.#foot]);
        this.#paintMarks();
        this.onLayout();
        ready();
      }
    };
    step(from);
  }

  /** Runs `fn` once block `i` is on the page (now, if it is). */
  whenBuilt(i: number, fn: () => void): void {
    if (this.#els[i] !== undefined || this.done) {
      fn();
      return;
    }
    const check = () => {
      if (this.#els[i] !== undefined || this.done) fn();
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }

  /** Lays out the tabs in `scopes` (blocks, or the stories that hold them), all in one batch. */
  #tabs(scopes: readonly HTMLElement[]): void {
    const env = this.#env;
    if (env === null) return;
    const list: HTMLElement[] = [];
    for (const scope of scopes) {
      if (scope.classList.contains("wp")) list.push(scope);
      for (const p of scope.querySelectorAll<HTMLElement>(".wp")) list.push(p);
    }
    layoutTabs(list, this.#zoom, env.doc.page.tab);
  }

  /** Formatting changes drawn as each view has them: Original shows a run or paragraph's look before the change. */
  #applyView(scope: HTMLElement): void {
    const env = this.#env;
    if (env === null) return;
    const original = this.#view === "original";
    for (const el of scope.querySelectorAll<HTMLElement>("[data-fw]")) restyle(el, env, original);
    for (const el of scope.querySelectorAll<HTMLElement>("[data-pfw]")) repara(el, env, original);
  }

  /** Switches view, keeping the paragraph at the top of the window where it was. */
  setView(view: View): void {
    if (view === this.#view) return;
    const a = this.#anchor(true);
    this.#view = view;
    this.#root.dataset["view"] = view;
    this.#applyView(this.#sheet);
    // only paragraphs whose words differ between views move their tabs
    const moved = [
      ...this.#sheet.querySelectorAll<HTMLElement>(".wp[data-ch], .wp:has(> .wn)"),
    ].filter((p) => p.querySelector(".wt") !== null);
    layoutTabs(moved, this.#zoom, this.#env?.doc.page.tab ?? 48);
    this.#restore(a);
    this.#paintMarks();
    this.onLayout();
  }

  /** The sheet's width and margins: the file's own, or, narrowed, the margins given up first (to 24 px each) and then
   * the text's width, so the words stay at a size that reads. */
  #geometry(): void {
    const page = this.#size;
    if (page === null) return;
    const s = this.#sheet.style;
    let { ml, mr } = page;
    const w = this.#width ?? page.w;
    const excess = page.w - w;
    if (excess > 0 && ml + mr > 0) {
      ml = Math.max(24, ml - (excess * page.ml) / (page.ml + page.mr));
      mr = Math.max(24, mr - (excess * page.mr) / (page.ml + page.mr));
    }
    s.setProperty("width", `${w}px`);
    s.setProperty("padding", `${page.mt}px ${mr}px ${page.mb}px ${ml}px`);
    s.setProperty("--wv-margin", `${ml}px`);
    if (this.#width === null) delete this.#sheet.dataset["narrow"];
    else this.#sheet.dataset["narrow"] = "";
  }

  /** Sets the page's zoom, and its width where the pane is too narrow for it (null: the file's own), keeping the
   * paragraph at the top where it was. */
  setFrame(zoom: number, width: number | null): void {
    const sameZoom = Math.abs(zoom - this.#zoom) < 0.001;
    const sameWidth =
      width === this.#width ||
      (width !== null && this.#width !== null && Math.abs(width - this.#width) < 0.5);
    if (sameZoom && sameWidth) return;
    const a = this.#anchor();
    this.#zoom = zoom;
    this.#sheet.style.setProperty("zoom", String(zoom));
    if (!sameWidth) {
      this.#width = width;
      this.#geometry();
      // the lines broke again: every tab and page mark stands somewhere new
      this.#tabs([this.#sheet]);
      this.#paintMarks();
    }
    this.#restore(a);
    this.onLayout();
  }

  setZoom(zoom: number): void {
    this.setFrame(zoom, this.#width);
  }

  /** Every page mark the file records, measured once the page is laid out: where it lies down the sheet, and the page
   * number that starts there. */
  #paintMarks(): void {
    const sheetTop = this.#sheet.getBoundingClientRect().top;
    const z = this.#zoom;
    const marks: number[] = [];
    for (const el of this.#body.querySelectorAll<HTMLElement>(".wp[data-page], .wpm")) {
      const r = el.getClientRects()[0];
      if (r === undefined) continue;
      const y = (r.top - sheetTop) / z;
      const last = marks[marks.length - 1];
      if (last === undefined || y - last > 4) marks.push(y);
    }
    this.#marks.replaceChildren(
      ...marks.map((y, i) => {
        const m = document.createElement("div");
        m.className = "wv-mark";
        m.style.setProperty("top", `${Math.round(y - 6)}px`);
        const n = document.createElement("span");
        n.append(String(i + 2));
        m.append(n);
        return m;
      }),
    );
  }

  /** Marks and lane again: after a resize. */
  relayout(): void {
    this.#paintMarks();
    this.onLayout();
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }
}
