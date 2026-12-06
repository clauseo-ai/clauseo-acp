// @vitest-environment happy-dom
// A sent question's papers as chips (asked-papers.ts, asked-papers.tsx): each `@` token the composer wrote for an
// attached document is that document's chip in the question's words, and its "Attached" line goes; an `@` word that
// names no attached document, or one typed against, stays as written, and a document the words don't name keeps its
// line. A token names the document at its own path in the matter, never a deeper one; while the fold may hide a chip,
// every paper keeps its line.
import { act } from "react";
import { afterEach, expect, test } from "vitest";
import { header, reset, userMessage } from "../../testing/stream-script.ts";
import type { ContentBlock, ViewEntry } from "../../transport/protocol.ts";
import { quoteText } from "@clauseo/components/clauseo/quote-text.ts";
import { askedRuns, pinnedOf } from "./asked-papers.ts";
import { mountRoom, type Harness } from "./harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

const link = (path: string): ContentBlock => ({
  resource_link: {
    uri: `file:///Users/mehra/Matters/Sharma/${path.split("/").map(encodeURIComponent).join("/")}`,
    name: path.slice(path.lastIndexOf("/") + 1),
  },
});

test("each @ token of an attached document is its chip; any other @ word stays as written", () => {
  const content = [
    link("Lease deed.pdf"),
    link("Pleadings/Notice.pdf"),
    link("Rent receipts.xlsx"),
  ];
  const text =
    'compare @"Lease deed.pdf" with @Pleadings/Notice.pdf and @"Lease deed.pdf"x, @someone';
  const { runs, drawn } = askedRuns(text, content);
  expect(runs).toEqual([
    { text: "compare " },
    { paper: { path: "Lease deed.pdf", name: "Lease deed.pdf" } },
    { text: " with " },
    { paper: { path: "Pleadings/Notice.pdf", name: "Notice.pdf" } },
    { text: ' and @"Lease deed.pdf"x, @someone' },
  ]);
  // the receipts the words don't name keep their line
  expect([...drawn].sort((a, b) => a - b)).toEqual([0, 1]);
  expect(askedRuns("no papers here", content)).toEqual({
    runs: [{ text: "no papers here" }],
    drawn: new Set(),
  });
});

test("the sent question shows its papers as chips in its words, with no Attached line for them", async () => {
  const q = userMessage(10, 1, '@"Lease deed.pdf" does the notice give enough time?');
  const entry: ViewEntry = {
    user_message: {
      ...q.user_message!,
      content: [...q.user_message!.content, link("Lease deed.pdf"), link("Notes.docx")],
    },
  };
  h = await mountRoom();
  h.deliver([reset([entry], header())]);
  await h.settle();
  const chips = h.all("asked-paper");
  expect(chips).toHaveLength(1);
  expect(chips[0]?.getAttribute("title")).toBe("Lease deed.pdf");
  expect(chips[0]?.textContent).toBe("Document, Lease deed.pdfLease deed.pdf");
  const question = h.one("message-user")!;
  expect(question.textContent).not.toContain('@"');
  // the names in the Attached lines are isolated (content.ts): Notes.docx keeps its line, the Lease deed has none
  expect(question.textContent).toMatch(/Attached: \u2068Notes\.docx\u2069/u);
  expect(question.textContent).not.toMatch(/Attached: \u2068Lease deed/u);
});

test("a token names the document at its own path in the matter, never a deeper one whose path ends the same", () => {
  // the deeper Notice.pdf first, as a find by path end would take it for both
  const content = [link("Pleadings/Notice.pdf"), link("Notice.pdf")];
  const text = "@Pleadings/Notice.pdf and @Notice.pdf";
  for (const folder of [null, "Matters/Sharma", "/Users/mehra/Matters/Sharma"]) {
    const { drawn } = askedRuns(text, content, folder);
    expect([...drawn].sort((a, b) => a - b)).toEqual([0, 1]);
  }
  // with the matter's folder known, a token names only the document at that path: the deeper one keeps its line
  expect(askedRuns("@Notice.pdf", [link("Pleadings/Notice.pdf")], "Matters/Sharma").drawn).toEqual(
    new Set(),
  );
  // a folder written another way than the links (a link elsewhere): the nearest by path end
  expect(askedRuns("@Notice.pdf", content, "Elsewhere/Other").drawn).toEqual(new Set([1]));
});

