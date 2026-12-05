// A small, strict XML reader for OOXML parts, made for a worker (which has no DOMParser) and for hostile input. It
// reads elements, attributes and text into a plain tree, and nothing else: a DOCTYPE is refused outright, so no entity
// is ever declared or expanded (only the five built-in ones and character references are read), processing
// instructions and comments are skipped, and depth, element count and attribute count are bounded. Namespaces resolve
// to the prefixes Word writes (w, r, wp, a, pic, m, v, mc, w14, w15 …) by their URI, Transitional's and Strict's
// alike, so a file that binds other prefixes reads the same.

/** One element: its name as `prefix:local` with the canonical prefix, its attributes the same way, its children. */
export type El = {
  readonly n: string;
  readonly a: Readonly<Record<string, string>>;
  readonly c: readonly (El | string)[];
};

export const XML_LIMITS = { depth: 256, elements: 4_000_000, attributes: 128 } as const;

export class XmlError extends Error {}

const NS: Readonly<Record<string, string>> = {
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main": "w",
  "http://purl.oclc.org/ooxml/wordprocessingml/main": "w",
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships": "r",
  "http://purl.oclc.org/ooxml/officeDocument/relationships": "r",
  "http://schemas.openxmlformats.org/package/2006/relationships": "pr",
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing": "wp",
  "http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing": "wp",
  "http://schemas.openxmlformats.org/drawingml/2006/main": "a",
  "http://purl.oclc.org/ooxml/drawingml/main": "a",
  "http://schemas.openxmlformats.org/drawingml/2006/picture": "pic",
  "http://purl.oclc.org/ooxml/drawingml/picture": "pic",
  "http://schemas.openxmlformats.org/officeDocument/2006/math": "m",
  "urn:schemas-microsoft-com:vml": "v",
  "urn:schemas-microsoft-com:office:office": "o",
  "http://schemas.openxmlformats.org/markup-compatibility/2006": "mc",
  "http://schemas.microsoft.com/office/word/2010/wordml": "w14",
  "http://schemas.microsoft.com/office/word/2012/wordml": "w15",
  "http://schemas.microsoft.com/office/word/2010/wordprocessingShape": "wps",
  "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup": "wpg",
  "http://schemas.openxmlformats.org/package/2006/content-types": "ct",
  "http://schemas.openxmlformats.org/drawingml/2006/chart": "c",
  "http://schemas.openxmlformats.org/drawingml/2006/diagram": "dgm",
  "http://purl.oclc.org/ooxml/drawingml/chart": "c",
  "http://purl.oclc.org/ooxml/drawingml/diagram": "dgm",
  "http://www.w3.org/XML/1998/namespace": "xml",
};

/** Elements whose text is content and whose whitespace counts; elsewhere whitespace between elements is dropped. */
const TEXT = new Set(["w:t", "w:delText", "w:instrText", "w:delInstrText", "a:t", "m:t"]);

const ENTITY: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
};

function unescape(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,4});/g, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      // a code point outside Unicode, or a lone surrogate, reads as the replacement character, never as garble
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : "�";
    }
    return ENTITY[body] ?? whole;
  });
}

/** Text from a part's bytes: UTF-8, or UTF-16 by its byte order mark. */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

type Open = {
  n: string;
  raw: string;
  a: Record<string, string>;
  c: (El | string)[];
  scope: Map<string, string> | null;
};

const NAME = /^[^\s/>=]+/;

