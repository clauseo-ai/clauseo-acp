// A view's page, read whole from its blob: ReadBlob reads of at most 1 MiB (the host's cap on one read), each from
// where the last ended, until the blob's size is read. Kept by hash, the last KEPT pages used, so a view shown inline,
// beside and expanded is read once; forgotten when the conversation's work goes (another conversation, another matter:
// thread/work.tsx calls forgetPages), so no page outlives its conversation. A read that fails is forgotten too, so the
// next showing reads again.
import type { HostTransport } from "../../transport/host-transport.ts";
import type { BlobRef } from "../../transport/protocol.ts";

/** One read's length: the host's MAX_BLOB_READ_BYTES. */
const CHUNK = 1024 * 1024;
/** The most a page may be: the host refuses a larger one (1.5 MiB), so a larger blob is not a page. */
const MAX = 1_572_864;
/** The pages kept, at most: the least recently used goes first. */
export const KEPT = 4;
const reads = new Map<string, Promise<string>>();

async function readWhole(transport: HostTransport, blob: BlobRef): Promise<string> {
  if (blob.size_bytes > MAX) throw new Error("the view's page is larger than a page may be");
  let text = "";
  let offset = 0;
  while (offset < blob.size_bytes) {
    const answer = await transport.query({
      read_blob: { hash: blob.hash, offset, len: Math.min(CHUNK, blob.size_bytes - offset) },
    });
    const range = answer.blob;
    if (range === undefined) throw new Error("read_blob answered without a blob");
    if (range.end <= offset) throw new Error("read_blob read nothing before the blob's end");
    text += range.text;
    offset = range.end;
  }
  return text;
}

/** The page's HTML; a read on its way or done is given back. */
export function readPage(transport: HostTransport | null, blob: BlobRef): Promise<string> {
  const known = reads.get(blob.hash);
  if (known !== undefined) {
    // used now: it goes to the end, the last to be forgotten
    reads.delete(blob.hash);
    reads.set(blob.hash, known);
    return known;
  }
  if (transport === null) return Promise.reject(new Error("no host to read the view from"));
  const read = readWhole(transport, blob);
  reads.set(blob.hash, read);
  for (const old of reads.keys()) {
    if (reads.size <= KEPT) break;
    reads.delete(old);
  }
  read.catch(() => {
    if (reads.get(blob.hash) === read) reads.delete(blob.hash);
  });
  return read;
}

/** Forgets every page read: the conversation they belong to has gone. */
export function forgetPages(): void {
  reads.clear();
}

/** Empties the cache. For tests only. */
export const forgetPagesForTests = forgetPages;
