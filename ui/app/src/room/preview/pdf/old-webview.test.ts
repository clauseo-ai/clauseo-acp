// @vitest-environment happy-dom
// The PDF view on a webview without the built-ins pdf.js 6.5 uses that the oldest webviews the app supports lack
// (decision record 0068): each is deleted before pdf.js loads, then a PDF opens through the real parser and viewer,
// its pages are shown and its words read. pdf.js's legacy build and pdf-builtins.ts put them back. Syntax a webview
// cannot parse is not tested here (Node parses it all); a view that cannot load says so (doc-tab-old.test.tsx).
import { afterAll, beforeAll, expect, test } from "vitest";
import { samplePdf } from "../../../review/pdf-sample.ts";
import { memoryPaperBytes } from "../../../transport/paper-bytes.ts";

/** Each built-in deleted, by where it lives and its name: the ones Safari 17.0 or Chromium 112 lack. */
const MISSING: readonly [object, string][] = [
  [Promise, "withResolvers"],
  [Promise, "try"],
  [AbortSignal, "any"],
  [ArrayBuffer.prototype, "transferToFixedLength"],
  [Map.prototype, "getOrInsertComputed"],
  [Map.prototype, "getOrInsert"],
  [WeakMap.prototype, "getOrInsertComputed"],
  [WeakMap.prototype, "getOrInsert"],
  [Uint8Array.prototype, "toHex"],
  [Uint8Array.prototype, "toBase64"],
  [Uint8Array, "fromBase64"],
  [Uint8Array, "fromHex"],
  [Math, "sumPrecise"],
  [RegExp, "escape"],
  [URL, "parse"],
  [Blob.prototype, "bytes"],
  [Response.prototype, "bytes"],
  [globalThis, "Float16Array"],
];

// before anything of pdf.js loads; from the owner and whatever it inherits from (happy-dom's AbortSignal and URL take
// theirs from Node's)
for (const [owner, name] of MISSING)
  for (let at: object | null = owner; at !== null && Reflect.get(at, name) !== undefined;)
    if (!Reflect.deleteProperty(at, name) || Object.hasOwn(at, name) === false)
      at = Object.getPrototypeOf(at);
const gone = MISSING.filter(([owner, name]) => Reflect.get(owner, name) === undefined).length;

const { parserInThread } = await import("../../../testing/pdf-parser.ts");
let done = () => {};
let openPdf: (typeof import("./engine.ts"))["openPdf"];
let Stage: (typeof import("./stage.ts"))["Stage"];

beforeAll(async () => {
  done = await parserInThread();
  ({ openPdf } = await import("./engine.ts"));
  ({ Stage } = await import("./stage.ts"));
});
afterAll(() => done());

test("a PDF opens, shows and reads without the built-ins the oldest supported webviews lack", async () => {
  expect(gone).toBe(MISSING.length);
  const papers = memoryPaperBytes(new Map([["a", { bytes: samplePdf(), tag: "a1" }]]));
  const opening = openPdf(
    papers("a"),
    async () => null,
    () => {},
  );
  const doc = await opening.document;
  expect(doc.numPages).toBe(2);
  const box = document.createElement("div");
  document.body.append(box);
  const quiet = () => {};
  const stage = new Stage(box, {
    page: quiet,
    zoom: quiet,
    found: quiet,
    drawn: quiet,
    text: quiet,
    linkOut: quiet,
  });
  await stage.show(doc, null);
  expect(stage.pages).toBe(2);
  expect(await stage.textOf(1)).toContain("Lease of Unit 4, Quay Street");
  stage.destroy();
  opening.destroy();
  // what pdf.js calls is there again, as its legacy build and pdf-builtins.ts set it
  for (const [owner, name] of [
    [Promise, "withResolvers"],
    [AbortSignal, "any"],
    [ArrayBuffer.prototype, "transferToFixedLength"],
    [Map.prototype, "getOrInsertComputed"],
    [Uint8Array.prototype, "toHex"],
  ] as const)
    expect(typeof Reflect.get(owner, name)).toBe("function");
});
