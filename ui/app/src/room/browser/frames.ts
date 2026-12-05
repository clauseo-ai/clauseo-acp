// One thread's pictures of its page, shared (decision record 0065): the Browser tab, the full-window browser and the
// request's card in the conversation each draw them, from one long poll per thread rather than one each, and each
// frame is decoded once, however many draw it. The browser casts only while a window watches, so the thread is watched
// while anything listens and the window is in view, and unwatched when the last listener goes or the window is hidden.
import type { BrowserFeed, FrameMeta } from "../../transport/browser-feed.ts";

/** One decoded frame: its metadata and its picture, kept until the next frame takes its place. */
export type Picture = { readonly meta: FrameMeta; readonly bitmap: ImageBitmap };

type Fanout = {
  readonly listeners: Set<(picture: Picture) => void>;
  stop: (() => void) | null;
  /** The latest picture, for a listener that joins between frames. */
  last: Picture | null;
};

const byFeed = new WeakMap<BrowserFeed, Map<string, Fanout>>();

/** Calls `on` with `thread`'s latest picture now, if there is one, and with each new one, until the returned stop. A
 * picture is only good during the call: the next frame closes it. `decode` is the page's createImageBitmap but in
 * tests. */
export function listenFrames(
  feed: BrowserFeed,
  thread: string,
  on: (picture: Picture) => void,
  decode: (image: Blob) => Promise<ImageBitmap> = (image) => createImageBitmap(image),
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
    let decoding = Promise.resolve();
    let stopped = false;
    const stopFrames = feed.frames(thread, (frame) => {
      decoding = decoding
        .then(async () => {
          const bitmap = await decode(frame.image);
          if (stopped) return bitmap.close();
          const picture = { meta: frame.meta, bitmap };
          shared.last?.bitmap.close();
          shared.last = picture;
          for (const listener of shared.listeners) listener(picture);
        })
        // a frame that would not decode is skipped; the next one draws
        .catch(() => {});
    });
    const watch = (watching: boolean) => void feed.send(thread, { watch: watching });
    const onShown = () => watch(document.visibilityState === "visible");
    watch(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onShown);
    shared.stop = () => {
      stopped = true;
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
    shared.last?.bitmap.close();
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
