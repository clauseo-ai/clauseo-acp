// The picture decoders against files made to hurt them: every count, offset and length held to its own record, the
// budget charged before anything is allocated, the output capped as it grows, and nothing thrown.
import { expect, test } from "vitest";
import { ccitt } from "./ccitt.ts";
import { emfToSvg } from "./emf.ts";
import { draw } from "./index.ts";
import { decodeTiff } from "./tiff.ts";
import { wmfToSvg } from "./wmf.ts";

/** A little-endian TIFF: its header, then one directory of [tag, type, count, value] entries, then `tail`. */
function tiff(entries: readonly [number, number, number, number][], tail = new Uint8Array()) {
  const b = new Uint8Array(8 + 2 + entries.length * 12 + 4 + tail.length);
  const v = new DataView(b.buffer);
  b.set([0x49, 0x49, 42, 0]);
  v.setUint32(4, 8, true);
  v.setUint16(8, entries.length, true);
  entries.forEach(([tag, type, count, value], i) => {
    const e = 10 + i * 12;
    v.setUint16(e, tag, true);
    v.setUint16(e + 2, type, true);
    v.setUint32(e + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(e + 8, value, true);
    else v.setUint32(e + 8, value, true);
  });
  b.set(tail, 10 + entries.length * 12 + 4);
  return b;
}

test("a TIFF directory of thousands of tags no one reads, each claiming a million values past the end, is read at once", async () => {
  const junk = Array.from({ length: 4000 }, (_, i): [number, number, number, number] => [
    40000 + i,
    4,
    1 << 20,
    0x7fffffff,
  ]);
  const t0 = performance.now();
  expect(await decodeTiff(tiff(junk))).toBeNull();
  expect(performance.now() - t0).toBeLessThan(500);
});

test("a TIFF strip that inflates far past its image is inflated only as far as the image: the rest is never read", async () => {
  // 1×1 grey, one Deflate strip that inflates to 64 MiB of zeros
  const zeros = new Uint8Array(64 * 1024 * 1024);
  const packed = new Uint8Array(
    await new Response(
      new Blob([zeros]).stream().pipeThrough(new CompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const head = 10 + 7 * 12 + 4;
  const file = tiff(
    [
      [256, 3, 1, 1],
      [257, 3, 1, 1],
      [258, 3, 1, 8],
      [259, 3, 1, 8],
      [262, 3, 1, 1],
      [273, 4, 1, head],
      [279, 4, 1, packed.length],
    ],
    packed,
  );
  // every byte the platform's inflater hands on, counted
  const Platform = globalThis.DecompressionStream;
  let inflated = 0;
  class Counted {
    readonly writable: WritableStream<BufferSource>;
    readonly readable: ReadableStream<Uint8Array>;
    constructor(format: CompressionFormat) {
      const d = new Platform(format);
      this.writable = d.writable;
      this.readable = d.readable.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            inflated += chunk.length;
            out.enqueue(chunk);
          },
        }),
      );
    }
  }
  globalThis.DecompressionStream = Counted as unknown as typeof DecompressionStream;
  try {
    const px = await decodeTiff(file);
    expect(px).toMatchObject({ w: 1, h: 1, depth: 8 });
    // a few of the inflater's chunks at most, never the 64 MiB
    expect(inflated).toBeLessThan(4 * 1024 * 1024);
  } finally {
    globalThis.DecompressionStream = Platform;
  }
});

test("a TIFF that names its strips' tags again and again, each a million values long, over its budget, is refused at once: no repeat is read, and no list before the budget", async () => {
  // a 4 MiB tail the lists point into; 300 namings each of the offsets and the byte counts
  const tail = new Uint8Array(4 * 1024 * 1024);
  const head = 10 + 604 * 12 + 4;
  const lists = Array.from({ length: 300 }, (): [number, number, number, number][] => [
    [273, 4, 1_000_000, head],
    [279, 4, 1_000_000, head],
  ]).flat();
  const file = tiff(
    [[256, 4, 1, 6000], [257, 4, 1, 6000], [258, 3, 1, 8], [277, 3, 1, 3], ...lists],
    tail,
  );
  const t0 = performance.now();
  expect(await decodeTiff(file, 50 * 1024 * 1024)).toBeNull();
  expect(performance.now() - t0).toBeLessThan(300);
});

test("a TIFF whose decoding would pass the budget, or with more samples than a picture has, is refused before it is decoded", async () => {
  const big = tiff([
    [256, 4, 1, 6000],
    [257, 4, 1, 6000],
    [258, 3, 1, 8],
    [277, 3, 1, 3],
    [262, 3, 1, 2],
  ]);
  expect(await decodeTiff(big, 50 * 1024 * 1024)).toBeNull();
  const samples = tiff([
    [256, 3, 1, 4],
    [257, 3, 1, 4],
    [258, 3, 1, 8],
    [277, 3, 1, 4000],
  ]);
  expect(await decodeTiff(samples)).toBeNull();
});

