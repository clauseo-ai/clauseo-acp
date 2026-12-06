// A paper's bytes for its preview (decision record 0068), as the desktop serves them on its private address
// `clauseo-paper` (crates/desktop/src/paper_scheme.rs), never on the window's Channel. A paper is named by the file ref
// its matter's papers list gave it, never by a path. A reader takes the head of the file first (its length and its
// tag come with it), then the ranges it needs, each tied to that tag, so a file that changes on disk halfway through
// is a `PaperChanged`, never a mix of two versions. A Word document is read whole. Nothing here is stored or logged.
import type { Platform } from "@clauseo/components/lib/display.ts";

/** Why a paper gave no bytes, as the preview says it: gone from the matter's folder (or never a paper Clauseo
 * listed), changed on disk since its head was read, too large to read whole, a type no preview reads, or the folder
 * didn't answer. */
export type PaperFailure = "gone" | "changed" | "too-large" | "not-previewed" | "late" | "busy";

export class PaperError extends Error {
  readonly failure: PaperFailure;
  constructor(failure: PaperFailure) {
    super(`paper: ${failure}`);
    this.failure = failure;
  }
}

/** The head of a paper: its length, its tag (the open file's identity as the desktop reads it: dashes and hex digits) and its
 * first bytes. */
export type PaperHead = {
  readonly length: number;
  readonly tag: string;
  readonly bytes: Uint8Array;
};

/** How a preview reads one paper. */
export type PaperReader = {
  /** The first `count` bytes, the paper's length and its tag. */
  head(count: number): Promise<PaperHead>;
  /** The bytes from `begin` up to, not including, `end`, of the version whose tag is `tag`. */
  range(tag: string, begin: number, end: number): Promise<Uint8Array>;
  /** The whole paper and its tag. */
  whole(): Promise<{ readonly tag: string; readonly bytes: Uint8Array }>;
};

/** How the room reads papers: a reader for each file ref. */
export type PaperBytes = (file: string) => PaperReader;

/** The scheme's origin on `platform`: Windows' WebView2 reaches a custom scheme as https://<scheme>.localhost. */
export const paperOrigin = (platform: Platform): string =>
  platform === "windows" ? "https://clauseo-paper.localhost" : "clauseo-paper://localhost";

const FAILURES: Readonly<Record<number, PaperFailure>> = {
  404: "gone",
  412: "changed",
  413: "too-large",
  415: "not-previewed",
  503: "late",
  // the folder's reads all taken and its queue full: the same range may be asked again shortly (range-retry.ts)
  429: "busy",
};

/** The failure an answer's status says; a refusal the scheme gives no page (403, 405, 416) or anything else reads as
 * gone. */
const failureOf = (status: number): PaperFailure => FAILURES[status] ?? "gone";

/** The tag from an `ETag` header's quoted value; "" when there is none. */
export const tagOf = (etag: string | null): string => etag?.replaceAll('"', "") ?? "";

/** The total length a `Content-Range: bytes a-b/total` answer names, or null. */
export const totalOf = (range: string | null): number | null => {
  const m = range === null ? null : /\/(\d+)\s*$/.exec(range);
  return m?.[1] === undefined ? null : Number(m[1]);
};

/** Papers read from the desktop's scheme at `origin`. */
export function schemePaperBytes(origin: string): PaperBytes {
  return (file) => {
    const url = (tag?: string) =>
      `${origin}/file?ref=${encodeURIComponent(file)}${tag === undefined ? "" : `&tag=${encodeURIComponent(tag)}`}`;
    const read = async (tag: string | undefined, range: string | null) => {
      const response = await fetch(url(tag), {
        cache: "no-store",
        ...(range === null ? {} : { headers: { Range: range } }),
      });
      if (!response.ok) throw new PaperError(failureOf(response.status));
      return response;
    };
    return {
      async head(count) {
        const response = await read(undefined, `bytes=0-${Math.max(count, 1) - 1}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const length = totalOf(response.headers.get("content-range")) ?? bytes.length;
        return { length, tag: tagOf(response.headers.get("etag")), bytes };
      },
      async range(tag, begin, end) {
        const response = await read(tag, `bytes=${begin}-${end - 1}`);
        return new Uint8Array(await response.arrayBuffer());
      },
      async whole() {
        const response = await read(undefined, null);
        return {
          tag: tagOf(response.headers.get("etag")),
          bytes: new Uint8Array(await response.arrayBuffer()),
        };
      },
    };
  };
}

/** Papers held in memory, for the probe and the tests: each file ref's bytes and tag, read as the scheme would (a
 * stale tag is `changed`, an unknown ref `gone`). */
export function memoryPaperBytes(
  papers: ReadonlyMap<string, { bytes: Uint8Array; tag: string }>,
): PaperBytes {
  return (file) => {
    const paper = () => {
      const found = papers.get(file);
      if (found === undefined) throw new PaperError("gone");
      return found;
    };
    return {
      head: async (count) => {
        const { bytes, tag } = paper();
        return { length: bytes.length, tag, bytes: bytes.slice(0, count) };
      },
      range: async (tag, begin, end) => {
        const found = paper();
        if (found.tag !== tag) throw new PaperError("changed");
        return found.bytes.slice(begin, end);
      },
      whole: async () => {
        const { bytes, tag } = paper();
        return { tag, bytes: bytes.slice() };
      },
    };
  };
}
