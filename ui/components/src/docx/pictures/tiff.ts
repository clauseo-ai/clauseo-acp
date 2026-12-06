// A TIFF's first image as a PNG, for the windows that can't draw TIFF (Chromium; Safari can, but one path is kept for
// both). Strips or tiles; uncompressed, PackBits, LZW, Deflate, and the fax codes a scanned page uses (Group 4, Group 3,
// Modified Huffman); black and white, grey, palette, RGB (an alpha laid on white) and CMYK. JPEG inside TIFF is not
// read: such a picture keeps its placeholder.
import { ccitt } from "./ccitt.ts";
import { png } from "./png.ts";

const MAX_PIXELS = 60_000_000;

/** Each byte with its bits in the other order (FillOrder 2). */
const REVERSED = Uint8Array.from({ length: 256 }, (_, n) => {
  let r = 0;
  for (let i = 0; i < 8; i++) r |= ((n >> i) & 1) << (7 - i);
  return r;
});

type Ifd = Map<number, number[]>;

/** The tags this reader uses; any other's values are never read. */
const TAGS = new Set([
  256, 257, 258, 259, 262, 266, 273, 277, 278, 279, 284, 292, 317, 320, 322, 323, 324, 325,
]);

/** The strips' or tiles' offsets and byte counts: a list as long as the file says, read only once the image is
 * known to be within the budget, and then only as far as the image needs. */
const LISTS = new Set([273, 279, 324, 325]);

/** Where a long list lies in the file, to read later. */
type Later = { type: number; count: number; where: number };

/** The first image's directory: the tags this reader uses, each the first time the directory names it (a tag named
 * again is not read at all), with as many values as its count says and the file holds (a count past the file's end
 * is not read, and no tag holds more than a million values); the strips' lists only noted, not read. */
function readIfd(b: Uint8Array): {
  ifd: Ifd;
  lists: Map<number, Later>;
  le: boolean;
  value: (t: number, o: number) => number;
} | null {
  if (b.length < 8) return null;
  const le = b[0] === 0x49 && b[1] === 0x49;
  if (!le && !(b[0] === 0x4d && b[1] === 0x4d)) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => (o + 2 <= b.length ? v.getUint16(o, le) : 0);
  const u32 = (o: number) => (o + 4 <= b.length ? v.getUint32(o, le) : 0);
  if (u16(2) !== 42) return null;
  const at = u32(4);
  const n = u16(at);
  if (at === 0 || n === 0 || n > 4096) return null;
  const SIZE: Readonly<Record<number, number>> = { 1: 1, 3: 2, 4: 4, 16: 8 };
  const ifd: Ifd = new Map();
  const lists = new Map<number, Later>();
  const value = (type: number, o: number) =>
    type === 1 ? (b[o] ?? 0) : type === 3 ? u16(o) : u32(o);
  for (let i = 0; i < n; i++) {
    const e = at + 2 + i * 12;
    const tag = u16(e);
    // the first naming of a tag is the one read; another is passed over before anything of it is read
    if (!TAGS.has(tag) || ifd.has(tag) || lists.has(tag)) continue;
    const type = u16(e + 2);
    const count = Math.min(u32(e + 4), 1 << 20);
    const size = SIZE[type];
    if (size === undefined || count === 0) continue;
    const where = size * count <= 4 ? e + 8 : u32(e + 8);
    // values must lie in the file: a count that runs past it is a file that lies
    if (where + size * count > b.length) continue;
    if (LISTS.has(tag)) {
      lists.set(tag, { type, count, where });
      continue;
    }
    const vals: number[] = [];
    for (let k = 0; k < count; k++) vals.push(value(type, where + k * size));
    ifd.set(tag, vals);
  }
  return { ifd, lists, le, value };
}

/** Up to `most` values of a noted list. */
function readList(
  l: Later | undefined,
  most: number,
  value: (t: number, o: number) => number,
): number[] {
  if (l === undefined) return [];
  const size = l.type === 1 ? 1 : l.type === 3 ? 2 : l.type === 16 ? 8 : 4;
  const out: number[] = [];
  for (let k = 0; k < Math.min(l.count, most); k++) out.push(value(l.type, l.where + k * size));
  return out;
}

function packBits(d: Uint8Array, want: number): Uint8Array {
  const out = new Uint8Array(want);
  let o = 0;
  let i = 0;
  while (i < d.length && o < want) {
    const n = (d[i++]! << 24) >> 24;
    if (n >= 0) {
      for (let k = 0; k <= n && o < want; k++) out[o++] = d[i++] ?? 0;
    } else if (n !== -128) {
      const byte = d[i++] ?? 0;
      for (let k = 0; k < 1 - n && o < want; k++) out[o++] = byte;
    }
  }
  return out;
}