test("while the fold may hide a paper's chip, every paper keeps its Attached line; Show all draws the chips", async () => {
  const filler = "The tenant says the notice came late and the deposit is held back. ".repeat(80);
  const q = userMessage(10, 1, `${filler}@"Lease deed.pdf" does the notice give enough time?`);
  const entry: ViewEntry = {
    user_message: {
      ...q.user_message!,
      content: [...q.user_message!.content, link("Lease deed.pdf")],
    },
  };
  h = await mountRoom();
  h.deliver([reset([entry], header())]);
  await h.settle();
  const question = () => h!.one("message-user")!;
  // folded, the paper is past the words drawn: its line stands
  expect(h.all("asked-paper")).toHaveLength(0);
  expect(question().textContent).toMatch(/Attached: ⁨Lease deed\.pdf⁩/u);
  const toggle = question().querySelector<HTMLButtonElement>(".asked-fold");
  await act(async () => toggle?.click());
  await h.settle();
  expect(h.all("asked-paper")).toHaveLength(1);
  expect(question().textContent).not.toMatch(/Attached: ⁨Lease deed/u);
});

test("quotes from a document at the question's head are each its chip; one inside the words stays as written", () => {
  const quote = '\u2063From page 6 of "Leases/Lease deed.pdf":\n> not less than\n> two months';
  const word = '\u2063From "Reply.docx":\n> the bank\'s letter';
  const text = `${quote}\n\n${word}\n\nIs this @"Lease deed.pdf" right?\n\n${word}`;
  const { runs } = askedRuns(text, [link("Lease deed.pdf")]);
  expect(runs).toEqual([
    { quote: { path: "Leases/Lease deed.pdf", page: 6, words: "not less than\ntwo months" } },
    { quote: { path: "Reply.docx", words: "the bank's letter" } },
    { text: "Is this " },
    { paper: { path: "Lease deed.pdf", name: "Lease deed.pdf" } },
    { text: ` right?\n\n${word}` },
  ]);
  // a head not followed by the composer's gap is the lawyer's own words
  expect(askedRuns(`${word}\nand more`, []).runs).toEqual([{ text: `${word}\nand more` }]);
  expect(askedRuns("", []).runs).toEqual([{ text: "" }]);
  // the same form without the app's mark (typed, or sent before quotes had it) is words
  const typed = 'From "Reply.docx":\n> the bank\'s letter';
  expect(askedRuns(`${typed}\n\nWhy?`, []).runs).toEqual([{ text: `${typed}\n\nWhy?` }]);
});

test("a quote the fold cut short is words, not a chip that would open a cut passage", () => {
  const quote = '\u2063From page 6 of "Lease deed.pdf":\n> not less than two mon';
  expect(askedRuns(quote, [], null, false).runs).toEqual([{ text: quote }]);
  // shown whole, it is the chip
  expect(askedRuns(quote, [], null, true).runs).toEqual([
    { quote: { path: "Lease deed.pdf", page: 6, words: "not less than two mon" } },
  ]);
});

test("the pinned question is the question after the quotes, or the first quote's file and words; never their written form", () => {
  const quote = quoteText({ path: "Deals/Supply Agreement.docx", words: "5. Termination." }) ?? "";
  expect(pinnedOf(`${quote}\n\nCan either side end it early?`)).toBe(
    "Can either side end it early?",
  );
  expect(pinnedOf(quote)).toBe("Supply Agreement.docx · “5. Termination.”");
  expect(pinnedOf("No quote here.")).toBe("No quote here.");
});
