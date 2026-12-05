// A PNG from decoded pixels: one bit per pixel for a black-and-white scan, eight for grey, twenty-four for colour,
// deflated with the platform's CompressionStream. What tiff.ts turns a TIFF into, since only Safari draws TIFF.

let crcTable: Uint32Array | null = null;

function crc32(parts: readonly Uint8Array[]): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const p of parts) for (const byte of p) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  const t = new TextEncoder().encode(type);
  out.set(t, 4);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32([t, data]));
  return out;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Rows of `w` pixels: packed bits (1 = black) at depth 1, grey at 8, RGB at 24. */
export async function png(
  rows: Uint8Array,
  w: number,
  h: number,
  depth: 1 | 8 | 24,
): Promise<Uint8Array> {
  const stride = depth === 1 ? (w + 7) >> 3 : depth === 8 ? w : w * 3;
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    const row = rows.subarray(y * stride, (y + 1) * stride);
    // PNG's one-bit grey is 1 for white: a scan's black is flipped
    if (depth === 1)
      for (let i = 0; i < stride; i++) raw[y * (stride + 1) + 1 + i] = ~row[i]! & 0xff;
    else raw.set(row, y * (stride + 1) + 1);
  }
  const head = new Uint8Array(13);
  const v = new DataView(head.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  head[8] = depth === 24 ? 8 : depth;
  head[9] = depth === 24 ? 2 : 0;
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", head),
    chunk("IDAT", await deflate(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
