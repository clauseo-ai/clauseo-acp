// The documents open as tabs of the right-hand pane (decision record 0068), kept per matter: opening another matter
// shows its own tabs, and coming back shows these again, each where it was read to. They live in memory only; a new
// start of the app opens none.
//
// - A press on a paper with a preview (which.ts) opens its tab, or brings it to the front, and goes where the press
//   asked (a page, words to mark); the pane shows where it was hidden.
// - At most MAX_TABS tabs: opening one more closes the one longest out of the front.
// - At most LIVE views stay drawn while out of the front (each holds its file and its drawn pages); a tab further back
//   is taken off the page and comes back at its kept place when pressed.
// - Closing the tab in front brings the one beside it to the front, or the papers when none is left.
// - One tab at a time may be over the whole window (Expand); Escape, or the way back, returns it to the pane.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MatterId } from "../../transport/protocol.ts";
import type { ListedPapers } from "../open.ts";
import type { PaneTab } from "../thread/helper-pane.ts";
import type { OpenAt } from "./view.ts";
import { previewOf, type PreviewKind } from "./which.ts";

export const MAX_TABS = 10;
export const LIVE = 3;

/** A document's tab: its file ref, its path in the matter and its name, its view, and where its last press asked to
 * go. */
export type DocTab = {
  readonly file: string;
  readonly path: string;
  readonly name: string;
  readonly kind: PreviewKind;
  readonly at: OpenAt | null;
};

/** One matter's tabs, and the order they were last in front, most recent first. */
type Held = { readonly tabs: readonly DocTab[]; readonly recent: readonly string[] };

const EMPTY: Held = { tabs: [], recent: [] };

/** The pane's tab value for a document's tab. */
export const docTab = (file: string): PaneTab => `doc:${file}`;

/** The file a pane tab names, when it is a document's. */
export const fileOfTab = (tab: PaneTab): string | null =>
  tab.startsWith("doc:") ? tab.slice("doc:".length) : null;

/** `held` with `tab` open and in front: added (closing the one longest out of front past MAX_TABS), or brought up
 * with its new place to go. Pure, for doc-tabs.test.ts. */
export function opened(held: Held, tab: DocTab): Held {
  const has = held.tabs.some((t) => t.file === tab.file);
  let tabs = has ? held.tabs.map((t) => (t.file === tab.file ? tab : t)) : [...held.tabs, tab];
  let recent = [tab.file, ...held.recent.filter((f) => f !== tab.file)];
  if (tabs.length > MAX_TABS) {
    const oldest = recent[recent.length - 1];
    tabs = tabs.filter((t) => t.file !== oldest);
    recent = recent.slice(0, -1);
  }
  return { tabs, recent };
}

/** `held` without `file`'s tab, and the file whose tab comes to the front in its place: the one after it, else the
 * one before, else none. Pure. */
export function closed(held: Held, file: string): { held: Held; next: string | null } {
  const at = held.tabs.findIndex((t) => t.file === file);
  if (at < 0) return { held, next: null };
  const tabs = held.tabs.filter((t) => t.file !== file);
  const next = tabs[at]?.file ?? tabs[at - 1]?.file ?? null;
  return { held: { tabs, recent: held.recent.filter((f) => f !== file) }, next };
}

/** `held` with `file`, already open, now in front: first in the order the views stay drawn by, so a tab brought up
 * by its press in the row or the overflow menu counts as one a paper's press opened. `held` itself when it is
 * already first or has no such tab. Pure. */
export function fronted(held: Held, file: string): Held {
  if (held.recent[0] === file || !held.tabs.some((t) => t.file === file)) return held;
  return { tabs: held.tabs, recent: [file, ...held.recent.filter((f) => f !== file)] };
}

/** The files whose views stay drawn: the LIVE most recently in front. */
export const liveOf = (held: Held): ReadonlySet<string> => new Set(held.recent.slice(0, LIVE));

/** A paper's version as the wall lists it, which changes when the file changes on disk: its size and its time. */
export const versionOf = (listed: ListedPapers, file: string): string => {
  const paper = listed?.papers.papers.find((p) => p.file === file);
  return paper === undefined ? "gone" : `${paper.size}-${paper.modified}`;
};

