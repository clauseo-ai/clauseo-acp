// One PDF on the page (decision record 0068): pdf.js's PDFViewer in a scroll box of its own, with its find and its
// links, and the place kept as a page and a fraction of it. The view (pdf-view.tsx) holds one stage, and a second
// while a changed file is drawn unseen behind it, then swaps them, so a reload never flashes.
//
// pdf.js draws each page as it nears the screen, at the screen's density, and keeps the last drawing scaled while a
// new zoom draws (no blank flash). Every page's size is read before the first page shows, so fit width fits the widest
// page of the file and no page spills sideways, and the zoom never changes after it is first seen. Measured on the
// mini (press to first page, three opens each): 60 MB 300-page scan 421/418/191 ms with sizes up to the opening page
// against 437/204/418 ms with every size; the 1,000-page file 91/97/86 against 98/94/96. A file whose sizes take longer
// than SIZE_WAIT_MS to read (a large file on a slow share) opens at the widest page sized by then; the rest are sized
// after, never changing the zoom, so a wider page found later scrolls sideways rather than move what the reader sees.
import {
  EventBus,
  FindState,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
  TextLayerBuilder,
} from "./pdfjs-viewer.ts";
import { looselyHas, nextZoom } from "./match.ts";
import { PixelsPerInch, type PDFDocumentProxy, type PDFPageProxy } from "./pdfjs.ts";

/** Empties a page's text layer one node at a time. WebKit keeps the spans, line breaks and words that a
 * replaceChildren (or a textContent = "") takes out, a collection or not, until its low-memory handler runs; taken out
 * one at a time, or with their layer, they go with the next collection. In a bare WKWebView 600 layers of 30 lines
 * emptied in one go kept all 18,000 spans (153 MB), one at a time none (64 MB). pdf.js empties a page's text layer in
 * one go when the page scrolls out of the few it keeps drawn and when the file closes: twenty opens of a 1,000-page
 * PDF read to page 34 kept 22,934 spans in the app's webview, 85 with each layer emptied here first. */
function emptyLayer(layer: Element): void {
  while (layer.lastChild) layer.lastChild.remove();
}
/** Marks the wrapped cancel, so a second evaluation of this module (a hot reload) never wraps it again. */
const WRAPPED = Symbol.for("clauseo.pdf.emptiesLayerFirst");

/** Wraps pdf.js's own clearing of a text layer (TextLayerBuilder's cancel) to empty the layer first, once; true when
 * the wrap stands. pdf.js makes each page's layer itself, so its cancel is the one place to do it. A pdf.js without
 * that method is left as it is and its PDFs open as before, without the emptying: said once on the console, and
 * stage.test.ts fails on such a pdf.js. */
export function wrapLayerCancel(): boolean {
  const cancel: unknown = Reflect.get(TextLayerBuilder.prototype, "cancel");
  if (typeof cancel !== "function") {
    console.warn("pdf.js's text layer has no cancel: its text layers are not emptied first");
    return false;
  }
  if (Reflect.get(cancel, WRAPPED) === true) return true;
  const wrapped = function (this: TextLayerBuilder) {
    const layer: unknown = Reflect.get(this, "div");
    if (layer instanceof Element) emptyLayer(layer);
    Reflect.apply(cancel, this, []);
  };
  Object.defineProperty(wrapped, WRAPPED, { value: true });
  TextLayerBuilder.prototype.cancel = wrapped;
  return true;
}

/** Whether the wrap stands (wrapLayerCancel). */
export const layersEmptiedFirst = wrapLayerCancel();

/** Where the reader is: the page (1-based), how far down it the top of the box stands (in its heights: 0 its top, 1
 * its foot, a little outside either in the gaps), and the zoom: "fit" (the widest page sized before the first page
 * showed fills the box's width, its gutter aside: every page, unless sizing took past SIZE_WAIT_MS) or a scale as a
 * number. */
export type Place = { readonly page: number; readonly down: number; readonly zoom: string };

export const FIT_WIDTH = "fit";

/** How many pages' sizes are asked at once: each may read a range of its own, and a folder's queue holds 64. */
const SIZE_BATCH = 32;

/** The longest the first page waits for every page's size, so fit width fits the widest page of the file. */
const SIZE_WAIT_MS = 1000;

/** The space either side of the widest page at fit width, in CSS px. */
const GUTTER = 16;

