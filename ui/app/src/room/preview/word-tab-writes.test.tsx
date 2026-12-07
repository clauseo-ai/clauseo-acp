// @vitest-environment happy-dom
// The Word tab with the page writing (word-writes.ts on, from 0.1.2), over the real view and a file with two authors'
// changes and comments: a press sends, for the change in hand, what the page shows of it (its drawn marks' ids, its
// kind, author and words), with the drawn bytes' version, for the host to check against the file; a refusal of what
// was shown (word.not_as_shown) draws the file again and says so in the bar, with nothing in hand.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { notice } from "@clauseo/components/docx/samples.ts";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { CommandOutcome, QueryResult } from "../../transport/protocol.ts";
import type { DocViewProps } from "./view.ts";
import { WORD_PAGE_WRITES } from "./word-writes.ts";
import WordTab from "./word-tab.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  const css = ((globalThis as { CSS?: { escape?: (s: string) => string } }).CSS ??= {});
  css.escape ??= (s: string) => s.replace(/["\\]/g, "\\$&");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

/** Lets the view's worker stand-in, its frames and React settle, and on while the file is still being read. */
async function settle(rounds = 6) {
  const round = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  for (let i = 0; i < rounds; i++) await round();
  for (let i = 0; i < 500 && document.querySelector(".wv-blank") !== null; i++) await round();
}

let unlike = false;

async function mount() {
  const bytes = await notice();
  const reader: PaperReader = {
    head: () => new Promise<never>(() => {}),
    range: () => new Promise<never>(() => {}),
    whole: async () => ({ bytes, tag: "t" }) as never,
  };
  const transport = new FakeTransport({
    query: () =>
      ({
        revisions: {
          path: "Notice to quit.docx",
          version: "listed",
          revisions: [{ ids: [1] }, { ids: [2] }],
          truncated: false,
          total: 2,
        },
      }) as unknown as QueryResult,
    dispatch: () => {
      if (unlike) throw { code: "word.not_as_shown", message: "not as shown", retryable: false };
      return {
        revisions_decided: { before: "cp1", checkpoint: "cp2", left: "after" },
      } as unknown as CommandOutcome;
    },
  });
  let reviewed = 0;
  const props: DocViewProps = {
    reader,
    version: "v1",
    name: "Notice to quit.docx",
    path: "Notice to quit.docx",
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onOpenOutside: () => {},
    at: null,
    kept: null,
    onKeep: () => {},
    onLinkOut: () => {},
    onAsk: () => {},
    onReview: () => void reviewed++,
    host: { transport, matter: MATTER },
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<WordTab {...props} />));
  await settle();
  return { transport, reviewed: () => reviewed };
}

const $ = (sel: string) => host!.querySelector<HTMLElement>(sel);

test("with the page writing, Accept sends the change in hand as the page shows it, with the drawn bytes' version", async () => {
  expect(WORD_PAGE_WRITES).toBe(true);
  unlike = false;
  const m = await mount();
  expect($("[data-testid=wv-review-said]")?.textContent).toMatch(/^Change 1 of \d+/);
  const ringed = $("del.wv-ring");
  expect(ringed?.dataset["r"]).toBe("1");
  await act(async () => $("[data-testid=wv-accept]")!.click());
  await settle(2);
  const sent = m.transport.only("dispatch").map((c) => c.command.command.decide_revisions);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.decision).toBe("accept");
  expect(sent[0]?.version).toMatch(/^[0-9a-f]{64}$/);
  expect(sent[0]?.shown).toEqual([
    { ids: [1], kind: "delete", author: expect.any(String), text: ringed?.textContent },
  ]);
  expect(sent[0]?.whole).toBeUndefined();
});

test("a refusal of what the page showed: the bar says so, the file is read again, and nothing is in hand", async () => {
  unlike = true;
  const m = await mount();
  const loads = m.transport.only("query").length;
  await act(async () => $("[data-testid=wv-accept]")!.click());
  await settle(4);
  expect($("[data-testid=wv-review-said]")?.textContent).toContain(
    "What this page showed isn't what the file holds now, so nothing was written.",
  );
  expect(host!.querySelector(".wv-ring")).toBeNull();
  // the list is read again with the file
  expect(m.transport.only("query").length).toBeGreaterThan(loads);
});
