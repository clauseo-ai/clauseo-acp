import { expect, test } from "vitest";
import { browserOrigin, schemeFeed, type BrowserPanel } from "./browser-feed.ts";

const panel = (thread: string): BrowserPanel => ({
  thread,
  running: true,
  holder: "agent",
  needs: false,
  asked: null,
  tabs: [],
  watched: "",
  dialog: null,
  frame: 0,
});

test("the address is the scheme itself on a Mac and its https host on Windows", () => {
  expect(browserOrigin("mac")).toBe("clauseo-browser://localhost");
  expect(browserOrigin("windows")).toBe("https://clauseo-browser.localhost");
});

test("the state poll answers at each new version and asks after the last one it saw", async () => {
  const asked: string[] = [];
  const answers = [
    { v: 3, panels: [panel("a")] },
    { v: 4, panels: [panel("a"), panel("b")] },
  ];
  let release = () => {};
  const last = new Promise<void>((done) => (release = done));
  const fetcher = ((url: string) => {
    asked.push(url);
    const next = answers.shift();
    if (next === undefined) return last.then(() => Promise.reject(new Error("stopped")));
    return Promise.resolve(new Response(JSON.stringify(next)));
  }) as typeof fetch;
  const seen: number[] = [];
  const stop = schemeFeed("clauseo-browser://localhost", fetcher).panels((p) =>
    seen.push(p.length),
  );
  await expect.poll(() => seen).toEqual([1, 2]);
  expect(asked.slice(0, 3)).toEqual([
    "clauseo-browser://localhost/state?after=0",
    "clauseo-browser://localhost/state?after=3",
    "clauseo-browser://localhost/state?after=4",
  ]);
  stop();
  release();
});

test("input waiting while a batch is on its way goes next, in order, as one batch", async () => {
  const bodies: string[] = [];
  let answer = () => {};
  const fetcher = ((_url: string, init?: RequestInit) => {
    bodies.push(typeof init?.body === "string" ? init.body : "");
    return new Promise<Response>(
      (done) => (answer = () => done(new Response(null, { status: 204 }))),
    );
  }) as typeof fetch;
  const feed = schemeFeed("clauseo-browser://localhost", fetcher);
  feed.input("t", [{ t: "text", text: "a" }]);
  feed.input("t", [{ t: "text", text: "b" }]);
  feed.input("t", [{ t: "text", text: "c" }]);
  expect(bodies).toEqual(['{"input":[{"t":"text","text":"a"}]}']);
  answer();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toBe('{"input":[{"t":"text","text":"b"},{"t":"text","text":"c"}]}');
});
