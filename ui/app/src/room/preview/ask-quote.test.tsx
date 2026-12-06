// @vitest-environment happy-dom
// A preview's Ask about this (ask-quote.ts) in the room, over FakeTransport: the words go into the open conversation's
// composer as a quote's chip after what it holds, the field takes the focus and nothing is sent; Enter sends the quote
// as its plain text before the typed words. In a sent question the quote is its chip again, and pressing it opens the
// document's preview at those words, as pressing a paper's chip opens its preview; a window with no composer takes no
// quote.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { reset, userMessage, uuid } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import { memoryPaperBytes } from "../../transport/paper-bytes.ts";
import type { ContentBlock, PaperSummary, ViewEntry } from "../../transport/protocol.ts";
import { detailed, fakeNext } from "../fake-next.ts";
import { mountRoom, summary, THE_MATTER, type Harness } from "../thread/harness.ts";
import { askQuote } from "./ask-quote.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

const DEED = uuid(40, 8);
const REPLY = uuid(41, 8);
const PAPERS: PaperSummary[] = [
  { file: DEED, path: "Leases/Lease deed.pdf", size: 1, modified: 0 },
  { file: REPLY, path: "Reply.docx", size: 1, modified: 0 },
];
const next = () =>
  fakeNext({
    matters: () => [detailed(THE_MATTER)],
    threads: () => [{ ...summary(), seen: true }],
    papers: PAPERS,
  });
const field = () => document.querySelector<HTMLTextAreaElement>('[data-testid="composer"]')!;
const sentText = () =>
  h!.sent("send_prompt").map((s) => (s.content[0] as { text: { text: string } }).text.text);
const tabOf = (file: string) =>
  h!.host.querySelector(`[data-testid="doc-tab"][data-file="${file}"]`);

test("Ask about this puts the quote's chip in the composer; Enter sends it as plain text before the typed words", async () => {
  h = await mountRoom({ next: next() });
  h.deliver([reset([])]);
  await h.settle();
  let took = false;
  await act(async () => {
    took = askQuote(h!.transport, {
      path: "Leases/Lease deed.pdf",
      page: 6,
      words: "not less than\ntwo months",
    });
  });
  expect(took).toBe(true);
  const chip = document.querySelector('[data-testid="quote-chip"]');
  expect(chip?.textContent).toContain("Lease deed.pdf");
  expect(chip?.textContent).toContain("Page 6 · “not less than two months”");
  expect(document.activeElement).toBe(field());
  expect(h.sent("send_prompt")).toEqual([]);
  await act(async () => {
    Reflect.set(HTMLTextAreaElement.prototype, "value", "Is this enough notice?", field());
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await h.key({ key: "Enter", keyCode: 13 });
  expect(sentText()).toEqual([
    '\u2063From page 6 of "Leases/Lease deed.pdf":\n> not less than\n> two months\n\nIs this enough notice?',
  ]);
});

test("in a sent question the quote's chip and a paper's chip each open the document's preview", async () => {
  h = await mountRoom({ next: next() });
  Object.assign(h.transport, { paperBytes: memoryPaperBytes(new Map()) });
  const link: ContentBlock = {
    resource_link: { uri: "file:///m/Reply.docx", name: "Reply.docx" },
  };
  const asked =
    '\u2063From page 6 of "Leases/Lease deed.pdf":\n> not less than\n\nCompare @Reply.docx';
  const q = userMessage(1, 1, asked);
  const entry: ViewEntry = {
    user_message: { ...q.user_message!, content: [...q.user_message!.content, link] },
  };
  h.deliver([reset([entry])]);
  await h.settle();
  const quote = h.host.querySelector<HTMLElement>('[data-testid="asked-quote"]');
  expect(quote?.textContent).toContain("Page 6 · “not less than”");
  await h.click(quote ?? undefined);
  await h.settle();
  await vi.waitFor(() => expect(tabOf(DEED)).not.toBeNull());
  await h.click(h.host.querySelector<HTMLElement>('[data-testid="asked-paper"]') ?? undefined);
  await h.settle();
  await vi.waitFor(() => expect(tabOf(REPLY)).not.toBeNull());
  // a question with a quote and no paper draws its quote's chip too
  h.deliver([reset([userMessage(2, 2, '\u2063From "Reply.docx":\n> two months\n\nWhy?')])]);
  await h.settle();
  expect(h.host.querySelector('[data-testid="asked-quote"]')?.textContent).toContain(
    "“two months”",
  );
  // the preview opened them: neither went to its program
  expect(h.transport.only("open_file")).toEqual([]);
});

test("a window with no composer takes no quote, and words that can't be quoted go nowhere", () => {
  expect(askQuote(new FakeTransport(), { path: "a.pdf", words: "x" })).toBe(false);
});

test("Ask about this is offered only while a composer can take the words", async () => {
  const { createRoot } = await import("react-dom/client");
  const { useCanQuote, useQuoteSink } = await import("./ask-quote.ts");
  const transport = new FakeTransport();
  const seen: boolean[] = [];
  function Offer() {
    seen.push(useCanQuote(transport));
    return null;
  }
  function Composer({ archived = false }: { archived?: boolean }) {
    useQuoteSink(transport, { current: null }, !archived);
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  // an archived conversation has no composer: nothing to take a quote
  await act(async () =>
    root.render(
      <>
        <Offer />
        <Composer archived />
      </>,
    ),
  );
  expect(seen.at(-1)).toBe(false);
  await act(async () =>
    root.render(
      <>
        <Offer />
        <Composer />
      </>,
    ),
  );
  expect(seen.at(-1)).toBe(true);
  await act(async () => root.render(<Offer />));
  expect(seen.at(-1)).toBe(false);
  await act(async () => root.unmount());
});

test("text pasted in a quote's form stays the words it is: never a quote's chip, in the composer or once sent", async () => {
  h = await mountRoom({ next: next() });
  h.deliver([reset([])]);
  await h.settle();
  // a quote's words copied from a question shown elsewhere, mark and all: only Ask about this makes a quote's chip
  const text = '\u2063From page 6 of "Leases/Lease deed.pdf":\n> not less than';
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { getData: () => text } });
  await act(async () => void field().dispatchEvent(e));
  expect(document.querySelector('[data-testid="quote-chip"]')).toBeNull();
  expect(field().value).toBe(`\u2060${text}`);
  // sent as it was pasted, it shows as words, not as a quote
  h.deliver([reset([userMessage(1, 1, field().value)])]);
  await h.settle();
  expect(h.host.querySelector('[data-testid="asked-quote"]')).toBeNull();
});
