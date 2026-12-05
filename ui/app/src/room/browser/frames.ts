// One thread's pictures of its page, shared (decision record 0065): the Browser tab, the full-window browser and the
// request's card in the conversation each draw them, from one long poll per thread rather than one each. The browser
// casts only while a window watches, so the thread is watched while anything listens and the window is in view, and
// unwatched when the last listener goes or the window is hidden.
import type { BrowserFeed, BrowserFrame } from "../../transport/browser-feed.ts";

type Fanout = {
  readonly listeners: Set<(frame: BrowserFrame) => void>;
  stop: (() => void) | null;
  /** The latest frame, for a listener that joins between frames. */
  last: BrowserFrame | null;
};

const byFeed = new WeakMap<BrowserFeed, Map<string, Fanout>>();

/** Calls `on` with `thread`'s latest frame now, if there is one, and with each new one, until the returned stop. */
export function listenFrames(
  feed: BrowserFeed,
  thread: string,
  on: (frame: BrowserFrame) => void,
): () => void {
  let threads = byFeed.get(feed);
  if (threads === undefined) {
    threads = new Map();
    byFeed.set(feed, threads);
  }
  let fan = threads.get(thread);
  if (fan === undefined) {
    fan = { listeners: new Set(), stop: null, last: null };
    threads.set(thread, fan);
  }
  const shared = fan;
  shared.listeners.add(on);
  if (shared.last !== null) on(shared.last);
  if (shared.stop === null) {
    const stopFrames = feed.frames(thread, (frame) => {
      shared.last = frame;
      for (const listener of shared.listeners) listener(frame);
    });
    const watch = (watching: boolean) => void feed.send(thread, { watch: watching });
    const onShown = () => watch(document.visibilityState === "visible");
    watch(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onShown);
    shared.stop = () => {
      stopFrames();
      document.removeEventListener("visibilitychange", onShown);
      watch(false);
    };
  }
  return () => {
    shared.listeners.delete(on);
    if (shared.listeners.size > 0) return;
    shared.stop?.();
    shared.stop = null;
    shared.last = null;
    threads.delete(thread);
  };
}

export type Size = { readonly w: number; readonly h: number };

/** The largest size of `picture`'s proportions within `room`. */
export const fitted = (picture: Size, room: Size): Size => {
  const scale = Math.min(room.w / picture.w, room.h / picture.h);
  return { w: Math.floor(picture.w * scale), h: Math.floor(picture.h * scale) };
};
