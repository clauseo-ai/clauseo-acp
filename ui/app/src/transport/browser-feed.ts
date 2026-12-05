// The browser panel's feed (decision record 0065): the agent's hidden browser, as the host's panel hub serves it on
// the desktop's private address `clauseo-browser` (crates/desktop/src/browser_scheme.rs), never on the window's
// Channel. Three things: every panel's state (a long poll that answers at each change), one thread's frames (a long
// poll per frame, so a slow page drawing slows the frames instead of queueing them), and the lawyer's asks (one POST
// each; input events batched while one is on its way, in order). Nothing here is stored or logged.
import type { Platform } from "@clauseo/components/lib/display.ts";

export type BrowserTab = { readonly id: string; readonly title: string; readonly url: string };

export type BrowserDialog = {
  readonly kind: "alert" | "confirm" | "prompt" | "beforeunload";
  readonly message: string;
  readonly default: string;
};

/** One session's panel, as the hub keeps it (crates/host/src/browser_panel/hub.rs `clean`). */
export type BrowserPanel = {
  readonly thread: string;
  readonly running: boolean;
  readonly holder: "agent" | "lawyer";
  /** The agent asked for the lawyer, or the page raised a question the agent cannot answer. */
  readonly needs: boolean;
  /** What the agent asked the lawyer to do, in its words. */
  readonly asked: string | null;
  readonly tabs: readonly BrowserTab[];
  readonly watched: string;
  readonly dialog: BrowserDialog | null;
  /** The latest frame's number. */
  readonly frame: number;
};

/** A frame's metadata: the page's size in CSS pixels, its scale, and its number. */
export type FrameMeta = {
  readonly seq: number;
  readonly dw: number;
  readonly dh: number;
  readonly ps: number;
  readonly tab: string;
};

export type BrowserFrame = { readonly meta: FrameMeta; readonly image: Blob };

/** One input event, as the guard reads it (crates/mcp/src/browser_guard/panel/input.rs). */
export type PanelInput =
  | {
      readonly t: "mouse";
      readonly type: "down" | "up" | "move" | "wheel";
      readonly x: number;
      readonly y: number;
      readonly button: "left" | "middle" | "right" | "none";
      readonly clicks: number;
      readonly buttons: number;
      readonly mods: number;
      readonly dx?: number;
      readonly dy?: number;
    }
  | {
      readonly t: "key";
      readonly type: "down" | "up";
      readonly key: string;
      readonly code: string;
      readonly keyCode: number;
      readonly text?: string;
      readonly mods: number;
      readonly loc: number;
    }
  | { readonly t: "text"; readonly text: string }
  | { readonly t: "compose"; readonly text: string; readonly start: number; readonly end: number };

/** One of the window's asks (the hub's `ASKS`). */
export type BrowserAsk =
  | { readonly watch: boolean }
  | { readonly take: Record<string, never> }
  | { readonly give: Record<string, never> }
  | { readonly tab: string }
  | { readonly dialog: { readonly accept: boolean; readonly text?: string } }
  | { readonly nav: "back" | "forward" | "reload" }
  /** Lay the watched page out at this size in CSS pixels, while the lawyer holds the browser over the window. */
  | { readonly size: { readonly w: number; readonly h: number } };

export interface BrowserFeed {
  /** Calls `on` with every panel now and at each change, until the returned stop. */
  panels(on: (panels: readonly BrowserPanel[]) => void): () => void;
  /** Calls `on` with each new frame of `thread`'s watched page, until the returned stop. */
  frames(thread: string, on: (frame: BrowserFrame) => void): () => void;
  /** Sends one ask, after the input queued before it; false when the host refused it or no browser is there. */
  send(thread: string, ask: BrowserAsk): Promise<boolean>;
  /** Queues input events for `thread`'s page; they go in order, batched while one batch is on its way. */
  input(thread: string, events: readonly PanelInput[]): void;
}

/** The address's origin: WebView2 reaches a custom scheme only as a host under localhost, in its https form; WebKit
 * takes the scheme itself (platform.ts's pageOrigin, for `clauseo-page`, is the same rule). */
export const browserOrigin = (platform: Platform): string =>
  platform === "windows" ? "https://clauseo-browser.localhost" : "clauseo-browser://localhost";

