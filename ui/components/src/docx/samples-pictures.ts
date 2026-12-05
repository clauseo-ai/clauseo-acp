// Pictures in the formats a browser can't draw, made byte by byte for the samples: an EMF and a WMF of a letterhead
// mark (a filled rectangle, an ellipse, a line, a word, and in the EMF a small bitmap), and a small uncompressed TIFF,
// plus a minimal chart part. Never imported by shipped code.

const le = (n: number, bytes: 2 | 4): number[] => {
  const out: number[] = [];
  for (let i = 0; i < bytes; i++) out.push((n >>> (8 * i)) & 0xff);
  return out;
};
const u16 = (...v: number[]) => v.flatMap((n) => le(n, 2));
const u32 = (...v: number[]) => v.flatMap((n) => le(n, 4));
const i32 = (...v: number[]) => v.flatMap((n) => le(n >>> 0, 4));
const utf16 = (s: string) => Array.from(s).flatMap((c) => le(c.charCodeAt(0), 2));

/** An EMF record: its type, then its parameters, its size worked out. */
const rec = (type: number, body: number[]) => [...u32(type, 8 + body.length), ...body];

/** A 4 by 4 bitmap (a DIB with its header), blue and gold. */
function dib(): { header: number[]; bits: number[] } {
  const header = [...u32(40), ...i32(4, 4), ...u16(1, 24), ...u32(0, 48, 2835, 2835, 0, 0)];
  const bits: number[] = [];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) bits.push(...(x < 2 ? [150, 93, 47] : [0, 138, 184]));
  }
  return { header, bits };
}

/** An EMF, 200 by 100 logical units: a blue box, a gold ellipse, a rule, "NORTHGATE", and a bitmap. */
export function emf(): Uint8Array {
  const body: number[][] = [];
  // a solid brush (blue), selected; a rectangle
  body.push(rec(39, u32(1, 0, 0x00965d2f, 0))); // EMR_CREATEBRUSHINDIRECT: ih 1, BS_SOLID, BGR, hatch
  body.push(rec(37, u32(1))); // EMR_SELECTOBJECT
  body.push(rec(43, i32(0, 0, 60, 100))); // EMR_RECTANGLE
  body.push(rec(39, u32(2, 0, 0x0000b88a, 0)));
  body.push(rec(37, u32(2)));
  body.push(rec(42, i32(70, 10, 130, 60))); // EMR_ELLIPSE
  // a pen 2 wide, a line
  body.push(rec(38, [...u32(3), ...u32(0), ...i32(2, 0), ...u32(0x00000000)])); // EMR_CREATEPEN
  body.push(rec(37, u32(3)));
  body.push(rec(27, i32(70, 80))); // EMR_MOVETOEX
  body.push(rec(54, i32(200, 80))); // EMR_LINETO
  // a word: EMR_EXTTEXTOUTW with its EMRTEXT
  const word = "NORTHGATE";
  const text = utf16(word);
  const pad = text.length % 4 === 0 ? [] : Array.from({ length: 4 - (text.length % 4) }, () => 0);
  const emrtext = [...i32(140, 70), ...u32(word.length, 76, 0), ...i32(0, 0, 0, 0), ...u32(0)];
  body.push(
    rec(84, [...i32(0, 0, 200, 100), ...u32(1), ...u32(0, 0), ...emrtext, ...text, ...pad]),
  );
  // a bitmap: EMR_STRETCHDIBITS
  const { header, bits } = dib();
  const off = 8 + 72;
  body.push(
    rec(81, [
      ...i32(0, 0, 40, 40),
      ...i32(160, 0, 0, 0),
      ...i32(4, 4),
      ...u32(off, header.length, off + header.length, bits.length, 0, 0x00cc0020),
      ...i32(40, 40),
      ...header,
      ...bits,
    ]),
  );
  body.push(rec(14, u32(0, 0x10, 20))); // EMR_EOF
  const records = body.flat();
  const desc = utf16("Clauseo\0letterhead\0\0");
  const headerSize = 108;
  const total = headerSize + desc.length + records.length;
  const head = [
    ...u32(1, headerSize + desc.length),
    ...i32(0, 0, 199, 99), // bounds, device units
    ...i32(0, 0, 5292, 2646), // frame, 0.01 mm
    ...u32(0x464d4520, 0x10000, total, body.length + 1),
    ...u16(4, 0),
    ...u32(desc.length / 2, headerSize, 0),
    ...i32(1024, 768, 270, 203), // device pixels and millimetres
    ...u32(0, 0, 0),
    ...i32(270000, 203000),
  ];
  return Uint8Array.from([...head, ...desc, ...records]);
}

