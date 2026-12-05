// Sample .docx files for the tests and the dev gallery, made in memory from OOXML written out in code: a zip of the
// parts given, each stored or deflated, with the content types and relationships a Word file needs. The samples stay
// readable in review, and a hostile one (a part that lies about its size, a DOCTYPE, a link to the web) is one line.
// Never imported by shipped code; nothing here writes a file.

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NSS = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"`;

/** The namespaces a part's root declares, for a test's own parts. */
export const NAMESPACES = NSS;

let table: Uint32Array | null = null;
function crc32(b: Uint8Array): number {
  if (table === null) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const v of b) c = table[(c ^ v) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** A part as the zip holds it; `size` overrides the inflated size the directory declares (a liar). */
export type Part = { name: string; data: string | Uint8Array; deflate?: boolean; size?: number };

/** A zip of `parts`, in order. */
export async function zip(parts: readonly Part[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let offset = 0;
  for (const p of parts) {
    const raw = typeof p.data === "string" ? enc.encode(p.data) : p.data;
    const body = p.deflate === false ? raw : await deflate(raw);
    const name = enc.encode(p.name);
    const crc = crc32(raw);
    const size = p.size ?? raw.length;
    const method = p.deflate === false ? 0 : 8;
    const head = new Uint8Array(30 + name.length);
    const hv = new DataView(head.buffer);
    hv.setUint32(0, 0x04034b50, true);
    hv.setUint16(4, 20, true);
    hv.setUint16(8, method, true);
    hv.setUint32(14, crc, true);
    hv.setUint32(18, body.length, true);
    hv.setUint32(22, size, true);
    hv.setUint16(26, name.length, true);
    head.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true);
    ev.setUint16(4, 20, true);
    ev.setUint16(6, 20, true);
    ev.setUint16(10, method, true);
    ev.setUint32(16, crc, true);
    ev.setUint32(20, body.length, true);
    ev.setUint32(24, size, true);
    ev.setUint16(28, name.length, true);
    ev.setUint32(42, offset, true);
    entry.set(name, 46);
    locals.push(head, body);
    dir.push(entry);
    offset += head.length + body.length;
  }
  const dirSize = dir.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22);
  const dv = new DataView(end.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, parts.length, true);
  dv.setUint16(10, parts.length, true);
  dv.setUint32(12, dirSize, true);
  dv.setUint32(16, offset, true);
  const all = [...locals, ...dir, end];
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of all) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}

/** What a test's Word file holds beyond its body: each part's inner XML (the root is added), and more relationships
 * and parts as given. */
export type DocxParts = {
  body: string;
  styles?: string;
  numbering?: string;
  comments?: string;
  commentsExtended?: string;
  footnotes?: string;
  endnotes?: string;
  header?: string;
  footer?: string;
  theme?: string;
  settings?: string;
  /** More relationships of the document part, as `<Relationship …/>` lines. */
  rels?: string;
  /** More parts, as they go in the zip. */
  extra?: readonly Part[];
};

const ROOT: Readonly<Record<string, [string, string, string]>> = {
  styles: ["word/styles.xml", "w:styles", "styles"],
  numbering: ["word/numbering.xml", "w:numbering", "numbering"],
  comments: ["word/comments.xml", "w:comments", "comments"],
  commentsExtended: ["word/commentsExtended.xml", "w15:commentsEx", "commentsExtended"],
  footnotes: ["word/footnotes.xml", "w:footnotes", "footnotes"],
  endnotes: ["word/endnotes.xml", "w:endnotes", "endnotes"],
  header: ["word/header1.xml", "w:hdr", "header"],
  footer: ["word/footer1.xml", "w:ftr", "footer"],
  settings: ["word/settings.xml", "w:settings", "settings"],
};

const TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MS = "http://schemas.microsoft.com/office/2011/relationships";

/** A whole Word file from its parts. */
export async function docx(p: DocxParts, deflated = true): Promise<Uint8Array> {
  const parts: Part[] = [];
  const rels: string[] = [];
  let n = 1;
  for (const [key, [name, root, kind]] of Object.entries(ROOT)) {
    const inner = p[key as keyof DocxParts];
    if (typeof inner !== "string") continue;
    const type = kind === "commentsExtended" ? `${MS}/commentsExtended` : `${TYPE}/${kind}`;
    rels.push(`<Relationship Id="rIdx${n++}" Type="${type}" Target="${name.slice(5)}"/>`);
    parts.push({
      name,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${root} ${NSS}>${inner}</${root}>`,
    });
  }
  if (p.theme !== undefined) {
    rels.push(`<Relationship Id="rIdTheme" Type="${TYPE}/theme" Target="theme/theme1.xml"/>`);
    parts.push({ name: "word/theme/theme1.xml", data: p.theme });
  }
  const body = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NSS}><w:body>${p.body}</w:body></w:document>`;
  parts.unshift(
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${TYPE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    { name: "word/document.xml", data: body },
    {
      name: "word/_rels/document.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}${p.rels ?? ""}</Relationships>`,
    },
  );
  const all = [...parts, ...(p.extra ?? [])].map((x) => (deflated ? x : { ...x, deflate: false }));
  return zip(all);
}

/** A paragraph of plain runs, for brevity: `para("Hello")`. */
export const para = (text: string, pPr = "") =>
  `<w:p>${pPr === "" ? "" : `<w:pPr>${pPr}</w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
