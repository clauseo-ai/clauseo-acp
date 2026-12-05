// A Windows Metafile (WMF, [MS-WMF]) as SVG: its records played into gdi.ts, in the picture's own logical units, framed
// by its placeable header's box or the window it sets. Older Word files keep clip art, logos and OLE previews this way.
import { dibUrl, Gdi, rgb } from "./gdi.ts";

/** A packed DIB split into its header (with its colour table) and its bits. */
export function splitDib(d: Uint8Array): [Uint8Array, Uint8Array] | null {
  if (d.length < 40) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const size = v.getUint32(0, true);
  if (size < 12 || size > d.length) return null;
  const bits = size === 12 ? v.getUint16(10, true) : v.getUint16(14, true);
  const compression = size >= 40 ? v.getUint32(16, true) : 0;
  const used = size >= 40 ? v.getUint32(32, true) : 0;
  const colors = used || (bits <= 8 ? 1 << bits : 0);
  const masks = size === 40 && (compression === 3 || compression === 6) ? 12 : 0;
  const head = size + masks + colors * (size === 12 ? 3 : 4);
  if (head >= d.length) return null;
  return [d.subarray(0, head), d.subarray(head)];
}

/** The SVG of a WMF, or null when the bytes are not one; at most `budget` bytes of it. Every count, offset and length
 * a record gives is held to that record, as in emf.ts. */
