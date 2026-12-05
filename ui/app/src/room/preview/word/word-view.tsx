// A Word file drawn inside Clauseo: one continuous page on the desk, with every tracked change by author and every
// comment in the margin, three views (Changes, Final, Original), Find, the review bar, and "Ask about this" on
// selected words. It reads the file off the window's thread (docx/client.ts), draws long files a few milliseconds at
// a time (render/page.ts), and reloads in place when the file changes on disk. It imports nothing from the transport
// or the host: everything comes in as props and goes out as callbacks.
//
// Props, for the one who binds them:
// - name: the file's name, as the sentences say it.
// - load(signal): the file's bytes. Called again, with a new signal, whenever `version` changes; a rejection that
//   is not the signal's abort says "Clauseo couldn't open this file." with Try again.
// - version: any string that changes when the file changed on disk (the agent's edit, an accept or a reject, a save
//   from Word). The page then reloads in place and keeps its place.
// - expanded, onExpand, onCollapse: whether it fills the window, and the two ways in and out (Escape collapses).
// - onOpenInWord: what the Documents line's press did before; the bar's Open in Word and every failure offer it.
// - openAt: null, or { change: "first" } (the Changes view, at the first change: the wall's Tracked changes), or
//   { words } (the words an answer named: marked when found, else the page opens at its top with nothing marked).
// - revisions: the host's list of changes as each Revision's `ids` (revisions.ts's RevisionsView.list), when it has
//   been read. A decision then names every id of each host revision the change touches. Without it the view names
//   the change's own ids, grouped as the host groups them (docx/changes.ts), which matched the host on every file
//   tried.
// - review: null where changes can't be decided here; else accept(ids), reject(ids), acceptAll(), undo(), with
//   `decided` (the latest decision Undo can take back, or null), `busy` (one is on its way) and `held` (Word holds the
//   file). Bind them to revisions.ts's Revisions: decide(ids, …), decideAll("accept"), undo(), s.last, s.sending,
//   and s.locked !== null; its lock dialog (WordLockDialog) is the binder's to show, as changes-pane.tsx shows it.
// - clauseoAuthor: the author Clauseo's own changes carry, so they take the court-yellow bar.
// - onAsk(words): Ask about this, with the selected words as they read in the view in front.
// - onOpenLink(url): a link to the web pressed in the document; without it such links are drawn but do nothing.
// - marks: numbered marks over quoted words, [{ n, words }] (an answer's citations, numbered as the answer numbers
//   them). Each is found in the view in front, loosely (curly and straight quotes, dashes, spaces and line breaks
//   alike), painted in the relied tone with its number by its first line; one that isn't found draws nothing. Marks
//   never touch the file and never count as changes. markNow: the mark in hand, drawn stronger and brought into view.
//   onMark(n): a mark's number pressed.
// - comments: where the host can write comment threads, { reply(id, text), resolve(id), reopen(id), busy, held }
//   (word-thread.tsx); without it the threads are read only. `id` is the thread's first comment's w:id in
//   word/comments.xml, as the file writes it ("0", "11"): a reply answers that comment, Resolve and Reopen set that
//   thread's done flag (commentsExtended's w15:done on its paragraph). A returned promise that rejects shows a sentence
//   under the thread. busy: one is on its way; held: Word holds the file.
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
import type { Change, Doc, ParseFailure } from "@clauseo/components/docx/model.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw, type DocxKey } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { Env } from "./render/build.ts";
import { indexOf, mark, Paint, search } from "./render/find.ts";
import { useFind } from "./use-find.ts";
import { usePop } from "./use-pop.ts";
import { INKS, inks } from "./render/inks.ts";
import type { MarkAsk } from "./render/marks.ts";
import type { WordCommentProps } from "./word-thread.tsx";
import { useMarks } from "./use-marks.ts";
import {
  canvasMeasure,
  canvasSame,
  fontMap,
  installedBy,
  loadCarried,
  withCarried,
} from "./render/fonts.ts";
import { changeAnchor, commentAnchor, placeCards } from "./render/lane.ts";
import { Page, type View } from "./render/page.ts";
import { WordBar } from "./word-bar.tsx";
import { WordLane } from "./word-lane.tsx";
import { WordReview, type Said } from "./word-review.tsx";

export type WordReviewProps = {
  accept: (ids: readonly number[]) => void;
  reject: (ids: readonly number[]) => void;
  acceptAll: () => void;
  undo: () => void;
  decided: "accept" | "reject" | null;
  busy: boolean;
  held: boolean;
};

