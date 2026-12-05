// The Word reader at its interface: parseDocx over the samples (one per feature the preview draws) and over hostile
// and broken files. Each feature is read into what the page draws; each hostile file is refused, or read, within its
// bounds, with nothing fetched and no markup made; change ids group as the host's revisions list groups them.
import { expect, test } from "vitest";
import { DocxError, parseDocx } from "./docx.ts";
import type { Block, Doc, Inline, Para } from "./model.ts";
import {
  everyChange,
  looks,
  media,
  notice,
  p,
  pages,
  r,
  scripts,
  tables,
  tabs,
} from "./samples.ts";
import { docx, zip } from "./samples-build.ts";

const paras = (blocks: readonly Block[]): Para[] =>
  blocks.flatMap((b) =>
    b.k === "p"
      ? [b, ...b.r.flatMap((x) => (x.k === "box" ? paras(x.blocks) : []))]
      : b.rows.flatMap((row) => row.cells.flatMap((c) => paras(c.blocks))),
  );
const text = (para: Para) =>
  para.r
    .map((x: Inline) => (x.k === "t" || x.k === "ph" ? x.x : x.k === "tab" ? "\t" : ""))
    .join("");
const find = (doc: Doc, words: string) => {
  const hit = paras(doc.body).find((q) => text(q).includes(words));
  if (hit === undefined) throw new Error(`no paragraph has "${words}"`);
  return hit;
};
const why = async (bytes: Uint8Array) => {
  try {
    await parseDocx(bytes);
    return "read";
  } catch (error) {
    return error instanceof DocxError ? error.why : `threw ${String(error)}`;
  }
};

test("the notice: its clauses numbered in each view, its changes by author, its comments threaded and resolved", async () => {
  const doc = await parseDocx(await notice());
  expect(doc.changes.map((c) => [c.ids, c.kind, c.author])).toEqual([
    [[1], "delete", "Clauseo"],
    [[2], "insert", "Clauseo"],
    [[3], "delete", "Clauseo"],
    [[4], "insert", "Clauseo"],
    [[5], "delete", "Priya Nair"],
    [[6], "insert", "Priya Nair"],
    [[7], "insert", "Clauseo"],
    // a paragraph deleted whole is one change: its mark's id and its runs', as the host lists it
    [[8, 9], "delete", "Dana Whitfield"],
  ]);
  const gone = find(doc, "re-enter the Premises");
  expect(gone.gone).toBe("final");
  // the deleted clause keeps its number in Original and in Changes, and has none in Final
  expect(gone.num?.text).toEqual({ c: "4.", f: null, o: "4." });
  expect(find(doc, "leave the Premises clean").num?.text).toEqual({ c: "4.", f: "4.", o: "5." });
  expect(doc.comments.map((c) => [c.author, c.parent, c.done])).toEqual([
    ["Priya Nair", null, false],
    ["You", 0, false],
    ["Dana Whitfield", null, true],
  ]);
  const commented = find(doc, "as at the date").r.find(
    (x) => x.k === "t" && x.x.includes("as at the date"),
  );
  // the reply marks the same words, as Word writes it
  expect(commented?.k === "t" && commented.cm).toEqual([0, 1]);
});

test("every kind of change: runs, paragraphs, rows, moves, formatting, and changes in the header, footer, a note and a comment", async () => {
  const doc = await parseDocx(await everyChange());
  const kinds = doc.changes.map((c) => `${c.ids.join(",")}:${c.kind}:${c.place ?? "body"}`);
  expect(kinds).toEqual(
    expect.arrayContaining([
      "1:delete:body",
      "2:insert:body",
      "3,4:insert:body",
      "5,6:delete:body",
      "7:move:body",
      "8:move:body",
      "9:format:body",
      "10:format:body",
      "11,12,13,14,15:insert:body",
      "16,17,18,19,20:delete:body",
      "21:insert:header_footer",
      "22:delete:header_footer",
      "23:insert:note",
      "24:delete:comment",
    ]),
  );
  expect(doc.changes).toHaveLength(14);
  const bold = find(doc, "now bold").r.find((x) => x.k === "t" && x.x === "now bold");
  // the run's look now and its look before the change, for the Original view
  expect(bold?.k === "t" && doc.fmts[bold.f]?.b).toBe(true);
  expect(bold?.k === "t" && bold.fw !== undefined && doc.fmts[bold.fw]?.b).toBeFalsy();
  const table = doc.body.find((b) => b.k === "tbl");
  expect(table?.k === "tbl" && table.rows.map((row) => row.rev?.t ?? null)).toEqual([
    null,
    null,
    "ins",
    "del",
  ]);
  expect(doc.sections[0]?.header).not.toBeNull();
  expect(doc.sections[0]?.footer).not.toBeNull();
  expect(doc.notes).toHaveLength(1);
});

