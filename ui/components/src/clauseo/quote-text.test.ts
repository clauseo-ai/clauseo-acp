// Words quoted from a document (quote-text.ts) go as plain text and read back as the quote they were: a PDF's with its
// page, a Word file's without, each line of the words kept; a path that can't stand in the head, or no words, is no
// quote. A stopped question given back to the composer (draftOf) has its head quotes back as chips.
import { expect, test } from "vitest";
import { draftOf } from "./paste-chips-logic.ts";
import { quoteOf, quoteText } from "./quote-text.ts";

test("a quote goes as plain text and reads back as it was", () => {
  const pdf = { path: "Leases/Lease deed.pdf", page: 6, words: "not less than\ntwo months" };
  const text = quoteText(pdf);
  expect(text).toBe('\u2063From page 6 of "Leases/Lease deed.pdf":\n> not less than\n> two months');
  expect(quoteOf(text ?? "")).toEqual(pdf);
  const word = { path: "Reply to the bank.docx", words: "  Clause 4\r\n\r\napplies " };
  expect(quoteText(word)).toBe('\u2063From "Reply to the bank.docx":\n> Clause 4\n> \n> applies');
  expect(quoteOf(quoteText(word) ?? "")).toEqual({
    path: "Reply to the bank.docx",
    words: "Clause 4\n\napplies",
  });
});

test("a path with a quote mark or a backslash goes and comes back whole", () => {
  const named = { path: 'Drafts\\The "final" deed.pdf', page: 2, words: "the deposit" };
  const text = quoteText(named) ?? "";
  expect(text).toBe('\u2063From page 2 of "Drafts\\\\The \\"final\\" deed.pdf":\n> the deposit');
  expect(quoteOf(text)).toEqual(named);
});

test("a path with a line break in a file's name (macOS and Linux allow one) goes and comes back whole", () => {
  const odd = { path: "Drafts/Reply\nfinal.docx", words: "the deposit" };
  const text = quoteText(odd);
  expect(text).toBe('\u2063From "Drafts/Reply\\nfinal.docx":\n> the deposit');
  expect(quoteOf(text ?? "")).toEqual(odd);
});

test("no words is no quote; other text is none", () => {
  expect(quoteText({ path: "a.pdf", words: "  \n " })).toBeNull();
  // the form without the mark: words typed, pasted, or a question sent before quotes had it
  expect(quoteOf('From "a.pdf":\n> x')).toBeNull();
  expect(quoteOf('From "a.pdf":\nno marker')).toBeNull();
  expect(quoteOf('From "a.pdf":\n> x\nmore')).toBeNull();
});

test("a stopped question comes back with its head quotes as chips", () => {
  const q = '\u2063From page 2 of "a.pdf":\n> x';
  expect(draftOf(`${q}\n\nWhat does it mean?`)).toEqual({
    typed: "What does it mean?",
    pastes: [q],
  });
  expect(draftOf("plain words")).toEqual({ typed: "plain words", pastes: [] });
});
