// The reader at its interface, third round: what comparing with Word showed, and what the third round added.
import { expect, test } from "vitest";
import { hash, parseDocx, undeclaredIgnorable } from "./docx.ts";
import type { MathNode } from "./math.ts";
import type { Block, Inline, Para } from "./model.ts";
import { formatNumber } from "./numfmt.ts";
import { docx, para } from "./samples-build.ts";
import { base, num, p, r } from "./samples.ts";
import { effects, equations, links, nested, pageNumbers, tableLooks } from "./samples-third.ts";

const paras = (blocks: readonly Block[]): Para[] =>
  blocks.flatMap((b) =>
    b.k === "p" ? [b] : b.rows.flatMap((row) => row.cells.flatMap((c) => paras(c.blocks))),
  );
const first = (p: Para) => p.r.find((x: Inline) => x.k === "t") as Extract<Inline, { k: "t" }>;

const STYLES = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="2F5496"/><w:sz w:val="32"/></w:rPr></w:style>`;

test("a heading's look stays with the heading when the file names a default character style", async () => {
  const doc = await parseDocx(
    await docx({
      body: `${para("Bharat Broadband", '<w:pStyle w:val="Heading1"/>')}${para("1. Leave granted.")}`,
      styles: STYLES,
    }),
  );
  const [h, n] = paras(doc.body).map((p) => doc.fmts[first(p).f]!);
  expect(h?.b).toBe(true);
  expect(n?.b).toBeFalsy();
  expect(n?.col).toBeUndefined();
});

test("a page is as wide as w:w says, whatever w:orient says", async () => {
  const sect = (w: number, h: number) =>
    `<w:sectPr><w:pgSz w:w="${w}" w:h="${h}" w:orient="landscape"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>`;
  const doc = await parseDocx(await docx({ body: `${para("Register")}${sect(12240, 15840)}` }));
  expect(doc.page.w).toBe(816);
});

test("every number format a legal draft uses, and decimal for one this reader doesn't know", () => {
  const f = (n: number, fmt: string, format?: string) => formatNumber(n, fmt, format);
  expect([
    f(4, "upperRoman"),
    f(14, "lowerRoman"),
    f(28, "upperLetter"),
    f(2, "lowerLetter"),
  ]).toEqual(["IV", "xiv", "BB", "b"]);
  expect([f(1, "ordinal"), f(12, "ordinal"), f(23, "ordinal")]).toEqual(["1st", "12th", "23rd"]);
  expect([
    f(1, "ordinalText"),
    f(21, "ordinalText"),
    f(40, "ordinalText"),
    f(112, "ordinalText"),
  ]).toEqual(["First", "Twenty-first", "Fortieth", "One hundred twelfth"]);
  expect([f(1, "cardinalText"), f(21, "cardinalText"), f(1200, "cardinalText")]).toEqual([
    "One",
    "Twenty-one",
    "One thousand two hundred",
  ]);
  expect([
    f(3, "decimalEnclosedParen"),
    f(3, "decimalEnclosedCircle"),
    f(3, "decimalEnclosedFullstop"),
    f(21, "decimalEnclosedParen"),
  ]).toEqual(["⑶", "③", "⒊", "(21)"]);
  expect([
    f(7, "decimalZero"),
    f(12, "decimalZero"),
    f(7, "custom", "001, 002, 003, ..."),
    f(12, "custom", "(01), (02), (03), ..."),
  ]).toEqual(["07", "12", "007", "(12)"]);
  expect([
    f(42, "hindiNumbers"),
    f(2, "hindiVowels"),
    f(3, "hindiConsonants"),
    f(5, "hindiCounting"),
    f(7, "custom", "١, ٢, ٣, ..."),
  ]).toEqual(["४२", "आ", "ग", "पाँच", "٧"]);
  expect([
    f(3, "arabicAlpha"),
    f(3, "arabicAbjad"),
    f(15, "hebrew1"),
    f(2, "hebrew2"),
    f(3, "russianLower"),
  ]).toEqual(["ت", "ج", "טו", "ב", "в"]);
  expect([
    f(21, "chineseCounting"),
    f(10, "chineseCounting"),
    f(105, "chineseCountingThousand"),
    f(21, "japaneseCounting"),
    f(11, "chineseLegalSimplified"),
    f(3, "koreanLegal"),
    f(2, "ganada"),
  ]).toEqual(["二十一", "十", "一百零五", "二十一", "壹拾壹", "셋", "나"]);
  expect([f(5, "chicago"), f(1, "aiueo"), f(1, "irohaFullWidth"), f(11, "thaiCounting")]).toEqual([
    "**",
    "ｱ",
    "イ",
    "สิบเอ็ด",
  ]);
  expect([f(9, "someFormatWordMightAdd"), f(0, "none")]).toEqual(["9", ""]);
});

test("a SmartArt diagram stands as its placeholder, with each of its nodes' words", async () => {
  const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const D = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
  const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const pt = (id: string, words: string, type = "") =>
    `<dgm:pt modelId="${id}"${type === "" ? "" : ` type="${type}"`}><dgm:t><a:bodyPr/><a:p><a:r><a:t>${words}</a:t></a:r></a:p></dgm:t></dgm:pt>`;
  const data = `<?xml version="1.0" encoding="UTF-8"?><dgm:dataModel xmlns:dgm="${D}" xmlns:a="${A}"><dgm:ptLst>${pt("0", "", "doc")}${pt("1", "Notice")}${pt("2", "Reply")}${pt("9", "ignored", "parTrans")}${pt("3", "Hearing")}</dgm:ptLst></dgm:dataModel>`;
  const graphic = `<w:r><w:drawing><wp:inline><wp:extent cx="2857500" cy="952500"/><wp:docPr id="7" name="Diagram 1" descr=""/><a:graphic><a:graphicData uri="${D}"><dgm:relIds xmlns:dgm="${D}" r:dm="rIdD" r:lo="rIdL" r:qs="rIdQ" r:cs="rIdS"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const doc = await parseDocx(
    await docx({
      body: `<w:p>${graphic}</w:p>`,
      rels: `<Relationship Id="rIdD" Type="${T}/diagramData" Target="diagrams/data1.xml"/>`,
      extra: [{ name: "word/diagrams/data1.xml", data }],
    }),
  );
  const obj = paras(doc.body)[0]?.r.find((x) => x.k === "obj");
  expect(obj?.k === "obj" && [obj.what, obj.title, obj.words, Math.round(obj.w)]).toEqual([
    "diagram",
    "",
    ["Notice", "Reply", "Hearing"],
    300,
  ]);
  expect(doc.degraded).toContain("SmartArt");
});

