// The room's part of interactive views, in the first load and small: which view stands beside the work as a tab of the
// right-hand pane, "View: <title>" beside "Papers" and a helper's tab (Open beside; room-pane.tsx), and the composer an
// `ask` from a view fills. The views' own code (the frame, the line under a
// view, the pane, the expanded view) is views-chunk.ts, loaded the first time an answer holds one, so an answer
// without a view pays nothing. The room makes one RoomViews (useRoomViews) and gives it to the work and the wall.
import { createContext, use, useEffect, useMemo, useSyncExternalStore } from "react";
import { late } from "@clauseo/components/lib/late.ts";
import type { MarkdownHost } from "@clauseo/components/markdown/host.ts";
import type { ViewStore } from "../../store/store.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId, StreamId, ViewEntry } from "../../transport/protocol.ts";
import type { PaneTab } from "../thread/helper-pane.ts";
import type { InteractiveViewEntry } from "./entry.ts";

/** The view beside: its stream and the store it reads (so the wall, outside the work's StoreContext, lists its
 * versions), its name, and the version chosen. */
export type Beside = {
  store: ViewStore;
  stream: StreamId;
  name: string;
  entry: InteractiveViewEntry;
  /** The press that opened it: closing the view's tab gives it the focus again. */
  from?: HTMLElement | null;
};

/** What an interactive view's parts reach in the room. */
export class RoomViews {
  readonly transport: HostTransport | null;
  /** The answers' host: a view's `open` and `link` go through it, as an answer's links do (open.ts). */
  readonly host: MarkdownHost;
  #beside: Beside | null = null;
  #compose: ((text: string) => void) | null = null;
  #onOpen: (() => void) | null = null;
  readonly #listeners = new Set<() => void>();

  constructor(transport: HostTransport | null, host: MarkdownHost) {
    this.transport = transport;
    this.host = host;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  /** The view beside, or null for none. */
  readonly beside = (): Beside | null => this.#beside;

  /** Puts a view beside, its tab in front, showing the pane first if the lawyer hid it. */
  open(beside: Beside): void {
    this.#beside = beside;
    for (const l of this.#listeners) l();
    this.#onOpen?.();
  }

  /** No view beside: its tab goes. */
  close(): void {
    if (this.#beside === null) return;
    this.#beside = null;
    for (const l of this.#listeners) l();
  }

  /** The lawyer's close of the view's tab: the tab goes, and the press that opened it has the focus again. */
  closeAndReturn(): void {
    const from = this.#beside?.from;
    this.close();
    if (from?.isConnected === true) from.focus();
  }

  /** The composer's fill, while a conversation's work is mounted; gives back the call that forgets it. */
  setCompose(fill: (text: string) => void): () => void {
    this.#compose = fill;
    return () => {
      if (this.#compose === fill) this.#compose = null;
    };
  }

  /** Puts a view's words in the composer, never sending them. False where no composer is mounted. */
  compose(text: string): boolean {
    if (this.#compose === null) return false;
    this.#compose(text);
    return true;
  }

  /** What opening a view does in the room: the pane shown, the view's tab in front. */
  setOnOpen(onOpen: (() => void) | null): void {
    this.#onOpen = onOpen;
  }
}

export const RoomViewsContext = createContext<RoomViews | null>(null);

export const useRoomViews = (): RoomViews | null => use(RoomViewsContext);

const NO_VIEWS = { subscribe: () => () => {}, beside: (): Beside | null => null };

/** The view beside, live; null with no RoomViews (a part rendered alone). */
export function useBeside(views: RoomViews | null): Beside | null {
  const v = views ?? NO_VIEWS;
  return useSyncExternalStore(v.subscribe, v.beside, v.beside);
}

/** The room's RoomViews, one per transport and answers' host, the view beside, and the pane's tab in front: the
 * view's only while one is beside. Opening a view shows the pane (`papers`, the room's toggle) and puts its tab in
 * front (`pane`, the helper pane's tab, thread/helper-pane.ts); the view beside closes when the matter changes. */
export function useRoomViewsOf(
  transport: HostTransport,
  host: MarkdownHost,
  matter: MatterId | null,
  papers: { shown: boolean; onToggle: () => void },
  pane: { tab: PaneTab; setTab: (tab: PaneTab) => void },
): { views: RoomViews; beside: Beside | null; tab: PaneTab } {
  const views = useMemo(() => new RoomViews(transport, host), [transport, host]);
  const { shown, onToggle } = papers;
  const { setTab } = pane;
  useEffect(
    () =>
      views.setOnOpen(() => {
        if (!shown) onToggle();
        setTab("view");
      }),
    [views, shown, onToggle, setTab],
  );
  useEffect(() => () => views.close(), [views, matter]);
  const beside = useBeside(views);
  return { views, beside, tab: pane.tab === "view" && beside === null ? "papers" : pane.tab };
}

type ViewsChunk = typeof import("./views-chunk.ts");

/** The views' chunk and its sheet, loaded once; a load that failed is tried again at the next view. */
let chunk: Promise<ViewsChunk> | null = null;
export function loadViews(): Promise<ViewsChunk> {
  chunk ??= import("./views-chunk.ts")
    .then(async (m) => {
      await m.loadSheet();
      return m;
    })
    .catch((error: unknown) => {
      chunk = null;
      throw error;
    });
  return late(chunk);
}

/** Forgets the pages the views read, once their conversation has gone (thread/work.tsx); nothing where no view was
 * ever shown, as the chunk never loaded. */
export function forgetViewPages(): void {
  void chunk?.then(
    (m) => m.forgetPages(),
    () => {},
  );
}

/** The interactive view an entry holds, or undefined. */
export const viewOf = (entry: ViewEntry | undefined): InteractiveViewEntry | undefined =>
  entry?.interactive_view;