test("looks: styles down their chain, theme fonts and colours, legal numbering, bullets, a restart, and hidden text", async () => {
  const doc = await parseDocx(await looks());
  const heading = find(doc, "Definitions");
  const pf = doc.pfmts[heading.pf]!;
  expect(pf.lvl).toBe(0);
  // the heading's face is the theme's major font, its colour the theme's accent shaded
  expect(doc.fmts[pf.rf]).toMatchObject({ ff: "Cambria", b: true, col: "#223962" });
  const labels = [
    "Interpretation",
    "Clause one point one.",
    "Its first limb;",
    "its sub-limb;",
    "Its second limb.",
    "Clause one point two.",
    "Obligations",
    "A bullet,",
    "The first article.",
    "A list that starts again at 1.",
  ].map((w) => find(doc, w).num?.text.f);
  expect(labels).toEqual([
    "1.",
    "1.1",
    "(a)",
    "(i)",
    "(b)",
    "1.2",
    "2.",
    "\uF0B7",
    "Article I",
    "1.",
  ]);
  const hidden = find(doc, "Hidden text").r.find((x) => x.k === "t" && x.x.includes("HIDDEN"));
  expect(hidden?.k === "t" && doc.fmts[hidden.f]?.hide).toBe(true);
  const run = (w: string) => {
    const x = paras(doc.body)
      .flatMap((q) => q.r)
      .find((y) => y.k === "t" && y.x === w);
    return x?.k === "t" ? doc.fmts[x.f] : undefined;
  };
  expect(run("small caps")).toMatchObject({ sc: true });
  expect(run("caps")).toMatchObject({ caps: true });
  expect(run("twice struck")).toMatchObject({ ds: true });
  expect(run("Highlighted")).toMatchObject({ bg: "#ffff00" });
  expect(run("theme accent")).toMatchObject({ col: "#4472c4" });
  expect(run("Calibri from the theme")).toMatchObject({ ff: "Calibri" });
  // a symbol stays the file's own character in its own font; the page decides how to draw it
  const tick = find(doc, "a tick").r.find((x) => x.k === "t" && x.x === "\uF0FC");
  expect(tick?.k === "t" && doc.fmts[tick.f]?.ff).toBe("Wingdings");
});

test("tabs: the paragraph's stops and their leaders reach the page; a field shows its stored result", async () => {
  const doc = await parseDocx(await tabs());
  const toc = find(doc, "Definitions");
  expect(doc.pfmts[toc.pf]?.tabs).toEqual([{ pos: 9016 / 15, align: "right", leader: "dot" }]);
  // the TOC field's instruction is not text; its result is
  expect(text(toc)).toBe("1. Definitions\t1");
  expect(doc.page.tab).toBe(48);
});

test("tables: the grid, a span across, a merge down, shading, a border and the style's header row", async () => {
  const doc = await parseDocx(await tables());
  const t = doc.body.find((b) => b.k === "tbl");
  if (t?.k !== "tbl") throw new Error("no table");
  expect(t.cols).toEqual([150, 150, 150, 150]);
  expect(t.rows[0]!.cells.map((c) => c.cs)).toEqual([1, 1, 2]);
  // the first column's merge covers the row below: one cell spanning two rows, and a covered one not drawn
  expect(t.rows[1]!.cells[0]!.rs).toBe(2);
  expect(t.rows[2]!.cells[0]!.rs).toBe(0);
  expect(t.rows[1]!.cells[3]!.bg).toBe("#fff2cc");
  expect(t.rows[2]!.cells[3]!.bd?.b).toMatchObject({ s: "double", c: "#c00000" });
  // the style's first row: shaded and bold
  expect(t.rows[0]!.cells[0]!.bg).toBe("#d9e2f3");
  const head = paras(t.rows[0]!.cells[0]!.blocks)[0]!;
  expect(doc.fmts[doc.pfmts[head.pf]!.rf]?.b).toBe(true);
  // a table inside a cell
  expect(t.rows[3]!.cells[0]!.blocks[0]?.k).toBe("tbl");
});

