// @vitest-environment happy-dom
// The tracked-changes list (changes-pane.tsx over word-changes.tsx) takes one press at a time, and a row is the same row
// only while it is the same change. A decision refused as stale reads the list again; there id 7 names another
// clause's change: its row is a new row, so the button the lawyer's focus was on is gone, and repeated activations (a
// double click, a held Enter) before the first settled send nothing more.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { MATTER } from "../../testing/stream-script.ts";
import { FakeTransport } from "../../transport/fake-transport.ts";
import type { QueryResult } from "../../transport/protocol.ts";
import { ChangesPane } from "./changes-pane.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const rounds = async (n = 10) => {
  for (let i = 0; i < n; i++)
    await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
};

test("a stale refusal's reread with id 7 reused makes a new row; repeated presses before it settled send one", async () => {
  let lists = 0;
  let answer = () => {};
  const transport = new FakeTransport({
    query: () => {
      lists += 1;
      return {
        revisions: {
          path: "Reply.docx",
          version: lists === 1 ? "v1" : "v2",
          // an outside save gave id 7 to another clause's change
          revisions: [
            {
              ids: [7],
              kind: "insert",
              author: lists === 1 ? "Asha" : "Ben",
              block: "p3",
              text: lists === 1 ? "in writing" : "by courier",
            },
          ],
          truncated: false,
          total: 1,
        },
      } as unknown as QueryResult;
    },
    dispatch: async () => {
      await new Promise<void>((done) => (answer = done));
      throw { code: "word.revisions_stale", message: "changed", retryable: false };
    },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ChangesPane transport={transport} matter={MATTER} path="Reply.docx" onBack={() => {}} />,
    ),
  );
  await rounds();
  const first = host.querySelector<HTMLElement>(".rd-accept")!;
  first.focus();
  // pressed, then pressed again and Enter held, all before the host answers
  await act(async () => first.click());
  await act(async () => first.click());
  for (let i = 0; i < 3; i++)
    await act(
      async () =>
        void first.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true }),
        ),
    );
  answer();
  await rounds();
  expect(transport.only("dispatch")).toHaveLength(1);
  // the list read again: id 7 is Ben's "by courier" now, on a new row; the old button is gone
  expect(host.textContent).toContain("by courier");
  expect(first.isConnected).toBe(false);
  expect(document.activeElement).not.toBe(host.querySelector(".rd-accept"));
});

test("id 7 reused in another paragraph, with the same author, kind and words, is a new row too", async () => {
  let lists = 0;
  const transport = new FakeTransport({
    query: () => {
      lists += 1;
      return {
        revisions: {
          path: "Reply.docx",
          version: lists === 1 ? "v1" : "v2",
          // the same insertion of the same words by the same author, now in paragraph 9
          revisions: [
            {
              ids: [7],
              kind: "insert",
              author: "Asha",
              block: lists === 1 ? "p3" : "p9",
              text: "in writing",
            },
          ],
          truncated: false,
          total: 1,
        },
      } as unknown as QueryResult;
    },
    dispatch: () => {
      throw { code: "word.revisions_stale", message: "changed", retryable: false };
    },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ChangesPane transport={transport} matter={MATTER} path="Reply.docx" onBack={() => {}} />,
    ),
  );
  await rounds();
  const first = host.querySelector<HTMLElement>(".rd-accept")!;
  first.focus();
  await act(async () => first.click());
  await rounds();
  expect(lists).toBe(2);
  expect(first.isConnected).toBe(false);
});