test("a file with no styles part reads as Word's Normal template: 12 pt, 8 pt after, lines 278/240 apart", async () => {
  const doc = await parseDocx(await docx({ body: `${para("Supply agreement")}${para("")}` }));
  const [p] = paras(doc.body);
  const pf = doc.pfmts[p!.pf]!;
  expect([Math.round((pf.mb ?? 0) * 100) / 100, pf.lh]).toEqual([10.67, 278 / 240]);
  expect(doc.fmts[pf.rf]?.sz).toBe(16);
});

test("contextual spacing set by a style closes the gap between list items, and only between the same style", async () => {
  const styles = `${STYLES}<w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="120" w:after="200"/><w:contextualSpacing/></w:pPr></w:style>`;
  const li = (t: string) => para(t, '<w:pStyle w:val="ListNumber"/>');
  const doc = await parseDocx(
    await docx({
      body: `${para("What I want:")}${li("One")}${li("Two")}${li("Three")}${para("After.")}`,
      styles,
    }),
  );
  const ps = paras(doc.body).map((p) => doc.pfmts[p.pf]!);
  expect(ps.slice(1, 4).map((f) => [Math.round(f.mt ?? 0), Math.round(f.mb ?? 0)])).toEqual([
    [8, 0],
    [0, 0],
    [0, 13],
  ]);
});

