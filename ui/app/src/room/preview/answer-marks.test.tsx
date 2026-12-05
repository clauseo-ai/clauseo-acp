// @vitest-environment happy-dom
// An answer's marks (answer-marks.ts, open.ts, pdf/marks.ts): pressing an answer's link into a paper brings every link
// that answer makes into it, each passage numbered once in the order the answer first links it, the pressed one in
// hand; a link to another paper, in another answer or with no words brings no mark; a number pressed goes back to its
// sentence's link. The PDF view finds each passage in a page's text layer loosely, across the layer's items.
import { afterEach, expect, test, vi } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { AnswerHost, type PreviewPress } from "../open.ts";
import { loose } from "./pdf/match.ts";
import { rangeIn } from "./pdf/marks.ts";

afterEach(() => document.body.replaceChildren());

const PAPERS = {
  matter: MATTER,
  papers: {
    papers: [
      { file: "f-deed", path: "Lease deed.pdf", size: 1, modified: 0 },
      { file: "f-reply", path: "Reply.docx", size: 1, modified: 0 },
    ],
  },
} as never;

function answer(
  id: string,
  links: { path: string; page?: number; words?: string }[],
): HTMLElement[] {
  const row = document.createElement("div");
  row.dataset["entryId"] = id;
  const made = links.map(({ path, page, words }) => {
    const a = document.createElement("a");
    a.dataset["clauseo"] = "link";
    a.dataset["paper"] = path;
    if (page !== undefined) a.dataset["page"] = String(page);
    if (words !== undefined) a.dataset["words"] = words;
    a.tabIndex = 0;
    row.append(a);
    return a;
  });
  document.body.append(row);
  return made;
}

test("a press brings the answer's passages in the paper, numbered once each, the pressed one in hand", () => {
  const press = vi.fn<PreviewPress>(() => true);
  const host = new AnswerHost(new FakeTransport(), MATTER, null, null, press);
  host.show(PAPERS);
  const [first, other, again, pageOnly, second] = answer("e1", [
    { path: "Lease deed.pdf", page: 6, words: "not less than two months" },
    { path: "Reply.docx", words: "the bank" },
    { path: "Lease deed.pdf", page: 6, words: "Not less  than two months" },
    { path: "Lease deed.pdf", page: 2 },
    { path: "Lease deed.pdf", page: 9, words: "the deposit" },
  ]);
  answer("e2", [{ path: "Lease deed.pdf", page: 1, words: "another answer" }]);
  host.openPath("Lease deed.pdf", { page: 9, words: "the deposit" }, second);
  const at = press.mock.calls[0]?.[2];
  expect(press.mock.calls[0]?.slice(0, 2)).toEqual(["f-deed", "Lease deed.pdf"]);
  expect(at).toMatchObject({
    page: 9,
    words: "the deposit",
    hand: 2,
    marks: [
      { n: 1, page: 6, words: "not less than two months" },
      { n: 2, page: 9, words: "the deposit" },
    ],
  });
  // the repeat of passage 1 holds it in hand
  host.openPath("Lease deed.pdf", { page: 6, words: "x" }, again);
  expect(press.mock.calls[1]?.[2]).toMatchObject({ hand: 1 });
  // a link with no words, and one from outside an answer, bring no marks
  host.openPath("Lease deed.pdf", { page: 2 }, pageOnly);
  host.openPath("Lease deed.pdf", { page: 6, words: "x" });
  expect(press.mock.calls[2]?.[2]).toEqual({ page: 2 });
  expect(press.mock.calls[3]?.[2]).toEqual({ page: 6, words: "x" });
  // number 1 goes back to its first sentence's link
  const scrolled = vi.fn();
  first!.scrollIntoView = scrolled;
  expect(at?.onMark?.(1)).toBe(true);
  expect(scrolled).toHaveBeenCalledWith({ block: "center" });
  expect(document.activeElement).toBe(first);
  // another conversation open: the answer is off the page, and the way back says so, for the room to open it again
  first!.closest("[data-entry-id]")?.remove();
  expect(at?.onMark?.(1)).toBe(false);
  expect(other).toBeDefined();
});

test("a passage is found across the text layer's items, loosely; words not there are none", () => {
  const layer = document.createElement("div");
  for (const words of ["The Lessee shall give not ", "less than two", "months’ notice."]) {
    const span = document.createElement("span");
    span.textContent = words;
    layer.append(span);
  }
  document.body.append(layer);
  expect(rangeIn(layer, loose("not less than two months' notice"))?.toString()).toBe(
    "not less than twomonths’ notice",
  );
  expect(rangeIn(layer, loose("three months"))).toBeNull();
});
