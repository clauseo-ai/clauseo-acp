// A .docx's bytes to the model: the package's main part found through its relationships, every part it needs read
// with a bound, the body walked, then the numbers counted once per view, pictures filled in from the file's own
// parts, change ids turned into change indexes, and each body block hashed so a reload keeps what did not change.
// Runs in the worker (parse-worker.ts); pure apart from the bytes it is given.
import { boxes } from "./boxes.ts";
import { walk } from "./blocks.ts";
import { Changes, renumber } from "./changes.ts";
import { table, type Ctx, type Rel } from "./ctx.ts";
import type {
  Block,
  Comment,
  Doc,
  Inline,
  Note,
  ParaFmt,
  ParseFailure,
  Rev,
  RunFmt,
} from "./model.ts";
import { Counter, Numbering } from "./numbering.ts";
import { mergeRun, runFmt, tw } from "./props.ts";
import { pageOf, readSections } from "./sections.ts";
import { readTheme, Styles } from "./styles.ts";
import { Zip, ZipError } from "./zip.ts";
import { child, decode, kids, parseXml, textOf, val, XmlError, type El } from "./xml.ts";

export class DocxError extends Error {
  readonly why: ParseFailure;
  constructor(why: ParseFailure, detail: string) {
    super(detail);
    this.why = why;
  }
}

/** The most an XML part may be, inflated; a picture, a bit more. */
const XML_PART = 64 * 1024 * 1024;
const IMAGE_PART = 24 * 1024 * 1024;
const OFFICE = /\/officeDocument$/;

async function xml(zip: Zip, name: string, seen?: { repair: boolean }): Promise<El | undefined> {
  const bytes = await zip.read(name, XML_PART);
  if (bytes === null) return undefined;
  const text = decode(bytes);
  if (seen !== undefined && !seen.repair && undeclaredIgnorable(text)) seen.repair = true;
  return parseXml(text);
}

/** Whether a part's root names, in mc:Ignorable, a prefix it never declares: Word then calls the file damaged and
 * offers to repair it, though nothing in it is lost (the kit's credit papers were written so). */
export function undeclaredIgnorable(text: string): boolean {
  const start = text.search(/<[A-Za-z_][\w.-]*:[\w.-]+[\s>]/);
  if (start < 0) return false;
  const end = text.indexOf(">", start);
  const tag = text.slice(start, end < 0 ? undefined : end);
  const ignorable = /\bmc:Ignorable="([^"]*)"/.exec(tag)?.[1];
  if (ignorable === undefined) return false;
  return ignorable
    .split(/\s+/)
    .filter((p) => p !== "")
    .some((p) => !new RegExp(`\\sxmlns:${p.replace(/[^\w.-]/g, "")}=`).test(tag));
}

/** All the a:t words under an element, in order. */
function wordsUnder(el: El, out: string[] = []): string[] {
  for (const c of el.c)
    if (typeof c !== "string") {
      if (c.n === "a:t" || c.n === "c:v") out.push(textOf(c));
      else wordsUnder(c, out);
    }
  return out;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 200);

/** A chart's title and series names, or a diagram's words, for its placeholder. */
function wordsOfObject(obj: Extract<Inline, { k: "obj" }>, el: El): void {
  if (obj.what === "chart") {
    const chart = child(el, "c:chart");
    const title = child(chart, "c:title");
    if (title !== undefined) obj.title = tidy(wordsUnder(title).join("")) || obj.title;
    const series = kids(child(chart, "c:plotArea"))
      .flatMap((type) => kids(type, "c:ser"))
      .map((one) => tidy(wordsUnder(child(one, "c:tx") ?? { n: "", a: {}, c: [] }).join("")))
      .filter((x) => x !== "");
    obj.words = [...new Set(series)].slice(0, 12);
    return;
  }
  // a diagram's data: each node's words (the connectors between them carry none worth showing)
  const points = kids(child(el, "dgm:ptLst"), "dgm:pt").filter((pt) => {
    const t = pt.a["type"];
    return t === undefined || t === "node";
  });
  obj.words = points
    .map((pt) => tidy(wordsUnder(child(pt, "dgm:t") ?? { n: "", a: {}, c: [] }).join(" ")))
    .filter((x) => x !== "")
    .slice(0, 40);
}

