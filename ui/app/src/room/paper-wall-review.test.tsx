// @vitest-environment happy-dom
// The wall's tracked-changes list opened from a document tab (room-docs.ts's review): one list per file. A's list
// open, then B's asked for from B's tab: the list is B's, made anew, so its rows are B's and Accept names B with B's
// version, never A's.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { MATTER, uuid } from "../testing/stream-script.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import type { QueryResult } from "../transport/protocol.ts";
import type { Papers } from "./host-next.ts";
import { PaperWall } from "./paper-wall.tsx";
import type { RoomDocPane } from "./preview/room-docs.ts";
import type { WordOpen } from "./word/open-in-word.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

/** Rounds until `seen` holds (the list's chunk loads, then the list is read), or about 5 s. */
const settle = async (seen: () => boolean = () => false) => {
  for (let i = 0; i < 250 && !seen(); i++)
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
};

const A = "A lease.docx";
/** Another matter, with a file at the same path. */
const OTHER = uuid(77, 1);
const B = "B notice.docx";
const LISTS: Record<string, { version: string; words: string }> = {
  [A]: { version: "a-1", words: "in writing" },
  [B]: { version: "b-1", words: "thirty days" },
};

test("the list opened for a second file is that file's: its rows, and Accept names it with its version", async () => {
  const transport = new FakeTransport({
    query: (query) => {
      const path = (query as { list_revisions: { path: string } }).list_revisions.path;
      const list = LISTS[path]!;
      return {
        revisions: {
          path,
          version: list.version,
          revisions: [{ ids: [7], kind: "insert", author: "Asha", block: "p1", text: list.words }],
          truncated: false,
          total: 1,
        },
      } as unknown as QueryResult;
    },
    dispatch: () =>
      ({
        revisions_decided: { before: "cp1", checkpoint: "cp2", left: "after" },
      }) as never,
  });
  const papers: Papers = {
    papers: [A, B].map((path, n) => ({
      file: uuid(n + 1, 8),
      path,
      size: 10,
      modified: 1,
      tracked: true,
    })),
    skipped: [],
    unread: [],
  } as unknown as Papers;
  const opener = {
    changes: { label: "Tracked changes", transport, matter: MATTER, review: () => false },
  };
  const word = {
    openerFor: () => opener,
    wallOpenerFor: () => opener,
    reveal: null,
    revealPaper: null,
    listed: () => true,
  } as unknown as WordOpen;
  const review = (file: string, path: string, n: number): RoomDocPane["review"] => ({
    asked: { matter: MATTER, file, path, n },
    toDocument: () => {},
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const show = (asked: RoomDocPane["review"]) =>
    act(async () =>
      root!.render(<PaperWall papers={papers} word={word} matter={MATTER} review={asked} />),
    );
  await show(review(uuid(1, 8), A, 1));
  await settle(() => host!.textContent?.includes("in writing") === true);
  expect(host.textContent).toContain("in writing");
  await show(review(uuid(2, 8), B, 2));
  await settle(() => host!.textContent?.includes("thirty days") === true);
  expect(host.textContent).toContain("thirty days");
  expect(host.textContent).not.toContain("in writing");
  const accept = host.querySelector<HTMLElement>(".rd-accept");
  await act(async () => accept!.click());
  await settle(() => transport.only("dispatch").length > 0);
  expect(transport.only("dispatch").map((c) => c.command.command.decide_revisions)).toEqual([
    {
      matter: MATTER,
      path: B,
      version: "b-1",
      shown: [{ ids: [7], kind: "insert", author: "Asha", text: "thirty days" }],
      decision: "accept",
    },
  ]);
});

test("a matter's wall takes no review ask of another matter, though its file has the same path there", async () => {
  const transport = new FakeTransport({
    query: () => {
      throw new Error("no list may be read");
    },
  });
  const papers = {
    papers: [{ file: uuid(9, 8), path: A, size: 10, modified: 1, tracked: true }],
    skipped: [],
    unread: [],
  } as unknown as Papers;
  const opener = {
    changes: { label: "Tracked changes", transport, matter: OTHER, review: () => false },
  };
  const word = {
    openerFor: () => opener,
    wallOpenerFor: () => opener,
    reveal: null,
    revealPaper: null,
    listed: () => true,
  } as unknown as WordOpen;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  // matter A's ask for its A lease.docx, met by matter B's wall, which has a file at that path too
  const asked: RoomDocPane["review"] = {
    asked: { matter: MATTER, file: uuid(1, 8), path: A, n: 1 },
    toDocument: () => {},
  };
  await act(async () =>
    root!.render(<PaperWall papers={papers} word={word} matter={OTHER} review={asked} />),
  );
  await settle(() => false);
  expect(transport.only("query")).toEqual([]);
  expect(host.querySelector("[data-testid=word-changes]")).toBeNull();
});
