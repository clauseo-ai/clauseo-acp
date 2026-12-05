// @vitest-environment happy-dom
// An answer's marks over a PDF (marks.ts), on a stage stood in for by pages of words: a passage counts as found only
// where its words stand on the page its link names (a page that lacks them is "missing", for the caller to mark as a
// find would); with no page named, the first page holding them; and a set overtaken by a later one, or by a clear,
// answers "superseded" so the caller never moves the reader for it.
import { expect, test } from "vitest";
import { MarkLayer, type MarkStage } from "./marks.ts";

function stage(
  pages: string[],
  slow: Promise<void> = Promise.resolve(),
): MarkStage & { went: number[] } {
  const went: number[] = [];
  const box = document.createElement("div");
  return {
    box,
    pages: pages.length,
    pageBox: () => null,
    textOf: async (page) => {
      await slow;
      return pages[page - 1] ?? "";
    },
    goToPage: (page) => void went.push(page),
    went,
  };
}

const PAGES = [
  "The rent is due monthly.",
  "Either party may end this Lease by giving two months' notice.",
];

test("a passage counts only where its words stand on the page its link names", async () => {
  const s = stage(PAGES);
  const layer = new MarkLayer(
    s,
    () => {},
    (n) => `${n}`,
  );
  expect(await layer.set([{ n: 1, page: 2, words: "two months’ notice" }], 1, true)).toBe("found");
  expect(s.went).toEqual([2]);
  // the page named does not hold the words: missing, and the reader is not taken there by the layer
  expect(await layer.set([{ n: 1, page: 1, words: "two months' notice" }], 1, true)).toBe(
    "missing",
  );
  expect(s.went).toEqual([2]);
  // no page named: the first that holds them
  expect(await layer.set([{ n: 1, words: "rent is due" }], 1, true)).toBe("found");
  expect(s.went).toEqual([2, 1]);
});

test("a set overtaken by a later one, or by a clear, is superseded and moves nothing", async () => {
  let go = () => {};
  const slow = new Promise<void>((resolve) => {
    go = resolve;
  });
  const s = stage(PAGES, slow);
  const layer = new MarkLayer(
    s,
    () => {},
    (n) => `${n}`,
  );
  const first = layer.set([{ n: 1, page: 2, words: "two months" }], 1, true);
  layer.clear();
  go();
  expect(await first).toBe("superseded");
  expect(s.went).toEqual([]);
});
