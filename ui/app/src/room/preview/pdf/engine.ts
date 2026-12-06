// pdf.js under the app's CSP (decision record 0068), in the PDF view's lazy chunk. What the policy forced:
//
// - The parser runs in a module worker started from our own origin through the Trusted Types policy
//   (@clauseo/components/lib/trusted-types.ts), handed to pdf.js as its port: pdf.js's own start wraps a URL whose
//   origin it reads as "null" (tauri://localhost) in a blob: script, which script-src refuses.
// - connect-src names no 'self', so pdf.js fetches nothing itself. The file's bytes come through `clauseo-paper` in
//   ranges (PaperReader); the built-in CMaps and the standard fonts are bundled as modules of their own (Vite's
//   `?bytes`, vite.config.ts), each loaded on first need, and handed over by BinaryDataFactory below.
// - script-src has no 'wasm-unsafe-eval': WebAssembly is off (`useWasm: false`). JPEG 2000 and JBIG2 images decode
//   with pdf.js's JavaScript fallbacks, served as files of their own (`wasmUrl`); ICC colour profiles are not applied
//   (qcms is wasm only), so a calibrated image shows with pdf.js's default conversion. PostScript functions run in
//   pdf.js's interpreter (pdf.js 6 has no `new Function` path left).
// - Fonts not embedded in the file come from pdf.js's standard fonts, never the computer's (`useSystemFonts: false`),
//   so a page draws the same on every machine and no @font-face rule is written at run time.
import {
  getDocument,
  PasswordResponses,
  PDFDataRangeTransport,
  PDFWorker,
  type PDFDocumentProxy,
} from "./pdfjs.ts";
import { PDF_WORKERS, scriptUrl } from "@clauseo/components/lib/trusted-types.ts";
import openjpegFallback from "/node_modules/pdfjs-dist/wasm/openjpeg_nowasm_fallback.js?url";
// emitted beside the other (vite.config.ts's assetFileName); pdf.js imports it by name from the same folder
import "/node_modules/pdfjs-dist/wasm/jbig2_nowasm_fallback.js?url";
import type { PaperReader } from "../../../transport/paper-bytes.ts";
import { Lease } from "./lease.ts";
import { withRetries } from "../range-retry.ts";

/** The first read: the file's head, its length and its tag. A file this short or shorter is read in one. */
export const HEAD_BYTES = 256 * 1024;
/** Each later read. pdf.js asks for whole chunks; more in each means fewer reads, fewer bytes wasted per read less. */
export const CHUNK_BYTES = 256 * 1024;

/** Where pdf.js finds its JavaScript image decoders: the folder Vite put them in. Both fallbacks sit together. */
const WASM_URL = new URL(".", new URL(openjpegFallback, globalThis.location?.href)).href;

const CMAPS = import.meta.glob<string>("/node_modules/pdfjs-dist/cmaps/*.bcmap", {
  query: "?bytes",
  import: "default",
});
const FONTS = import.meta.glob<string>("/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}", {
  query: "?bytes",
  import: "default",
});