test("media: pictures from the file are drawn, EMF, WMF and TIFF among them; one linked from the web is not, and a chart stands as its placeholder", async () => {
  const doc = await parseDocx(await media());
  const imgs = paras(doc.body)
    .flatMap((q) => q.r)
    .filter((x): x is Extract<Inline, { k: "img" }> => x.k === "img");
  expect(imgs.map((i) => [i.alt, i.src?.slice(0, 22) ?? null, Math.round(i.w)])).toEqual([
    ["Company seal", "data:image/png;base64,", 100],
    // drawn again: EMF and WMF as SVG, TIFF as PNG
    ["Site plan", "data:image/svg+xml;bas", 100],
    ["Old logo", "data:image/svg+xml;bas", 100],
    ["Scan", "data:image/png;base64,", 100],
    // never fetched: no source at all
    ["Remote logo", null, 100],
  ]);
  expect(doc.degraded).toEqual(expect.arrayContaining(["linked picture", "chart"]));
  expect(doc.degraded).not.toContain("picture in a format the page can't draw");
  const chart = find(doc, "A chart").r.find((x) => x.k === "obj");
  expect(chart?.k === "obj" && [chart.what, chart.title, chart.words, Math.round(chart.w)]).toEqual(
    ["chart", "Rent by year", ["Rent (lakh)"], 200],
  );
  expect(text(find(doc, "A text box"))).toBe("A text box: ");
  expect(paras(doc.body).some((q) => text(q) === "Words in a text box.")).toBe(true);
  const links = paras(doc.body)
    .flatMap((q) => q.r)
    .filter((x) => x.k === "t" && x.link !== undefined);
  expect(links.map((x) => x.k === "t" && [x.x, x.link])).toEqual([
    ["The court's site", "https://main.sci.gov.in/"],
    ["a cross reference", "#target"],
  ]);
  // the words that look like markup are words, and their script link is no link
  const markup = paras(doc.body)
    .flatMap((q) => q.r)
    .find((x) => x.k === "t" && x.x.includes("<img"));
  expect(markup?.k === "t" && markup.link).toBeUndefined();
  expect(text(find(doc, "Northgate"))).toBe(
    "Northgate Estates LLP signed on 5 December 2026, see clause 4.2.",
  );
});

test("pages: an explicit break, a paragraph that starts a page, a section break and Word's last page break", async () => {
  const doc = await parseDocx(await pages());
  expect(find(doc, "Still page one").r.some((x) => x.k === "br" && x.type === "page")).toBe(true);
  expect(find(doc, "Page three").pageBefore).toBe(true);
  expect(find(doc, "Word last broke").pageBefore).toBe(true);
  expect(find(doc, "Word last broke").r[0]).toEqual({ k: "pm" });
});

test("scripts: Hindi keeps its face and its complex-script size; a right-to-left paragraph reads right to left", async () => {
  const doc = await parseDocx(await scripts());
  const hi = find(doc, "सेवा में");
  const f = hi.r[0]?.k === "t" ? doc.fmts[hi.r[0].f] : undefined;
  expect(f?.ff).toBe("Mangal");
  expect(doc.pfmts[find(doc, "هذا").pf]?.rtl).toBe(true);
  expect(find(doc, "बीमा").num?.text.f).toBe("1.");
});

// ---------- hostile and broken files ----------

test("a part that inflates past the size it declares stops at it: a zip bomb costs its declared size", async () => {
  const bomb = await docx({ body: p(r("x")), extra: [] });
  const zeros = new Uint8Array(32 * 1024 * 1024);
  const lying = await zip([
    { name: "[Content_Types].xml", data: "<Types/>" },
    { name: "word/document.xml", data: zeros, size: 1024 },
  ]);
  expect(await why(lying)).toBe("broken");
  expect(await why(bomb)).toBe("read");
});

