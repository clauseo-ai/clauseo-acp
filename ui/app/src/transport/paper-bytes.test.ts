// A paper's bytes for its preview (paper-bytes.ts), over a fetch that stands in for the desktop's address: the head
// asks one range and reads the length and the tag from the answer, a range carries the tag, the whole file asks no
// range, and each refusal is the preview's failure by its status; the memory papers read as the scheme does. Nothing
// reaches the network.
import { afterEach, expect, test, vi } from "vitest";
import { failureOf } from "../room/preview/pdf/failure.ts";
import {
  memoryPaperBytes,
  PaperError,
  paperOrigin,
  schemePaperBytes,
  tagOf,
  totalOf,
} from "./paper-bytes.ts";

afterEach(() => vi.unstubAllGlobals());

type Asked = { url: string; range: string | null };

function serve(answer: (asked: Asked) => Response): Asked[] {
  const asked: Asked[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const one = { url, range: headers.get("range") };
    asked.push(one);
    return answer(one);
  });
  return asked;
}

const FILE = "0198a5b6-f600-7000-8000-000000000001";

test("the head reads one range, the file's length and its tag; a range carries the tag", async () => {
  const asked = serve(({ range }) =>
    range === "bytes=0-3"
      ? new Response(new Uint8Array([37, 80, 68, 70]), {
          status: 206,
          headers: { "content-range": "bytes 0-3/9000", etag: '"2328-abc"' },
        })
      : new Response(new Uint8Array([1, 2]), { status: 206 }),
  );
  const reader = schemePaperBytes(paperOrigin("mac"))(FILE);
  const head = await reader.head(4);
  expect(head).toEqual({ length: 9000, tag: "2328-abc", bytes: new Uint8Array([37, 80, 68, 70]) });
  expect(await reader.range(head.tag, 100, 102)).toEqual(new Uint8Array([1, 2]));
  expect(asked).toEqual([
    { url: `clauseo-paper://localhost/file?ref=${FILE}`, range: "bytes=0-3" },
    { url: `clauseo-paper://localhost/file?ref=${FILE}&tag=2328-abc`, range: "bytes=100-101" },
  ]);
});

test("the whole file asks no range, on Windows at the https address", async () => {
  const asked = serve(() => new Response(new Uint8Array([9]), { headers: { etag: '"1-2"' } }));
  const whole = await schemePaperBytes(paperOrigin("windows"))(FILE).whole();
  expect(whole).toEqual({ tag: "1-2", bytes: new Uint8Array([9]) });
  expect(asked[0]).toEqual({
    url: `https://clauseo-paper.localhost/file?ref=${FILE}`,
    range: null,
  });
});

test.each([
  [404, "gone"],
  [412, "changed"],
  [413, "too-large"],
  [415, "not-previewed"],
  [503, "late"],
  [403, "gone"],
  [416, "gone"],
] as const)("an answer of %i is %s", async (status, failure) => {
  serve(() => new Response(null, { status }));
  const read = schemePaperBytes(paperOrigin("mac"))(FILE).head(4);
  await expect(read).rejects.toBeInstanceOf(PaperError);
  expect(failureOf(await read.catch((e: unknown) => e))).toBe(failure);
});

test("a tag and a total are read from their headers, and nothing from none", () => {
  expect(tagOf('"a-b"')).toBe("a-b");
  expect(tagOf(null)).toBe("");
  expect(totalOf("bytes 0-9/1234")).toBe(1234);
  expect(totalOf("bytes */88")).toBe(88);
  expect(totalOf(null)).toBeNull();
});

test("papers in memory read as the scheme does: a stale tag is changed, an unknown ref gone", async () => {
  const bytes = memoryPaperBytes(new Map([["f", { bytes: new Uint8Array([1, 2, 3]), tag: "t1" }]]));
  expect(await bytes("f").head(2)).toEqual({ length: 3, tag: "t1", bytes: new Uint8Array([1, 2]) });
  expect(await bytes("f").range("t1", 1, 3)).toEqual(new Uint8Array([2, 3]));
  await expect(bytes("f").range("t0", 0, 1)).rejects.toMatchObject({ failure: "changed" });
  await expect(bytes("nope").whole()).rejects.toMatchObject({ failure: "gone" });
});

test("a file pdf.js can't read is broken; anything else unknown", () => {
  expect(failureOf(Object.assign(new Error("bad"), { name: "InvalidPDFException" }))).toBe(
    "broken",
  );
  expect(failureOf(new Error("?"))).toBe("unknown");
  expect(failureOf(null)).toBe("unknown");
});