/** The widest page's width at reading size, in CSS px: over the whole window, fit width would blow a page up to the
 * window's width, so the page opens at this, centred, and Fit width is one press away. About an A4 page at 113%. */
export const READING_PX = 900;

/** What the find says: its state, the hit in hand (1-based, 0 for none) and how many. */
export type Found = {
  readonly state: "found" | "not-found" | "pending" | "wrapped";
  readonly current: number;
  readonly total: number;
};

export type StageEvents = {
  readonly page: (page: number, pages: number) => void;
  readonly zoom: (percent: number, fit: boolean) => void;
  readonly found: (found: Found) => void;
  /** A page finished drawing. */
  readonly drawn: (page: number) => void;
  /** A page's text layer finished drawing in its box (an answer's marks are drawn on it, marks.ts). */
  readonly text: (page: number, box: HTMLElement) => void;
  readonly linkOut: (url: string, shown: string) => void;
};

/** pdf.js's words for its own parts: none shown (no toolbar of pdf.js's own is used), and nothing is fetched. */
const NO_WORDS = {
  getLanguage: () => "en",
  getDirection: () => "ltr",
  get: async (_ids: unknown, _args: unknown, fallback?: string) => fallback ?? "",
  translate: async () => {},
  translateOnce: async () => {},
  pause: () => {},
  resume: () => {},
  destroy: async () => {},
};

const STATES: Readonly<Record<number, Found["state"]>> = {
  [FindState.FOUND]: "found",
  [FindState.NOT_FOUND]: "not-found",
  [FindState.PENDING]: "pending",
  [FindState.WRAPPED]: "wrapped",
};

/** A link to the web or mail, which an answer's link would open: http, https or mailto. */
const OUTWARD = /^(?:https?:|mailto:)/i;

export class Stage {
  readonly box: HTMLDivElement;
  readonly #viewer: PDFViewer;
  readonly #bus: EventBus;
  readonly #find: PDFFindController;
  /** The find under way keeps the reader's place: its first hit is marked, not scrolled to. */
  #stay = false;
  /** Page sizes read now count for fit width: until the zoom is first set. */
  #widening = false;
  readonly #off = new AbortController();
  readonly #sized: ResizeObserver;
  #document: PDFDocumentProxy | null = null;
  #query = "";
  /** The latest mark asked for: an earlier one still reading its page's words gives way to it. */
  #marking = 0;
  /** Fit width: the widest page fills the box. pdf.js's own "page-width" fits the page in view, so a wider page
   * further on would spill sideways. */
  #fit = true;
  /** Over the whole window, while the zoom is the automatic one: the page at reading size, not the box's width. */
  #reading = false;
  /** The widest page known, at scale 1, as it is turned. */
  #widest = 0;
  /** The place asked for, held while the boxes above it take their sizes: until it is reached, the place on the
   * screen is still the first page's and must not be kept over it. */
  #anchor: Place | null = null;

