// Papers for the preview specs (previews.spec.ts), made at test time so no binary sits in the
// repo: a PDF of plain text pages, any of them carrying a web link, and a Word document of plain
// paragraphs, one with a web link. Tracked changes and comments are put in by stetdoc, the program
// the app's Word writes run, so the file is one the app meets in a lawyer's matter.

import { crc32 } from "node:zlib";

/** One page of a PDF: its lines, top down, and a web link over its first line, if any. */
export interface PdfPage {
  lines: readonly string[];
  link?: string;
}

/** A PDF string literal: the text with `\`, `(` and `)` escaped (the lines here are ASCII). */
function literal(text: string): string {
  return `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;
}

/**
 * A PDF of US letter pages in Helvetica, 14 pt, one line every 20 pt from the top margin. A
 * page's link covers its first line. The cross-reference table holds each object's byte offset,
 * as a reader that seeks by range needs.
 */
export function makePdf(pages: readonly PdfPage[]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => objects.push(body);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // the page tree, written once the pages are numbered
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  for (const page of pages) {
    const shown = page.lines
      .map((line, i) => `BT /F1 14 Tf 72 ${720 - 20 * i} Td ${literal(line)} Tj ET`)
      .join("\n");
    const contents = add(`<< /Length ${shown.length} >>\nstream\n${shown}\nendstream`);
    const annots =
      page.link === undefined
        ? ""
        : ` /Annots [${add(
            `<< /Type /Annot /Subtype /Link /Rect [70 715 ${80 + 8 * (page.lines[0] ?? "").length} 736] /Border [0 0 0] /A << /S /URI /URI ${literal(page.link)} >> >>`,
          )} 0 R]`;
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${contents} 0 R${annots} >>`,
      ),
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** A zip of `files`, stored (not compressed): all a Word document needs. */
export function makeZip(files: Readonly<Record<string, string>>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const path = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(path.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(path.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, path, data);
    central.push(entry, path);
    offset += local.length + path.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** A paragraph of plain text, or with `link` the words `link.words` as a web link in it. */
export interface DocxParagraph {
  text: string;
  heading?: boolean;
  link?: { words: string; url: string };
}

/** A run of `text`, its spaces kept. */
const run = (text: string): string => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;

/**
 * A Word document of `paragraphs` with Word's own fonts named: Calibri for the body and Cambria
 * for a heading, which Windows has and macOS does not, so a preview on Windows draws them as they
 * are and elsewhere draws its stand-ins.
 */
export function makeDocx(paragraphs: readonly DocxParagraph[]): Uint8Array {
  const links: string[] = [];
  const body = paragraphs
    .map((p) => {
      const style = p.heading === true ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : "";
      if (p.link === undefined) return `<w:p>${style}${run(p.text)}</w:p>`;
      const [before = "", after = ""] = p.text.split(p.link.words);
      links.push(p.link.url);
      const id = `rIdL${links.length}`;
      return `<w:p>${style}${run(before)}<w:hyperlink r:id="${id}"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">${p.link.words}</w:t></w:r></w:hyperlink>${run(after)}</w:p>`;
    })
    .join("");
  const fonts = (face: string) => `<w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:cs="${face}"/>`;
  return makeZip({
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/>${links
      .map(
        (url, i) =>
          `<Relationship Id="rIdL${i + 1}" Type="${REL}/hyperlink" Target="${url}" TargetMode="External"/>`,
      )
      .join("")}</Relationships>`,
    "word/styles.xml": `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>${fonts("Calibri")}<w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr>${fonts("Cambria")}<w:b/><w:sz w:val="32"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`,
    "word/document.xml": `${XML}<w:document ${W} ${R}><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}
