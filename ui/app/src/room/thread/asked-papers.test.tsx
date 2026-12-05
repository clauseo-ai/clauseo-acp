// @vitest-environment happy-dom
// A sent question's papers as chips (asked-papers.ts, asked-papers.tsx): each `@` token the composer wrote for an
// attached document is that document's chip in the question's words, and its "Attached" line goes; an `@` word that
// names no attached document, or one typed against, stays as written, and a document the words don't name keeps its
// line.
import { afterEach, expect, test } from "vitest";
import { header, reset, userMessage } from "../../testing/stream-script.ts";
import type { ContentBlock, ViewEntry } from "../../transport/protocol.ts";
import { askedRuns } from "./asked-papers.ts";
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