function lzw(d: Uint8Array, want: number): Uint8Array {
  const out = new Uint8Array(want);
  let o = 0;
  let bit = 0;
  const read = (width: number) => {
    let v = 0;
    for (let k = 0; k < width; k++) {
      const byte = d[(bit + k) >> 3] ?? 0;
      v = (v << 1) | ((byte >> (7 - ((bit + k) & 7))) & 1);
    }
    bit += width;
    return v;
  };
  let dict: Uint8Array[] = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < 256; i++) dict.push(Uint8Array.of(i));
    dict.push(new Uint8Array(), new Uint8Array());
  };
  reset();
  let width = 9;
  let prev: Uint8Array | null = null;
  while (bit + width <= d.length * 8 && o < want) {
    const code = read(width);
    if (code === 257) break;
    if (code === 256) {
      reset();
      width = 9;
      prev = null;
      continue;
    }
    let entry = dict[code];
    if (entry === undefined) {
      if (prev === null || code !== dict.length) break;
      entry = new Uint8Array(prev.length + 1);
      entry.set(prev);
      entry[prev.length] = prev[0]!;
    }
    const room = Math.min(entry.length, want - o);
    out.set(entry.subarray(0, room), o);
    o += room;
    if (prev !== null && dict.length < 4096) {
      const add = new Uint8Array(prev.length + 1);
      add.set(prev);
      add[prev.length] = entry[0]!;
      dict.push(add);
    }
    prev = entry;
    // TIFF's LZW widens its codes one entry early
    if (dict.length + 1 >= 1 << width && width < 12) width++;
  }
  return out;
}

/** A Deflate strip, inflated only as far as the `want` bytes it should hold: a strip that would inflate further is
 * cut there, never held whole. */