/** Base64 to bytes. */
function bytesOf(base64: string): Uint8Array {
  const from = (Uint8Array as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (from !== undefined) return from(base64);
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** pdf.js's BinaryDataFactory: the bundled CMaps and standard fonts by name, never a fetch. */
class BundledData {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const table = kind === "cMapUrl" ? CMAPS : kind === "standardFontDataUrl" ? FONTS : undefined;
    const folder = kind === "cMapUrl" ? "cmaps" : "standard_fonts";
    const load = table?.[`/node_modules/pdfjs-dist/${folder}/${filename}`];
    if (load === undefined) throw new Error(`no bundled ${kind} ${filename}`);
    return bytesOf(await load());
  }
}

/** How long the parser outlives the last PDF closed: long enough that closing a tab and opening another starts no
 * new worker, short enough that what it parsed goes back to the system soon after the last PDF tab closes. */
const PARSER_IDLE_MS = 20_000;

/** The parser: its worker and pdf.js's handle on it. */
type Parser = {
  readonly worker: Worker;
  readonly pdf: PDFWorker;
  /** Rejects if the worker fails (a script it cannot load or run, as a webview too old for pdf.js's makes it): every
   * open on it fails with it, rather than wait for an answer that never comes. */
  readonly failed: Promise<never>;
};

/** The parser, started when a PDF opens and shared by every PDF open at once (lease.ts). Each document is given the
 * handle (`worker`), so it is the lease's alone: pdf.js ends a handle it made itself (from `workerPort`) with the
 * first document closed on it, and until the parser answers that close every other document refuses to open
 * ("the worker is being destroyed"), so a PDF opened just after another closed would fail. */
const parser: Lease<Parser> = new Lease<Parser>(
  () => {
    const worker = new Worker(scriptUrl(PDF_WORKERS.parser), {
      type: "module",
      name: "clauseo-pdf",
    });
    let pdf: PDFWorker;
    try {
      pdf = PDFWorker.create({ port: worker });
    } catch (error) {
      worker.terminate();
      throw error;
    }
    const failed = new Promise<never>((_, reject) => {
      worker.addEventListener(
        "error",
        (event) => {
          reject(new Error(`the PDF parser failed: ${event.message}`));
          // the next open starts another
          parser.forget(made);
        },
        { once: true },
      );
    });
    failed.catch(() => {});
    const made: Parser = { worker, pdf, failed };
    return made;
  },
  ({ worker, pdf }) => {
    pdf.destroy();
    worker.terminate();
  },
  PARSER_IDLE_MS,
);

/** The ranges pdf.js asks for, read from the paper at the tag of its head. A read that fails (the file changed, or
 * went) is handed to `failed` once; pdf.js itself has no way to hear it. */
class PaperRanges extends PDFDataRangeTransport {
  readonly #reader: PaperReader;
  readonly #tag: string;
  readonly #failed: (error: unknown) => void;
  #down = false;

  constructor(
    length: number,
    head: Uint8Array,
    reader: PaperReader,
    tag: string,
    failed: (error: unknown) => void,
  ) {
    super(length, head);
    this.#reader = reader;
    this.#tag = tag;
    this.#failed = failed;
  }

  override requestDataRange(begin: number, end: number): void {
    // a busy or slow folder is tried again before the range fails (range-retry.ts)
    withRetries(
      () => this.#reader.range(this.#tag, begin, end),
      undefined,
      () => this.#down,
    ).then(
      (bytes) => {
        if (!this.#down) this.onDataRange(begin, bytes);
      },
      (error: unknown) => {
        if (this.#down) return;
        this.#down = true;
        this.#failed(error);
      },
    );
  }

  override abort(): void {
    this.#down = true;
  }
}

/** A PDF opening: the document once it opens, and its stop. `password` is asked whenever the
 * file wants one, with `again` true after a wrong one; its answer goes back, or null to stop asking. */
export type Opening = {
  readonly document: Promise<PDFDocumentProxy>;
  readonly destroy: () => void;
};

export function openPdf(
  reader: PaperReader,
  password: (again: boolean) => Promise<string | null>,
  failed: (error: unknown) => void,
): Opening {
  let stop: (() => void) | null = null;
  let stopped = false;
  let held = false;
  // the parser's failure, once one is held (Parser's `failed`)
  let broken: Promise<never> = new Promise<never>(() => {});
  const head = withRetries(() => reader.head(HEAD_BYTES));
  const task = head.then(({ length, tag, bytes }) => {
    // started here, so a window that cannot start it (no workers, a refused policy) gets the view's failure, never a
    // throw from the view's effect
    const { pdf, failed: parserFailed } = parser.hold();
    held = true;
    broken = parserFailed;
    const whole = bytes.length >= length;
    const source = whole
      ? { data: bytes }
      : { range: new PaperRanges(length, bytes, reader, tag, failed) };
    const loading = getDocument({
      ...source,
      worker: pdf,
      rangeChunkSize: CHUNK_BYTES,
      disableAutoFetch: true,
      disableStream: true,
      useWasm: false,
      wasmUrl: WASM_URL,
      useWorkerFetch: false,
      useSystemFonts: false,
      cMapPacked: true,
      // pdf.js asks the factory only when these are set; the factory names the files itself
      cMapUrl: "bundled:cmaps/",
      standardFontDataUrl: "bundled:standard_fonts/",
      BinaryDataFactory: BundledData,
      enableXfa: false,
    });
    loading.onPassword = (update: (password: string) => void, reason: number) => {
      void password(reason === PasswordResponses.INCORRECT_PASSWORD).then((given) => {
        if (given === null) void loading.destroy();
        else update(given);
      });
    };
    stop = () => void loading.destroy();
    // stopped while the head was read: the document goes, and the parser with it if nothing else holds it
    if (stopped) {
      stop();
      parser.release();
      held = false;
    }
    return loading;
  });
  // the document's promise carries every failure, the head's included; the task's own is handled there
  task.catch(() => {});
  return {
    document: task.then((loading) => Promise.race([loading.promise, broken])),
    destroy: () => {
      if (stopped) return;
      stopped = true;
      stop?.();
      if (held) parser.release();
      held = false;
    },
  };
}
