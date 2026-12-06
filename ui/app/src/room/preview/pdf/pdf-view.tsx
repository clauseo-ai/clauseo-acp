// The PDF view (decision record 0068), the default export of its own lazy chunk with pdf.js, its worker and its
// stylesheet: nothing of it loads before the first PDF opens. It takes a document tab's plain props (../view.ts).
//
// Continuous scroll, every page's box at its size before it draws (stage.ts); the place drawn at once, the pages
// as they come. The bar: the page and its count, zoom (fit width first), Find, Open, Expand; over the whole window
// the pages also stand down the side. Command or Control with F finds while the focus is in the view, Escape closes
// the find, or leaves the whole window. A file that changes on disk is read again behind the one shown and swapped
// in once its page has drawn, at the same place. A password is asked in the pane; a failure is said with a way on.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import type { AnswerMark } from "../view.ts";
import { MarkLayer } from "./marks.ts";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DocViewProps } from "../view.ts";
import { ChosenWords } from "./chosen.tsx";
import { openPdf, type Opening } from "./engine.ts";
import { failureOf, type PdfFailure } from "./failure.ts";
import { FindRow, PdfBar, type BarState } from "./pdf-bar.tsx";
import { Failed, Slow, PasswordAsk } from "./pdf-said.tsx";
import { Stage, type Found, type Place } from "./stage.ts";
import { Thumbs } from "./thumbs.tsx";
import "pdfjs-dist/legacy/web/pdf_viewer.css";
import "./pdf.css";

type Status =
  | { readonly kind: "opening" }
  | { readonly kind: "open" }
  | { readonly kind: "password"; readonly again: boolean }
  | { readonly kind: "failed"; readonly failure: PdfFailure };

/** A changed file read again too soon (still being written) waits this long before the next try. */
const AGAIN_MS = 400;
/** How many times a changed file is read again before the view says it can't show it. */
const TRIES = 5;
/** The longest a changed file's new drawing waits for the page it stands at before it takes the old one's place. */
const SWAP_MS = 5000;
/** How many times the swap follows a reader who moved on while the new drawing drew. */
const SWAP_ROUNDS = 3;

/** A place kept by the tab, when it is one. */
const placeOf = (kept: unknown): Place | null => {
  const p = kept as Partial<Place> | null;
  return p !== null &&
    typeof p === "object" &&
    typeof p.page === "number" &&
    typeof p.down === "number" &&
    typeof p.zoom === "string"
    ? (p as Place)
    : null;
};

