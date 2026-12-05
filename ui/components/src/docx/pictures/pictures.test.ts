// The pictures a window can't draw, drawn again: EMF and WMF as SVG, TIFF as PNG, at their interface.
import { expect, test } from "vitest";
import { emf, tiff, wmf } from "../samples-pictures.ts";
import { draw, kindOf } from "./index.ts";
import { decodeTiff } from "./tiff.ts";

const svgOf = async (b: Uint8Array) => {
  const d = await draw(b);
  return d === null ? null : new TextDecoder().decode(d.data);
};

test("an EMF is drawn as SVG: its box, ellipse, rule, word and bitmap, in its own frame", async () => {
  const svg = await svgOf(emf());
  expect(svg).toContain('viewBox="0 0 200 100"');
  expect(svg).toMatch(/<path d="M0 0L60 0L60 100L0 100Z" fill="#2f5d96"/);
  expect(svg).toMatch(/<ellipse cx="100" cy="35" rx="30" ry="25" fill="#8ab800"/);
  expect(svg).toContain(">NORTHGATE</text>");
  expect(svg).toContain('href="data:image/bmp;base64,');
  // nothing that runs or fetches
  expect(svg).not.toMatch(/<script|on[a-z]+=|href="(?!data:)/);
});

test("a WMF is drawn as SVG, framed by its placeable header", async () => {
  const svg = await svgOf(wmf());
  expect(svg).toContain('viewBox="0 0 200 100"');
  expect(svg).toContain('fill="#2f5d96"');
  expect(svg).toMatch(/<ellipse cx="100" cy="35" rx="30" ry="25"/);
});

test("words in a WMF or EMF are words, never markup", async () => {
  const b = emf();
  // "NORTHGATE" becomes "<a&b>'\"" of the same length (UTF-16 in the record)
  const find = new TextEncoder().encode("N\0O\0R\0T\0H\0G\0A\0T\0E\0");
  const at = b.findIndex((_, i) => find.every((c, k) => b[i + k] === c));
  const swap = "<a&b>'\"x!";
  for (let i = 0; i < 9; i++) b[at + i * 2] = swap.charCodeAt(i);
  const svg = await svgOf(b);
  expect(svg).toContain("&lt;a&amp;b&gt;&#39;&quot;x!</text>");
});

test("a TIFF is drawn as PNG; an unknown picture is left alone", async () => {
  const d = await draw(tiff());
  expect(d?.type).toBe("image/png");
  expect([...(d?.data.subarray(0, 4) ?? [])]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  const px = await decodeTiff(tiff());
  expect([px?.w, px?.h, px?.depth]).toEqual([8, 8, 24]);
  // the top left quarter is the blue the file holds
  expect([...(px?.rows.subarray(0, 3) ?? [])]).toEqual([47, 93, 150]);
  expect(kindOf(Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBeNull();
  expect(await draw(Uint8Array.of(1, 2, 3))).toBeNull();
});

// A scanned page's code: macOS ImageIO wrote this 61 by 23 picture as a Group 4 fax TIFF (CCITT T.6), from the
// pattern below, so the decoder is checked against another's encoder, pixel by pixel.
const G4 =
  "TU0AKgAAAbIui6MIujCLowi6MIujCLowi6MIugQUJBIEgkCQSBIJAkEgSCQJBIEgkCQWkEgQJIJAgSQSBAkgkCBJBIECSCQIEkEgQJIJAgSQVi0LQtC0LQtC0LQaPYlWJViVYlWJViVYlWIKGCMMwxFAjDMMFCOOgRh0CMOmYdAjDoECChhIEgkCQRdIEgkCQSBIKEgkCQSBIJNBIEgkCQWkEgQJIJAgSQRdEdEdF0R0R0XRHRHSBAkgkCBJBIECSCsWhaFoWhaFoWhaDR7EqxKsSrEqxKsSrEqxBQwRhmGYZhmGYZhgoRx0CMOgRh0CMOgRh0CMOgRh0CMOgQIKGEgSCQJBIEgkCQSBIJAkEgSCQJBQkEgSCQJBIEgkCQSBIJAkEgSCQJBaQSBAkgkCBJBIECSCQIEkEgQJIJAgSQSBAkgkCBJBWLQtC0LQtC0LQtBo9iVYlWJViVYlWJViVYgoYIwzDMMwzDMMwwUI46BGHQIw6BGHQIw6BGHQIw6BGHQIEFDCQJBIEgkCQSBIJAkEgSCQJBIEgoSCQJBIEgkCQSBIJAkEgSCQJBIEgoAIAIAADgEAAAMAAAABAD0AAAEBAAMAAAABABcAAAECAAMAAAABAAEAAAEDAAMAAAABAAQAAAEGAAMAAAABAAEAAAEKAAMAAAABAAEAAAERAAQAAAABAAAACAESAAMAAAABAAEAAAEVAAMAAAABAAEAAAEWAAMAAAABABcAAAEXAAQAAAABAAABqgEcAAMAAAABAAEAAAEoAAMAAAABAAIAAAFTAAMAAAABAAEAAAAAAAA=";
const black = (x: number, y: number) =>
  (x * x + 3 * y) % 7 < 3 || (x >= 20 && x < 40 && y >= 5 && y < 9);

test("a Group 4 fax TIFF decodes to the page it was made from, pixel by pixel", async () => {
  const bytes = Uint8Array.from(atob(G4), (c) => c.charCodeAt(0));
  const px = await decodeTiff(bytes);
  expect([px?.w, px?.h, px?.depth]).toEqual([61, 23, 1]);
  const stride = 8;
  const wrong: string[] = [];
  for (let y = 0; y < 23; y++)
    for (let x = 0; x < 61; x++) {
      const bit = ((px?.rows[y * stride + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
      if ((bit === 1) !== black(x, y)) wrong.push(`${x},${y}`);
    }
  expect(wrong).toEqual([]);
});
