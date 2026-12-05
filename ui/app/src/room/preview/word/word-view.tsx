// A Word file drawn inside Clauseo: one continuous page on the desk, with every tracked change by author and every
// comment in the margin, three views (Changes, Final, Original), Find, the review bar, and "Ask about this" on
// selected words. It reads the file off the window's thread (docx/client.ts), draws long files a few milliseconds at
// a time (render/page.ts), and reloads in place when the file changes on disk. It imports nothing from the transport
// or the host: everything comes in as props and goes out as callbacks.
//
// Its props, and what to bind them to, are in word-props.ts.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { readDocx } from "@clauseo/components/docx/client.ts";
import { DocxError } from "@clauseo/components/docx/docx.ts";
import type { Change, Doc } from "@clauseo/components/docx/model.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import type { Env } from "./render/build.ts";
import { indexOf, Paint, search } from "./render/find.ts";
import { useFind } from "./use-find.ts";
import { usePop } from "./use-pop.ts";
import { INKS, inks } from "./render/inks.ts";
import type { WordViewProps } from "./word-props.ts";
import { onPage } from "./keys.ts";
import { drawnIds } from "./render/drawn.ts";
import { useDecide } from "./use-decide.ts";
import { useInHand } from "./use-in-hand.ts";
import { useKeep } from "./use-keep.ts";
import { useMarks } from "./use-marks.ts";
import {
  canvasMeasure,
  canvasSame,
  fontFaceScaler,
  fontMap,
  installedBy,
  loadCarried,
  withCarried,
  type Scaler,
} from "./render/fonts.ts";
import { fitOf } from "./render/fit.ts";
import { changeAnchor, commentAnchors, placeCards, placeFlags } from "./render/lane.ts";
import { Page, type View } from "./render/page.ts";
import { WordBar } from "./word-bar.tsx";
import { WordLane } from "./word-lane.tsx";
import { WordFailed, WordRepair, type Failure } from "./word-notice.tsx";
import { WordReview, type Said } from "./word-review.tsx";

export type { WordReviewProps, WordViewProps } from "./word-props.ts";

/** The pane's width under which the lane folds into flags in the page's margin. */
const FOLD_UNDER = 560;

let installed: ((family: string) => boolean) | null = null;
let measure: ((font: string, text: string) => number) | null = null;
let scaler: Scaler | null = null;