export type RoomDocs = {
  /** The open matter's tabs, in the order they stand. */
  readonly tabs: readonly DocTab[];
  /** The file whose tab is in front, or null. */
  readonly front: string | null;
  /** The file over the whole window, or null. */
  readonly expanded: string | null;
  readonly live: ReadonlySet<string>;
  /** Opens a paper's preview at `at`; false for a paper with none (the caller opens it as before). */
  readonly preview: (
    file: string,
    path: string,
    at?: Omit<OpenAt, "n">,
    matter?: MatterId,
  ) => boolean;
  readonly close: (file: string) => void;
  readonly setExpanded: (file: string | null) => void;
  /** Each tab's kept place, by file, for its view to start from. */
  readonly kept: (file: string) => unknown;
  readonly keep: (file: string, place: unknown) => void;
  /** The last press (its `at.n`) each tab's view was given, by file: a view mounted again after it was put away is
   * not sent back to a place it already went to (it starts at its kept place). */
  readonly gone: (file: string) => number;
  readonly went: (file: string, n: number) => void;
  /** The pane's tab in front, with a document's only while its tab is open. */
  readonly tab: PaneTab;
  /** The pane's tab pressed: in front, and a document's the most recent (fronted). */
  readonly show: (tab: PaneTab) => void;
};

/** The room's documents for `matter`. `pane` is the pane's tab in front and its setter; `reveal` shows the pane where
 * it is hidden. */
export function useRoomDocs(
  matter: MatterId | null,
  pane: { readonly tab: PaneTab; readonly setTab: (tab: PaneTab) => void },
  reveal: () => void,
): RoomDocs {
  const [all, setAll] = useState<ReadonlyMap<string, Held>>(new Map());
  const [expandedOf, setExpandedOf] = useState<{ matter: string; file: string } | null>(null);
  const places = useRef(new Map<string, unknown>());
  const presses = useRef(0);
  const revealing = useRef(reveal);
  useEffect(() => {
    revealing.current = reveal;
  }, [reveal]);
  const { setTab } = pane;
  const held = (matter === null ? undefined : all.get(matter)) ?? EMPTY;
  const preview = useCallback(
    (file: string, path: string, at?: Omit<OpenAt, "n">, into: MatterId | null = matter) => {
      const kind = previewOf(path);
      if (kind === null || into === null) return false;
      const name = path.slice(path.replace(/\\/g, "/").lastIndexOf("/") + 1);
      presses.current++;
      const tab: DocTab = {
        file,
        path,
        name,
        kind,
        at: at === undefined ? null : { ...at, n: presses.current },
      };
      setAll((now) => new Map(now).set(into, opened(now.get(into) ?? EMPTY, tab)));
      setTab(docTab(file));
      revealing.current();
      return true;
    },
    [matter, setTab],
  );
  const close = useCallback(
    (file: string) => {
      if (matter === null) return;
      const now = all.get(matter) ?? EMPTY;
      const { held: after, next } = closed(now, file);
      // the tab that comes to the front in its place is the most recent, as a press would make it
      const front = pane.tab === docTab(file) && next !== null ? fronted(after, next) : after;
      setAll((m) => new Map(m).set(matter, front));
      places.current.delete(file);
      given.current.delete(file);
      setExpandedOf((e) => (e?.file === file ? null : e));
      if (pane.tab === docTab(file)) setTab(next === null ? "papers" : docTab(next));
    },
    [matter, all, pane.tab, setTab],
  );
  const asked = fileOfTab(pane.tab);
  const front = asked !== null && held.tabs.some((t) => t.file === asked) ? asked : null;
  // the pane's tab pressed (in the row, or the overflow menu): a document's becomes the most recent in front
  const show = useCallback(
    (to: PaneTab) => {
      const file = fileOfTab(to);
      if (file !== null && matter !== null)
        setAll((now) => {
          const was = now.get(matter);
          const after = was === undefined ? was : fronted(was, file);
          return after === was || after === undefined ? now : new Map(now).set(matter, after);
        });
      setTab(to);
    },
    [matter, setTab],
  );
  const tab: PaneTab = asked !== null && front === null ? "papers" : pane.tab;
  const expanded =
    expandedOf !== null && expandedOf.matter === matter && expandedOf.file === front
      ? expandedOf.file
      : null;
  const setExpanded = useCallback(
    (file: string | null) =>
      setExpandedOf(file === null || matter === null ? null : { matter, file }),
    [matter],
  );
  const kept = useCallback((file: string) => places.current.get(file) ?? null, []);
  const given = useRef(new Map<string, number>());
  const gone = useCallback((file: string) => given.current.get(file) ?? 0, []);
  const went = useCallback((file: string, n: number) => {
    given.current.set(file, Math.max(n, given.current.get(file) ?? 0));
  }, []);
  const keep = useCallback((file: string, place: unknown) => {
    places.current.set(file, place);
  }, []);
  const live = useMemo(() => liveOf(held), [held]);
  return {
    tabs: held.tabs,
    front,
    expanded,
    live,
    preview,
    close,
    setExpanded,
    kept,
    keep,
    gone,
    went,
    tab,
    show,
  };
}