export function wmfToSvg(b: Uint8Array, budget?: number): string | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => (o + 2 <= b.length ? v.getUint16(o, true) : 0);
  const i16 = (o: number) => (o + 2 <= b.length ? v.getInt16(o, true) : 0);
  const u32 = (o: number) => (o + 4 <= b.length ? v.getUint32(o, true) : 0);
  let at = 0;
  let box: { x: number; y: number; w: number; h: number } | undefined;
  if (u32(0) === 0x9ac6cdd7) {
    const l = i16(6);
    const t = i16(8);
    box = { x: l, y: t, w: i16(10) - l, h: i16(12) - t };
    at = 22;
  }
  if (b.length < at + 18 || (u16(at) !== 1 && u16(at) !== 2) || u16(at + 2) !== 9) return null;
  const slots: (number | null)[] = Array.from({ length: Math.min(u16(at + 10), 4096) }, () => null);
  at += 18;
  const g = new Gdi(budget);
  let next = 1;
  // the lowest slot that may be free: the table is searched from there, not from its start each time
  let free = 0;
  const make = (o: Parameters<Gdi["objects"]["set"]>[1]) => {
    // the lowest free slot in the file's object table holds it; with none free, GDI makes nothing
    while (free < slots.length && slots[free] !== null) free++;
    if (free >= slots.length) return;
    const id = next++;
    slots[free] = id;
    g.objects.set(id, o);
  };
  let winOrg: [number, number] = [0, 0];
  let winExt: [number, number] | null = null;
  const color = (o: number) => rgb(u16(o) | (u16(o + 2) << 16));
  // the end of the record being read: no read goes past it
  let end = 0;
  const pts = (o: number, n: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < n && o + i * 4 + 4 <= end; i++)
      out.push([i16(o + i * 4), i16(o + i * 4 + 2)]);
    return out;
  };
  const dib = (o: number, end: number) => {
    const parts = splitDib(b.subarray(o, end));
    return parts === null ? null : dibUrl(parts[0], parts[1]);
  };
  let records = 0;
  while (at + 6 <= b.length && records++ < 500_000 && !g.full) {
    const size = u32(at) * 2;
    const fn = u16(at + 4);
    if (size < 6 || at + size > b.length) break;
    const p = at + 6;
    end = at + size;
    switch (fn) {
      case 0x0000:
        at = b.length;
        continue;
      case 0x020b:
        winOrg = [i16(p + 2), i16(p)];
        break;
      case 0x020c:
        winExt = [i16(p + 2), i16(p)];
        break;
      case 0x0102:
        g.bkMode = u16(p);
        break;
      case 0x0106:
        g.fillMode = u16(p);
        break;
      case 0x012e:
        g.textAlign = u16(p);
        break;
      case 0x0209:
        g.textColor = color(p);
        break;
      case 0x0201:
        g.bkColor = color(p);
        break;
      case 0x001e:
        g.save();
        break;
      case 0x0127:
        g.restore(i16(p));
        break;
      case 0x012d: {
        const id = slots[u16(p)];
        if (id != null) g.select(id);
        break;
      }
      case 0x01f0: {
        const slot = u16(p);
        const id = slots[slot];
        if (id != null) g.objects.delete(id);
        if (slot < slots.length) {
          slots[slot] = null;
          free = Math.min(free, slot);
        }
        break;
      }
      case 0x02fa:
        make({ k: "pen", none: (u16(p) & 0xf) === 5, w: i16(p + 2), c: color(p + 6) });
        break;
      case 0x02fc:
        make({ k: "brush", none: u16(p) === 1, c: color(p + 2) });
        break;
      case 0x02fb: {
        let face = "";
        for (let i = 0; i < 32 && p + 18 + i < end; i++) {
          const c = b[p + 18 + i] ?? 0;
          if (c === 0) break;
          face += String.fromCharCode(c);
        }
        make({
          k: "font",
          h: i16(p),
          angle: i16(p + 4),
          weight: Math.min(Math.max(i16(p + 8) || 400, 100), 900),
          italic: b[p + 10] !== 0,
          under: b[p + 11] !== 0,
          strike: b[p + 12] !== 0,
          face: face || "Arial",
        });
        break;
      }
      case 0x00f7:
      case 0x01f9:
      case 0x0142:
      case 0x06ff:
        // a palette, a pattern brush or a region: it takes a slot all the same
        make(
          fn === 0x0142 || fn === 0x01f9
            ? { k: "brush", none: false, c: "#808080" }
            : { k: "other" },
        );
        break;
      case 0x0214:
        g.moveTo(i16(p + 2), i16(p));
        break;
      case 0x0213:
        g.lineTo(i16(p + 2), i16(p));
        break;
      case 0x041b:
        g.rect(i16(p + 6), i16(p + 4), i16(p + 2), i16(p));
        break;
      case 0x0418:
        g.ellipse(i16(p + 6), i16(p + 4), i16(p + 2), i16(p));
        break;
      case 0x061c:
        g.rect(i16(p + 10), i16(p + 8), i16(p + 6), i16(p + 4), i16(p + 2), i16(p));
        break;
      case 0x0324:
        g.polygon(pts(p + 2, u16(p)));
        break;
      case 0x0325:
        g.polyline(pts(p + 2, u16(p)));
        break;
      case 0x0538: {
        // the counts, then the points, all within the record
        const n = Math.min(u16(p), Math.floor((end - p - 2) / 2));
        let o = p + 2 + n * 2;
        const list: [number, number][][] = [];
        for (let i = 0; i < n && o < end; i++) {
          const c = Math.min(u16(p + 2 + i * 2), Math.floor((end - o) / 4));
          list.push(pts(o, c));
          o += c * 4;
        }
        g.polyPolygon(list);
        break;
      }
      case 0x0521: {
        const s = p + 2;
        const n = Math.min(u16(p), Math.max(end - s, 0));
        const after = s + n + (n % 2);
        if (after + 4 > end) break;
        g.text(i16(after + 2), i16(after), String.fromCharCode(...b.subarray(s, s + n)));
        break;
      }
      case 0x0a32: {
        const y = i16(p);
        const x = i16(p + 2);
        const n = u16(p + 4);
        const opts = u16(p + 6);
        const s = p + 8 + (opts & 6 ? 8 : 0);
        const words = String.fromCharCode(...b.subarray(s, Math.min(s + n, end)));
        const dxAt = s + n + (n % 2);
        const dx: number[] = [];
        if (dxAt + n * 2 <= end) for (let i = 0; i < n; i++) dx.push(i16(dxAt + i * 2));
        g.text(x, y, words, dx.length === n ? dx : undefined);
        break;
      }
      case 0x0f43: {
        const url = dib(p + 22, end);
        if (url !== null) g.image(i16(p + 20), i16(p + 18), i16(p + 16), i16(p + 14), url);
        break;
      }
      case 0x0b41: {
        const url = size > 26 ? dib(p + 20, end) : null;
        if (url !== null) g.image(i16(p + 18), i16(p + 16), i16(p + 14), i16(p + 12), url);
        break;
      }
      case 0x0940: {
        const url = size > 22 ? dib(p + 16, end) : null;
        if (url !== null) g.image(i16(p + 14), i16(p + 12), i16(p + 10), i16(p + 8), url);
        break;
      }
      default:
        break;
    }
    at += size;
  }
  const frame =
    box ??
    (winExt === null
      ? undefined
      : { x: winOrg[0], y: winOrg[1], w: Math.abs(winExt[0]), h: Math.abs(winExt[1]) });
  return g.svg(frame);
}
