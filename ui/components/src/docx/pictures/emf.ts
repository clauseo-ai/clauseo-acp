// An Enhanced Metafile (EMF, [MS-EMF]) as SVG: its GDI records played into gdi.ts. A file written as EMF+ carries the
// same picture in GDI records too (dual mode), and those are what is read; the EMF+ comments are passed over. A record
// this reader doesn't know is passed over, so an odd record costs a detail, never the picture.
import { dibUrl, Gdi, rgb } from "./gdi.ts";

const STYLE_NULL_PEN = 5;
const STYLE_NULL_BRUSH = 1;

/** The SVG of an EMF, or null when the bytes are not one; at most `budget` bytes of it. Every count, offset and length
 * a record gives is held to that record: points past its end are not read, so a short record can't read the records
 * after it again and again. */
export function emfToSvg(b: Uint8Array, budget?: number): string | null {
  if (b.length < 88) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => (o + 4 <= b.length ? v.getUint32(o, true) : 0);
  const i32 = (o: number) => (o + 4 <= b.length ? v.getInt32(o, true) : 0);
  const i16 = (o: number) => (o + 2 <= b.length ? v.getInt16(o, true) : 0);
  const f32 = (o: number) => (o + 4 <= b.length ? v.getFloat32(o, true) : 0);
  if (u32(0) !== 1 || u32(40) !== 0x464d4520) return null;
  const frame = { x: i32(8), y: i32(12), w: i32(16) - i32(8) + 1, h: i32(20) - i32(12) + 1 };
  const g = new Gdi(budget);
  // the end of the record being read: no read goes past it
  let end = 0;
  const pts16 = (o: number, n: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < n && o + i * 4 + 4 <= end; i++)
      out.push([i16(o + i * 4), i16(o + i * 4 + 2)]);
    return out;
  };
  const pts32 = (o: number, n: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < n && o + i * 8 + 8 <= end; i++)
      out.push([i32(o + i * 8), i32(o + i * 8 + 4)]);
    return out;
  };
  const u16in = (o: number) => (o + 2 <= end ? v.getUint16(o, true) : 0);
  const xform = (o: number): [number, number, number, number, number, number] => [
    f32(o),
    f32(o + 4),
    f32(o + 8),
    f32(o + 12),
    f32(o + 16),
    f32(o + 20),
  ];
  const bitmap = (
    r: number,
    size: number,
    offBmi: number,
    cbBmi: number,
    offBits: number,
    cbBits: number,
  ) => {
    if (cbBmi === 0 || cbBits === 0 || offBmi + cbBmi > size || offBits + cbBits > size)
      return null;
    return dibUrl(
      b.subarray(r + offBmi, r + offBmi + cbBmi),
      b.subarray(r + offBits, r + offBits + cbBits),
    );
  };
  let at = 0;
  let records = 0;
  while (at + 8 <= b.length && records++ < 500_000 && !g.full) {
    const type = u32(at);
    const size = u32(at + 4);
    if (size < 8 || size % 4 !== 0 || at + size > b.length) break;
    const p = at + 8;
    end = at + size;
    switch (type) {
      case 14: // EOF
        at = b.length;
        continue;
      case 9:
        g.winExt = [i32(p), i32(p + 4)];
        break;
      case 10:
        g.winOrg = [i32(p), i32(p + 4)];
        break;
      case 11:
        g.vpExt = [i32(p), i32(p + 4)];
        break;
      case 12:
        g.vpOrg = [i32(p), i32(p + 4)];
        break;
      case 17:
        g.mapMode = u32(p);
        break;
      case 18:
        g.bkMode = u32(p);
        break;
      case 19:
        g.fillMode = u32(p);
        break;
      case 22:
        g.textAlign = u32(p);
        break;
      case 24:
        g.textColor = rgb(u32(p));
        break;
      case 25:
        g.bkColor = rgb(u32(p));
        break;
      case 27:
        g.moveTo(i32(p), i32(p + 4));
        break;
      case 33:
        g.save();
        break;
      case 34:
        g.restore(i32(p));
        break;
      case 35:
        g.world = xform(p);
        break;
      case 36:
        g.modifyWorld(xform(p), u32(p + 24));
        break;
      case 37:
        g.select(u32(p));
        break;
      case 38:
        g.objects.set(u32(p), {
          k: "pen",
          none: u32(p + 4) === STYLE_NULL_PEN,
          w: i32(p + 8),
          c: rgb(u32(p + 16)),
        });
        break;
      case 95: // EXTCREATEPEN: its LOGPEN_EX after four offsets
        g.objects.set(u32(p), {
          k: "pen",
          none: (u32(p + 20) & 0xf) === STYLE_NULL_PEN,
          w: u32(p + 24),
          c: rgb(u32(p + 32)),
        });
        break;
      case 39:
        g.objects.set(u32(p), {
          k: "brush",
          none: u32(p + 4) === STYLE_NULL_BRUSH,
          c: rgb(u32(p + 8)),
        });
        break;
      case 93: // CREATEMONOBRUSH
      case 94: // CREATEDIBPATTERNBRUSHPT: drawn as a mid grey, the pattern's average
        g.objects.set(u32(p), { k: "brush", none: false, c: "#808080" });
        break;
      case 82: {
        const face: number[] = [];
        for (let i = 0; i < 32; i++) {
          const c = u16in(p + 32 + i * 2);
          if (c === 0) break;
          face.push(c);
        }
        g.objects.set(u32(p), {
          k: "font",
          h: i32(p + 4),
          angle: i32(p + 12),
          weight: Math.min(Math.max(i32(p + 20) || 400, 100), 900),
          italic: b[p + 24] !== 0,
          under: b[p + 25] !== 0,
          strike: b[p + 26] !== 0,
          face: String.fromCharCode(...face) || "Arial",
        });
        break;
      }
      case 40:
        g.objects.delete(u32(p));
        break;
      case 42:
        g.ellipse(i32(p), i32(p + 4), i32(p + 8), i32(p + 12));
        break;
      case 43:
        g.rect(i32(p), i32(p + 4), i32(p + 8), i32(p + 12));
        break;
      case 44:
        g.rect(i32(p), i32(p + 4), i32(p + 8), i32(p + 12), i32(p + 16), i32(p + 20));
        break;
      case 54:
        g.lineTo(i32(p), i32(p + 4));
        break;
      case 59:
        g.beginPath();
        break;
      case 60:
        g.endPath();
        break;
      case 61:
        g.closeFigure();
        break;
      case 62:
        g.drawPath(true, false);
        break;
      case 63:
        g.drawPath(true, true);
        break;
      case 64:
        g.drawPath(false, true);
        break;
      case 3:
      case 86:
      case 4:
      case 87:
      case 2:
      case 85:
      case 5:
      case 88:
      case 6:
      case 89: {
        const short = type >= 85;
        const n = u32(p + 16);
        const pts = short ? pts16(p + 20, n) : pts32(p + 20, n);
        const kind = short ? type - 83 : type;
        if (kind === 3) g.polygon(pts);
        else if (kind === 4) g.polyline(pts);
        else if (kind === 2) g.bezier(pts);
        else if (kind === 5) g.bezier(pts, g.at);
        else g.polyline(pts, g.at);
        break;
      }
      case 7:
      case 90:
      case 8:
      case 91: {
        const short = type >= 90;
        // the counts, then the points, all within the record
        const polys = Math.min(u32(p + 16), Math.floor((end - p - 24) / 4));
        let o = p + 24 + polys * 4;
        const list: [number, number][][] = [];
        for (let i = 0; i < polys && o < end; i++) {
          const n = Math.min(u32(p + 24 + i * 4), Math.floor((end - o) / (short ? 4 : 8)));
          list.push(short ? pts16(o, n) : pts32(o, n));
          o += n * (short ? 4 : 8);
        }
        if (type === 8 || type === 91) g.polyPolygon(list);
        else for (const l of list) g.polyline(l);
        break;
      }
      case 83:
      case 84: {
        const t = p + 28;
        const x = i32(t);
        const y = i32(t + 4);
        const off = u32(t + 12);
        const offDx = u32(t + 36);
        // the characters, within the record
        const n = Math.min(
          u32(t + 8),
          8192,
          Math.max(Math.floor((size - off) / (type === 84 ? 2 : 1)), 0),
        );
        let words = "";
        if (type === 84)
          for (let i = 0; i < n; i++) words += String.fromCharCode(u16in(at + off + i * 2));
        else for (let i = 0; i < n; i++) words += String.fromCharCode(b[at + off + i] ?? 32);
        const dx: number[] = [];
        if (offDx > 0 && at + offDx + n * 4 <= at + size)
          for (let i = 0; i < n; i++) dx.push(i32(at + offDx + i * 4));
        g.text(x, y, words, dx.length === n ? dx : undefined);
        break;
      }
      case 81: {
        const url = bitmap(at, size, u32(p + 40), u32(p + 44), u32(p + 48), u32(p + 52));
        if (url !== null) g.image(i32(p + 16), i32(p + 20), i32(p + 64), i32(p + 68), url);
        break;
      }
      case 80: {
        const url = bitmap(at, size, u32(p + 40), u32(p + 44), u32(p + 48), u32(p + 52));
        if (url !== null) g.image(i32(p + 16), i32(p + 20), i32(p + 32), i32(p + 36), url);
        break;
      }
      case 76:
      case 77: {
        const x = i32(p + 16);
        const y = i32(p + 20);
        const w = i32(p + 24);
        const h = i32(p + 28);
        const url = bitmap(at, size, u32(p + 76), u32(p + 80), u32(p + 84), u32(p + 88));
        if (url !== null) g.image(x, y, w, h, url);
        // no bitmap: the brush fills the rectangle (PATCOPY), the way Word's EMFs paint backgrounds
        else if (u32(p + 32) === 0x00f00021) g.rect(x, y, x + w, y + h);
        break;
      }
      default:
        break;
    }
    at += size;
  }
  return g.svg(frame.w > 0 && frame.h > 0 ? frame : undefined);
}
