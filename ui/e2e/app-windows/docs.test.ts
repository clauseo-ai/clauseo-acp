// The preview specs' papers (docs.ts), on any OS: the PDF's cross-reference table points at its
// objects, and the zip reads back as the files put in.

import { crc32 } from "node:zlib";
import { expect, test } from "@playwright/test";
import { makeDocx, makePdf, makeZip } from "./docs.ts";

test("each object the PDF's cross-reference table lists starts at its offset", () => {
  const text = new TextDecoder().decode(
    makePdf([{ lines: ["Notice (of) termination"], link: "https://example.com/n" }, { lines: [] }]),
  );
  const at = Number(/startxref\n(\d+)\n/.exec(text)?.[1]);
  expect(text.slice(at, at + 4)).toBe("xref");
  const rows = text.slice(at).split("\n").slice(3);
  const offsets = rows.filter((r) => r.endsWith(" n ")).map((r) => Number(r.slice(0, 10)));
  // catalog, pages, font, then each page's contents, link and page; the second has no link
  expect(offsets).toHaveLength(8);
  offsets.forEach((offset, i) =>
    expect(text.slice(offset)).toMatch(new RegExp(`^${i + 1} 0 obj\\n`)),
  );
  expect(text).toContain("(Notice \\(of\\) termination) Tj");
  expect(text).toContain("/Count 2");
});

test("the zip reads back as its files, each with its CRC", () => {
  const zip = Buffer.from(makeZip({ "a.txt": "Alpha", "word/b.xml": "<b/>" }));
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  expect(zip.readUInt16LE(end + 10)).toBe(2);
  const read: Record<string, string> = {};
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < 2; i++) {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26);
    const data = zip.subarray(start, start + size);
    expect(zip.readUInt32LE(local + 14)).toBe(crc32(data));
    read[name] = data.toString("utf8");
    at += 46 + nameLength;
  }
  expect(read).toEqual({ "a.txt": "Alpha", "word/b.xml": "<b/>" });
});

test("a Word document names its link's address once, beside its words", () => {
  const zip = Buffer.from(
    makeDocx([
      { text: "Terms", heading: true },
      {
        text: "See the standard terms here.",
        link: { words: "the standard terms", url: "https://example.com/t" },
      },
    ]),
  ).toString("utf8");
  expect(zip).toContain('<w:hyperlink r:id="rIdL1">');
  expect(zip).toContain(
    'Id="rIdL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/t" TargetMode="External"',
  );
  expect(zip).toContain('<w:t xml:space="preserve">See </w:t>');
  expect(zip).toContain('<w:t xml:space="preserve"> here.</w:t>');
});