export type WordViewProps = {
  name: string;
  load: (signal: AbortSignal) => Promise<ArrayBuffer>;
  version: string;
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onOpenInWord: () => void;
  openAt?: { change: "first" } | { words: string } | null;
  revisions?: readonly (readonly number[])[] | null;
  review?: WordReviewProps | null;
  clauseoAuthor?: string | null;
  onAsk: (words: string) => void;
  onOpenLink?: (url: string) => void;
  comments?: WordCommentProps | null;
  marks?: readonly MarkAsk[];
  markNow?: number | null;
  onMark?: (n: number) => void;
};

type Failure = ParseFailure | "load";

const FAILED: Readonly<Record<Failure, DocxKey>> = {
  load: "Clauseo couldn't open this file.",
  not_docx: "This file isn't a Word document Clauseo can read.",
  protected: "This document is protected with a password. Open it in Word to read it.",
  too_large: "This document is too large to show here. Open it in Word to read it.",
  broken: "This document is damaged, so Clauseo can't show it. Word may still open it.",
};

const LANE_WIDE = 240;
const LANE_NARROW = 152;

/** The least zoom the page is drawn at: below it the words are too small to read, so the page narrows instead. */
const READABLE = 0.8;

/** The zoom that fits the page (and the lane, where it shows) in the desk's width, and the narrower width the page
 * takes where even the readable zoom leaves it too wide (null: its own). */
