// Reading a Word file off the window's thread: one worker per read (worker.ts), handed the bytes and ended once it
// has answered or the read is called off, so a file read twice or closed mid-read leaves nothing running. The answer
// comes back in parts, each its own short task. Tests, which have no workers, read in place.
import { scriptUrl } from "../lib/trusted-types.ts";
import { DocxError, parseDocx } from "./docx.ts";
import type { Block, Doc } from "./model.ts";
import type { Posted } from "./worker.ts";
// Vite's `?worker&url` module has one default export, the URL (vite/client declares it).
// oxlint-disable-next-line import/default
import workerUrl from "./worker.ts?worker&url";

/** Reads `bytes` into a Doc; rejects with a DocxError, or an AbortError when `signal` calls it off. */
export function readDocx(bytes: ArrayBuffer, signal: AbortSignal): Promise<Doc> {
  if (import.meta.env.MODE === "test") return parseDocx(new Uint8Array(bytes));
  return new Promise<Doc>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(scriptUrl(workerUrl), { type: "module", name: "clauseo-docx" });
    } catch {
      // no worker to be had: read in place rather than not at all
      parseDocx(new Uint8Array(bytes)).then(resolve, reject);
      return;
    }
    let head: Omit<Doc, "body" | "hashes"> | null = null;
    const body: Block[] = [];
    const hashes: string[] = [];
    const end = () => {
      worker.terminate();
      signal.removeEventListener("abort", stop);
    };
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