test("a table style's conditions stack in Word's order: bands, last column, first column, last row, first row, corners", async () => {
  const doc = await parseDocx(await tableLooks());
  const t = doc.body.find((b) => b.k === "tbl");
  expect(t?.k).toBe("tbl");
  if (t?.k !== "tbl") return;
  const bg = t.rows.map((row) => row.cells.map((c) => (c.bg ?? "").toLowerCase()));
  expect(bg).toEqual([
    ["#1f3864", "#4472c4", "#4472c4"],
    ["#f2f2f2", "#d9e2f3", "#fff2cc"],
    ["#f2f2f2", "", "#fff2cc"],
    ["#e7e6e6", "#e7e6e6", "#7f7f7f"],
  ]);
  // the header row's words are white and bold; the first column's bold
  const cellWords = (ri: number, ci: number) => {
    const p = t.rows[ri]?.cells[ci]?.blocks[0];
    const x = p?.k === "p" ? p.r.find((i) => i.k === "t") : undefined;
    return x?.k === "t" ? doc.fmts[x.f] : undefined;
  };
  expect([cellWords(0, 1)?.b, cellWords(0, 1)?.col?.toLowerCase()]).toEqual([true, "#ffffff"]);
  expect([cellWords(2, 0)?.b, cellWords(2, 1)?.b ?? false]).toEqual([true, false]);
  // the total row's double rule above it
  expect(t.rows[3]?.cells[1]?.bd?.t?.s).toBe("double");
});

test("a header cell in the first column stays bold: a table style's conditions set a toggle, never flip it", async () => {
  const doc = await parseDocx(await tableLooks());
  const t = doc.body.find((b) => b.k === "tbl");
  if (t?.k !== "tbl") throw new Error("no table");
  const bold = (ri: number, ci: number) => {
    const p = t.rows[ri]?.cells[ci]?.blocks[0];
    const x = p?.k === "p" ? p.r.find((i) => i.k === "t") : undefined;
    return x?.k === "t" ? (doc.fmts[x.f]?.b ?? false) : null;
  };
  expect([bold(0, 0), bold(3, 0), bold(3, 2)]).toEqual([true, true, true]);
});

test("character effects are read: scale, ruby over its base, outline, shadow, emboss, engrave apart, emphasis dots", async () => {
  const doc = await parseDocx(await effects());
  const ps = paras(doc.body);
  const look = (i: number, words: string) => {
    const x = ps[i]?.r.find((y) => y.k === "t" && y.x.includes(words));
    return x?.k === "t" ? doc.fmts[x.f] : undefined;
  };
  expect([look(0, "Scaled")?.w, look(1, "NOTICE")?.w]).toEqual([70, 150]);
  const ruby = ps[2]?.r.find((x) => x.k === "ruby");
  expect(
    ruby?.k === "ruby" && [ruby.text, ruby.base.map((b) => (b.k === "t" ? b.x : "")).join("")],
  ).toEqual(["a suit pending", "lis pendens"]);
  expect(ruby?.k === "ruby" && doc.fmts[ruby.f]?.sz).toBeCloseTo(7.33, 1);
  expect([
    look(3, "Outline")?.outline,
    look(3, "shadow")?.shadow,
    look(3, "emboss")?.emboss,
    look(3, "engrave")?.imprint,
    look(3, "engrave")?.emboss,
    look(3, "emphasis")?.em,
  ]).toEqual([true, true, true, true, undefined, "dot"]);
  expect(doc.degraded).not.toContain("ruby text");
});

test("Office Math is read as MathML: fraction, power, roots, a sum with limits, brackets, matrix, accent, function", async () => {
  const doc = await parseDocx(await equations());
  const ms = paras(doc.body).flatMap((q) => q.r.filter((x) => x.k === "math"));
  expect(ms.map((m) => m.k === "math" && m.display)).toEqual([false, false, true, false]);
  const shape = (n: MathNode): string =>
    n.c === undefined ? `${n.t}:${n.x ?? ""}` : `${n.t}(${n.c.map(shape).join(",")})`;
  const [interest, roots, sum, rest] = ms.map((m) => (m.k === "math" ? shape(m.m) : ""));
  expect(interest).toBe(
    "mrow(mi:A,mo:=,mi:P,msup(mrow(mo:(,mrow(mn:1,mo:+,mfrac(mi:r,mi:n)),mo:)),mrow(mi:n,mi:t)))",
  );
  expect(roots).toBe("mrow(msqrt(mi:x),mo:+,mroot(mi:y,mn:3))");
  expect(sum).toBe("mrow(mi:D,mo:=,munderover(mo:∑,mrow(mi:i,mo:=,mn:1),mi:n),msub(mi:d,mi:i))");
  expect(rest).toContain("mtable(mtr(mtd(mi:a),mtd(mi:b)),mtr(mtd(mi:c),mtd(mi:d)))");
  expect(rest).toContain("mover(mi:x,mo:̂)");
  expect(rest).toContain("mtext:log,mo:\u2061,mspace:,mi:x");
  expect(doc.degraded).not.toContain("equation");
});