test("a part that declares more than the reader takes is refused before it is inflated", async () => {
  const huge = await zip([
    { name: "word/document.xml", data: "<w:document/>", size: 200 * 1024 * 1024 },
  ]);
  expect(await why(huge)).toBe("too_large");
});

test("a DOCTYPE is refused, so no entity is ever expanded", async () => {
  const laughs = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>&lol2;</w:t></w:r></w:p></w:body></w:document>`;
  const bytes = await zip([{ name: "word/document.xml", data: laughs }]);
  expect(await why(bytes)).toBe("broken");
});

test("an entity Word never writes stays as its own text, and a character reference past Unicode reads as a replacement", async () => {
  const doc = await parseDocx(
    await docx({ body: p(`<w:r><w:t>&nbsp;&amp;&#x110000;&#65;</w:t></w:r>`) }),
  );
  expect(text(paras(doc.body)[0]!)).toBe("&nbsp;&�A");
});

test("nesting deeper than the reader goes is refused, not followed", async () => {
  const deep =
    "<w:sdt><w:sdtContent>".repeat(300) + p(r("deep")) + "</w:sdtContent></w:sdt>".repeat(300);
  expect(await why(await docx({ body: deep }))).toBe("broken");
  // tables inside tables stop at the reader's depth and say so
  let nested = p(r("core"));
  for (let i = 0; i < 20; i++)
    nested = `<w:tbl><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>${nested}</w:tc></w:tr></w:tbl>`;
  const doc = await parseDocx(await docx({ body: nested }));
  expect(doc.degraded).toContain("tables nested too deep");
});

test("a file that is not a zip, a password-protected one, a truncated one and one with no document each say why", async () => {
  expect(await why(new TextEncoder().encode("%PDF-1.7 not a Word file"))).toBe("not_docx");
  expect(await why(new Uint8Array(0))).toBe("not_docx");
  const ole = new Uint8Array(4096);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  expect(await why(ole)).toBe("protected");
  const whole = await docx({ body: p(r("x")) });
  expect(await why(whole.slice(0, whole.length - 30))).toBe("broken");
  expect(await why(await zip([{ name: "readme.txt", data: "hello" }]))).toBe("not_docx");
});

test("a relationship that points outside the file (a template, a picture, a link to a script) is never followed", async () => {
  const doc = await parseDocx(await media());
  const all = JSON.stringify(doc);
  expect(all).not.toContain("example.invalid");
  expect(all).not.toContain("javascript:");
});

test("words that look like markup stay words, and a C0 control character never reaches the page", async () => {
  const doc = await parseDocx(await docx({ body: p(r("<script>alert(1)</script>\u0007 & done")) }));
  expect(text(paras(doc.body)[0]!)).toBe("<script>alert(1)</script> & done");
});

test("a main part named by the package's relationships is read wherever it lives, in a Strict file's namespace too", async () => {
  const strict = `<?xml version="1.0"?><w:document xmlns:w="http://purl.oclc.org/ooxml/wordprocessingml/main"><w:body><w:p><w:r><w:t>Strict</w:t></w:r></w:p></w:body></w:document>`;
  const bytes = await zip([
    {
      name: "_rels/.rels",
      data: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument" Target="main/doc.xml"/></Relationships>`,
    },
    { name: "main/doc.xml", data: strict },
  ]);
  const doc = await parseDocx(bytes);
  expect(text(paras(doc.body)[0]!)).toBe("Strict");
});

test("each body block's hash stays when a change elsewhere goes, so a reload keeps the blocks it drew", async () => {
  const before = await parseDocx(
    await docx({
      body:
        p(r("Same.")) +
        p(
          r("Old ") + `<w:del w:id="1" w:author="A"><w:r><w:delText>gone</w:delText></w:r></w:del>`,
        ) +
        p(r("Also same.")),
    }),
  );
  const after = await parseDocx(
    await docx({ body: p(r("Same.")) + p(r("Old ")) + p(r("Also same.")) }),
  );
  expect(after.hashes[0]).toBe(before.hashes[0]);
  expect(after.hashes[2]).toBe(before.hashes[2]);
  expect(after.hashes[1]).not.toBe(before.hashes[1]);
});
