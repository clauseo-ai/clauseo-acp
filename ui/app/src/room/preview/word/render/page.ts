// The page on screen, kept outside React: a long file's blocks are built a few milliseconds at a time across frames
// (typing in the composer never waits on them), a reload keeps every block whose hash it already drew and swaps the
// rest in one task, and each switch of view, zoom or file keeps the paragraph at the top of the window where it was.
// Not a component: word-view.tsx owns one per open file.
import type { Doc } from "@clauseo/components/docx/model.ts";
import { buildBlock, repara, restyle, type Env } from "./build.ts";
import { Joins } from "./joins.ts";
import { geometry, panelOf, placeAnchored, type Panel } from "./panels.ts";
import { relook } from "./table.ts";
import { numberPages, stackPages } from "./pagination.ts";
import { reink } from "./reink.ts";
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
  readonly #notes: HTMLElement;
  readonly #marks: HTMLElement;
  #panels: Panel[] = [];
  readonly #joins = new Joins();
  /** The page marks' tops down the sheet, unzoomed, as last measured. */
  #markTops: number[] = [];
  #env: Env | null = null;
  #els: HTMLElement[] = [];
  #hashes: string[] = [];
  /** How many body blocks the file has: its model's body is let go once they are all on the page. */
  #total = 0;
  #frame = 0;
  /** What is left to build after the body: headers, footers and notes, a slice at a time. */
  #later: (() => void)[] = [];
  #zoom = 1;
  /** The sheet's width when the pane is too narrow for the page at a readable size, else null (the file's own). */
  #width: number | null = null;
  #view: View = "changes";
  /** Runs after the page changed shape: the view lays out its margin lane again. */
  onLayout: () => void = () => {};
  /** The layer the host's marks put their numbered pins in (render/marks.ts), over the page. */
  readonly pins: HTMLElement;

  constructor(root: HTMLElement, desk: HTMLElement, sheet: HTMLElement) {
    this.#root = root;
    this.#desk = desk;
    this.#sheet = sheet;
    this.#notes = document.createElement("div");
    this.#notes.className = "wv-notes";
    this.#marks = document.createElement("div");
    this.#marks.className = "wv-marks";
    this.#marks.setAttribute("aria-hidden", "true");
    this.pins = document.createElement("div");
    this.pins.className = "wv-pins";
    sheet.append(this.#marks, this.pins);
    root.dataset["view"] = this.#view;
  }

  get zoom(): number {
    return this.#zoom;
  }

  /** The block element for body block `i`, once built. */
  block(i: number): HTMLElement | undefined {
    return this.#els[i];
  }

  /** Where the reader is: the first block in view, by its index, and its top's distance below the window's top
   * (screen px). */
  place(): { i: number; o: number } | null {
    const a = this.#anchor();
    return a === null ? null : { i: this.#els.indexOf(a.el), o: a.top };
  }

  /** Scrolls so block `i` stands `o` screen px below the window's top; false while it isn't on the page. */
  toBlock(i: number, o: number): boolean {
    const el = this.#els[i];
    if (el === undefined || !el.isConnected) return false;
    this.#restore({ el, top: o });
    return true;
  }

  /** Whether every block of the file is on the page. */
  get done(): boolean {
    return (
      this.#env !== null &&
      this.#els.length === this.#total &&
      this.#frame === 0 &&
      this.#later.length === 0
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
   * drew (inked again where `reuse` is false: the authors' inks moved) and building the rest a slice a frame. `ready`
   * runs once every block is on the page. */
  show(doc: Doc, env: Env, reuse: boolean, ready: () => void): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const first = this.#env === null;
    this.#env = env;
    this.#total = doc.body.length;
    const a = first ? null : this.#anchor();
    // a reload's joins are undone first, so every kept block has its own words again
    this.#joins.undo();
    // the sections' panels, each with its header and footer, built afresh: few, and small; on a reload whose sections
    // keep their pages, the panels on the page stay, with the new headers and footers in them, so only the blocks that
    // changed are laid out again (a 300-page file laid out whole took 83 ms of a reload)
    // the work left over from a drawing this one replaces is dropped with it
    this.#later = [];
    const later = (task: () => void) => void this.#later.push(task);
    const built = doc.sections.map((s) => panelOf(s, env, later));
    const kept = !first && keepPanels(this.#panels, built, later);
    this.#panels = kept ? this.#panels : built;
    // a continuous section on a page as wide goes on down the same page: no gap, no margins between them
    this.#panels.forEach((p, i) => {
      const before = this.#panels[i - 1];
      if (before !== undefined && p.s.continuous && p.s.page.w === before.s.page.w) {
        p.el.dataset["joins"] = "";
        before.el.dataset["goesOn"] = "";
      }
    });
    const uniform = doc.sections.every((s) => s.page.w === doc.sections[0]?.page.w);
    if (uniform) this.#sheet.dataset["uniform"] = "";
    else delete this.#sheet.dataset["uniform"];
    for (const p of this.#panels) geometry(p.el, p.s.page, this.#width);
    // the notes built after the body, and put in place of the ones before only once all are built
    const rows = doc.notes.map((n, i) => {
      const row = document.createElement("div");
      row.className = "wv-note";
      row.dataset["noteAt"] = String(i);
      // the note's own text begins with its number (w:footnoteRef), as Word draws it
      const body = document.createElement("div");
      later(() => body.append(...n.blocks.map((b) => buildBlock(b, env))));
      row.append(body);
      return row;
    });
    later(() => {
      this.#notes.replaceChildren(...rows);
      this.#notes.hidden = rows.length === 0;
    });
    const last = this.#panels[this.#panels.length - 1];
    if (last !== undefined) last.el.insertBefore(this.#notes, last.body.nextSibling);
    if (first) {
      this.#sheet.replaceChildren(...this.#panels.map((p) => p.el), this.#marks, this.pins);
      this.#build(doc, env, 0, ready);
      return;
    }
    // a reload: every block whose hash is on the page stays (inked again where the authors' inks moved); a slice of
    // the rest is built now, and any more stand as placeholders filled a slice a frame, so no reload is one long task
    const old = new Map<string, HTMLElement[]>();
    this.#hashes.forEach((h, i) => {
      const el = this.#els[i];
      // a placeholder a drawing cut short left standing is not its block: never kept, built again
      if (el === undefined || el.classList.contains("wv-wait")) return;
      const list = old.get(h);
      if (list === undefined) old.set(h, [el]);
      else list.push(el);
    });
    const waiting: number[] = [];
    let fresh = 0;
    const inkAgain = reuse ? null : reink(env);
    const els = doc.body.map((b, i) => {
      const kept = old.get(doc.hashes[i] ?? "")?.shift();
      if (kept !== undefined) {
        inkAgain?.(kept);
        return kept;
      }
      if (waiting.length === 0 && fresh < SLICE_BLOCKS) {
        fresh++;
        return buildBlock(b, env);
      }
      waiting.push(i);
      const wait = document.createElement("div");
      wait.className = "wv-wait";
      return wait;
    });
    if (kept) for (const p of this.#panels) sync(p.body, els.slice(p.s.from, p.s.to));
    else {
      for (const p of this.#panels) p.body.append(...els.slice(p.s.from, p.s.to));
      this.#sheet.replaceChildren(...this.#panels.map((p) => p.el), this.#marks, this.pins);
    }
    this.#els = els;
    this.#hashes = doc.hashes;
    this.#restore(a);
    const done = () =>
      this.#drain(() => {
        this.#settle([this.#sheet]);
        this.#letGo(doc);
        this.#restore(a);
        this.onLayout();
        ready();
      });
    if (waiting.length === 0) {
      done();
      return;
    }
    let at = 0;
    const fill = () => {
      const until = performance.now() + SLICE_MS;
      for (
        let n = 0;
        at < waiting.length && (n === 0 || (n < SLICE_BLOCKS && performance.now() < until));
        n++
      ) {
        const i = waiting[at++]!;
        const built = buildBlock(doc.body[i]!, env);
        if (this.#view !== "changes") this.#applyView(built);
        els[i]!.replaceWith(built);
        els[i] = built;
      }
      if (at < waiting.length) this.#frame = requestAnimationFrame(fill);
      else done();
    };
    this.#frame = requestAnimationFrame(fill);
  }

  /** Everything that follows the words being in place: each view's looks and joins, tabs, page marks, and the
   * pictures anchored to their page. */
  #settle(scopes: readonly HTMLElement[]): void {
    this.#applyView(this.#sheet);
    const joined = this.#joins.apply(this.#sheet, this.#view);
    this.#tabs([...scopes, ...joined]);
    this.#paintMarks();
    this.#placed();
  }

  #build(doc: Doc, env: Env, from: number, ready: () => void): void {
    const step = (start: number) => {
      const until = performance.now() + SLICE_MS;
      const made: HTMLElement[] = [];
      let i = start;
      while (
        i < doc.body.length &&
        made.length < SLICE_BLOCKS &&
        (made.length === 0 || performance.now() < until)
      ) {
        made.push(buildBlock(doc.body[i]!, env));
        i++;
      }
      // each block into its section's panel
      let k = 0;
      for (const p of this.#panels) {
        if (k >= made.length) break;
        const n = Math.max(0, Math.min(p.s.to, i) - Math.max(p.s.from, start));
        if (n > 0) {
          p.body.append(...made.slice(k, k + n));
          k += n;
        }
      }
      const lastPanel = this.#panels[this.#panels.length - 1];
      if (k < made.length && lastPanel !== undefined) lastPanel.body.append(...made.slice(k));
      this.#els.push(...made);
      this.#hashes.push(...doc.hashes.slice(start, i));
      if (this.#view !== "changes") for (const el of made) this.#applyView(el);
      this.#tabs(made);
      if (i < doc.body.length) this.#frame = requestAnimationFrame(() => step(i));
      else
        this.#drain(() => {
          const stories = [
            ...this.#sheet.querySelectorAll<HTMLElement>(".wv-head, .wv-foot"),
            this.#notes,
          ];
          this.#settle(stories);
          this.#letGo(doc);
          this.onLayout();
          ready();
        });
    };
    step(from);
  }

  /** Builds what is left after the body (headers, footers, notes) a slice a frame, then runs `then`: the page is
   * drawn only once every part of it is. */
  #drain(then: () => void): void {
    const tasks = this.#later;
    const step = () => {
      const until = performance.now() + SLICE_MS;
      let n = 0;
      while (tasks.length > 0 && (n === 0 || performance.now() < until)) {
        tasks.shift()!();
        n++;
      }
      if (tasks.length > 0) {
        this.#frame = requestAnimationFrame(step);
        return;
      }
      this.#frame = 0;
      // (the view's looks, Original's formatting among them, go on the whole sheet as it settles)
      then();
    };
    step();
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
    layoutTabs([...new Set(list)], this.#zoom, env.doc.page.tab);
  }

  /** Formatting changes drawn as each view has them: Original shows a run or paragraph's look before the change. */
  #applyView(scope: HTMLElement): void {
    const env = this.#env;
    if (env === null) return;
    const original = this.#view === "original";
    for (const el of scope.querySelectorAll<HTMLElement>("[data-fw]")) restyle(el, env, original);
    for (const el of scope.querySelectorAll<HTMLElement>("[data-pfw]")) repara(el, env, original);
    for (const el of scope.querySelectorAll<HTMLElement>("[data-look-now]")) relook(el, this.#view);
    if (scope.matches("[data-look-now]")) relook(scope, this.#view);
  }

  /** Switches view, keeping the paragraph at the top of the window where it was. */
  setView(view: View): void {
    if (view === this.#view) return;
    const a = this.#anchor(true);
    const unjoined = this.#joins.undo();
    this.#view = view;
    this.#root.dataset["view"] = view;
    this.#applyView(this.#sheet);
    const joined = this.#joins.apply(this.#sheet, view);
    // only paragraphs whose words differ between views move their tabs
    const moved = [
      ...this.#sheet.querySelectorAll<HTMLElement>(".wp[data-ch], .wp:has(> .wn)"),
      ...unjoined,
      ...joined,
    ].filter((p) => p.querySelector(".wt") !== null);
    layoutTabs([...new Set(moved)], this.#zoom, this.#env?.doc.page.tab ?? 48);
    this.#restore(a);
    this.#paintMarks();
    this.#placed();
    this.onLayout();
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
      for (const p of this.#panels) geometry(p.el, p.s.page, width);
      if (width === null) delete this.#sheet.dataset["narrow"];
      else this.#sheet.dataset["narrow"] = "";
      // the lines broke again: every tab, page mark and anchored picture stands somewhere new
      this.#tabs([this.#sheet]);
      this.#paintMarks();
      this.#placed();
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
    for (const el of this.#sheet.querySelectorAll<HTMLElement>(
      ".wv-sbody .wp[data-page], .wv-sbody .wtbl[data-page], .wv-sbody .wpm:not([data-kind='column']), .wv-sbody:not([data-cols]) .wpm[data-kind='column']",
    )) {
      const r = el.getClientRects()[0];
      if (r === undefined) continue;
      // a break's page starts after the line the break ends; a page Word last laid out starts at its mark
      const after = el.classList.contains("wpm") && el.dataset["kind"] !== "rendered";
      const y = ((after ? r.bottom : r.top) - sheetTop) / z;
      const last = marks[marks.length - 1];
      if (last === undefined || y - last > 4) marks.push(y);
    }
    this.#markTops = marks;
    // the number on each: counted from the marks where Word's own last layout put one at every page's start; else,
    // in a file Word never laid out, from where the pages fall by stacking the lines (pagination.ts)
    const rendered = this.#sheet.querySelector(".wpm[data-kind='rendered']") !== null;
    const starts =
      rendered || marks.length === 0 ? null : stackPages(this.#panels, z, sheetTop).starts;
    this.#marks.replaceChildren(
      ...marks.map((y, i) => {
        const m = document.createElement("div");
        m.className = "wv-mark";
        m.style.setProperty("top", `${Math.round(y - 6)}px`);
        const n = document.createElement("span");
        n.append(String(starts === null ? i + 2 : 1 + starts.filter((s) => s <= y + 2).length));
        m.append(n);
        return m;
      }),
    );
  }

  /** Where the lines fell: the pictures anchored to their page, and the page numbers the file asks for. */
  #placed(): void {
    placeAnchored(this.#sheet, this.#markTops, this.#zoom);
    numberPages(this.#panels, this.#zoom);
  }

  /** Marks and lane again: after a resize. */
  relayout(): void {
    this.#paintMarks();
    this.#placed();
    this.onLayout();
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  /** The model's body, let go once every block of it is on the page: the page holds the words from here on, and a
   * reload brings a model of its own. */
  #letGo(doc: Doc): void {
    doc.body = [];
  }

  /** Closed: nothing more is built, and the page lets go of its elements and the file's model. The elements
   * themselves are left in place for React to take away with the view: clearing the sheet here, while it was still in
   * the document, made WebKit keep each closed file (about 36 MB a time over ten opens of a 300-page file, measured
   * with its garbage collector forced), where leaving them levelled off. */
  destroy(): void {
    this.stop();
    this.#els = [];
    this.#hashes = [];
    this.#panels = [];
    this.#markTops = [];
    this.#env = null;
  }
}

/** Whether a reload can keep the panels on the page: as many sections, each on the same page (size, margins,
 * columns), each with a header and a footer where it had one. Kept, each takes its new section, header and footer. */
function keepPanels(
  now: Panel[],
  next: readonly Panel[],
  later: (task: () => void) => void,
): boolean {
  const frame = (p: Panel) => {
    const { page: g, cols, gap, sep, continuous } = p.s;
    return [g.w, g.h, g.ml, g.mr, g.mt, g.mb, g.hd, g.fd, cols, gap, sep, continuous].join(" ");
  };
  const parts = (p: Panel) =>
    `${p.el.querySelector(":scope > .wv-head") !== null} ${p.el.querySelector(":scope > .wv-foot") !== null}`;
  if (now.length !== next.length) return false;
  if (!now.every((p, i) => frame(p) === frame(next[i]!) && parts(p) === parts(next[i]!)))
    return false;
  now.forEach((p, i) => {
    const n = next[i]!;
    for (const part of [".wv-head", ".wv-foot"]) {
      const was = p.el.querySelector(`:scope > ${part}`);
      const is = n.el.querySelector(`:scope > ${part}`);
      // the new header and footer go in once built, after the tasks that build them: the old stay till then
      if (was !== null && is !== null) later(() => was.replaceWith(is));
    }
    now[i] = { el: p.el, body: p.body, s: n.s };
  });
  return true;
}

/** `body`'s children made `want`, moving as little as it can: those that go are taken out, then the new ones put in
 * their places; those kept stay where they stand, so the page lays out again only what changed. */
function sync(body: HTMLElement, want: readonly HTMLElement[]): void {
  const keep = new Set<Element>(want);
  // a copy: the live list would skip a child as the one before it goes
  for (const c of Array.from(body.children)) if (!keep.has(c)) c.remove();
  let at = body.firstElementChild;
  for (const el of want) {
    if (at === el) at = at.nextElementSibling;
    else body.insertBefore(el, at);
  }
}