function fitOf(desk: HTMLElement, doc: Doc, lane: boolean): { zoom: number; width: number | null } {
  const compact = desk.closest("[data-compact]") !== null;
  const room = Math.max(
    desk.clientWidth - 24 - (lane ? (compact ? LANE_NARROW : LANE_WIDE) + 12 : 0),
    160,
  );
  // the widest section fits: a landscape schedule stands wide, and the portrait pages beside it no wider
  const widest = Math.max(...doc.sections.map((s) => s.page.w), doc.page.w);
  const z = room / widest;
  if (z >= READABLE) return { zoom: Math.min(z, compact ? 1 : 1.25), width: null };
  return { zoom: READABLE, width: Math.floor(room / READABLE) };
}
let installed: ((family: string) => boolean) | null = null;
let measure: ((font: string, text: string) => number) | null = null;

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
  const activeId = useRef<number | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [note, setNote] = useState<number | null>(null);
  const [pop, setPop] = usePop(root, sheet);
  const [now, setNow] = useState(0);
  const openAt = useRef(props.openAt ?? null);
  const compact = !expanded;

  const ink = useMemo(() => (doc === null ? new Map<string, number>() : inks(doc)), [doc]);
  const inkOf = useCallback((author: string) => ink.get(author) ?? INKS - 1, [ink]);
  const own = useCallback(
    (author: string) => clauseoAuthor != null && clauseoAuthor !== "" && author === clauseoAuthor,
    [clauseoAuthor],
  );
  /** The changes the review bar steps through: every one, or one person's. */
  const steps = useMemo(
    () =>
      doc === null
        ? []
        : doc.changes.map((c, i) => ({ c, i })).filter((x) => only === null || x.c.author === only),
    [doc, only],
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
  const showLane =
    doc !== null && view === "changes" && (threads.length > 0 || (!compact && inHand !== null));
  const showReview = doc !== null && view === "changes" && steps.length > 0 && review != null;

  // ---------- reading the file, and again whenever it changes on disk ----------
  useEffect(() => {
    const ac = new AbortController();
    let live = true;
    void (async () => {
      try {
        const bytes = await props.load(ac.signal);
        const d = await readDocx(bytes, ac.signal);
        if (!live || root.current === null || desk.current === null || sheet.current === null)
          return;
        installed ??= withCarried(installedBy(canvasMeasure(), canvasSame()));
        const fonts = fontMap(installed);
        await loadCarried(d.fonts.map((f) => fonts.stack(f, undefined)));
        if (!live || root.current === null || desk.current === null || sheet.current === null)
          return;
        const people = inks(d);
        const e: Env = {
          doc: d,
          pfNow: { rf: 0 },
          fonts,
          ink: (c) => people.get(d.changes[c]?.author ?? "") ?? INKS - 1,
          own: (c) =>
            clauseoAuthor != null && clauseoAuthor !== "" && d.changes[c]?.author === clauseoAuthor,
          wid: (c) => d.changes[c]?.ids[0] ?? -1,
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
          if (live) arrive(d);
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

  /** Once the page is all there: open where asked, the first time; keep the change in hand after a reload. */
  const [arrived, setArrived] = useState(0);
  const arrive = (d: Doc) => {
    setArrived((a) => a + 1);
    const at = openAt.current;
    openAt.current = null;
    if (at !== null && "change" in at) {
      if (d.changes.length > 0) {
        activeId.current = d.changes[0]!.ids[0] ?? null;
        setActive(0);
        requestAnimationFrame(() => reveal(d.changes[0]!, true));
      }
    } else if (at !== null && "words" in at && sheet.current !== null) {
      const found = search(
        indexOf(sheet.current, page.current === null ? "changes" : view),
        at.words,
        50,
      );
      if (found.length > 0) {
        mark(painter, found.slice(0, 1), null);
        scrollToRect(found[0]!.getBoundingClientRect());
      }
    }
  };

  // after a reload, the change in hand is the same change if it is still there, else the one now in its place
  useEffect(() => {
    if (doc === null) return;
    const id = activeId.current;
    if (id === null) {
      // the first change is in hand from the start, ringed but not scrolled to
      if (steps.length > 0) setActive((a) => (a < 0 ? 0 : a));
      return;
    }
    const at = steps.findIndex((s) => s.c.ids.includes(id));
    if (at >= 0) setActive(at);
    else if (steps.length === 0) setActive(-1);
    else setActive((a) => Math.min(Math.max(a, 0), steps.length - 1));
    setSaid((s) => (s === null ? null : { ...s, left: steps.length }));
  }, [doc, steps]);

  // ---------- the page's width: fit by default, the lawyer's zoom when expanded ----------
  useLayoutEffect(() => {
    const d = desk.current;
    if (d === null || doc === null) return;
    const fit = () => {
      if (!zoom.fit) return;
      const f = fitOf(d, doc, showLane);
      page.current?.setFrame(f.zoom, f.width);
      const z = f.zoom;
      setZoom((s) => (Math.abs(s.now - z) < 0.001 ? s : { now: z, fit: true }));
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
      setZoom({ now: to, fit: false });
    }
  };

  // ---------- the views, and one person's changes ----------
  const onView = (v: View) => {
    page.current?.setView(v);
    setViewState(v);
    setPop(null);
  };
  useEffect(() => {
    const s = sheet.current;
    if (s === null || doc === null) return;
    const author = new Map<string, string>();
    for (const c of doc.changes) for (const id of c.ids) author.set(String(id), c.author);
    for (const el of s.querySelectorAll<HTMLElement>("[data-r]")) {
      const off = only !== null && author.get(el.dataset["r"] ?? "") !== only;
      if (off) el.dataset["off"] = "";
      else delete el.dataset["off"];
    }
    page.current?.relayout();
  }, [only, doc]);

  // ---------- the change in hand: ringed in the text, its card outlined in the lane ----------
  const reveal = (c: Change, scroll: boolean) => {
    const s = sheet.current;
    if (s === null) return;
    for (const el of s.querySelectorAll(".wv-ring")) el.classList.remove("wv-ring");
    let any = false;
    for (const id of c.ids)
      for (const el of s.querySelectorAll<HTMLElement>(`[data-r="${id}"]`)) {
        el.classList.add("wv-ring");
        any = true;
      }
    if (!any)
      for (const id of c.ids) s.querySelector(`[data-ids~="${id}"]`)?.classList.add("wv-ring");
    const at = changeAnchor(s, c.ids);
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
    activeId.current = s.c.ids[0] ?? null;
    reveal(s.c, true);
  };
  useEffect(() => {
    if (view !== "changes") {
      for (const el of sheet.current?.querySelectorAll(".wv-ring") ?? [])
        el.classList.remove("wv-ring");
      return;
    }
    if (inHand !== null) reveal(inHand.c, false);
  }, [inHand, view, doc]);

  /** The ids a decision names: the change's own, and every id of each host revision it touches. */
  const idsOf = (c: Change): number[] => {
    if (revisions == null) return c.ids;
    const out = new Set(c.ids);
    for (const g of revisions) if (g.some((id) => out.has(id))) for (const id of g) out.add(id);
    return [...out].sort((a, b) => a - b);
  };
  const decide = (d: "accept" | "reject") => {
    if (review == null || review.busy || inHand === null) return;
    const ids = idsOf(inHand.c);
    if (d === "accept") review.accept(ids);
    else review.reject(ids);
    setSaid({ decision: d, left: steps.length - 1 });
  };

  // ---------- the margin lane's places, after every layout ----------
  const layoutLane = () => {
    const l = lane.current;
    const s = sheet.current;
    if (l === null || s === null || doc === null) return;
    const anchors = new Map<string, HTMLElement | null>();
    for (const i of threads) {
      const c = doc.comments[i]!;
      anchors.set(`m${c.id}`, commentAnchor(s, c.id));
    }
    if (inHand !== null) anchors.set(`c${inHand.i}`, changeAnchor(s, inHand.c.ids));
    const openCard = note === null ? null : `m${doc.comments[note]?.id ?? ""}`;
    placeCards(l, anchors, !compact && inHand !== null ? `c${inHand.i}` : openCard);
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
  } = useFind(sheet, root, view, doc, (r) => scrollToRect(r), painter);
  const { placePins: placeMarks } = useMarks({
    sheet,
    page,
    view,
    doc,
    arrived,
    marks: props.marks,
    now: props.markNow,
    onMark: props.onMark,
    paint: painter,
    scrollToRect: (r) => scrollToRect(r),
    label: (n) => dw(lang, "Mark {n}", { n }),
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
      } else props.onOpenLink?.(href);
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
    const el = t.closest<HTMLElement>("[data-r], .wp[data-ids], .wtbl[data-ids]");
    const wid = Number(el?.dataset["r"] ?? el?.dataset["ids"]?.split(" ")[0]);
    if (!Number.isFinite(wid)) return false;
    const at = steps.findIndex((s) => s.c.ids.includes(wid));
    if (at < 0 || at === active) return at >= 0;
    setSaid(null);
    setActive(at);
    activeId.current = steps[at]!.c.ids[0] ?? null;
    return true;
  };
  // pointing at a change for a moment takes it in hand too; a pointer passing over the text moves nothing
  const dwell = useRef(0);
  const onPoint = (e: React.PointerEvent) => {
    window.clearTimeout(dwell.current);
    if (view !== "changes" || e.pointerType === "touch") return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-r]") === null) return;
    dwell.current = window.setTimeout(() => take(t), 450);
  };
  useEffect(() => () => window.clearTimeout(dwell.current), []);

  // ---------- keys ----------
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const typing = (e.target as HTMLElement).closest("input, select, textarea") !== null;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      onFind("");
      return;
    }
    if (e.key === "Escape") {
      if (pop !== null) setPop(null);
      else if (find.open) closeFind();
      else if (note !== null) setNote(null);
      else if (expanded) props.onCollapse();
      else return;
      e.preventDefault();
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey || view !== "changes" || steps.length === 0)
      return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" ? 1 : -1);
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
      data-testid="word-view"
      {...(compact ? { "data-compact": "" } : { "data-expanded": "" })}
      {...(showLane && { "data-lane": "" })}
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
          {doc !== null && failed === null && showLane && (
            <WordLane
              doc={doc}
              compact={compact}
              laneRef={lane}
              threads={threads}
              open={note}
              onOpen={setNote}
              change={inHand}
              ink={inkOf}
              own={own}
              busy={review?.busy ?? false}
              onAccept={review == null ? null : () => decide("accept")}
              onReject={review == null ? null : () => decide("reject")}
              now={now}
              acts={props.comments ?? null}
            />
          )}
          {failed !== null && (
            <div className="wv-said-line" role="alert" data-testid="wv-failed" data-why={failed}>
              <p>{dw(lang, FAILED[failed])}</p>
              <div className="wv-acts">
                {failed === "load" && (
                  <Button kind="tone" size="small" onClick={() => setAttempt((n) => n + 1)}>
                    {dw(lang, "Try again")}
                  </Button>
                )}
                <Button kind="primary" size="small" onClick={props.onOpenInWord}>
                  {rdt(lang, "Open in Word")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
      {showReview && review != null && (
        <WordReview
          index={active}
          total={steps.length}
          said={said}
          busy={review.busy}
          held={review.held}
          canUndo={review.decided !== null}
          onStep={step}
          onAccept={() => decide("accept")}
          onReject={() => decide("reject")}
          onAcceptAll={() => {
            review.acceptAll();
            setSaid({ decision: "accept", left: 0 });
          }}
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