async function inflate(d: Uint8Array, want: number): Promise<Uint8Array> {
  const reader = new Blob([d as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const out = new Uint8Array(want);
  let at = 0;
  try {
    while (at < want) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = Math.min(value.length, want - at);
      out.set(value.subarray(0, room), at);
      at += room;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return out;
}

/** A TIFF's first image as rows: packed bits (1 = black) at depth 1, grey at 8, RGB at 24. */
export type Pixels = { rows: Uint8Array; w: number; h: number; depth: 1 | 8 | 24 };

/** The PNG of a TIFF's first image, or null when it is not one this reader takes or its decoding would take more
 * than `budget` bytes. */
export async function tiffToPng(b: Uint8Array, budget = 1 << 30): Promise<Uint8Array | null> {
  const px = await decodeTiff(b, budget);
  return px === null ? null : png(px.rows, px.w, px.h, px.depth);
}

/** A TIFF's first image decoded, or null when it is not one this reader takes, or when what decoding it would hold
 * (the image as stored, its pixels, a strip or tile's worth) passes `budget` bytes: charged before any of it is
 * allocated. */
export async function decodeTiff(b: Uint8Array, budget = 1 << 30): Promise<Pixels | null> {
  const head = readIfd(b);
  if (head === null) return null;
  const { ifd } = head;
  const one = (tag: number, d: number) => ifd.get(tag)?.[0] ?? d;
  const w = one(256, 0);
  const h = one(257, 0);
  if (w <= 0 || h <= 0 || w * h > MAX_PIXELS) return null;
  const bps = one(258, 1);
  const spp = one(277, 1);
  const comp = one(259, 1);
  const photo = one(262, 0);
  const lsb = one(266, 1) === 2;
  if (one(284, 1) !== 1 || ![1, 2, 4, 8, 16].includes(bps)) return null;
  // one to five samples a pixel: grey, palette, RGB, RGB with alpha, CMYK (with alpha)
  if (spp < 1 || spp > 5) return null;
  const rowBytes = Math.ceil((w * bps * spp) / 8);
  const tiled = ifd.has(322);
  const tw = tiled ? one(322, w) : w;
  const th = tiled ? one(323, h) : Math.min(one(278, h), h);
  if (tw <= 0 || th <= 0 || tw > 65_535 || th > 65_535 || tw * th > MAX_PIXELS) return null;
  const tileRow = Math.ceil((tw * bps * spp) / 8);
  // what decoding holds at once: the image as stored, its pixels out, and one strip or tile
  const grey0 = (photo === 0 || photo === 1) && spp === 1;
  const holds = rowBytes * h + w * h * (bps === 1 && spp === 1 ? 0 : grey0 ? 1 : 3) + tileRow * th;
  if (holds > budget) return null;
  // only now, within the budget, the strips' lists: as many as the image has strips or tiles
  const across = tiled ? Math.ceil(w / tw) : 1;
  const pieces = across * Math.ceil(h / th);
  const offsets = readList(head.lists.get(tiled ? 324 : 273), pieces, head.value);
  const counts = readList(head.lists.get(tiled ? 325 : 279), pieces, head.value);
  const image = new Uint8Array(rowBytes * h);
  for (let i = 0; i < offsets.length; i++) {
    const off = offsets[i]!;
    const len = Math.min(counts[i] ?? b.length - off, b.length - off);
    if (off >= b.length || len <= 0) continue;
    const raw = b.subarray(off, off + len);
    const rows = Math.min(th, h - Math.floor(i / across) * th);
    if (rows <= 0) continue;
    const want = tileRow * th;
    let d: Uint8Array | null;
    if (comp === 1) d = raw;
    else if (comp === 32773) d = packBits(raw, want);
    else if (comp === 5) d = lzw(raw, want);
    else if (comp === 8 || comp === 32946) d = await inflate(raw, want).catch(() => null);
    else if (comp === 4 || comp === 3 || comp === 2) {
      if (bps !== 1 || spp !== 1) return null;
      const g3opts = one(292, 0);
      // G3 with two-dimensional rows is left out: it is rare in Word files
      if (comp === 3 && (g3opts & 1) === 1) return null;
      d = ccitt(raw, tw, rows, comp === 4 ? "g4" : comp === 3 ? "g3" : "mh", lsb);
    } else return null;
    if (d === null) return null;
    if (lsb && comp <= 8) d = d.map((x) => REVERSED[x]!);
    // predictor 2: each sample after the first in a row is the difference from the one before
    if (one(317, 1) === 2 && bps === 8)
      for (let r = 0; r < rows; r++)
        for (let x = spp; x < tileRow; x++)
          d[r * tileRow + x] = (d[r * tileRow + x]! + d[r * tileRow + x - spp]!) & 255;
    // place the strip or tile
    const tx = tiled ? (i % across) * tw : 0;
    const ty = tiled ? Math.floor(i / across) * th : i * th;
    const xBytes = Math.floor((tx * bps * spp) / 8);
    const copy = Math.min(tileRow, rowBytes - xBytes);
    for (let r = 0; r < rows && ty + r < h; r++)
      image.set(d.subarray(r * tileRow, r * tileRow + copy), (ty + r) * rowBytes + xBytes);
  }
  // black and white stays one bit a pixel, 1 for black
  if (bps === 1 && spp === 1 && photo !== 3) {
    // the fax codes' runs are bit values too: which of them is black is the photometric tag's to say
    if (photo === 1) for (let i = 0; i < image.length; i++) image[i] = ~image[i]! & 0xff;
    return { rows: image, w, h, depth: 1 };
  }
  const sample = (row: number, x: number, s: number): number => {
    const idx = x * spp + s;
    if (bps === 8) return image[row * rowBytes + idx]!;
    if (bps === 16) return image[row * rowBytes + idx * 2 + (head.le ? 1 : 0)]!;
    const bit = idx * bps;
    const v = (image[row * rowBytes + (bit >> 3)]! >> (8 - bps - (bit & 7))) & ((1 << bps) - 1);
    return photo === 3 ? v : Math.round((v * 255) / ((1 << bps) - 1));
  };
  const map = ifd.get(320);
  const grey = (photo === 0 || photo === 1) && spp === 1;
  const out = new Uint8Array(w * h * (grey ? 1 : 3));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (grey) {
        const g = sample(y, x, 0);
        out[y * w + x] = photo === 0 ? 255 - g : g;
        continue;
      }
      let r: number;
      let g: number;
      let bl: number;
      if (photo === 3 && map !== undefined) {
        const i = sample(y, x, 0);
        const n = 1 << bps;
        r = (map[i] ?? 0) >> 8;
        g = (map[n + i] ?? 0) >> 8;
        bl = (map[2 * n + i] ?? 0) >> 8;
      } else if (photo === 5 && spp >= 4) {
        const k = 255 - sample(y, x, 3);
        r = ((255 - sample(y, x, 0)) * k) / 255;
        g = ((255 - sample(y, x, 1)) * k) / 255;
        bl = ((255 - sample(y, x, 2)) * k) / 255;
      } else if (photo === 2 && spp >= 3) {
        r = sample(y, x, 0);
        g = sample(y, x, 1);
        bl = sample(y, x, 2);
        if (spp >= 4) {
          const a = sample(y, x, 3) / 255;
          r = r * a + 255 * (1 - a);
          g = g * a + 255 * (1 - a);
          bl = bl * a + 255 * (1 - a);
        }
      } else return null;
      const o = (y * w + x) * 3;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = bl;
    }
  return { rows: out, w, h, depth: grey ? 8 : 24 };
}