/** A placeable WMF, 200 by 100: a blue box and a gold ellipse. */
export function wmf(): Uint8Array {
  const r = (fn: number, params: number[]) => [
    ...u32(3 + params.length),
    ...u16(fn),
    ...u16(...params),
  ];
  const records = [
    ...r(0x020c, [100, 200]), // SETWINDOWEXT: y, x
    ...r(0x020b, [0, 0]), // SETWINDOWORG
    ...r(0x02fc, [0, 0x5d2f, 0x0096, 0]), // CREATEBRUSHINDIRECT: style, colorref low/high, hatch
    ...r(0x012d, [0]), // SELECTOBJECT
    ...r(0x041b, [100, 60, 0, 0]), // RECTANGLE: bottom, right, top, left
    ...r(0x02fc, [0, 0xb88a, 0x0000, 0]),
    ...r(0x012d, [1]),
    ...r(0x0418, [60, 130, 10, 70]), // ELLIPSE
    ...r(0x0000, []), // EOF
  ];
  const words = records.length / 2;
  const meta = [...u16(1, 9, 0x300), ...u32(9 + words), ...u16(2), ...u32(7), ...u16(0)];
  const placeable = [...u32(0x9ac6cdd7), ...u16(0, 0, 0, 200, 100, 1440), ...u32(0)];
  let check = 0;
  for (let i = 0; i < 20; i += 2) check ^= placeable[i]! | (placeable[i + 1]! << 8);
  placeable.push(...u16(check));
  return Uint8Array.from([...placeable, ...meta, ...records]);
}

/** An uncompressed RGB TIFF, 8 by 8: the four colours of the samples' picture. */
export function tiff(): Uint8Array {
  const w = 8;
  const h = 8;
  const pixels: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      pixels.push(
        ...(y < 4
          ? x < 4
            ? [47, 93, 150]
            : [184, 138, 0]
          : x < 4
            ? [120, 120, 120]
            : [45, 119, 74]),
      );
  const entries: [number, number, number, number][] = [
    [256, 3, 1, w],
    [257, 3, 1, h],
    [258, 3, 3, 0], // BitsPerSample: offset filled below
    [259, 3, 1, 1],
    [262, 3, 1, 2],
    [273, 4, 1, 0], // StripOffsets: filled below
    [277, 3, 1, 3],
    [278, 3, 1, h],
    [279, 4, 1, pixels.length],
  ];
  const ifdAt = 8;
  const ifdSize = 2 + entries.length * 12 + 4;
  const bpsAt = ifdAt + ifdSize;
  const dataAt = bpsAt + 6;
  entries[2]![3] = bpsAt;
  entries[5]![3] = dataAt;
  const ifd = [
    ...u16(entries.length),
    ...entries.flatMap(([tag, type, count, value]) => [
      ...u16(tag, type),
      ...u32(count),
      ...(type === 3 && count === 1 ? [...u16(value), 0, 0] : u32(value)),
    ]),
    ...u32(0),
  ];
  return Uint8Array.from([0x49, 0x49, 42, 0, ...u32(ifdAt), ...ifd, ...u16(8, 8, 8), ...pixels]);
}

/** A minimal bar chart part, two years of rent. */
export const CHART = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>Rent by year</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Rent (lakh)</c:v></c:tx><c:cat><c:strLit><c:ptCount val="2"/><c:pt idx="0"><c:v>2025</c:v></c:pt><c:pt idx="1"><c:v>2026</c:v></c:pt></c:strLit></c:cat><c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>12</c:v></c:pt><c:pt idx="1"><c:v>14</c:v></c:pt></c:numLit></c:val></c:ser><c:axId val="111"/><c:axId val="222"/></c:barChart><c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="222"/></c:catAx><c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:crossAx val="111"/></c:valAx></c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