/** How long a failed poll waits before the next. */
const RETRY_MS = 1000;
/** The most events in one batch, and the most bytes of its JSON (the hub refuses an ask over 64 KiB). */
const MAX_BATCH = 200;
const MAX_BATCH_BYTES = 48 * 1024;
/** A frame poll answered with no frame sooner than this waits before the next, so it never spins. */
const QUICK_MS = 1000;

/** One thing waiting to go to a thread's guard, in order: an input event, or an ask and who waits on it. */
type Queued =
  | { readonly event: PanelInput }
  | { readonly ask: BrowserAsk; readonly done: (sent: boolean) => void };

/** The feed over the desktop's address at `origin`. `fetcher` is the page's `fetch` but in tests. */
export function schemeFeed(
  origin: string,
  fetcher: typeof fetch = (...a) => fetch(...a),
): BrowserFeed {
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  // one queue per thread for asks and input alike, so Hand back never overtakes the last keys typed
  const queues = new Map<string, { items: Queued[]; sending: boolean }>();
  const bytes = new TextEncoder();
  const post = (thread: string, ask: unknown) =>
    fetcher(`${origin}/send?thread=${encodeURIComponent(thread)}`, {
      method: "POST",
      // text/plain keeps it a simple request: no preflight on a custom scheme
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(ask),
    }).then(
      (answer) => answer.status === 204,
      () => false,
    );
  const flush = (thread: string) => {
    const queue = queues.get(thread);
    const head = queue?.items[0];
    if (queue === undefined || queue.sending || head === undefined) return;
    queue.sending = true;
    const next = () => {
      queue.sending = false;
      flush(thread);
    };
    if ("ask" in head) {
      queue.items.shift();
      void post(thread, head.ask).then((sent) => {
        head.done(sent);
        next();
      });
      return;
    }
    const batch: PanelInput[] = [];
    let size = 0;
    for (const item of queue.items) {
      if (!("event" in item) || batch.length >= MAX_BATCH) break;
      const weight = bytes.encode(JSON.stringify(item.event)).length + 1;
      if (batch.length > 0 && size + weight > MAX_BATCH_BYTES) break;
      batch.push(item.event);
      size += weight;
    }
    queue.items.splice(0, batch.length);
    void post(thread, { input: batch }).then(next);
  };
  const enqueue = (thread: string, items: Queued[]) => {
    let queue = queues.get(thread);
    if (queue === undefined) {
      queue = { items: [], sending: false };
      queues.set(thread, queue);
    }
    queue.items.push(...items);
    flush(thread);
  };
  return {
    panels(on) {
      let stopped = false;
      const abort = new AbortController();
      void (async () => {
        let after = -1;
        while (!stopped) {
          try {
            const answer = await fetcher(`${origin}/state?after=${Math.max(after, 0)}`, {
              signal: abort.signal,
            });
            const body = (await answer.json()) as { v: number; panels: BrowserPanel[] };
            if (stopped) return;
            if (body.v !== after) {
              after = body.v;
              on(body.panels);
            }
          } catch {
            if (stopped) return;
            await pause(RETRY_MS);
          }
        }
      })();
      return () => {
        stopped = true;
        abort.abort();
      };
    },
    frames(thread, on) {
      let stopped = false;
      const abort = new AbortController();
      void (async () => {
        let after = 0;
        while (!stopped) {
          try {
            const url = `${origin}/frame?thread=${encodeURIComponent(thread)}&after=${after}`;
            const asked = performance.now();
            const answer = await fetcher(url, { signal: abort.signal });
            if (answer.status !== 200) {
              const quick = performance.now() - asked < QUICK_MS;
              if (answer.status !== 204 || quick) await pause(RETRY_MS);
              continue;
            }
            const meta = JSON.parse(answer.headers.get("x-frame") ?? "null") as FrameMeta | null;
            const image = await answer.blob();
            if (stopped || meta === null) continue;
            after = meta.seq;
            on({ meta, image });
          } catch {
            if (stopped) return;
            await pause(RETRY_MS);
          }
        }
      })();
      return () => {
        stopped = true;
        abort.abort();
      };
    },
    send: (thread, ask) => new Promise((done) => enqueue(thread, [{ ask, done }])),
    input: (thread, events) =>
      enqueue(
        thread,
        events.map((event) => ({ event })),
      ),
  };
}

/** A feed with no browser behind it: tests, the probe, a page outside the desktop. */
export const noBrowserFeed: BrowserFeed = {
  panels: () => () => {},
  frames: () => () => {},
  send: () => Promise.resolve(false),
  input: () => {},
};