export default function PdfView(props: DocViewProps) {
  const { lang } = useDisplay();
  const { reader, version, name, expanded, onCollapse, onKeep, onLinkOut, onAsk } = props;
  const desk = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLElement>(null);
  const stage = useRef<Stage | null>(null);
  // each stage's opening, destroyed with it: the document and its worker's copy go with the drawing
  const openings = useRef(new Map<Stage, Opening>());
  // each stage's layer of an answer's marks (marks.ts), and the marks the last answer's press brought
  const layers = useRef(new Map<Stage, MarkLayer>());
  const marks = useRef<{ marks: readonly AnswerMark[]; hand: number } | null>(null);
  const retire = useCallback((s: Stage) => {
    layers.current.get(s)?.clear();
    layers.current.delete(s);
    s.destroy();
    openings.current.get(s)?.destroy();
    openings.current.delete(s);
  }, []);
  const place = useRef<Place | null>(placeOf(props.kept));
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "opening" });
  // the pages kept while the folder did not answer the last tries: a quiet line with Try again over them
  const [slow, setSlow] = useState(false);
  const [bar, setBar] = useState<BarState>({
    page: 1,
    pages: 0,
    percent: 100,
    fit: true,
    ready: false,
  });
  const [attempt, setAttempt] = useState(0);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [scan, setScan] = useState(false);
  // the find's words, for a reload to find again
  const findWords = useRef("");
  const field = useRef<HTMLInputElement>(null);
  const password = useRef<((given: string | null) => void) | null>(null);
  const tries = useRef(0);
  // whether the view is over the whole window, for a stage made after it changed (pdf-view's reading size)
  const expandedNow = useRef(expanded);

  // the latest callbacks, read by the stage's events without opening the file again
  const latest = useRef({ onKeep, onLinkOut, lang, onMark: props.at?.onMark });
  useEffect(() => {
    latest.current = { onKeep, onLinkOut, lang, onMark: props.at?.onMark ?? latest.current.onMark };
  });

  // the place, kept as the reader moves (one frame at a most), for the tab and for a reload
  const keep = useCallback(() => {
    const now = stage.current?.place() ?? null;
    if (now === null) return;
    place.current = now;
    latest.current.onKeep(now);
  }, []);

  // open the file, and again when it changes on disk; a stage already shown stays until the new one has drawn
  useEffect(() => {
    let live = true;
    const box = window.document.createElement("div");
    box.className = "pv-scroll";
    box.tabIndex = 0;
    const shown = stage.current;
    if (shown !== null) box.dataset["behind"] = "";
    const ask = (again: boolean) =>
      new Promise<string | null>((resolve) => {
        password.current = resolve;
        if (live) setStatus({ kind: "password", again });
      });
    const failed = (error: unknown) => {
      if (!live) return;
      const failure = failureOf(error);
      if (failure === "changed" && tries.current < TRIES) {
        tries.current++;
        window.setTimeout(() => live && setAttempt((n) => n + 1), AGAIN_MS);
        return;
      }
      // a slow folder with pages already drawn: what is drawn stays (a slow folder is no broken file), the file is
      // read again a little later, and after the last try a quiet line offers Try again over the pages kept
      if (failure === "late" && stage.current !== null) {
        if (tries.current < TRIES) {
          tries.current++;
          const wait = AGAIN_MS * 2 ** tries.current;
          window.setTimeout(() => live && setAttempt((n) => n + 1), wait);
        } else setSlow(true);
        return;
      }
      // the file is gone, damaged or unreadable now: the pages of what it was are not left readable as if current
      const old = stage.current;
      if (old !== null) {
        stage.current = null;
        retire(old);
        setScroller(null);
        setDocument(null);
      }
      setStatus({ kind: "failed", failure });
    };
    const now = openPdf(reader, ask, failed);
    let next: Stage | null = null;
    // the pages the new drawing has drawn, and the one the swap waits for
    const drawnPages = new Set<number>();
    let waiting: { page: number; done: () => void } | null = null;
    const drawnPage = (page: number) =>
      drawnPages.has(page)
        ? Promise.resolve()
        : new Promise<void>((done) => {
            waiting = { page, done };
          });
    const opened = async (doc: PDFDocumentProxy) => {
      if (!live) return;
      // out of sight until its zoom and place stand, so nothing moves after it is first seen
      box.style.visibility = "hidden";
      desk.current?.prepend(box);
      let frame = 0;
      next = new Stage(box, {
        page: (page, pages) => {
          setBar((b) => ({ ...b, page, pages }));
        },
        zoom: (percent, fit) => setBar((b) => ({ ...b, percent, fit })),
        found: setFound,
        drawn: (page) => {
          drawnPages.add(page);
          if (waiting?.page === page) waiting.done();
        },
        text: (page, pageBox) => {
          if (next !== null) layers.current.get(next)?.drawn(page, pageBox);
        },
        linkOut: (url, shown) => latest.current.onLinkOut(url, shown),
      });
      box.addEventListener(
        "scroll",
        () => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(keep);
        },
        { passive: true },
      );
      openings.current.set(next, now);
      const layer = new MarkLayer(
        next,
        (n) => latest.current.onMark?.(n),
        (n) => pw(latest.current.lang, "Back to the answer, passage {n}", { n: String(n) }),
      );
      layers.current.set(next, layer);
      next.setReading(expandedNow.current);
      const at = shown?.place() ?? place.current;
      await next.show(doc, at);
      if (!live) return;
      box.style.visibility = "";
      if (shown !== null) {
        // the new drawing stands behind the old until the page it stands at has drawn, then takes its place, at
        // where the reader is by then (scrolled, or a link pressed, while it drew)
        let want = at?.page ?? 1;
        for (let round = 0; round < SWAP_ROUNDS; round++) {
          await Promise.race([new Promise((r) => window.setTimeout(r, SWAP_MS)), drawnPage(want)]);
          if (!live) return;
          // the reader may have moved on while it drew: the new drawing goes there, and waits for that page too
          const latest = shown.place();
          if (latest === null) break;
          next.go(latest);
          if (latest.page === want || drawnPages.has(latest.page)) break;
          want = latest.page;
        }
        delete box.dataset["behind"];
        retire(shown);
        // what Find showed was the old file's: its count goes, its words are found again in this one
        setScan(false);
        setFound(null);
        // with Find open its words are found in the new file, the reader kept at the place just restored; closed,
        // nothing is marked
        if (findWords.current.trim() !== "") next.find(findWords.current, false, false, true);
      }
      stage.current = next;
      // the answer's marks, on the file as it is now
      if (marks.current !== null) void layer.set(marks.current.marks, marks.current.hand, false);
      tries.current = 0;
      setSlow(false);
      setScroller(box);
      setDocument(doc);
      setBar((b) => ({ ...b, ready: true, pages: doc.numPages, page: next?.page ?? 1 }));
      setStatus({ kind: "open" });
    };
    void now.document.then(opened).catch((error: unknown) => {
      if (!live) return;
      // a document that opened but whose first pages did not read: its stage goes, and the failure is said
      if (next !== null && next !== stage.current) retire(next);
      next = null;
      failed(error);
    });
    return () => {
      live = false;
      // a reading that never took the screen goes; the one on the screen stays until the next has drawn
      if (next === null) now.destroy();
      else if (next !== stage.current) retire(next);
    };
  }, [reader, version, attempt, keep, retire]);

  // gone for good: the stage and the file go with the view
  useEffect(
    () => () => {
      keep();
      for (const s of Array.from(openings.current.keys())) retire(s);
      stage.current = null;
    },
    [keep, retire],
  );

  // over the whole window the automatic zoom opens a page at reading size; back in the pane, at its width. The button
  // pressed to get here is gone once pressed, so the focus goes into the pages over the whole window (Escape reaches
  // the view from there) and back to Expand in the pane; only focus that is the view's to move: in it, or fallen out
  // of it to the window's body
  useEffect(() => {
    const changed = expandedNow.current !== expanded;
    expandedNow.current = expanded;
    stage.current?.setReading(expanded);
    // `document` here is the PDF's: the page's is the window's
    const page = globalThis.document;
    const on = page.activeElement;
    const mine = on === null || on === page.body || view.current?.contains(on) === true;
    if (!changed || !mine) return;
    if (expanded) stage.current?.box.focus({ preventScroll: true });
    else
      view.current
        ?.querySelector<HTMLElement>("[data-testid=preview-expand]")
        ?.focus({ preventScroll: true });
  }, [expanded]);

  // the place a press asked for, once the document stands; each press once
  const at = props.at;
  const went = useRef(0);
  useEffect(() => {
    const s = stage.current;
    if (at === null || document === null || s === null || went.current === at.n) return;
    went.current = at.n;
    const layer = layers.current.get(s);
    // an answer's link: every passage it links here, the pressed one in hand; one the layer can't find is marked
    // as a find would
    if (at.marks !== undefined && at.hand !== undefined && layer !== undefined) {
      marks.current = { marks: at.marks, hand: at.hand };
      const { page, words } = at;
      // mounted again after being put away: the marks drawn, the reader left at the kept place
      if (at.again === true) {
        void layer.set(at.marks, at.hand, false);
        return;
      }
      void layer.set(at.marks, at.hand, true).then((found) => {
        // a later press took over: it goes where it asks; a passage not on its page is marked as a find would
        if (found === "missing" && page !== undefined && words !== undefined)
          void s.mark(page, words);
        else if (found === "missing" && page !== undefined) s.goToPage(page);
      });
      return;
    }
    marks.current = null;
    layer?.clear();
    if (at.page === undefined || at.again === true) return;
    if (at.words === undefined || at.words.trim() === "") s.goToPage(at.page);
    else void s.mark(at.page, at.words);
  }, [at, document]);

  // find: each change of the words finds from the page in view; an empty find marks nothing
  const seek = (words: string) => {
    findWords.current = words;
    setQuery(words);
    const s = stage.current;
    if (s === null) return;
    if (words.trim() === "") {
      s.endFind();
      setFound(null);
    } else s.find(words, false);
  };

  // nothing found: a file with no words at all is a scan, and says so
  useEffect(() => {
    if (found?.state !== "not-found" || scan) return;
    void stage.current?.hasWords().then((has) => setScan(!has));
  }, [found, scan]);

  const openFind = () => {
    setFinding(true);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.select();
    });
  };
  const closeFind = () => {
    setFinding(false);
    findWords.current = "";
    setQuery("");
    setFound(null);
    stage.current?.endFind();
    stage.current?.box.focus({ preventScroll: true });
  };

  return (
    // the keys belong to the view while the focus is in it
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <section
      ref={view}
      className="pv"
      data-expanded={expanded ? "" : undefined}
      aria-label={name}
      data-testid="pdf-view"
      onKeyDown={(e) => {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && !e.altKey && e.key.toLowerCase() === "f") {
          e.preventDefault();
          e.stopPropagation();
          if (status.kind === "open") openFind();
        } else if (mod && (e.key === "=" || e.key === "+")) {
          e.preventDefault();
          stage.current?.zoom("in");
        } else if (mod && e.key === "-") {
          e.preventDefault();
          stage.current?.zoom("out");
        } else if (mod && e.key === "0") {
          e.preventDefault();
          stage.current?.zoom("fit");
        } else if (e.key === "Escape" && !e.defaultPrevented) {
          if (finding) closeFind();
          else if (expanded) onCollapse();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <PdfBar
        name={name}
        state={bar}
        expanded={expanded}
        finding={finding}
        onPage={(n) => stage.current?.goToPage(n)}
        onZoom={(to) => stage.current?.zoom(to)}
        onFind={() => (finding ? closeFind() : openFind())}
        onOpenOutside={props.onOpenOutside}
        onExpand={props.onExpand}
        onCollapse={onCollapse}
      />
      {finding && (
        <FindRow
          query={query}
          found={found}
          scan={scan}
          field={field}
          onQuery={seek}
          onStep={(previous) => stage.current?.find(query, true, previous)}
          onClose={closeFind}
        />
      )}
      <div className="pv-body">
        {expanded && document !== null && (
          <Thumbs document={document} page={bar.page} onGo={(n) => stage.current?.goToPage(n)} />
        )}
        <div
          ref={desk}
          className="pv-desk"
          data-status={status.kind}
          // pinch on a trackpad, or Command or Control with the wheel: zoom around the pointer
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            stage.current?.pinch(Math.exp(-e.deltaY / 100), [e.clientX, e.clientY]);
          }}
        >
          {status.kind === "opening" && (
            <div className="pv-blank" aria-busy="true">
              <span className="sr-only">{pw(lang, "Opening {name}", { name })}</span>
            </div>
          )}
          {status.kind === "password" && (
            <PasswordAsk
              again={status.again}
              onGive={(given) => {
                setStatus({ kind: "opening" });
                password.current?.(given);
              }}
              onOpenOutside={props.onOpenOutside}
            />
          )}
          {status.kind === "failed" && (
            <Failed
              failure={status.failure}
              onOpenOutside={props.onOpenOutside}
              onAgain={() => {
                tries.current = 0;
                setStatus({ kind: "opening" });
                setAttempt((n) => n + 1);
              }}
            />
          )}
          {status.kind === "open" && <ChosenWords desk={desk} scroller={scroller} onAsk={onAsk} />}
          {slow && status.kind === "open" && (
            <Slow
              onAgain={() => {
                tries.current = 0;
                setSlow(false);
                setAttempt((n) => n + 1);
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
