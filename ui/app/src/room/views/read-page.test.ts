// A view's page is read once while it is among the few last used, and forgotten when its conversation goes: the cache
// never grows with the threads opened, and no page outlives its conversation.
import { afterEach, expect, test } from "vitest";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { BlobRef, HostQuery } from "../../transport/protocol.ts";
import { forgetPages, KEPT, readPage } from "./read-page.ts";

afterEach(() => forgetPages());

/** A host that answers every read of a blob with the blob's hash as its text, and counts the reads. */
function host() {
  const reads: string[] = [];
  const transport = {
    query: async (q: HostQuery) => {
      const r = (q as { read_blob: { hash: string; offset: number } }).read_blob;
      reads.push(r.hash);
      return { blob: { offset: r.offset, end: 10, text: r.hash } };
    },
  } as unknown as HostTransport;
  return { transport, reads };
}

const blob = (n: number): BlobRef => ({ hash: `page-${n}`, size_bytes: 10, preview: "" });

test("the last pages used are kept, the least recently used goes first", async () => {
  const { transport, reads } = host();
  expect(KEPT).toBe(4);
  for (const n of [1, 2, 3, 4]) await readPage(transport, blob(n));
  // page 1 used again: page 2 is now the least recently used
  await readPage(transport, blob(1));
  await readPage(transport, blob(5));
  expect(reads).toEqual(["page-1", "page-2", "page-3", "page-4", "page-5"]);
  await readPage(transport, blob(1));
  await readPage(transport, blob(2));
  expect(reads.slice(5)).toEqual(["page-2"]);
});

test("forgetting the pages reads each again", async () => {
  const { transport, reads } = host();
  await readPage(transport, blob(1));
  forgetPages();
  await readPage(transport, blob(1));
  expect(reads).toEqual(["page-1", "page-1"]);
});