export function WordView(props: WordViewProps) {
  const { lang } = useDisplay();
  const { review, revisions, clauseoAuthor, expanded } = props;
  const root = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const page = useRef<Page | null>(null);
  const env = useRef<Env | null>(null);
  const inkKey = useRef("");
  const [doc, setDoc] = useState<Doc | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setViewState] = useState<View>("changes");
  const [only, setOnly] = useState<string | null>(null);
  const [zoom, setZoom] = useState({ now: 1, fit: true });
  const [active, setActive] = useState(-1);
  // the change in hand, as it was when taken: found again after a reload by its ids, author, kind and words
  const activeId = useRef<Change | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [note, setNote] = useState<number | null>(null);
  const [pop, setPop] = usePop(root, sheet);
  const [now, setNow] = useState(0);
  const openAt = useRef(props.openAt ?? null);
  const compact = !expanded;

  // each author's ink, held for as long as the view is open
  const held = useRef(new Map<string, number>());
  const ink = useMemo(() => (doc === null ? held.current : inks(doc, held.current)), [doc]);
  const inkOf = useCallback((author: string) => ink.get(author) ?? INKS - 1, [ink]);
  const own = useCallback(
    (author: string) => clauseoAuthor != null && clauseoAuthor !== "" && author === clauseoAuthor,
    [clauseoAuthor],
  );
  // the ids the page draws, once it is all there: a change it doesn't draw is never a step (render/drawn.ts)
  const [shown, setShown] = useState<ReadonlySet<string> | null>(null);
  const drawnHere = (i: number) => shown === null || shown.has(doc?.changes[i]?.key ?? "");
  /** The changes the review bar steps through: every one drawn, or one person's. */
  const steps = useMemo(
    () =>
      doc === null
        ? []
        : doc.changes
            .map((c, i) => ({ c, i }))
            .filter((x) => (only === null || x.c.author === only) && drawnHere(x.i)),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [doc, only, shown],
  );
  const threads = useMemo(
    () =>
      doc === null
        ? []
        : doc.comments
            .map((c, i) => ({ c, i }))
            .filter((x) => x.c.parent === null && (only === null || x.c.author === only))
            .map((x) => x.i),
    [doc, only],
  );
  const inHand = active >= 0 ? (steps[active] ?? null) : null;
  const { drawn, setDrawn, stale, decide, acceptAll, from } = useDecide({
    review,
    revisions,
    steps,
    inHand,
    only,
    total: doc?.changes.length ?? 0,
    version: props.version,
    setSaid,
  });
  // a pane narrower than FOLD_UNDER folds the lane away: its notes become flags in the page's margin, each opening as
  // a card over the page, and the page takes the pane's width
  const [narrow, setNarrow] = useState(false);
  const folded = compact && narrow;
  const [flag, setFlag] = useState<string | null>(null);
  const laneWanted =
    doc !== null &&
    view === "changes" &&
    (threads.length > 0 || ((!compact || folded) && inHand !== null));
  const showLane = laneWanted && !folded;
  // the bar stays while a decision can be undone or a refusal is to be read, even when no change is left
  const showReview =
    doc !== null &&
    view === "changes" &&
    review != null &&
    (steps.length > 0 || review.decided !== null || said !== null || review.refused != null);

  // ---------- reading the file, and again whenever it changes on disk ----------
  useEffect(() => {
    const ac = new AbortController();
    let live = true;
    const v = props.version;
    void (async () => {
      try {
        const bytes = await props.load(ac.signal);
        const d = await readDocx(bytes, ac.signal);
        if (!live || root.current === null || desk.current === null || sheet.current === null)
          return;
        installed ??= withCarried(installedBy(canvasMeasure(), canvasSame()));
        const fonts = fontMap(installed, (scaler ??= fontFaceScaler()));
        await loadCarried(d.fonts.map((f) => fonts.stack(f, undefined)));
        if (!live || root.current === null || desk.current === null || sheet.current === null)
          return;
        const people = new Map(inks(d, held.current));
        const e: Env = {
          doc: d,
          pfNow: { rf: 0 },
          fonts,
          ink: (c) => people.get(d.changes[c]?.author ?? "") ?? INKS - 1,
          own: (c) =>
            clauseoAuthor != null && clauseoAuthor !== "" && d.changes[c]?.author === clauseoAuthor,
          wid: (c) => d.changes[c]?.ids[0] ?? -1,
          key: (c) => d.changes[c]?.key ?? "",
          say: {
            picture: dw(lang, "Picture"),
            chart: dw(lang, "Chart"),
            diagram: dw(lang, "SmartArt diagram"),
            open: rdt(lang, "Open in Word"),
          },
          openInWord: props.onOpenInWord,
          measure: (measure ??= canvasMeasure()),
        };
        const key = JSON.stringify([...people]);
        const reuse = key === inkKey.current;
        inkKey.current = key;
        env.current = e;
        page.current ??= new Page(root.current, desk.current, sheet.current);
        // the width is settled before the first block is built, so a long file is never laid out twice
        if (zoomRef.current.fit) {
          const lane =
            view === "changes" &&
            (d.comments.some((c) => c.parent === null) || (!compact && d.changes.length > 0));
          const f = fitOf(desk.current, d, lane);
          page.current.setFrame(f.zoom, f.width);
        }
        setFailed(null);
        setNow(Date.now());
        setDoc(d);
        page.current.show(d, e, reuse, () => {
          if (live) arrive(d, v);
        });
      } catch (error) {
        if (!live || (error instanceof DOMException && error.name === "AbortError")) return;
        setFailed(error instanceof DocxError ? error.why : "load");
      }
    })();
    return () => {
      live = false;
      ac.abort();
    };
    // the loader and the author are read when the version changes; a new function each render is no new file
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [props.version, attempt]);

  // what the bar said goes stale when the file changes on disk: the decision's own write comes back and keeps it, the
  // next change (someone else's, or Word's) drops it; a refusal drops it at once
  const seenVersion = useRef(props.version);
  useEffect(() => {
    if (seenVersion.current === props.version) return;
    seenVersion.current = props.version;
    setSaid((s) => (s === null || s.kept === true ? null : { ...s, kept: true }));
  }, [props.version]);
  const refused = review?.refused ?? null;
  useEffect(() => {
    if (refused !== null) setSaid(null);
  }, [refused]);

  // closed: the page, its model and its painted ranges go, so nothing holds the file once the view is gone
  const [painter] = useState(() => new Paint());
  useEffect(
    () => () => {
      page.current?.destroy();
      page.current = null;
      env.current = null;
      painter.clear();
    },
    [painter],
  );

  /** Goes where a press asked: the first change in hand, or the words an answer named, painted in the relied tone. */
  const go = (d: Doc, at: NonNullable<WordViewProps["openAt"]>) => {
    // a new press: the words an earlier one marked are marked no longer
    painter.set("wv-open", []);
    if ("change" in at) {
      if (d.changes.length > 0) {
        activeId.current = d.changes[0] ?? null;
        setActive(0);
        page.current?.setView("changes");
        setViewState("changes");
        requestAnimationFrame(() => reveal(0, true));
      }
      return;
    }
    if (sheet.current === null) return;
    const found = search(indexOf(sheet.current, view), at.words, 50);
    painter.set("wv-open", found.slice(0, 1));
    if (found.length > 0) scrollToRect(found[0]!.getBoundingClientRect());
  };
  /** Once the page is all there: go where asked, if a press is waiting. */
  const [arrived, setArrived] = useState(0);
  const arrive = (d: Doc, v: string) => {
    setArrived((a) => a + 1);
    // the document now on screen, and the identity every write carries
    setDrawn(v);
    setShown(sheet.current === null ? null : drawnIds(sheet.current));
    props.onDrawn?.(v);
    // the words a press marked stay marked across a reload only while they still stand on the page
    if (painter.get("wv-open").some((r) => !r.startContainer.isConnected))
      painter.set("wv-open", []);
    const at = openAt.current;
    openAt.current = null;
    if (at !== null) go(d, at);
  };
  // every new press goes there, not only the first: a second link into an open tab marks its words too
  const asked = useRef(props.openAt ?? null);
  const [askN, setAskN] = useState(0);
  useEffect(() => {
    const at = props.openAt ?? null;
    if (at === asked.current) return;
    asked.current = at;
    setAskN((n) => n + 1);
    if (at === null) return;
    if (doc !== null && arrived > 0) go(doc, at);
    else openAt.current = at;
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [props.openAt]);

  useInHand({ doc, steps, inHand, was: activeId, said, setActive, setSaid });

  // ---------- the page's width: fit by default, the lawyer's zoom when expanded ----------
  useLayoutEffect(() => {
    const d = desk.current;
    if (d === null || doc === null) return;
    const fit = () => {
      setNarrow(d.clientWidth > 0 && d.clientWidth < FOLD_UNDER);
      // the zoom as it is now, not as it was when this observer started: WebKit can bring an observation in after
      // the lawyer's zoom (or a kept one) is set and before this effect is set up again
      if (!zoomRef.current.fit) return;
      const f = fitOf(d, doc, showLane);
      page.current?.setFrame(f.zoom, f.width);
      const z = f.zoom;
      setZoom((s) => (!s.fit || Math.abs(s.now - z) < 0.001 ? s : { now: z, fit: true }));
    };
    fit();
    const ro = new ResizeObserver(() => {
      fit();
      page.current?.relayout();
    });
    ro.observe(d);
    return () => ro.disconnect();
  }, [doc, zoom.fit, showLane, compact, expanded]);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const onZoom = (to: number | "fit") => {
    if (to === "fit") setZoom((s) => ({ ...s, fit: true }));
    else {
      page.current?.setFrame(to, null);
      zoomRef.current = { now: to, fit: false };
      setZoom({ now: to, fit: false });
    }
  };

  // ---------- the views, and one person's changes ----------
  const onView = (v: View) => {
    page.current?.setView(v);
    setViewState(v);
    setPop(null);
  };
  useKeep({
    kept: props.kept,
    onKeep: props.onKeep,
    desk,
    page,
    hashes: doc?.hashes ?? null,
    view,
    zoom,
    arrived,
    onView,
    onZoom,
    asked: props.openAt != null,
  });
  useEffect(() => {
    const s = sheet.current;
    if (s === null || doc === null) return;
    const author = new Map(doc.changes.map((c) => [c.key, c.author]));
    for (const el of s.querySelectorAll<HTMLElement>("[data-c]")) {
      const off = only !== null && author.get(el.dataset["c"] ?? "") !== only;
      if (off) el.dataset["off"] = "";
      else delete el.dataset["off"];
    }
    page.current?.relayout();
  }, [only, doc]);

  // ---------- the change in hand: ringed in the text, its card outlined in the lane ----------
  /** Rings change `i` (its index in Doc.changes) wherever it is drawn. */
  const reveal = (i: number, scroll: boolean) => {
    const s = sheet.current;
    const k = CSS.escape(doc?.changes[i]?.key ?? "");
    if (s === null || k === "") return;
    for (const el of s.querySelectorAll(".wv-ring")) el.classList.remove("wv-ring");
    let any = false;
    for (const el of s.querySelectorAll<HTMLElement>(`[data-c="${k}"]`)) {
      el.classList.add("wv-ring");
      any = true;
    }
    if (!any) s.querySelector(`[data-cs~="${k}"], [data-ck~="${k}"]`)?.classList.add("wv-ring");
    const at = changeAnchor(s, k);
    if (scroll && at !== null) scrollToRect(at.getBoundingClientRect());
  };
  const scrollToRect = (r: DOMRect) => {
    const d = desk.current;
    if (d === null) return;
    const top = d.getBoundingClientRect().top;
    if (r.top < top + 40 || r.bottom > top + d.clientHeight - 90)
      d.scrollTop += r.top - top - d.clientHeight / 3;
  };
  const step = (by: 1 | -1) => {
    const next = Math.min(Math.max(active + by, 0), steps.length - 1);
    const s = steps[next];
    if (s === undefined) return;
    setSaid(null);
    setActive(next);
    activeId.current = s.c;
    reveal(s.i, true);
  };
  useEffect(() => {
    // nothing in hand, or another view: no ring anywhere, a kept element's included
    if (view !== "changes" || inHand === null) {
      for (const el of sheet.current?.querySelectorAll(".wv-ring") ?? [])
        el.classList.remove("wv-ring");
      return;
    }
    reveal(inHand.i, false);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [inHand, view, doc]);

  // ---------- the margin lane's places, after every layout ----------
  const anchorsOf = useRef<{ key: string; all: Map<string, HTMLElement> } | null>(null);
  const layoutLane = () => {
    const l = lane.current;
    const s = sheet.current;
    if (l === null || s === null || doc === null) return;
    // every comment's anchor found in one pass, again only when the drawing or the view changes
    const key = `${arrived}|${view}|${s.childElementCount}`;
    if (anchorsOf.current?.key !== key) anchorsOf.current = { key, all: commentAnchors(s) };
    const all = anchorsOf.current.all;
    const anchors = new Map<string, HTMLElement | null>();
    for (const i of threads) {
      const c = doc.comments[i]!;
      anchors.set(`m${c.id}`, all.get(c.id) ?? null);
    }
    if (inHand !== null) anchors.set(`c${inHand.i}`, changeAnchor(s, CSS.escape(inHand.c.key)));
    const openCard = note === null ? null : `m${doc.comments[note]?.id ?? ""}`;
    if (folded) placeFlags(l, s, anchors, flag);
    else placeCards(l, anchors, !compact && inHand !== null ? `c${inHand.i}` : openCard);
    for (const el of s.querySelectorAll(".wv-cm-on")) el.classList.remove("wv-cm-on");
    const id = note === null ? undefined : doc.comments[note]?.id;
    if (id !== undefined)
      for (const el of s.querySelectorAll(`[data-cm~="${CSS.escape(id)}"]`))
        el.classList.add("wv-cm-on");
  };
  useLayoutEffect(() => {
    const both = () => {
      layoutLane();
      placeMarks();
    };
    if (page.current !== null) page.current.onLayout = both;
    both();
  });

  const {
    find,
    field: findField,
    onFind,
    onStep: onFindStep,
    onClose: closeFind,
  } = useFind(sheet, root, view, doc, (r) => scrollToRect(r), painter, arrived);
  const { placePins: placeMarks } = useMarks({
    sheet,
    page,
    view,
    doc,
    arrived,
    marks: props.marks,
    now: props.hand,
    onMark: props.onMark,
    paint: painter,
    scrollToRect: (r) => scrollToRect(r),
    label: (n) => dw(lang, "Mark {n}", { n }),
    asked: askN,
  });

  const ask = () => {
    if (pop === null) return;
    props.onAsk(pop.text);
    document.getSelection()?.removeAllRanges();
    setPop(null);
  };
  const copy = () => {
    if (pop === null) return;
    const text = pop.text;
    void navigator.clipboard?.writeText(text).catch(() => document.execCommand("copy"));
    setPop(null);
  };

  // ---------- presses on the page: links, notes, comments ----------
  const onPress = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const link = t.closest<HTMLElement>(".wl");
    const href = link?.dataset["href"];
    if (href !== undefined && document.getSelection()?.isCollapsed !== false) {
      if (href.startsWith("#")) {
        const to = sheet.current?.querySelector(`[data-bm="${CSS.escape(href.slice(1))}"]`);
        if (to) scrollToRect(to.getBoundingClientRect());
      } else props.onOpenLink?.(href, (link?.textContent ?? "").trim().slice(0, 200));
      return;
    }
    const ref = t.closest<HTMLElement>(".wnr");
    if (ref !== null) {
      const to = sheet.current?.querySelector(`[data-note-at="${ref.dataset["note"] ?? ""}"]`);
      if (to) scrollToRect(to.getBoundingClientRect());
      return;
    }
    // a press on a change takes it in hand; a selection being made is left alone
    if (view === "changes" && document.getSelection()?.isCollapsed !== false && take(t)) return;
    const cm = t.closest<HTMLElement>("[data-cm], [data-cm-at]");
    const id = cm?.dataset["cm"]?.split(" ")[0] ?? cm?.dataset["cmAt"];
    if (id !== undefined && doc !== null && view === "changes") {
      const i = doc.comments.findIndex((c) => c.id === id);
      setNote(i >= 0 ? (doc.comments[i]!.parent ?? i) : null);
    }
  };

  /** Takes in hand the change drawn at `t`, if any: its run, or the paragraph or table it changed. */
  const take = (t: HTMLElement): boolean => {
    const el = t.closest<HTMLElement>("[data-c], .wp[data-cs], .wtbl[data-cs]");
    const k = el?.dataset["c"] ?? el?.dataset["cs"]?.split(" ")[0];
    if (k === undefined) return false;
    const at = steps.findIndex((s) => s.c.key === k);
    if (at < 0 || at === active) return at >= 0;
    setSaid(null);
    setActive(at);
    activeId.current = steps[at]!.c;
    return true;
  };
  // pointing at a change for a moment takes it in hand too; a pointer passing over the text moves nothing
  const dwell = useRef(0);
  const onPoint = (e: React.PointerEvent) => {
    window.clearTimeout(dwell.current);
    if (view !== "changes" || e.pointerType === "touch") return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-c]") === null) return;
    dwell.current = window.setTimeout(() => take(t), 450);
  };
  useEffect(() => () => window.clearTimeout(dwell.current), []);

  // ---------- keys ----------
  const pressed = useRef<Element | null>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      onFind("");
      return;
    }
    if (e.key === "Escape") {
      // a card whose field holds words stays: Escape never throws away a reply being written
      const t = e.target;
      if (t instanceof HTMLInputElement && t.value.trim() !== "" && t.closest(".wv-card")) return;
      if (pop !== null) setPop(null);
      else if (find.open) closeFind();
      else if (note !== null) setNote(null);
      else if (expanded) props.onCollapse();
      else return;
      e.preventDefault();
      return;
    }
    if (!onPage(e, pressed.current) || view !== "changes" || steps.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.repeat) {
      // a held key decides nothing: one press, one change
    } else if ((e.key === "a" || e.key === "A") && review != null) {
      e.preventDefault();
      decide("accept");
    } else if ((e.key === "r" || e.key === "R") && review != null) {
      e.preventDefault();
      decide("reject");
    }
  };

  const loading = doc === null && failed === null;
  return (
    <div
      ref={root}
      className="wv"
      tabIndex={-1}
      aria-label={props.name}
      onKeyDown={onKey}
      // where the last press landed, by whichever event the engine sends (WebKit can send a mouse press alone)
      onPointerDownCapture={(e) => (pressed.current = e.target as Element)}
      onMouseDownCapture={(e) => (pressed.current = e.target as Element)}
      data-testid="word-view"
      {...(compact ? { "data-compact": "" } : { "data-expanded": "" })}
      {...(showLane && { "data-lane": "" })}
      {...(folded && { "data-folded": "" })}
      {...(loading && { "aria-busy": true })}
    >
      <WordBar
        view={view}
        onView={onView}
        expanded={expanded}
        onExpand={props.onExpand}
        onCollapse={props.onCollapse}
        onOpenInWord={props.onOpenInWord}
        find={find}
        onFind={onFind}
        onFindStep={onFindStep}
        onFindClose={closeFind}
        authors={[...ink.keys()].filter(
          (a) => steps.length > 0 || doc?.changes.some((c) => c.author === a),
        )}
        only={only}
        onOnly={(a) => {
          setOnly(a);
          setActive(-1);
          activeId.current = null;
        }}
        zoom={zoom}
        onZoom={onZoom}
        findField={findField}
      />
      <div ref={desk} className="wv-desk" data-testid="wv-desk">
        {doc?.repair === true && failed === null && (
          <WordRepair onOpenInWord={props.onOpenInWord} />
        )}
        <div className="wv-stage">
          {loading && (
            <div
              className="wv-sheet wv-blank"
              role="status"
              aria-label={dw(lang, "Opening {file}", { file: props.name })}
            />
          )}
          <div
            ref={sheet}
            className="wv-sheet"
            onClick={onPress}
            onPointerOver={onPoint}
            onPointerLeave={() => window.clearTimeout(dwell.current)}
            data-testid="wv-sheet"
            {...((doc === null || failed !== null) && { "data-waiting": "" })}
          />
          {doc !== null && failed === null && laneWanted && (
            <WordLane
              doc={doc}
              compact={compact}
              folded={folded}
              flag={flag}
              onFlag={(key) => {
                setFlag(key);
                const m = key?.startsWith("m")
                  ? doc.comments.findIndex((c) => `m${c.id}` === key)
                  : -1;
                setNote(m >= 0 ? m : null);
              }}
              laneRef={lane}
              threads={threads}
              open={note}
              onOpen={setNote}
              change={inHand}
              ink={inkOf}
              own={own}
              busy={(review?.busy ?? false) || stale}
              onAccept={review == null ? null : () => decide("accept")}
              onReject={review == null ? null : () => decide("reject")}
              now={now}
              acts={
                props.comments == null
                  ? null
                  : { ...props.comments, busy: props.comments.busy || stale }
              }
              drawn={drawn ?? undefined}
            />
          )}
          {failed !== null && (
            <WordFailed
              failed={failed}
              onAgain={() => setAttempt((n) => n + 1)}
              onOpenInWord={props.onOpenInWord}
            />
          )}
        </div>
      </div>
      {showReview && review != null && (
        <WordReview
          index={active}
          total={steps.length}
          unshown={doc === null ? 0 : doc.changes.filter((_, i) => !drawnHere(i)).length}
          onOpenInWord={props.onOpenInWord}
          said={said}
          busy={review.busy || stale}
          held={review.held}
          canUndo={review.decided !== null}
          decided={review.decided}
          refused={review.refused ?? null}
          onStep={step}
          onAccept={() => decide("accept")}
          onReject={() => decide("reject")}
          onAcceptAll={acceptAll}
          from={from}
          onUndo={() => {
            review.undo();
            setSaid(null);
          }}
        />
      )}
      {pop !== null && (
        <div
          className="wv-pop"
          role="toolbar"
          style={{ left: pop.x, top: pop.y }}
          data-testid="wv-pop"
        >
          <button type="button" onClick={ask} data-testid="wv-ask">
            {dw(lang, "Ask about this")}
          </button>
          <i aria-hidden="true" />
          <button type="button" onClick={copy} data-testid="wv-copy">
            {dw(lang, "Copy")}
          </button>
        </div>
      )}
    </div>
  );
}
