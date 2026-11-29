// The room's part of interactive views, in the first load and small: which view stands beside the work in the wall's
// place (Open beside), and the composer an `ask` from a view fills. The views' own code (the frame, the line under a
// view, the pane, the expanded view) is views-chunk.ts, loaded the first time an answer holds one, so an answer
// without a view pays nothing. The room makes one RoomViews (useRoomViews) and gives it to the work and the wall.
import { createContext, use, useEffect, useMemo } from "react";
import { late } from "@clauseo/components/lib/late.ts";
import type { MarkdownHost } from "@clauseo/components/markdown/host.ts";
import type { ViewStore } from "../../store/store.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId, StreamId, ViewEntry } from "../../transport/protocol.ts";
import type { InteractiveViewEntry } from "./entry.ts";

/** The view beside: its stream and the store it reads (so the wall, outside the work's StoreContext, lists its
 * versions), its name, and the version chosen. */
export type Beside = {
  store: ViewStore;
  stream: StreamId;
  name: string;
  entry: InteractiveViewEntry;
  /** The press that opened it: Back gives it the focus again. */
  from?: HTMLElement | null;
};

/** What an interactive view's parts reach in the room. */
export class RoomViews {
  readonly transport: HostTransport | null;
  /** The answers' host: a view's `open` and `link` go through it, as an answer's links do (open.ts). */
  readonly host: MarkdownHost;
  #beside: Beside | null = null;
  #compose: ((text: string) => void) | null = null;
  #showPapers: (() => void) | null = null;
  readonly #listeners = new Set<() => void>();

  constructor(transport: HostTransport | null, host: MarkdownHost) {
    this.transport = transport;
    this.host = host;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  /** The view beside, or null for the wall. */
  readonly beside = (): Beside | null => this.#beside;

  /** Puts a view beside, showing the papers' panel first if the lawyer hid it. */
  open(beside: Beside): void {
    this.#showPapers?.();
    this.#beside = beside;
    for (const l of this.#listeners) l();
  }

  /** The wall again. */
  close(): void {
    if (this.#beside === null) return;
    this.#beside = null;
    for (const l of this.#listeners) l();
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

  /** How the papers' panel is shown when hidden: the room's toggle, while the panel is hidden. */
  setShowPapers(show: (() => void) | null): void {
    this.#showPapers = show;
  }
}

export const RoomViewsContext = createContext<RoomViews | null>(null);

export const useRoomViews = (): RoomViews | null => use(RoomViewsContext);

/** The room's RoomViews, one per transport and answers' host; the view beside closes when the matter changes. */
export function useRoomViewsOf(
  transport: HostTransport,
  host: MarkdownHost,
  matter: MatterId | null,
  papers: { shown: boolean; onToggle: () => void },
): RoomViews {
  const views = useMemo(() => new RoomViews(transport, host), [transport, host]);
  const { shown, onToggle } = papers;
  useEffect(() => views.setShowPapers(shown ? null : onToggle), [views, shown, onToggle]);
  useEffect(() => () => views.close(), [views, matter]);
  return views;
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