/** Reads `text` into its root element. Throws XmlError on a DOCTYPE, a broken structure or a limit passed. */
export function parseXml(text: string): El {
  const stack: Open[] = [];
  let prefixes = new Map<string, string>();
  const scopes: Map<string, string>[] = [];
  let root: El | null = null;
  let count = 0;
  let at = 0;
  const len = text.length;
  const top = (): Open | undefined => stack[stack.length - 1];
  const resolve = (raw: string, isAttr: boolean): string => {
    const colon = raw.indexOf(":");
    if (colon < 0) {
      if (isAttr) return raw;
      const uri = prefixes.get("");
      return uri === undefined ? raw : `${NS[uri] ?? "?"}:${raw}`;
    }
    const prefix = raw.slice(0, colon);
    const local = raw.slice(colon + 1);
    if (prefix === "xml") return `xml:${local}`;
    const uri = prefixes.get(prefix);
    return `${uri === undefined ? prefix : (NS[uri] ?? "?")}:${local}`;
  };
  while (at < len) {
    const lt = text.indexOf("<", at);
    const end = lt < 0 ? len : lt;
    if (end > at) {
      const open = top();
      if (open !== undefined) {
        const chunk = text.slice(at, end);
        if (TEXT.has(open.n) || chunk.trim() !== "") open.c.push(unescape(chunk));
      }
    }
    if (lt < 0) break;
    const next = text.charCodeAt(lt + 1);
    if (next === 0x3f /* ? */) {
      const close = text.indexOf("?>", lt + 2);
      if (close < 0) throw new XmlError("instruction");
      at = close + 2;
      continue;
    }
    if (next === 0x21 /* ! */) {
      if (text.startsWith("<!--", lt)) {
        const close = text.indexOf("-->", lt + 4);
        if (close < 0) throw new XmlError("comment");
        at = close + 3;
        continue;
      }
      if (text.startsWith("<![CDATA[", lt)) {
        const close = text.indexOf("]]>", lt + 9);
        if (close < 0) throw new XmlError("cdata");
        const open = top();
        if (open !== undefined) open.c.push(text.slice(lt + 9, close));
        at = close + 3;
        continue;
      }
      // a DOCTYPE is how entity tricks start: Word never writes one, and this reader refuses it
      throw new XmlError("doctype");
    }
    const gt = findTagEnd(text, lt + 1);
    if (gt < 0) throw new XmlError("tag");
    if (next === 0x2f /* / */) {
      const raw = text.slice(lt + 2, gt).trim();
      const open = stack.pop();
      if (open === undefined || open.raw !== raw) throw new XmlError("mismatched close");
      if (open.scope !== null) prefixes = scopes.pop() ?? new Map();
      const el: El = { n: open.n, a: open.a, c: open.c };
      const parent = top();
      if (parent === undefined) root = el;
      else parent.c.push(el);
      at = gt + 1;
      continue;
    }
    const selfClose = text.charCodeAt(gt - 1) === 0x2f;
    const body = text.slice(lt + 1, selfClose ? gt - 1 : gt);
    const m = NAME.exec(body);
    if (m === null) throw new XmlError("name");
    const raw = m[0];
    if (++count > XML_LIMITS.elements) throw new XmlError("too many elements");
    if (stack.length >= XML_LIMITS.depth) throw new XmlError("too deep");
    const rawAttrs = readAttributes(body, raw.length);
    let scope: Map<string, string> | null = null;
    for (const [k, v] of rawAttrs) {
      if (k === "xmlns" || k.startsWith("xmlns:")) {
        if (scope === null) {
          scopes.push(prefixes);
          scope = new Map(prefixes);
        }
        scope.set(k === "xmlns" ? "" : k.slice(6), v);
      }
    }
    if (scope !== null) prefixes = scope;
    const a: Record<string, string> = {};
    for (const [k, v] of rawAttrs)
      if (k !== "xmlns" && !k.startsWith("xmlns:")) a[resolve(k, true)] = v;
    const n = resolve(raw, false);
    if (selfClose) {
      if (scope !== null) prefixes = scopes.pop() ?? new Map();
      const el: El = { n, a, c: [] };
      const parent = top();
      if (parent === undefined) root = el;
      else parent.c.push(el);
    } else stack.push({ n, raw, a, c: [], scope });
    at = gt + 1;
  }
  if (stack.length > 0 || root === null) throw new XmlError("unclosed");
  return root;
}

/** The `>` that ends a tag begun at `from`, skipping quoted attribute values. */
function findTagEnd(text: string, from: number): number {
  let quote = 0;
  for (let i = from; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
    } else if (c === 0x22 || c === 0x27) quote = c;
    else if (c === 0x3e) return i;
  }
  return -1;
}

const space = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;

/** A tag's attributes, `name="value"` or `name='value'`, read in one pass over the tag: a name with no `=` after
 * it is passed over, never searched again from each of its characters (a pattern that did took time growing with the
 * square of a long such name, before any limit could stop it). */
function readAttributes(body: string, from: number): [string, string][] {
  const out: [string, string][] = [];
  let i = from;
  const n = body.length;
  while (i < n) {
    while (i < n && space(body.charCodeAt(i))) i++;
    const start = i;
    // a name: up to a space, =, / or >
    while (i < n) {
      const c = body.charCodeAt(i);
      if (space(c) || c === 0x3d || c === 0x2f || c === 0x3e) break;
      i++;
    }
    if (i === start) {
      i++;
      continue;
    }
    const name = body.slice(start, i);
    let j = i;
    while (j < n && space(body.charCodeAt(j))) j++;
    if (body.charCodeAt(j) !== 0x3d) continue;
    j++;
    while (j < n && space(body.charCodeAt(j))) j++;
    const q = body.charCodeAt(j);
    if (q !== 0x22 && q !== 0x27) {
      i = j;
      continue;
    }
    const end = body.indexOf(q === 0x22 ? '"' : "'", j + 1);
    if (end < 0) break;
    if (out.length >= XML_LIMITS.attributes) throw new XmlError("too many attributes");
    out.push([name, unescape(body.slice(j + 1, end))]);
    i = end + 1;
  }
  return out;
}

/** The first child element named `n`. */
export const child = (el: El | undefined, n: string): El | undefined => {
  if (el === undefined) return undefined;
  for (const c of el.c) if (typeof c !== "string" && c.n === n) return c;
  return undefined;
};

/** Every child element (or every one named `n`). */
export function kids(el: El | undefined, n?: string): El[] {
  if (el === undefined) return [];
  const out: El[] = [];
  for (const c of el.c) if (typeof c !== "string" && (n === undefined || c.n === n)) out.push(c);
  return out;
}

/** A child's `w:val`, or undefined. */
export const val = (el: El | undefined, n: string): string | undefined => child(el, n)?.a["w:val"];

/** The text of an element's direct text children. */
export const textOf = (el: El): string =>
  el.c.filter((c): c is string => typeof c === "string").join("");
