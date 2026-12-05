// @vitest-environment happy-dom
// One thread's pictures, shared (frames.ts): two listeners take one poll and one watch; one that joins later gets the
// latest frame at once; each frame is decoded once, and the one before it closed; the last one's stop ends the poll,
// unwatches and closes the last picture. And the fit the full-window page takes.
import { expect, test } from "vitest";
import type { BrowserAsk, BrowserFeed, BrowserFrame } from "../../transport/browser-feed.ts";
import { fitted, listenFrames, type Picture } from "./frames.ts";

const FRAME: BrowserFrame = {
  meta: { seq: 1, dw: 1280, dh: 720, ps: 1, tab: "T1" },
  image: new Blob([]),
};

test("listeners share one poll, one watch and one decode; a late one gets the latest; the last stop unwatches", async () => {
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
  const closed: number[] = [];
  let decoded = 0;
  const decode = () => {
    const n = (decoded += 1);
    return Promise.resolve({ width: 1, height: 1, close: () => closed.push(n) } as ImageBitmap);
  };
  const settle = () => new Promise((done) => setTimeout(done, 0));
  const first: Picture[] = [];
  const late: Picture[] = [];
  const stopFirst = listenFrames(feed, "t1", (p) => first.push(p), decode);
  push(FRAME);
  await settle();
  const stopLate = listenFrames(feed, "t1", (p) => late.push(p), decode);
  expect(polls).toBe(1);
  expect(asks).toEqual([{ watch: true }]);
  expect(first.map((p) => p.meta)).toEqual([FRAME.meta]);
  expect(late).toEqual(first);
  push(FRAME);
  await settle();
  expect(decoded).toBe(2);
  expect(closed).toEqual([1]);
  stopFirst();
  expect(stopped).toBe(0);
  stopLate();
  expect(stopped).toBe(1);
  expect(asks.at(-1)).toEqual({ watch: false });
  expect(closed).toEqual([1, 2]);
});

test("the page fits the box at its own proportions", () => {
  expect(fitted({ w: 1280, h: 720 }, { w: 640, h: 720 })).toEqual({ w: 640, h: 360 });
  expect(fitted({ w: 1280, h: 720 }, { w: 2000, h: 900 })).toEqual({ w: 1600, h: 900 });
  expect(fitted({ w: 900, h: 1200 }, { w: 900, h: 1200 })).toEqual({ w: 900, h: 1200 });
});