  constructor(box: HTMLDivElement, events: StageEvents) {
    this.box = box;
    const inner = document.createElement("div");
    inner.className = "pdfViewer";
    box.append(inner);
    const bus = new EventBus();
    const links = new PDFLinkService({ eventBus: bus, ignoreDestinationZoom: true });
    const find = new PDFFindController({ eventBus: bus, linkService: links });
    this.#viewer = new PDFViewer({
      container: box,
      viewer: inner,
      eventBus: bus,
      linkService: links,
      findController: find,
      removePageBorders: true,
      enableAutoLinking: true,
      l10n: NO_WORDS as never,
    });
    links.setViewer(this.#viewer);
    // the box's width changes (the pane, Expand, the window, a scroll bar coming): fit width follows, once a frame
    let frame = 0;
    this.#sized = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.refit());
    });
    this.#sized.observe(box);
    this.#bus = bus;
    this.#find = find;
    // a find that keeps the reader where they are (`find`'s `stay`) marks its hits without pdf.js's scroll to the
    // first; the next find scrolls as ever
    const scroll = find.scrollMatchIntoView.bind(find);
    find.scrollMatchIntoView = (match) => {
      if (this.#stay) {
        this.#stay = false;
        return;
      }
      scroll(match);
    };
    bus.on("pagechanging", (e: { pageNumber: number }) =>
      events.page(e.pageNumber, this.#viewer.pagesCount),
    );
    bus.on("scalechanging", (e: { scale: number }) =>
      events.zoom(Math.round(e.scale * 100), this.#fit && !this.#reading),
    );
    bus.on("pagerendered", (e: { pageNumber: number }) => events.drawn(e.pageNumber));
    bus.on("textlayerrendered", (e: { pageNumber: number; source: { div: HTMLElement } }) =>
      events.text(e.pageNumber, e.source.div),
    );
    const counted = (e: { state?: number; matchesCount: { current: number; total: number } }) =>
      events.found({
        state: e.state === undefined ? "found" : (STATES[e.state] ?? "found"),
        current: e.matchesCount.current,
        total: e.matchesCount.total,
      });
    bus.on("updatefindcontrolstate", counted);
    bus.on("updatefindmatchescount", counted);
    // a link to the web or mail goes where an answer's link goes; a link inside the file is pdf.js's own
    box.addEventListener(
      "click",
      (event) => {
        const link = (event.target as Element | null)?.closest?.("a[href]");
        if (!(link instanceof HTMLAnchorElement)) return;
        const href = link.getAttribute("href") ?? "";
        if (href.startsWith("#") || href === "") return;
        event.preventDefault();
        event.stopPropagation();
        // no words go with it: what a PDF shows cannot be read from it (a font's ToUnicode map can make the page's
        // "bank.example" read as "bank example"; words drawn as an image or as paths are not in its text), so the
        // link always asks, naming the site (open::ask's needs_confirm: blank words ask)
        if (OUTWARD.test(href)) events.linkOut(link.href, "");
      },
      { capture: true, signal: this.#off.signal },
    );
  }

  /** Shows `document`, at `place` when given (else the first page at fit width). Resolves once the zoom is set for
   * good and the place stands: every page sized (or as many as SIZE_WAIT_MS allowed, the pages up to the place
   * always), the widest of them fitting the box. The box should stay out of sight until then. Pages not yet sized are
   * sized after, never changing the zoom. Rejects when the first pages can't be read. */
  async show(document: PDFDocumentProxy, place: Place | null): Promise<void> {
    this.#document = document;
    const viewer = this.#viewer;
    viewer.setDocument(document);
    (viewer.linkService as PDFLinkService).setDocument(document, null);
    const first = (await viewer.firstPagePromise) as PDFPageProxy;
    if (this.#document !== document) return;
    this.#widest = first.getViewport({ scale: 1 }).width;
    this.#anchor = place;
    const upTo = Math.min(Math.max(1, place?.page ?? 1), document.numPages);
    await this.#sizePages(document, 1, upTo, true);
    if (this.#document !== document) return;
    // the rest now, each batch counting for fit width until the zoom is set; the first page waits at most so long
    this.#widening = true;
    const rest = this.#sizeRest(document, upTo);
    rest.catch((error: unknown) =>
      console.warn(`the PDF's page sizes did not read: ${String(error)}`),
    );
    let waited = 0;
    await Promise.race([
      rest.catch(() => {}),
      new Promise((done) => {
        waited = window.setTimeout(done, SIZE_WAIT_MS);
      }),
    ]);
    window.clearTimeout(waited);
    this.#widening = false;
    if (this.#document !== document) return;
    this.#setZoom(place?.zoom ?? FIT_WIDTH);
    if (place !== null) this.go(place);
    this.#anchor = null;
  }

  /** Sets the zoom from a place's: fit width, or a scale. */
  #setZoom(zoom: string): void {
    const scale = Number(zoom);
    if (zoom === FIT_WIDTH || !Number.isFinite(scale) || scale <= 0) {
      this.#fit = true;
      this.#applyFit();
    } else {
      this.#fit = false;
      this.#viewer.currentScale = scale;
    }
  }

  /** At fit width, the scale at which the widest page fills the box, its gutter aside. */
  #applyFit(): void {
    if (!this.#fit || this.#widest <= 0) return;
    const box = this.box.clientWidth - 2 * GUTTER;
    if (box <= 0) return;
    const room = this.#reading ? Math.min(box, READING_PX) : box;
    // a scale of 1 draws a PDF point as 96/72 CSS pixels, as pdf.js's own page-width reckons it
    const scale = Math.max(0.1, room / (this.#widest * PixelsPerInch.PDF_TO_CSS_UNITS));
    if (Math.abs(this.#viewer.currentScale - scale) <= 0.001) return;
    // pdf.js keeps its own idea of the place across a new scale, rounded to its page's corner; the reader's own
    // place (its page and how far down it) is put back instead, so nothing on the screen moves
    const keep = this.#anchor ?? this.place();
    this.#viewer.currentScale = scale;
    if (keep !== null) this.#goWithin(keep);
  }

  /** Pages `from` to `to` (1-based) at their own size, keeping the screen's place as boxes above it change; with
   * `widen`, the widest of them counts for fit width. */
  async #sizePages(
    document: PDFDocumentProxy,
    from: number,
    to: number,
    widen: boolean,
  ): Promise<void> {
    const viewer = this.#viewer;
    const numbers = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
    const pages = await Promise.all(numbers.map((n) => document.getPage(n)));
    if (this.#document !== document) return;
    const keep = this.#anchor ?? this.place();
    let moved = false;
    for (const page of pages) {
      if (widen) this.#widest = Math.max(this.#widest, page.getViewport({ scale: 1 }).width);
      const view = viewer.getPageView(page.pageNumber - 1) as
        | { pdfPage?: unknown; setPdfPage: (p: unknown) => void }
        | undefined;
      if (view === undefined || view.pdfPage) continue;
      view.setPdfPage(page);
      moved = true;
    }
    if (moved && keep !== null && this.#anchor === null) this.go(keep);
  }

  /** The pages after `upTo`, in batches of `SIZE_BATCH`, each batch read before the next is asked so a slow folder's
   * queue never fills with them; a batch read before the zoom is set counts for fit width. */
  async #sizeRest(document: PDFDocumentProxy, upTo: number): Promise<void> {
    for (let from = upTo + 1; from <= document.numPages; from += SIZE_BATCH) {
      if (this.#document !== document) return;
      const to = Math.min(from + SIZE_BATCH - 1, document.numPages);
      await this.#sizePages(document, from, to, this.#widening);
    }
  }

  /** Where the reader is now, or null before a page stands. */
  place(): Place | null {
    const viewer = this.#viewer;
    if (this.#document === null || viewer.pagesCount === 0) return null;
    const page = viewer.currentPageNumber;
    const div = (viewer.getPageView(page - 1) as { div?: HTMLElement } | undefined)?.div;
    const height = div?.offsetHeight ?? 0;
    const down =
      div === undefined || height === 0 ? 0 : (this.box.scrollTop - div.offsetTop) / height;
    const zoom = this.#fit ? FIT_WIDTH : String(viewer.currentScale);
    // not held to 0..1: the box's top may stand in the gap above the page pdf.js counts as current, and the place
    // comes back exactly only as it was
    return { page, down: Math.min(Math.max(down, -1), 2), zoom };
  }

  /** Goes to a place: its zoom, then its page and how far down it. */
  go(place: Place): void {
    const viewer = this.#viewer;
    if (this.#document === null) return;
    if (place.zoom !== (this.#fit ? FIT_WIDTH : String(viewer.currentScale)))
      this.#setZoom(place.zoom);
    this.#goWithin(place);
  }

  /** Goes to a place's page and how far down it, at the zoom there is. */
  #goWithin(place: Place): void {
    const viewer = this.#viewer;
    const page = Math.min(Math.max(1, Math.round(place.page)), viewer.pagesCount);
    const div = (viewer.getPageView(page - 1) as { div?: HTMLElement } | undefined)?.div;
    if (div === undefined) return;
    // the scroll alone: pdf.js's page setter would put the page's top at the box's top again
    this.box.scrollTop = div.offsetTop + place.down * div.offsetHeight;
  }

  /** The page in view. */
  get page(): number {
    return this.#viewer.currentPageNumber;
  }

  get pages(): number {
    return this.#viewer.pagesCount;
  }

  /** Goes to page `n`, its top; an answer's passage still being looked for on another page gives way. */
  goToPage(n: number): void {
    this.#marking += 1;
    const place = this.place();
    if (place === null) return;
    this.go({ ...place, page: n, down: 0 });
  }

  /** One zoom step in or out, or fit width. */
  zoom(to: "in" | "out" | "fit"): void {
    const viewer = this.#viewer;
    if (this.#document === null) return;
    if (to === "fit") {
      this.#fit = true;
      this.#reading = false;
      this.#applyFit();
      this.#bus.dispatch("scalechanging", { source: this, scale: viewer.currentScale });
      return;
    }
    this.#fit = false;
    viewer.currentScale = nextZoom(viewer.currentScale, to === "in" ? 1 : -1);
  }

  /** Over the whole window (`on`) the automatic zoom opens a page at reading size; in the pane, at the box's width. A
   * zoom set by hand stays as it is. */
  setReading(on: boolean): void {
    if (this.#reading === on) return;
    this.#reading = on && this.#fit;
    if (!this.#fit || this.#document === null) return;
    this.#applyFit();
    this.#bus.dispatch("scalechanging", { source: this, scale: this.#viewer.currentScale });
  }

  /** A pinch or Command-wheel zoom by `factor`, around the point `origin` in the window. */
  pinch(factor: number, origin: [number, number]): void {
    if (this.#document === null) return;
    this.#fit = false;
    this.#viewer.updateScale({ scaleFactor: factor, origin, drawingDelay: 200 });
  }

  /** Finds `query` from the page in view: every hit marked, the next (or with `previous`, the one before) in hand. */
  find(query: string, again: boolean, previous = false, stay = false): void {
    this.#stay = stay;
    this.#marking += 1;
    this.#query = query;
    delete this.box.dataset["marking"];
    this.#bus.dispatch("find", {
      source: this,
      type: again ? "again" : "",
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false,
    });
  }

  /** Ends the find: no hit marked. */
  endFind(): void {
    this.#query = "";
    delete this.box.dataset["marking"];
    this.#bus.dispatch("findbarclose", { source: this });
  }

  /** Marks `words` on page `n` when they stand there: goes to the page, then finds them from it and marks only that
   * hit. Answers whether they were found there; when not, nothing is marked. */
  async mark(n: number, words: string): Promise<boolean> {
    const document = this.#document;
    if (document === null || n < 1 || n > document.numPages) return false;
    this.goToPage(n);
    const asked = ++this.#marking;
    const page = await document.getPage(n);
    const content = await page.getTextContent();
    // a later press, or the lawyer's own find, took over while the page's words were read
    if (asked !== this.#marking || this.#document !== document) return false;
    const text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
    if (!looselyHas(text, words)) return false;
    // the answer's words, in the relied tone (pdf.css), until a find of the lawyer's own
    this.box.dataset["marking"] = "";
    this.#bus.dispatch("find", {
      source: this,
      type: "",
      query: words,
      caseSensitive: false,
      entireWord: false,
      highlightAll: false,
      findPrevious: false,
      matchDiacritics: false,
    });
    return true;
  }

  /** Page `n`'s box, while the viewer holds it. */
  pageBox(n: number): HTMLElement | null {
    return this.#viewer.getPageView(n - 1)?.div ?? null;
  }

  /** Page `n`'s words, its items joined by a space, as a find reads them. */
  async textOf(n: number): Promise<string> {
    const document = this.#document;
    if (document === null || n < 1 || n > document.numPages) return "";
    const content = await (await document.getPage(n)).getTextContent();
    return content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
  }

  /** Whether any page holds words a find can reach (a scan holds none), read page by page until one does. */
  async hasWords(): Promise<boolean> {
    const document = this.#document;
    if (document === null) return false;
    for (let n = 1; n <= document.numPages; n++) {
      const content = await (await document.getPage(n)).getTextContent();
      if (content.items.some((item) => "str" in item && item.str.trim() !== "")) return true;
    }
    return false;
  }

  /** The words the find looks for. */
  get query(): string {
    return this.#query;
  }

  /** Draws again at the box's size: a fit-width zoom follows the box's width. */
  refit(): void {
    const viewer = this.#viewer;
    if (this.#document === null) return;
    if (this.#fit) this.#applyFit();
    else viewer.update();
  }

  destroy(): void {
    this.#off.abort();
    this.#sized.disconnect();
    const viewer = this.#viewer;
    const views = Array.from({ length: viewer.pagesCount }, (_, i) => viewer.getPageView(i));
    // every text layer emptied before the viewer drops its pages, which it does in one go (above)
    for (const view of views) {
      const layer = (view as { textLayer?: { div: HTMLElement } | null } | undefined)?.textLayer
        ?.div;
      if (layer) emptyLayer(layer);
    }
    this.box.remove();
    this.#document = null;
    viewer.setDocument(null as never);
    this.#find.setDocument(null as never);
    // then each page view, off the page and with no document: its canvas zeroed now, not when WebKit's collector
    // next runs (a closed PDF held its last ten drawn pages, about 13 MB each at the pane's width). Destroyed while
    // the box was still on the page, the views left a bare WKWebView holding every closed viewer's page boxes
    // (10,120 after ten opens, against 122)
    for (const view of views) view?.destroy();
  }
}
