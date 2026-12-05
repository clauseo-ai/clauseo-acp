// A .docx's zip, read from its central directory with every size bounded. The file may come from the other side, so
// nothing it declares is trusted: the directory's count and offsets are checked against the bytes, each part is
// inflated through the platform's own DecompressionStream with its output counted as it comes (a part that inflates
// past what it declares, or past the limits, stops there: a zip bomb costs at most the limit), names are matched
// without case as OOXML's part names are, and an encrypted, split or zip64 file is refused by name. Nothing here
// writes, fetches or runs anything.

/** The most this reader takes on: what the view refuses past, so a hostile file costs a bounded amount. */
export const ZIP_LIMITS = {
  /** The whole file. */
  file: 200 * 1024 * 1024,
  /** Entries in the directory. */
  entries: 10_000,
  /** One part, inflated. */
  part: 96 * 1024 * 1024,
  /** Every part read from one file, inflated, added up. */
  total: 320 * 1024 * 1024,
} as const;

/** Why a zip could not be read. `encrypted` is a password-protected Word file (an OLE container, not a zip). */
export type ZipFailure = "not_zip" | "encrypted" | "unsupported" | "too_large" | "corrupt";

export class ZipError extends Error {
  readonly why: ZipFailure;
  constructor(why: ZipFailure, detail: string) {
    super(detail);
    this.why = why;
  }
}

type Entry = {
  name: string;
  method: number;
  flags: number;
  packed: number;
  size: number;
  local: number;
};

const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u32 = (b: Uint8Array, at: number) =>
  (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0;

/** An OLE compound file: what Word writes for a password-protected .docx, and what a .doc is. */
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function findEnd(b: Uint8Array): number {
  // the end record is 22 bytes and may carry a comment of up to 65535
  const stop = Math.max(0, b.length - 22 - 0xffff);
  for (let at = b.length - 22; at >= stop; at--) {
    if (b[at] === 0x50 && b[at + 1] === 0x4b && b[at + 2] === 0x05 && b[at + 3] === 0x06) return at;
  }
  return -1;
}

const NAMES = new TextDecoder("utf-8", { fatal: false });

/** A read zip: its part names, and each part's bytes on demand. */
export class Zip {
  readonly #bytes: Uint8Array;
  readonly #entries = new Map<string, Entry>();
  #spent = 0;
  readonly #total: number;

  /** `total`: every part read, inflated, added up (ZIP_LIMITS.total; smaller only in tests). */
  constructor(bytes: Uint8Array, total: number = ZIP_LIMITS.total) {
    this.#total = Math.min(total, ZIP_LIMITS.total);
    if (bytes.length > ZIP_LIMITS.file) throw new ZipError("too_large", "file");
    if (OLE.every((v, i) => bytes[i] === v)) throw new ZipError("encrypted", "ole");
    if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b)
      throw new ZipError("not_zip", "signature");
    const end = findEnd(bytes);
    if (end < 0) throw new ZipError("corrupt", "no end record");
    if (u16(bytes, end + 4) !== 0 || u16(bytes, end + 6) !== 0)
      throw new ZipError("unsupported", "split");
    const count = u16(bytes, end + 10);
    const dirSize = u32(bytes, end + 12);
    const dirAt = u32(bytes, end + 16);
    if (count === 0xffff || dirAt === 0xffffffff) throw new ZipError("unsupported", "zip64");
    if (count > ZIP_LIMITS.entries) throw new ZipError("too_large", "entries");
    if (dirAt + dirSize > end) throw new ZipError("corrupt", "directory past its end");
    this.#bytes = bytes;
    let at = dirAt;
    for (let i = 0; i < count; i++) {
      if (at + 46 > end || u32(bytes, at) !== 0x02014b50)
        throw new ZipError("corrupt", "directory entry");
      const flags = u16(bytes, at + 8);
      const method = u16(bytes, at + 10);
      const packed = u32(bytes, at + 20);
      const size = u32(bytes, at + 24);
      const nameLen = u16(bytes, at + 28);
      const extraLen = u16(bytes, at + 30);
      const noteLen = u16(bytes, at + 32);
      const local = u32(bytes, at + 42);
      if (at + 46 + nameLen > end) throw new ZipError("corrupt", "name past the directory");
      const name = NAMES.decode(bytes.subarray(at + 46, at + 46 + nameLen));
      if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff)
        throw new ZipError("unsupported", "zip64");
      // the first entry of a name wins, as Word's reader does; a later duplicate is never read
      const key = name.replace(/^\/+/, "").toLowerCase();
      if (!this.#entries.has(key))
        this.#entries.set(key, { name, method, flags, packed, size, local });
      at += 46 + nameLen + extraLen + noteLen;
    }
  }

  /** Every part's name, as the directory spells it. */
  names(): string[] {
    return [...this.#entries.values()].map((e) => e.name);
  }

  has(name: string): boolean {
    return this.#entries.has(name.replace(/^\/+/, "").toLowerCase());
  }

  /** The inflated size the directory declares for a part, or -1 when there is none. */
  sizeOf(name: string): number {
    return this.#entries.get(name.replace(/^\/+/, "").toLowerCase())?.size ?? -1;
  }

  /** A part's bytes, or null when the file has no such part. Throws a ZipError when the part is encrypted, uses a
   * method other than stored or deflate, lies about its sizes or passes a limit. */
  async read(name: string, limit: number = ZIP_LIMITS.part): Promise<Uint8Array | null> {
    const e = this.#entries.get(name.replace(/^\/+/, "").toLowerCase());
    if (e === undefined) return null;
    if ((e.flags & 1) !== 0) throw new ZipError("encrypted", name);
    const cap = Math.min(limit, ZIP_LIMITS.part, this.#total - this.#spent);
    if (e.size > cap) throw new ZipError("too_large", name);
    // charged before inflating, not after: reads begun together each see what the others will spend
    this.#spent += e.size;
    const b = this.#bytes;
    if (e.local + 30 > b.length || u32(b, e.local) !== 0x04034b50)
      throw new ZipError("corrupt", "local header");
    const start = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28);
    if (start + e.packed > b.length) throw new ZipError("corrupt", "data past the file");
    const packed = b.subarray(start, start + e.packed);
    let out: Uint8Array;
    if (e.method === 0) {
      if (e.packed !== e.size) throw new ZipError("corrupt", "stored sizes differ");
      out = packed;
    } else if (e.method === 8) {
      out = await inflate(packed, e.size);
    } else throw new ZipError("unsupported", `method ${e.method}`);
    return out;
  }
}

/** Inflates raw deflate data that declares `size` bytes, stopping the moment it passes them. */
async function inflate(packed: Uint8Array, size: number): Promise<Uint8Array> {
  const stream = new Blob([packed as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const out = new Uint8Array(size);
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) {
        await reader.cancel();
        throw new ZipError("corrupt", "inflates past its declared size");
      }
      out.set(value, at);
      at += value.length;
    }
  } catch (error) {
    if (error instanceof ZipError) throw error;
    throw new ZipError("corrupt", "deflate");
  }
  if (at !== size) throw new ZipError("corrupt", "inflates short of its declared size");
  return out;
}
