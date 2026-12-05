// Reading a Word file off the window's thread: one worker per read (worker.ts), handed the bytes and ended once it
// has answered, the read is called off, or it has worked for READ_FOR without answering, so a file read twice, closed
// mid-read or built to keep a reader busy leaves nothing running. The answer comes back in parts, each its own short
// task. Where no worker can start, the read fails ("Clauseo couldn't open this file.", with Open in Word): a file is
// never read on the window's thread. Tests, which have no workers, read in place.
import { scriptUrl } from "../lib/trusted-types.ts";
import { DocxError, parseDocx } from "./docx.ts";
import type { Block, Doc } from "./model.ts";
import type { Posted } from "./worker.ts";
// Vite's `?worker&url` module has one default export, the URL (vite/client declares it).
// oxlint-disable-next-line import/default
import workerUrl from "./worker.ts?worker&url";

/** How long a worker may read before it is ended and the file called too large to show. */
export const READ_FOR = 60_000;

/** Reads `bytes` into a Doc; rejects with a DocxError, or an AbortError when `signal` calls it off. */
export function readDocx(bytes: ArrayBuffer, signal: AbortSignal): Promise<Doc> {
  if (import.meta.env.MODE === "test") return parseDocx(new Uint8Array(bytes));
  return readWith(
    () => new Worker(scriptUrl(workerUrl), { type: "module", name: "clauseo-docx" }),
    bytes,
    signal,
  );
}

/** readDocx with the worker `make` starts: a plain Error where none can start, never a read in place. */
export function readWith(
  make: () => Worker,
  bytes: ArrayBuffer,
  signal: AbortSignal,
): Promise<Doc> {
  return new Promise<Doc>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = make();
    } catch {
      reject(new Error("no worker could start"));
      return;
    }
    let head: Omit<Doc, "body" | "hashes"> | null = null;
    const body: Block[] = [];
    const hashes: string[] = [];
    const end = () => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener("abort", stop);
    };
    // a reader still busy after READ_FOR: a file built to keep it busy, or one too big to read in time
    const timer = setTimeout(() => {
      end();
      reject(new DocxError("too_large", "read for too long"));
    }, READ_FOR);
    const stop = () => {
      end();
      reject(new DOMException("called off", "AbortError"));
    };
    signal.addEventListener("abort", stop, { once: true });
    worker.onmessage = (e: MessageEvent<Posted>) => {
      const m = e.data;
      if (m.t === "head") head = m.doc;
      else if (m.t === "blocks") {
        body.push(...m.blocks);
        hashes.push(...m.hashes);
      } else if (m.t === "done") {
        end();
        if (head === null) reject(new DocxError("broken", "no head"));
        else resolve({ ...head, body, hashes });
      } else {
        end();
        reject(new DocxError(m.why, "worker"));
      }
    };
    worker.onerror = () => {
      end();
      reject(new DocxError("broken", "worker failed"));
    };
    worker.postMessage(bytes, [bytes]);
  });
}
