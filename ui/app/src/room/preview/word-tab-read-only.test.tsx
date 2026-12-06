// @vitest-environment happy-dom
// The Word tab while the page reads only (word-writes.ts off, as in 0.1.1), over the real view and a file with two
// authors' changes and comments: no press, key or sequence of them reaches the transport as a decision or a comment
// write. No review bar key, change card button, Reply, Resolve or Reopen is drawn, A and R do nothing, and pressing
// everything the view draws sends nothing; the one way to decide is the tab's press that opens the tracked changes.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { notice } from "@clauseo/components/docx/samples.ts";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { QueryResult } from "../../transport/protocol.ts";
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
      throw { code: "internal", message: "nothing may be sent", retryable: false };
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
const buttons = () => [...host!.querySelectorAll<HTMLElement>("button")];
const key = (k: string) =>
  act(async () => $(".wv")!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));

test("with the page reading only, no press, key or sequence sends a decision or a comment write", async () => {
  expect(WORD_PAGE_WRITES).toBe(false);
  const m = await mount();
  // the file is drawn, with both authors' changes and the comment threads in the lane
  expect($("[data-testid=wv-sheet]")?.textContent).toContain("This notice expires on");
  expect($("ins.r-ins[data-r='2']")?.textContent).toBe("31 March 2027");
  expect(host!.querySelectorAll("[data-testid=wv-comment]").length).toBeGreaterThan(0);
  // no way to write is drawn
  const names = buttons().map((b) => b.textContent?.trim() ?? "");
  for (const writes of ["Accept", "Reject", "Accept all", "Reply", "Resolve", "Reopen", "Undo"])
    expect(names).not.toContain(writes);
  expect($("[data-testid=wv-reply-field]")).toBeNull();
  // a change pressed, then the review keys, then every control the view draws, twice over
  const change = $("ins.r-ins[data-r='2']");
  if (change !== null) await act(async () => change.click());
  for (const k of ["a", "A", "r", "R", "ArrowDown", "a", "Enter"]) await key(k);
  for (let pass = 0; pass < 2; pass++) {
    for (const button of buttons()) {
      if (button.dataset["testid"] === "word-review-way") continue;
      await act(async () => button.click());
      await settle(1);
      for (const k of ["a", "r"]) await key(k);
    }
  }
  expect(m.transport.only("dispatch")).toEqual([]);
  // the way to decide: the tracked changes, opened from the tab
  const way = $("[data-testid=word-review-way]");
  expect(way?.textContent).toBe("Accept or reject changes");
  await act(async () => way!.click());
  expect(m.reviewed()).toBe(1);
});