async function relsOf(zip: Zip, part: string): Promise<Map<string, Rel>> {
  const slash = part.lastIndexOf("/");
  const name = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
  const out = new Map<string, Rel>();
  const root = await xml(zip, name);
  for (const r of kids(root)) {
    const id = r.a["Id"];
    const target = r.a["Target"];
    if (id === undefined || target === undefined) continue;
    out.set(id, { target, external: r.a["TargetMode"] === "External", type: r.a["Type"] ?? "" });
  }
  return out;
}

const dirOf = (part: string) => part.slice(0, part.lastIndexOf("/") + 1);

function target(rels: Map<string, Rel>, type: RegExp): Rel | undefined {
  for (const r of rels.values()) if (type.test(r.type) && !r.external) return r;
  return undefined;
}

function partOf(dir: string, t: string): string {
  const parts = (t.startsWith("/") ? t.slice(1) : dir + t).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

/** A picture's media type from its first bytes; null for one a page can't draw (EMF, WMF, TIFF). */
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
  if (
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45
  )
    return "image/webp";
  return null;
}

function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** FNV-1a, 32 bits, as hex. */
/** A block's identity across a reload: two independent 32-bit hashes of its serialised model, and its length, so two
 * different blocks never pass for one (FNV-1a alone gives "costarring" and "liquid" the same 32 bits). Measured on an
 * Apple M6 over 3000 blocks of 258 characters: 1.7 ms, where FNV-1a alone took 1.0. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  let g = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h = Math.imul(h ^ c, 0x01000193);
    g = Math.imul(g ^ c, 0x5bd1e995);
    g ^= g >>> 15;
  }
  return `${(h >>> 0).toString(16)}.${(g >>> 0).toString(16)}.${s.length.toString(36)}`;
}

/** The faces a file names, at most MAX_FACES, each name cut to 64 characters: a name past the cap is not kept, and a
 * run in that face is drawn in its paragraph's (docx.ts's ctx.fmt). */
const MAX_FACES = 256;
class Faces extends Set<string> {
  override add(face: string): this {
    const name = face.slice(0, 64);
    if (this.size >= MAX_FACES && !this.has(name)) return this;
    return super.add(name);
  }
}

/** Reads a Word file. Throws DocxError with the reason it can't be drawn. */
export async function parseDocx(bytes: Uint8Array): Promise<Doc> {
  try {
    return await read(bytes);
  } catch (error) {
    if (error instanceof DocxError) throw error;
    if (error instanceof ZipError) {
      const why: ParseFailure =
        error.why === "not_zip"
          ? "not_docx"
          : error.why === "encrypted"
            ? "protected"
            : error.why === "too_large"
              ? "too_large"
              : "broken";
      throw new DocxError(why, error.message);
    }
    if (error instanceof XmlError) throw new DocxError("broken", error.message);
    if (error instanceof RangeError) throw new DocxError("too_large", "range");
    throw new DocxError("broken", "unexpected");
  }
}

