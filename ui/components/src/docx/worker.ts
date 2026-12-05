// The worker that reads a Word file, so unzipping and parsing never hold the window: it takes the file's bytes
// (transferred, not copied), reads them (docx.ts) and posts the result back in parts, the head first and then the
// body in slices of blocks, so the window takes each part in a short task of its own. A file that can't be read
// posts why, in a word the view turns into a sentence. Started per file by client.ts and ended once it has answered.
import { DocxError, parseDocx } from "./docx.ts";
import type { Block, Doc, ParseFailure } from "./model.ts";

/** What the worker posts. */
export type Posted =
  | { t: "head"; doc: Omit<Doc, "body" | "hashes">; blocks: number }
  | { t: "blocks"; blocks: Block[]; hashes: string[] }
  | { t: "done" }
  | { t: "failed"; why: ParseFailure };

/** Blocks per message: small enough that the window takes each in well under a frame. */
const SLICE = 120;

const scope = globalThis as unknown as {
  onmessage: ((e: MessageEvent<ArrayBuffer>) => void) | null;
  postMessage: (m: Posted) => void;
};

scope.onmessage = (e) => {
  void parseDocx(new Uint8Array(e.data)).then(
    (doc) => {
      const { body, hashes, ...head } = doc;
      scope.postMessage({ t: "head", doc: head, blocks: body.length });
      for (let i = 0; i < body.length; i += SLICE)
        scope.postMessage({
          t: "blocks",
          blocks: body.slice(i, i + SLICE),
          hashes: hashes.slice(i, i + SLICE),
        });
      scope.postMessage({ t: "done" });
    },
    (error: unknown) => {
      scope.postMessage({ t: "failed", why: error instanceof DocxError ? error.why : "broken" });
    },
  );
};