test("a style defined twice is read as Word reads it: the later definition", async () => {
  const twice = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:color w:val="2E74B5"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>`;
  const doc = await parseDocx(
    await docx({
      body: para("Intellectual Property Register", '<w:pStyle w:val="Heading1"/>'),
      styles: twice,
    }),
  );
  const p = paras(doc.body)[0]!;
  const pf = doc.pfmts[p.pf]!;
  expect([Math.round(pf.mt ?? 0), Math.round(pf.mb ?? 0)]).toEqual([16, 8]);
  expect(doc.fmts[first(p).f]?.b).toBe(true);
  expect(doc.fmts[first(p).f]?.col).toBeUndefined();
});

test("a part that names namespaces in mc:Ignorable it never declares is one Word offers to repair", async () => {
  const W =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
  expect(
    undeclaredIgnorable(
      `<?xml version="1.0"?><w:document ${W} mc:Ignorable="w14 wp14"><w:body/></w:document>`,
    ),
  ).toBe(true);
  expect(
    undeclaredIgnorable(
      `<?xml version="1.0"?><w:document ${W} xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" mc:Ignorable="w14 wp14"><w:body/></w:document>`,
    ),
  ).toBe(false);
  expect(undeclaredIgnorable(`<w:document ${W}><w:body/></w:document>`)).toBe(false);
  // the samples declare what they ignore: no repair
  expect((await parseDocx(await docx({ body: para("x") }))).repair).toBeUndefined();
});

test("page-number fields are read as numbers the page fills in, never as their stored words", async () => {
  const doc = await parseDocx(await pageNumbers());
  const [one, two] = doc.sections;
  const foot = (two?.footer ?? []).flatMap((b) => (b.k === "p" ? b.r : []));
  expect(
    foot.map((x) => (x.k === "pg" ? `<${x.what}${x.fmt ?? ""}>` : x.k === "t" ? x.x : x.k)),
  ).toEqual(["Page ", "<page>", " of ", "<numpages>"]);
  // the stored "9" is gone: the page counts for itself
  expect(foot.some((x) => x.k === "t" && x.x.includes("9"))).toBe(false);
  expect([one?.pgStart, one?.pgFmt]).toEqual([undefined, undefined]);
  expect([two?.pgStart, two?.pgFmt]).toEqual([1, "lowerRoman"]);
  expect(two?.page.h).toBe(1056);
});

