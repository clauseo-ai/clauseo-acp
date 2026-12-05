// Pictures a window can't draw, turned into ones it can: EMF and WMF into SVG, TIFF into PNG. The worker imports this
// only when a file holds such a picture, so a file of only PNG and JPEG pictures never loads it.
import { emfToSvg } from "./emf.ts";
import { tiffToPng } from "./tiff.ts";
import { wmfToSvg } from "./wmf.ts";

export type Drawn = { type: "image/svg+xml" | "image/png"; data: Uint8Array };

/** Which of the three a picture is, from its first bytes. */
export function kindOf(b: Uint8Array): "emf" | "wmf" | "tiff" | null {
  if (
    b.length >= 44 &&
    b[0] === 1 &&
    b[1] === 0 &&
    b[40] === 0x20 &&
    b[41] === 0x45 &&
    b[42] === 0x4d &&
    b[43] === 0x46
  )
    return "emf";
  if (b[0] === 0xd7 && b[1] === 0xcd && b[2] === 0xc6 && b[3] === 0x9a) return "wmf";
  if ((b[0] === 1 || b[0] === 2) && b[1] === 0 && b[2] === 9 && b[3] === 0) return "wmf";
  if (
    (b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) ||
    (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42)
  )
    return "tiff";
  return null;
}

/** The picture drawn in a format the page takes, or null when it can't be, or when drawing it would take more than
 * `budget` bytes (what is left of the file's picture budget: charged before decoding, not after). Never throws: a
 * picture a decoder can't take is a placeholder, never a file that can't be opened. */
export async function draw(b: Uint8Array, budget = 1 << 30): Promise<Drawn | null> {
  const kind = kindOf(b);
  if (kind === "tiff") {
    const data = await tiffToPng(b, budget).catch(() => null);
    return data === null ? null : { type: "image/png", data };
  }
  let svg: string | null = null;
  try {
    svg = kind === "emf" ? emfToSvg(b, budget) : kind === "wmf" ? wmfToSvg(b, budget) : null;
  } catch {
    return null;
  }
  // a picture with nothing drawn in it is no picture
  if (svg === null || !/<(path|rect|ellipse|text|image)\b/.test(svg)) return null;
  return { type: "image/svg+xml", data: new TextEncoder().encode(svg) };
}
