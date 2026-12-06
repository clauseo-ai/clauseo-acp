// CCITT fax compression (ITU-T T.4 and T.6) as TIFF stores scanned pages: Group 4 (two-dimensional, each row coded
// against the one above), Group 3 one-dimensional and Modified Huffman (each row as runs of white and black). Rows
// come out as packed bits, 1 for the code's black runs (the TIFF's photometric tag says which colour that is).

/** [run, code] pairs, code as its bits. */
const WHITE_TERM =
  "00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100";
const WHITE_MAKEUP =
  "11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011";
const BLACK_TERM =
  "0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111";
const BLACK_MAKEUP =
  "0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101";
const EXTENDED =
  "00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111";

/** A code table: by length, then code, the run it stands for. */
type Table = Map<number, Map<number, number>>;

function table(term: string, makeup: string): Table {
  const t: Table = new Map();
  const add = (code: string, run: number) => {
    let m = t.get(code.length);
    if (m === undefined) {
      m = new Map();
      t.set(code.length, m);
    }
    m.set(Number.parseInt(code, 2), run);
  };
  term.split(" ").forEach((c, i) => add(c, i));
  makeup.split(" ").forEach((c, i) => add(c, (i + 1) * 64));
  EXTENDED.split(" ").forEach((c, i) => add(c, 1792 + i * 64));
  return t;
}

let tables: [Table, Table] | null = null;

class Bits {
  #at = 0;
  constructor(
    readonly b: Uint8Array,
    readonly lsb: boolean,
  ) {}
  get done(): boolean {
    return this.#at >= this.b.length * 8;
  }
  bit(): number {
    const byte = this.b[this.#at >> 3] ?? 0;
    const i = this.#at & 7;
    this.#at++;
    return this.lsb ? (byte >> i) & 1 : (byte >> (7 - i)) & 1;
  }
  align(): void {
    this.#at = (this.#at + 7) & ~7;
  }
}

/** The most a page of rows may take, packed: 60 million pixels' worth. */
const MAX_BYTES = 7_500_000;

/** One run's length: makeup codes then a terminating one. */
function run(bits: Bits, t: Table): number {
  let total = 0;
  for (;;) {
    let code = 0;
    let found = -1;
    for (let len = 1; len <= 13; len++) {
      code = (code << 1) | bits.bit();
      const hit = t.get(len)?.get(code);
      if (hit !== undefined) {
        found = hit;
        break;
      }
    }
    if (found < 0) return -1;
    total += found;
    if (found < 64) return total;
  }
}

/** Changing elements of a row: where its colour flips, from white. */
function changes(row: Uint8Array, w: number): number[] {
  const out: number[] = [];
  let colour = 0;
  for (let x = 0; x < w; x++) {
    const v = (row[x >> 3]! >> (7 - (x & 7))) & 1;
    if (v !== colour) {
      out.push(x);
      colour = v;
    }
  }
  return out;
}

function fill(row: Uint8Array, from: number, to: number): void {
  for (let x = from; x < to; x++) row[x >> 3]! |= 0x80 >> (x & 7);
}

/** The decoded rows, packed (1 = black), or null when the data is not what was promised. */
export function ccitt(
  data: Uint8Array,
  w: number,
  h: number,
  mode: "g4" | "g3" | "mh",
  lsbFirst: boolean,
): Uint8Array | null {
  tables ??= [table(WHITE_TERM, WHITE_MAKEUP), table(BLACK_TERM, BLACK_MAKEUP)];
  const [white, black] = tables;
  const stride = (w + 7) >> 3;
  // never more than MAX_BYTES of rows, whatever width and row count the caller was told: a count that lies is not a
  // reason to allocate
  if (w <= 0 || h <= 0 || stride * h > MAX_BYTES) return null;
  const out = new Uint8Array(stride * h);
  const bits = new Bits(data, lsbFirst);
  let ref: number[] = [];
  for (let y = 0; y < h; y++) {
    const row = out.subarray(y * stride, (y + 1) * stride);
    if (mode === "mh") bits.align();
    if (mode !== "g4") {
      // one-dimensional rows: G3's end-of-line codes (eleven zeros and a one) may lead each row
      let a = 0;
      let colour = 0;
      while (a < w) {
        const r = run(bits, colour === 0 ? white : black);
        if (r < 0) return y > 0 ? out : null;
        if (colour === 1) fill(row, a, Math.min(a + r, w));
        a += r;
        colour ^= 1;
      }
      continue;
    }
    // two-dimensional: each row's changes coded against the reference row's (b1, b2)
    let a0 = -1;
    let colour = 0;
    // a row has at most w changes: a stream that steps more than that in one row is not a picture
    let steps = 0;
    while (a0 < w) {
      if (steps++ > 2 * w + 16) return y > 0 ? out : null;
      const start = Math.max(a0, 0);
      // b1: the reference row's first change after a0 of the colour opposite to a0's, found by halving (the
      // changes are in order): a search from the row's start each step took time growing with the width squared
      let lo = 0;
      let hi = ref.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ref[mid]! <= a0) lo = mid + 1;
        else hi = mid;
      }
      let i = lo;
      if (i < ref.length && i % 2 !== colour) i++;
      const b1 = ref[i] ?? w;
      const b2 = ref[i + 1] ?? w;
      if (bits.done) return y > 0 ? out : null;
      if (bits.bit() === 1) {
        // V0
        if (colour === 1) fill(row, start, b1);
        a0 = b1;
        colour ^= 1;
        continue;
      }
      const c2 = bits.bit();
      const c3 = bits.bit();
      if (c2 === 1) {
        // 01x: VR1 (011) or VL1 (010)
        const a1 = c3 === 1 ? b1 + 1 : b1 - 1;
        if (colour === 1) fill(row, start, a1);
        a0 = a1;
        colour ^= 1;
        continue;
      }
      if (c3 === 1) {
        // 001: horizontal, two runs
        const r1 = run(bits, colour === 0 ? white : black);
        const r2 = run(bits, colour === 0 ? black : white);
        if (r1 < 0 || r2 < 0) return y > 0 ? out : null;
        const a1 = start + r1;
        const a2 = a1 + r2;
        if (colour === 0) fill(row, a1, Math.min(a2, w));
        else fill(row, start, Math.min(a1, w));
        a0 = a2;
        continue;
      }
      const c4 = bits.bit();
      if (c4 === 1) {
        // 0001: pass
        if (colour === 1) fill(row, start, b2);
        a0 = b2;
        continue;
      }
      const c5 = bits.bit();
      const c6 = bits.bit();
      if (c5 === 1) {
        // 00001x: VR2 / VL2
        const a1 = c6 === 1 ? b1 + 2 : b1 - 2;
        if (colour === 1) fill(row, start, a1);
        a0 = a1;
        colour ^= 1;
        continue;
      }
      if (c6 === 1) {
        // 000001x: VR3 / VL3
        const a1 = bits.bit() === 1 ? b1 + 3 : b1 - 3;
        if (colour === 1) fill(row, start, a1);
        a0 = a1;
        colour ^= 1;
        continue;
      }
      // 000000…: end of the data (EOFB) or an extension this reader doesn't take
      return y > 0 ? out : null;
    }
    ref = changes(row, w);
  }
  return out;
}