test("where a space after meets a space before, the larger stands between the paragraphs, as Word draws them", async () => {
  const sp = (t: string, before: number, after: number) =>
    `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const doc = await parseDocx(
    await docx({
      body: [
        sp("a", 0, 480),
        sp("b", 120, 0),
        sp("c", 0, 120),
        sp("d", 480, 0),
        sp("e", 0, 0),
        sp("f", 360, 0),
      ].join(""),
    }),
  );
  const gaps: number[] = [];
  const paras = doc.body.filter((b): b is Para => b.k === "p");
  for (let i = 1; i < paras.length; i += 2) {
    const a = doc.pfmts[paras[i - 1]!.pf]!;
    const b = doc.pfmts[paras[i]!.pf]!;
    gaps.push(Math.round((((a.mb ?? 0) + (b.mt ?? 0)) * 3) / 4));
  }
  // in points: 24 after 6 before, 6 after 24 before, nothing after 18 before
  expect(gaps).toEqual([24, 24, 18]);
});

test("a border is as thin as Word draws it: eighths of a point, a quarter point at the least", async () => {
  const cell = (sz: number) =>
    `<w:tc><w:tcPr><w:tcBorders><w:top w:val="single" w:sz="${sz}" w:color="000000"/></w:tcBorders></w:tcPr>${para("x")}</w:tc>`;
  const doc = await parseDocx(
    await docx({ body: `<w:tbl><w:tr>${cell(1)}${cell(4)}${cell(12)}</w:tr></w:tbl>` }),
  );
  const t = doc.body[0];
  expect(t?.k === "tbl" && t.rows[0]?.cells.map((c) => c.bd?.t?.w)).toEqual([0.33, 0.67, 2]);
});

test("changes inside changes are each their own change, a move's two sides one, as stetdoc's check lists them", async () => {
  const doc = await parseDocx(await nested());
  // stetdoc check on this file: [1] [2] [3, 4] [5] [6] [7] [8] [9] [10]
  expect(doc.changes.map((c) => c.ids)).toEqual([[1], [2], [3, 4], [5], [6], [7], [8], [9], [10]]);
  expect(doc.changes.map((c) => c.kind)).toEqual([
    "insert",
    "delete",
    "move",
    "insert",
    "delete",
    "insert",
    "delete",
    "insert",
    "format",
  ]);
  const paras = doc.body.filter((b): b is Para => b.k === "p");
  // the words Asha inserted and Ben deleted: a deletion under an insertion
  const fee = paras[0]!.r.find((x) => x.k === "t" && x.x === "plus interest ");
  expect(fee !== undefined && "rev" in fee && fee.rev).toMatchObject({
    t: "del",
    c: 1,
    under: { t: "ins", c: 0 },
  });
  // in the landing, Ben's insertion that Chitra deleted, under the move; the move's own words keep the move
  const landing = paras[2]!.r
    .filter((x) => x.k === "t")
    .map((x) => ("rev" in x ? x.rev : undefined));
  expect(landing.map((r) => r?.c)).toEqual([undefined, 2, 4, 2]);
  expect(landing[2]?.under).toMatchObject({ t: "ins", c: 3, under: { t: "mt", c: 2 } });
  // a mark inserted and then deleted: the paragraph joins the next in both Final and Original
  expect(paras[3]?.mark).toMatchObject({ t: "del", c: 6, under: { t: "ins", c: 5 } });
  expect(paras[3]?.join).toBe("final original");
  expect(paras[3]?.gone).toBeUndefined();
});

test("every run of an insertion keeps its change, however many looks its words take", async () => {
  const doc = await parseDocx(
    await docx({
      body: `<w:p><w:ins w:id="1" w:author="A"><w:r><w:t>plain </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>bold </w:t></w:r><w:r><w:tab/></w:r></w:ins></w:p>`,
    }),
  );
  const p = doc.body[0];
  const revs = p?.k === "p" ? p.r.map((x) => ("rev" in x ? x.rev?.c : "none")) : [];
  expect(revs).toEqual([0, 0, 0]);
});

test("two blocks are never one across a reload: a pair FNV-1a's 32 bits cannot tell apart are told apart", () => {
  // each pair has one 32-bit FNV-1a hash
  expect(hash("costarring")).not.toBe(hash("liquid"));
  expect(hash("declinate")).not.toBe(hash("macallums"));
  expect(hash("costarring")).toBe(hash("costarring"));
});

test("a toggle set again within a style's based-on chain stays on; between a paragraph and a character style it flips, as Word draws them", async () => {
  const styles = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="H1"><w:basedOn w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="H2"><w:basedOn w:val="H1"/><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="character" w:styleId="C1"><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="character" w:styleId="C2"><w:basedOn w:val="C1"/><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CB"><w:rPr><w:b/></w:rPr></w:style>`;
  const para = (style: string, rStyle = "") =>
    `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r>${rStyle ? `<w:rPr><w:rStyle w:val="${rStyle}"/></w:rPr>` : ""}<w:t>x</w:t></w:r></w:p>`;
  const doc = await parseDocx(
    await docx({ styles, body: para("H1") + para("H2") + para("Normal", "C2") + para("H1", "CB") }),
  );
  const looks = doc.body.map((b) => {
    const x = b.k === "p" ? b.r[0] : undefined;
    const f = x !== undefined && "f" in x ? doc.fmts[x.f] : undefined;
    return [f?.b === true, f?.i === true];
  });
  // Word for Mac on this file: bold, bold, italic, neither
  expect(looks).toEqual([
    [true, false],
    [true, false],
    [false, true],
    [false, false],
  ]);
});

test("a list's start is held to Word's 0 to 32767, and no label grows past 64 of a letter", async () => {
  const numbering = `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="2000000000"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="-9"/></w:lvlOverride></w:num>`;
  const item = (id: number) =>
    `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>`;
  const doc = await parseDocx(await docx({ numbering, body: item(1) + item(2) }));
  const labels = doc.body.map((b) => (b.k === "p" ? (b.num?.text.c ?? "") : ""));
  // 32767 in letters: the 64 times over cap, where the file asked for two thousand million
  expect(labels[0]!.length).toBeLessThanOrEqual(65);
  expect(labels[0]).toMatch(/^[a-z]+\.$/);
  // a start below 0 is held to 0
  expect(labels[1]).toBe("0.");
  expect(formatNumber(10_000_000, "lowerLetter").length).toBe(64);
});

