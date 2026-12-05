// @vitest-environment happy-dom
// One thread's pictures, shared (frames.ts): two listeners take one poll and one watch; one that joins later gets the
// latest frame at once; the last one's stop ends the poll and unwatches. And the fit the full-window page takes.
import { expect, test } from "vitest";
import type { BrowserAsk, BrowserFeed, BrowserFrame } from "../../transport/browser-feed.ts";
import { fitted, listenFrames } from "./frames.ts";

const FRAME: BrowserFrame = {
  meta: { seq: 1, dw: 1280, dh: 720, ps: 1, tab: "T1" },
  image: new Blob([]),
};

test("listeners share one poll and one watch, a late one gets the latest frame, the last stop unwatches", () => {
  const asks: BrowserAsk[] = [];
  let polls = 0;
  let stopped = 0;
  let push: (frame: BrowserFrame) => void = () => {};
  const feed: BrowserFeed = {
    panels: () => () => {},
    frames: (_thread, on) => {
      polls += 1;
      push = on;
      return () => (stopped += 1);
    },
    send: (_thread, ask) => {
      asks.push(ask);
      return Promise.resolve(true);
    },
    input: () => {},
  };
  const first: BrowserFrame[] = [];
  const late: BrowserFrame[] = [];
  const stopFirst = listenFrames(feed, "t1", (f) => first.push(f));
  push(FRAME);
  const stopLate = listenFrames(feed, "t1", (f) => late.push(f));
  expect(polls).toBe(1);
  expect(asks).toEqual([{ watch: true }]);
  expect(first).toEqual([FRAME]);
  expect(late).toEqual([FRAME]);
  stopFirst();
  expect(stopped).toBe(0);
  stopLate();
  expect(stopped).toBe(1);
  expect(asks.at(-1)).toEqual({ watch: false });
});

test("the page fits the box at its own proportions", () => {
  expect(fitted({ w: 1280, h: 720 }, { w: 640, h: 720 })).toEqual({ w: 640, h: 360 });
  expect(fitted({ w: 1280, h: 720 }, { w: 2000, h: 900 })).toEqual({ w: 1600, h: 900 });
  expect(fitted({ w: 900, h: 1200 }, { w: 900, h: 1200 })).toEqual({ w: 900, h: 1200 });
});