/** An EMF: its header record, then `records` (each [type, payload words]), then EOF. */
function emf(records: readonly [number, readonly number[]][]): Uint8Array {
  const words: number[] = [];
  const header = Array.from({ length: 22 }, () => 0);
  header[0] = 1;
  header[1] = 88;
  header[4] = 100;
  header[5] = 100;
  header[10] = 0x464d4520;
  words.push(...header);
  for (const [type, payload] of records) words.push(type, 8 + payload.length * 4, ...payload);
  words.push(14, 20, 0, 0, 0);
  const b = new Uint8Array(words.length * 4);
  const v = new DataView(b.buffer);
  words.forEach((w, i) => v.setUint32(i * 4, w >>> 0, true));
  return b;
}

test("an EMF polygon that claims more points than it holds draws only its own: the records after it are never read as points", () => {
  // a POLYGON16 (86) claiming a million points with two in it, then rectangles a polygon would swallow
  const svg = emfToSvg(
    emf([
      [86, [0, 0, 10, 10, 1_000_000, 0x00050005, 0x000a000a]],
      ...Array.from({ length: 50 }, (): [number, number[]] => [43, [1, 1, 2, 2]]),
    ]),
  )!;
  const first = /<path d="([^"]*)"/.exec(svg)?.[1] ?? "";
  expect(first.match(/[ML]/g)).toHaveLength(2);
  expect(svg.match(/<path/g)).toHaveLength(51);
});

test("an EMF's SVG never passes its budget, a path being built included: only the <svg> wrapper is over it", () => {
  const lines = Array.from({ length: 5000 }, (_, i): [number, number[]] => [54, [i, i]]);
  const svg = emfToSvg(emf([[59, []], ...lines, [60, []], [64, []], ...lines]), 4096)!;
  const wrapper = svg.length - (svg.indexOf(">") + 1) - "</svg>".length;
  expect(wrapper).toBeLessThanOrEqual(4096);
  // a polygon of 30,000 points over a 4 KB budget is refused before its path is built, never drawn past it
  const many = Array.from({ length: 30_000 }, (_, i) => i);
  const one = emfToSvg(emf([[86, [0, 0, 10, 10, 30_000, ...many]]]), 4096)!;
  expect(one.match(/<path/g)).toBeNull();
});

test("an EMF whose font record ends early is still a picture or a placeholder: nothing thrown", async () => {
  // EXTCREATEFONTINDIRECTW (82) cut short: its face would be read past the record and the file
  const b = emf([[82, [1, 12]]]);
  expect(() => emfToSvg(b.subarray(0, b.length - 20))).not.toThrow();
  await expect(draw(b.subarray(0, b.length - 20))).resolves.not.toThrow();
});

test("a WMF poly-polygon whose counts claim more than the record holds draws only the record's points", () => {
  // a placeable-free header of nine words, the record, then the end record
  const head = [1, 9, 0x0300, 0, 1, 0, 0, 0, 0];
  // META_POLYPOLYGON: two polygons claiming 30000 points each, holding four
  const body = [2, 30000, 30000, 0, 0, 10, 0, 10, 10, 0, 10];
  const size = 3 + body.length;
  const all = [...head, size & 0xffff, size >>> 16, 0x0538, ...body, 3, 0, 0];
  const b = new Uint8Array(all.length * 2);
  const v = new DataView(b.buffer);
  all.forEach((w, i) => v.setUint16(i * 2, w & 0xffff, true));
  const svg = wmfToSvg(b) ?? "";
  const d = /<path d="([^"]*)"/.exec(svg)?.[1] ?? "";
  // the record's four points, drawn: neither more read from past it, nor an empty picture
  expect(d.match(/[ML]/g)).toHaveLength(4);
});

/** Bits as bytes, from a string of 0s and 1s, padded with `pad`. */
const bits = (s: string, pad = "0") => {
  const all = s.padEnd(Math.ceil(s.length / 8) * 8, pad);
  return Uint8Array.from({ length: all.length / 8 }, (_, i) =>
    parseInt(all.slice(i * 8, i * 8 + 8), 2),
  );
};

test("CCITT: runs past the row are clipped to it, and the row ends", () => {
  // Modified Huffman, an 8-pixel row: white makeup 2560 (000000011111) then white 0, black 2560 then black 0
  const out = ccitt(
    bits("000000011111" + "00110101" + "000000011111" + "0000110111"),
    8,
    1,
    "mh",
    false,
  );
  expect(out).not.toBeNull();
  expect(out!.length).toBe(1);
});

test("CCITT: codes that never end the row stop where the data ends, inside the time and the rows asked for", () => {
  // white 0 and black 0 over and over: the position never moves; a megabyte of it
  const pair = "00110101" + "0000110111";
  const data = bits(pair.repeat(400_000));
  const t0 = performance.now();
  const one = ccitt(data, 1728, 4, "mh", false);
  expect(performance.now() - t0).toBeLessThan(2000);
  expect(one).toBeNull();
  // Group 4 vertical codes that walk back and forth on a wide row: a step limit a row, the reference found by halving
  const vl3vr3 = bits(("0000010" + "0000011").repeat(200_000));
  const t1 = performance.now();
  ccitt(vl3vr3, 60_000, 50, "g4", false);
  expect(performance.now() - t1).toBeLessThan(2000);
});

test("CCITT: a row count that lies is not a reason to allocate", () => {
  expect(ccitt(bits("1"), 60_000, 1_000_000, "g4", false)).toBeNull();
  // a true count over short data: the rows the data held, the rest blank
  const rows = ccitt(bits("1111"), 8, 1000, "g4", false);
  expect(rows?.length).toBe(1000);
});