test("an equation of many letters is counted by the nodes they make: past the cap it is not drawn as an equation", async () => {
  const letters = `<m:r><m:t>${"x".repeat(30_000)}</m:t></m:r>`;
  const doc = await parseDocx(
    await docx({ body: `<w:p><m:oMath>${letters}</m:oMath><w:r><w:t> after</w:t></w:r></w:p>` }),
  );
  const p = doc.body[0];
  const kinds = p?.k === "p" ? p.r.map((x) => x.k) : [];
  expect(kinds).not.toContain("math");
});

test("a block's equations share one cap of nodes: ten valid ones in a paragraph, or in a table, are not all built at once", async () => {
  // each 3,000 letters: one alone is well under the cap, ten together are half again over it
  const eq = `<m:oMath><m:r><m:t>${"x".repeat(3_000)}</m:t></m:r></m:oMath>`;
  const ten = eq.repeat(10);
  const cell = `<w:tc><w:p>${ten}</w:p></w:tc>`;
  const doc = await parseDocx(
    await docx({
      body:
        `<w:p>${ten}</w:p>` +
        `<w:tbl><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr>${cell}</w:tr></w:tbl>` +
        `<w:p>${eq}</w:p>`,
    }),
  );
  const nodes = (n: MathNode): number => 1 + (n.c ?? []).reduce((s, c) => s + nodes(c), 0);
  const drawn = (b: Block | undefined): number => {
    if (b?.k === "p") return b.r.reduce((s, x) => s + (x.k === "math" ? nodes(x.m) : 0), 0);
    if (b?.k === "tbl")
      return b.rows.reduce(
        (s, r) => s + r.cells.reduce((t, c) => t + c.blocks.reduce((u, x) => u + drawn(x), 0), 0),
        0,
      );
    return 0;
  };
  for (const b of doc.body.slice(0, 2)) {
    expect(drawn(b)).toBeGreaterThan(15_000);
    expect(drawn(b)).toBeLessThanOrEqual(20_000);
  }
  // the next block has a cap of its own
  expect(drawn(doc.body[2])).toBeGreaterThan(3_000);
});

test("a second-level item with no first-level one before it uses the first level's number: the next first-level item is 2., as Word numbers it", async () => {
  const doc = await parseDocx(
    await docx({
      ...base(
        `<w:p><w:pPr>${num(1, 1)}</w:pPr>${r("Deeper first.")}</w:p>` +
          `<w:p><w:pPr>${num(1, 0)}</w:pPr>${r("Then the first level.")}</w:p>`,
      ),
    }),
  );
  const labels = doc.body.map((b) => (b.k === "p" ? b.num?.text.f : undefined));
  expect(labels).toEqual(["1.1", "2."]);
});

test("a file's default face and size are Word's: a run default starts from Times New Roman at 10 pt; with none, Word's template's body face (the file's theme's, else Calibri) at 12 pt", async () => {
  const words = p(r("Plain words in the default face."));
  const N = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`;
  const theme = (face: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="T"><a:themeElements><a:fontScheme name="T"><a:majorFont><a:latin typeface="${face}"/></a:majorFont><a:minorFont><a:latin typeface="${face}"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`;
  const look = async (parts: Parameters<typeof docx>[0]) => {
    const doc = await parseDocx(await docx(parts));
    const first = doc.body[0];
    const f = first?.k === "p" ? first.r[0] : undefined;
    const fmt = f !== undefined && "f" in f ? doc.fmts[f.f] : undefined;
    return `${fmt?.ff} ${Math.round(((fmt?.sz ?? 0) * 3) / 4)}`;
  };
  // each as Word for Mac draws it (measured)
  expect(await look({ body: words })).toBe("Calibri 12");
  expect(await look({ body: words, styles: N })).toBe("Calibri 12");
  expect(
    await look({
      body: words,
      styles: `<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults>${N}`,
    }),
  ).toBe("Calibri 12");
  expect(
    await look({ body: words, styles: `<w:docDefaults><w:rPrDefault/></w:docDefaults>${N}` }),
  ).toBe("Times New Roman 10");
  expect(
    await look({
      body: words,
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>${N}`,
    }),
  ).toBe("Times New Roman 11");
  expect(
    await look({
      body: words,
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/></w:rPr></w:rPrDefault></w:docDefaults>${N}`,
    }),
  ).toBe("Georgia 10");
  // no styles part, the file's theme naming Times New Roman as its body face (the kit's Supply Agreement)
  expect(await look({ body: words, theme: theme("Times New Roman") })).toBe("Times New Roman 12");
});

