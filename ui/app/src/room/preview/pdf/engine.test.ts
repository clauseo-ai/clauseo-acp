// openPdf (engine.ts) over the real pdf.js and its real parser, run in this thread (testing/pdf-parser.ts): a PDF
// opened while the last one closed is still being let go opens, two PDFs open at once each live while the other
// closes, and a PDF closed ends its loading.
import { afterAll, beforeAll, expect, test } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { samplePdf } from "../../../review/pdf-sample.ts";
import { parserInThread } from "../../../testing/pdf-parser.ts";
import { memoryPaperBytes } from "../../../transport/paper-bytes.ts";

type Engine = typeof import("./engine.ts");

let engine: Engine;
let done = () => {};
const papers = memoryPaperBytes(
  new Map([
    ["a", { bytes: samplePdf(), tag: "a1" }],
    ["b", { bytes: samplePdf(), tag: "b1" }],
  ]),
);
const noPassword = async () => null;
const quiet = () => {};

beforeAll(async () => {
  done = await parserInThread();
  engine = await import("./engine.ts");
});

afterAll(() => done());

test("a PDF opened while the one closed before it is still being let go opens", async () => {
  const first = engine.openPdf(papers("a"), noPassword, quiet);
  expect((await first.document).numPages).toBe(2);
  // closed, and the next opened at once: pdf.js has not heard back from the parser about the first yet
  first.destroy();
  const next = engine.openPdf(papers("b"), noPassword, quiet);
  const doc = await next.document;
  expect(doc.numPages).toBe(2);
  expect((await doc.getPage(2)).pageNumber).toBe(2);
  next.destroy();
});

test("two PDFs open at once: closing one leaves the other reading", async () => {
  const one = engine.openPdf(papers("a"), noPassword, quiet);
  const two = engine.openPdf(papers("b"), noPassword, quiet);
  const [, kept] = await Promise.all([one.document, two.document]);
  one.destroy();
  expect((await kept.getPage(1)).pageNumber).toBe(1);
  two.destroy();
});

test("a PDF closed ends its document's loading, and with it the document", async () => {
  const opening = engine.openPdf(papers("a"), noPassword, quiet);
  const doc: PDFDocumentProxy = await opening.document;
  expect(doc.loadingTask.destroyed).toBe(false);
  opening.destroy();
  expect(doc.loadingTask.destroyed).toBe(true);
});
