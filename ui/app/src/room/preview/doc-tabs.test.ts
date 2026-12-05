// The open documents' tabs (doc-tabs.ts): opening adds a tab or brings it up with its new place to go, past MAX_TABS
// the one longest out of the front goes, closing brings the neighbour to the front, only the LIVE most recent stay
// drawn, and a paper's version follows its size and time on the wall.
import { describe, expect, test } from "vitest";
import type { ListedPapers } from "../open.ts";
import {
  fronted,
  closed,
  docTab,
  fileOfTab,
  liveOf,
  LIVE,
  MAX_TABS,
  opened,
  versionOf,
  type DocTab,
} from "./doc-tabs.ts";

const tab = (file: string, n = 0): DocTab => ({
  file,
  path: `${file}.pdf`,
  name: `${file}.pdf`,
  kind: "pdf",
  at: n === 0 ? null : { n, page: n },
});
const EMPTY = { tabs: [], recent: [] };

describe("opening", () => {
  test("adds a tab at the end and brings it to the front", () => {
    const held = opened(opened(EMPTY, tab("a")), tab("b"));
    expect(held.tabs.map((t) => t.file)).toEqual(["a", "b"]);
    expect(held.recent).toEqual(["b", "a"]);
  });

  test("an open tab stays where it stands and takes the new place to go", () => {
    const held = opened(opened(opened(EMPTY, tab("a")), tab("b")), tab("a", 6));
    expect(held.tabs.map((t) => t.file)).toEqual(["a", "b"]);
    expect(held.tabs[0]?.at).toEqual({ n: 6, page: 6 });
    expect(held.recent).toEqual(["a", "b"]);
  });

  test(`past ${MAX_TABS} tabs the one longest out of the front goes`, () => {
    let held = opened(EMPTY, tab("first"));
    for (let i = 1; i < MAX_TABS; i++) held = opened(held, tab(`t${i}`));
    held = opened(held, tab("first"));
    held = opened(held, tab("one-more"));
    expect(held.tabs).toHaveLength(MAX_TABS);
    expect(held.tabs.some((t) => t.file === "t1")).toBe(false);
    expect(held.tabs.some((t) => t.file === "first")).toBe(true);
  });
});

describe("closing", () => {
  const three = opened(opened(opened(EMPTY, tab("a")), tab("b")), tab("c"));

  test("brings the tab after it to the front, else the one before", () => {
    expect(closed(three, "b").next).toBe("c");
    expect(closed(three, "c").next).toBe("b");
    expect(closed(closed(closed(three, "a").held, "b").held, "c").next).toBeNull();
  });

  test("a file with no tab changes nothing", () => {
    expect(closed(three, "z")).toEqual({ held: three, next: null });
  });
});

test(`only the ${LIVE} most recently in front stay drawn`, () => {
  let held = opened(EMPTY, tab("a"));
  for (const f of ["b", "c", "d"]) held = opened(held, tab(f));
  expect([...liveOf(held)].sort()).toEqual(["b", "c", "d"]);
});

test("a tab brought to the front by its press, not a paper's, is the most recent and stays drawn", () => {
  let held = opened(EMPTY, tab("a"));
  for (const f of ["b", "c", "d"]) held = opened(held, tab(f));
  // "a" is out of the drawn three; its tab pressed in the row brings it back in, and "b" goes out
  held = fronted(held, "a");
  expect([...liveOf(held)].sort()).toEqual(["a", "c", "d"]);
  expect(fronted(held, "a")).toBe(held);
  expect(fronted(held, "z")).toBe(held);
});

test("a pane tab names its file", () => {
  expect(fileOfTab(docTab("0198"))).toBe("0198");
  expect(fileOfTab("papers")).toBeNull();
});

test("a paper's version is its size and time, or gone when the wall no longer lists it", () => {
  const listed = {
    matter: "m",
    papers: { papers: [{ file: "f1", path: "a.pdf", size: 10, modified: 99 }] },
  } as unknown as ListedPapers;
  expect(versionOf(listed, "f1")).toBe("10-99");
  expect(versionOf(listed, "f2")).toBe("gone");
  expect(versionOf(null, "f1")).toBe("gone");
});