async function read(bytes: Uint8Array): Promise<Doc> {
  const zip = new Zip(bytes);
  const root = await relsOf(zip, "");
  const main = target(root, OFFICE);
  const docPart = main === undefined ? "word/document.xml" : partOf("", main.target);
  const seen = { repair: false };
  const document = await xml(zip, docPart, seen);
  if (document === undefined) throw new DocxError("not_docx", "no document part");
  const dir = dirOf(docPart);
  const rels = await relsOf(zip, docPart);
  const at = async (type: RegExp) => {
    const r = target(rels, type);
    return r === undefined ? undefined : xml(zip, partOf(dir, r.target), seen);
  };
  const [stylesEl, numberingEl, themeEl, settingsEl, commentsEl, extendedEl, footEl, endEl] =
    await Promise.all([
      at(/\/styles$/),
      at(/\/numbering$/),
      at(/\/theme$/),
      at(/\/settings$/),
      at(/\/comments$/),
      at(/\/commentsExtended$/),
      at(/\/footnotes$/),
      at(/\/endnotes$/),
    ]);
  const theme = readTheme(themeEl, settingsEl);
  const styles = new Styles(stylesEl, theme);
  const numbering = new Numbering(numberingEl, (style) => {
    // a list style's numId: its w:numPr in styles.xml
    for (const s of kids(stylesEl, "w:style"))
      if (s.a["w:styleId"] === style) return val(child(child(s, "w:pPr"), "w:numPr"), "w:numId");
    return undefined;
  });
  const fmts: RunFmt[] = [];
  const pfmts: ParaFmt[] = [];
  const degraded = new Set<string>();
  const changes = new Changes();
  const comments: Comment[] = [];
  const commentIndex = new Map<string, number>();
  const commentEls = kids(commentsEl, "w:comment").slice(0, 5000);
  for (const c of commentEls) {
    const id = c.a["w:id"];
    if (id === undefined || commentIndex.has(id)) continue;
    commentIndex.set(id, comments.length);
    comments.push({
      id,
      author: (c.a["w:author"] ?? "").slice(0, 200),
      initials: (c.a["w:initials"] ?? "").slice(0, 8),
      at: c.a["w:date"] ?? null,
      blocks: [],
      parent: null,
      done: false,
    });
  }
  const notesOf = (el: El | undefined, n: string) => {
    const m = new Map<string, El>();
    for (const f of kids(el, n)) {
      const type = f.a["w:type"];
      if (type === "separator" || type === "continuationSeparator" || type === "continuationNotice")
        continue;
      const id = f.a["w:id"];
      if (id !== undefined) m.set(id, f);
    }
    return m;
  };
  const notes: Note[] = [];
  const ctx: Ctx = {
    styles,
    numbering,
    changes,
    rels,
    dir,
    images: [],
    objects: [],
    comments: commentIndex,
    open: new Set(),
    ranged: new Set(),
    noteParts: { foot: notesOf(footEl, "w:footnote"), end: notesOf(endEl, "w:endnote") },
    notes,
    noteCount: { foot: 0, end: 0 },
    contextual: new WeakSet(),
    carry: [],
    numRefs: new Map(),
    autoSpacing:
      child(child(settingsEl, "w:compat"), "w:doNotUseHTMLParagraphAutoSpacing") === undefined,
    degraded,
    blocks: 0,
    depth: 0,
    mathNodes: 0,
    fonts: new Faces(),
    fmt: (() => {
      const add = table(fmts);
      // at most MAX_FACES faces in a file, each name at most 64 characters (Word's own are 31): the page asks the
      // computer about each face a file names, so a file of thousands of invented names would cost thousands of asks
      return (f: RunFmt) => {
        const keep = (ff: string | undefined) => {
          if (ff === undefined) return undefined;
          const name = ff.slice(0, 64);
          ctx.fonts.add(name);
          return ctx.fonts.has(name) ? name : undefined;
        };
        const ff = keep(f.ff);
        const ffcs = keep(f.ffcs);
        if (ff === f.ff && ffcs === f.ffcs) return add(f);
        const out: RunFmt = { ...f };
        if (ff === undefined) delete out.ff;
        else out.ff = ff;
        if (ffcs === undefined) delete out.ffcs;
        else out.ffcs = ffcs;
        return add(out);
      };
    })(),
    pfmt: table(pfmts),
    pfmtOf: (i) => pfmts[i] ?? { rf: 0 },
    fmtOf: (i) => fmts[i] ?? {},
    walkBlocks: (els, c) => walk(els, c),
  };
  const bodyEl = child(document, "w:body");
  const ends: { at: number; sect: El }[] = [];
  const body = walk(bodyEl?.c ?? [], ctx, null, ends);
  const tab = Math.min(Math.max(tw(val(settingsEl, "w:defaultTabStop")) ?? 48, 8), 400);
  // each header and footer part is walked once, with its own relationships, however many sections name it
  const stories = new Map<string, Block[]>();
  const story = async (rid: string): Promise<{ part: string; blocks: Block[] } | null> => {
    const rel = rels.get(rid);
    if (rel === undefined || rel.external) return null;
    const part = partOf(dir, rel.target);
    const known = stories.get(part);
    if (known !== undefined) return { part, blocks: known };
    const el = await xml(zip, part);
    if (el === undefined) return null;
    const saved = { rels: ctx.rels, dir: ctx.dir };
    ctx.rels = await relsOf(zip, part);
    ctx.dir = dirOf(part);
    changes.place = "header_footer";
    changes.part = part;
    const blocks = walk(el.c, ctx);
    changes.place = null;
    changes.part = null;
    ctx.rels = saved.rels;
    ctx.dir = saved.dir;
    stories.set(part, blocks);
    return { part, blocks };
  };
  const sections = await readSections(ends, child(bodyEl, "w:sectPr"), body.length, tab, story);
  const page = sections[0]?.page ?? pageOf(undefined, tab);
  // a section that starts a new page (any but a continuous one) marks the page break where its first block stands
  for (const s of sections.slice(1)) {
    const first = body[s.from];
    if (!s.continuous && first !== undefined) first.pageBefore = true;
  }
  // comments' own text, then their threads and whether each is resolved
  changes.place = "comment";
  const paraOwner = new Map<string, number>();
  commentEls.forEach((c) => {
    const i = commentIndex.get(c.a["w:id"] ?? "");
    if (i === undefined || comments[i]!.blocks.length > 0) return;
    comments[i]!.blocks = walk(c.c, ctx);
    const last = kids(c, "w:p").at(-1)?.a["w14:paraId"];
    if (last !== undefined) paraOwner.set(last, i);
  });
  changes.place = null;
  for (const ex of kids(extendedEl, "w15:commentEx")) {
    const i = paraOwner.get(ex.a["w15:paraId"] ?? "");
    if (i === undefined) continue;
    const parent = paraOwner.get(ex.a["w15:paraIdParent"] ?? "");
    if (parent !== undefined && parent !== i) comments[i]!.parent = parent;
    comments[i]!.done = ex.a["w15:done"] === "1";
  }
  // a reply's resolution is its thread's
  for (const c of comments) if (c.parent !== null) c.done = comments[c.parent]!.done;
  // numbers, once per view
  const final = new Counter(numbering);
  const original = new Counter(numbering);
  for (const [para, ref] of ctx.numRefs) {
    const shown = ref.now ?? ref.before;
    const level = shown === null ? undefined : numbering.level(shown.numId, shown.ilvl);
    if (level === undefined) continue;
    // a paragraph that joins the next in a view takes the next one's number there, and is not counted
    const f =
      para.gone === "final" || para.join === "final" || ref.now === null
        ? null
        : final.next(ref.now.numId, ref.now.ilvl);
    const o =
      para.gone === "original" || para.join === "original" || ref.before === null
        ? null
        : original.next(ref.before.numId, ref.before.ilvl);
    const rf = runFmt(mergeRun(ref.mark, undefined, theme), theme);
    if (rf.ff !== undefined) ctx.fonts.add(rf.ff);
    para.num = {
      // Changes numbers as Final does, but a paragraph going away keeps its number there, struck with it
      text: { c: para.gone === "final" || para.join === "final" ? o : f, f, o },
      rf: ctx.fmt(rf),
      ...(ref.markBefore !== undefined && {
        rfo: ctx.fmt(runFmt(mergeRun(ref.markBefore, undefined, theme), theme)),
      }),
      suff: level.suff,
      ...(level.jc && { jc: level.jc }),
    };
  }
  // pictures from the file's own parts; anything else stays as its words
  let spent = 0;
  let pictures: typeof import("./pictures/index.ts") | null = null;
  for (const ask of ctx.images) {
    const size = zip.sizeOf(ask.part);
    if (size < 0 || size > IMAGE_PART || spent + size > 160 * 1024 * 1024) continue;
    const data = await zip.read(ask.part, IMAGE_PART).catch(() => null);
    if (data === null) continue;
    let type = sniff(data);
    let shown = data;
    if (type === null) {
      // EMF, WMF and TIFF are drawn again as SVG or PNG, by code loaded only for a file that has one
      pictures ??= await import("./pictures/index.ts");
      const drawn = await pictures.draw(data, 160 * 1024 * 1024 - spent);
      if (drawn === null) {
        degraded.add("picture in a format the page can't draw");
        continue;
      }
      type = drawn.type;
      shown = drawn.data;
    }
    spent += shown.length;
    ask.img.src = `data:${type};base64,${base64(shown)}`;
  }
  // charts and diagrams: their titles and words, from their own parts
  for (const ask of ctx.objects.slice(0, 200)) {
    const el = await xml(zip, ask.part).catch(() => undefined);
    if (el !== undefined) wordsOfObject(ask.obj, el);
  }
  // hashes before handles become indexes, with every look by value and every change by its part and w:id, so a
  // block keeps its hash when a change or a look elsewhere comes or goes; and everything else the page carries from
  // the file by what the file calls it, never by position: a comment by its w:id (two comments whose ids swap leave
  // their positions as they were), a note by its kind, label and words. A block kept across a reload is one whose
  // every such thing is the same (render/page.ts).
  // the changes as the host groups them first: an element writes its group's key (data-c), first w:id (data-r) and
  // author's ink (data-a), so every one of them is the block's too (a move named by its other side, whose w:id
  // changed, is another block)
  const { list, index } = changes.finish();
  const names = new Map<number, string>();
  const named = (h: number) => {
    let n = names.get(h);
    if (n === undefined) {
      const c = list[index.get(h) ?? -1];
      n = JSON.stringify([changes.keyOf(h), c?.key, c?.ids, c?.author]);
      names.set(h, n);
    }
    return n;
  };
  const noteSigs = new Map<number, string>();
  const looks = function (this: unknown, k: string, v: unknown): unknown {
    if (k === "ch" && Array.isArray(v)) return v.map(named);
    if (k === "cm" && Array.isArray(v)) return v.map((i: number) => comments[i]?.id ?? null);
    if (typeof v !== "number") return v;
    if (k === "f" || k === "fw" || k === "mf" || k === "rf") return fmts[v];
    if (k === "pf" || k === "pfw") return pfmts[v];
    if (k === "c" || k === "fc" || k === "pc") return named(v);
    if (k === "cm") return comments[v]?.id ?? null;
    if (k === "n" && (this as { k?: unknown }).k === "note") {
      let sig = noteSigs.get(v);
      if (sig === undefined) {
        const n = notes[v];
        noteSigs.set(v, "");
        sig =
          n === undefined ? "" : `${n.kind}:${n.label}:${hash(JSON.stringify(n.blocks, looks))}`;
        noteSigs.set(v, sig);
      }
      return sig;
    }
    return v;
  };
  const hashes = body.map((b) => hash(JSON.stringify(b, looks)));
  // after the hashes: a paragraph's place in a box is its neighbours' doing
  boxes(body, pfmts);
  for (const blocks of stories.values()) boxes(blocks, pfmts);
  for (const n of notes) boxes(n.blocks, pfmts);
  const done = new WeakSet<Rev>();
  renumber(body, index, done);
  for (const blocks of stories.values()) renumber(blocks, index, done);
  for (const n of notes) renumber(n.blocks, index, done);
  for (const c of comments) renumber(c.blocks, index);
  return {
    page,
    body,
    sections,
    notes,
    comments,
    changes: list,
    fmts,
    pfmts,
    hashes,
    fonts: [...ctx.fonts].slice(0, 200),
    degraded: [...degraded],
    ...(seen.repair && { repair: true as const }),
  };
}