test("a section's side margins wider than its page give way, so its words keep room", async () => {
  const doc = await parseDocx(
    await docx({
      body: `${para("x")}<w:sectPr><w:pgSz w:w="3000" w:h="15840"/><w:pgMar w:top="1440" w:right="9000" w:bottom="1440" w:left="9000" w:header="708" w:footer="708"/></w:sectPr>`,
    }),
  );
  const g = doc.sections[0]!.page;
  expect(g.w - g.ml - g.mr).toBeGreaterThanOrEqual(48);
});

test("a link's Hyperlink style is not drawn in a table of contents or a page reference, as Word draws them", async () => {
  const doc = await parseDocx(await links());
  const look = doc.body.map((b) => {
    const x = b.k === "p" ? b.r.find((i) => i.k === "t") : undefined;
    const f = x !== undefined && "f" in x ? doc.fmts[x.f] : undefined;
    return [f?.col ?? "", f?.u ?? "", f?.b === true];
  });
  // Word for Mac on this file: A plain, B blue underlined, C Strong, D red not underlined, E F G styled, H plain
  expect(look).toEqual([
    ["", "", false],
    ["#0000ff", "single", false],
    ["#c00000", "", true],
    ["#ff0000", "", false],
    ["#0000ff", "single", false],
    ["#0000ff", "single", false],
    ["#0000ff", "single", false],
    ["", "", false],
  ]);
});

test("table conditions as Word applies them: every header row takes the first row's look over the last column's, and a cell spanning into the last column takes the last column's", async () => {
  const styles = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="table" w:styleId="T"><w:name w:val="T"/><w:tblStylePr w:type="firstRow"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="0070C0"/></w:tcPr></w:tblStylePr><w:tblStylePr w:type="lastCol"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="FF0000"/></w:tcPr></w:tblStylePr></w:style>`;
  const c = (t: string, span = 1) =>
    `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}</w:tcPr>${para(t)}</w:tc>`;
  const hdr = `<w:trPr><w:tblHeader/></w:trPr>`;
  const doc = await parseDocx(
    await docx({
      styles,
      body: `<w:tbl><w:tblPr><w:tblStyle w:val="T"/><w:tblLook w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="1" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr>${hdr}${c("a")}${c("b")}${c("c")}</w:tr><w:tr>${hdr}${c("a")}${c("b")}${c("c")}</w:tr><w:tr>${c("a")}${c("b")}${c("c")}</w:tr><w:tr>${c("a")}${c("bc", 2)}</w:tr></w:tbl>`,
    }),
  );
  const t = doc.body[0];
  const fills = t?.k === "tbl" ? t.rows.map((r) => r.cells.map((x) => x.bg ?? "")) : [];
  // Word for Mac on this file
  expect(fills).toEqual([
    ["#0070c0", "#0070c0", "#0070c0"],
    ["#0070c0", "#0070c0", "#0070c0"],
    ["", "", "#ff0000"],
    ["", "#ff0000"],
  ]);
});

test("a file of thousands of invented faces names at most 256 of them, each at most 64 characters", async () => {
  const runs = Array.from(
    { length: 2000 },
    (_, i) =>
      `<w:r><w:rPr><w:rFonts w:ascii="Face ${i} ${"x".repeat(100)}"/></w:rPr><w:t>w</w:t></w:r>`,
  ).join("");
  const doc = await parseDocx(await docx({ body: `<w:p>${runs}</w:p>` }));
  expect(doc.fonts.length).toBeLessThanOrEqual(256);
  expect(Math.max(...doc.fonts.map((f) => f.length))).toBeLessThanOrEqual(64);
  const faces = new Set(doc.fmts.map((f) => f.ff).filter((f) => f !== undefined));
  expect(faces.size).toBeLessThanOrEqual(256);
});
