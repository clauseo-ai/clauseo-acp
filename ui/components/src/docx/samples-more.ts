// More of the Word preview's samples: what Final and Original must read like (a paragraph mark alone deleted or
// inserted, numbering changed by a tracked change), sections with their own pages, headers and columns, floating
// pictures and boxes, symbol fonts, decimal and bar tabs, and the order styles stack in. The views' expected text
// was read off stetdoc's own accept and reject of every change of the same file (stetdoc 0.9.0, 5 December 2026).
// Never imported by shipped code.
import { base, NUMBERING, num, p, r, STYLES, THEME } from "./samples.ts";
import { docx } from "./samples-build.ts";

const A = `w:author="Asha Rao" w:date="2026-12-05T10:00:00Z"`;
const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** A paragraph mark alone deleted and one alone inserted, and numbering added and taken away by tracked changes. */
export function views(): Promise<Uint8Array> {
  const body = [
    p(r("Before.")),
    `<w:p><w:pPr><w:rPr><w:del w:id="1" ${A}/></w:rPr></w:pPr>${r("The first half of a sentence")}</w:p>`,
    p(r(" and its second half.")),
    `<w:p><w:pPr><w:rPr><w:ins w:id="2" ${A}/></w:rPr></w:pPr>${r("A sentence the split began")}</w:p>`,
    p(r(" and where it ended.")),
    `<w:p><w:pPr>${num(1)}<w:pPrChange w:id="3" ${A}><w:pPr/></w:pPrChange></w:pPr>${r("Numbered by a tracked change.")}</w:p>`,
    p(r("Always numbered."), num(1)),
    `<w:p><w:pPr><w:pPrChange w:id="4" ${A}><w:pPr>${num(1)}</w:pPr></w:pPrChange></w:pPr>${r("Taken out of the list by a tracked change.")}</w:p>`,
    p(r("Numbered again."), num(1)),
  ].join("");
  return docx(base(body));
}

/** What stetdoc's accept and reject of every change in views() leave, paragraph by paragraph (number, words). */
export const VIEWS_FINAL = [
  "Before.",
  "The first half of a sentence and its second half.",
  "A sentence the split began",
  " and where it ended.",
  "1. Numbered by a tracked change.",
  "2. Always numbered.",
  "Taken out of the list by a tracked change.",
  "3. Numbered again.",
];
export const VIEWS_ORIGINAL = [
  "Before.",
  "The first half of a sentence",
  " and its second half.",
  "A sentence the split began and where it ended.",
  "Numbered by a tracked change.",
  "1. Always numbered.",
  "2. Taken out of the list by a tracked change.",
  "3. Numbered again.",
];

const portrait = `<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/>`;
const landscape = `<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="567" w:footer="567"/>`;
const ref = (kind: "header" | "footer", type: string, id: string) =>
  `<w:${kind}Reference w:type="${type}" r:id="${id}"/>`;

/** Sections: a portrait letter with a first-page letterhead, its signatures going on in two columns on the same page,
 * a landscape schedule with a wide table and its own header, and the portrait text going on. */
export function sections(): Promise<Uint8Array> {
  const cell = (t: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${p(r(t))}</w:tc>`;
  const row = (cells: string[]) => `<w:tr>${cells.map(cell).join("")}</w:tr>`;
  const wide = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="14400" w:type="dxa"/></w:tblPr><w:tblGrid>${'<w:gridCol w:w="2400"/>'.repeat(6)}</w:tblGrid>${row(["Item", "Q1", "Q2", "Q3", "Q4", "Total"])}${row(["Rent", "₹3,00,000", "₹3,00,000", "₹3,00,000", "₹3,00,000", "₹12,00,000"])}</w:tbl>`;
  const body = [
    p(r("Dear Sir,")),
    p(r("We write about the schedule of payments set out overleaf.")),
    `<w:p><w:pPr><w:sectPr>${ref("header", "first", "rH1")}${ref("header", "default", "rH2")}${ref("header", "even", "rH3")}${ref("footer", "default", "rF1")}<w:titlePg/>${portrait}</w:sectPr></w:pPr>${r("Yours faithfully.")}</w:p>`,
    p(r("Signed for the Landlord")),
    `<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/>${portrait}<w:cols w:num="2" w:space="720" w:sep="1"/></w:sectPr></w:pPr>${r("Signed for the Tenant")}</w:p>`,
    p(r("Schedule of payments"), `<w:pStyle w:val="Heading1"/>`),
    wide,
    `<w:p><w:pPr><w:sectPr>${ref("header", "default", "rH4")}${landscape}</w:sectPr></w:pPr>${r("Amounts are inclusive of tax.")}</w:p>`,
    p(r("The letter goes on in one column, under the letter's own header again.")),
  ].join("");
  const end = `<w:sectPr>${ref("header", "default", "rH2")}${portrait}</w:sectPr>`;
  const part = (name: string, root: "hdr" | "ftr", text: string) => ({
    name: `word/${name}`,
    data: `<w:${root} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p(r(text))}</w:${root}>`,
  });
  return docx({
    styles: STYLES,
    theme: THEME,
    numbering: NUMBERING,
    body: body + end,
    rels: [
      ["rH1", "header", "header-first.xml"],
      ["rH2", "header", "header-default.xml"],
      ["rH3", "header", "header-even.xml"],
      ["rH4", "header", "header-schedule.xml"],
      ["rF1", "footer", "footer-default.xml"],
    ]
      .map(
        ([id, type, target]) => `<Relationship Id="${id}" Type="${T}/${type}" Target="${target}"/>`,
      )
      .join(""),
    extra: [
      part("header-first.xml", "hdr", "NORTHGATE ESTATES LLP · 12 Quay Street"),
      part("header-default.xml", "hdr", "Northgate Estates LLP"),
      part("header-even.xml", "hdr", "Even page header (never drawn)"),
      part("header-schedule.xml", "hdr", "Schedule 1: payments"),
      part("footer-default.xml", "ftr", "Registered in England, OC123456"),
    ],
  });
}

const PICTURE =
  "iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAIAAAADnC86AAAAQElEQVR42u3NQRUAEBBAwS3k6aGDHGQQQBbxdFhH89+/T9S+058V6QMMBoPBYDD4I3g+VEZLDwaDwWAwGPwRfAGynGMKD4ffgAAAAABJRU5ErkJggg==";
const EMU = 9525;
const anchor = (
  inner: string,
  opts: {
    wrap: string;
    h: string;
    v: string;
    w: number;
    hgt: number;
    behind?: boolean;
    id: number;
  },
) =>
  `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="1" behindDoc="${opts.behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>${opts.h}${opts.v}<wp:extent cx="${opts.w * EMU}" cy="${opts.hgt * EMU}"/>${opts.wrap}<wp:docPr id="${opts.id}" name="Shape ${opts.id}" descr="Shape ${opts.id}"/><a:graphic><a:graphicData uri="x">${inner}</a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
const pic = (crop = "") =>
  `<pic:pic><pic:blipFill><a:blip r:embed="rP"/>${crop}</pic:blipFill></pic:pic>`;
const posH = (rel: string, x: string) => `<wp:positionH relativeFrom="${rel}">${x}</wp:positionH>`;
const posV = (rel: string, y: string) => `<wp:positionV relativeFrom="${rel}">${y}</wp:positionV>`;
const off = (px: number) => `<wp:posOffset>${px * EMU}</wp:posOffset>`;
const align = (a: string) => `<wp:align>${a}</wp:align>`;

/** Floating pictures and a text box: a letterhead logo at the page's top right, a picture wrapped left with text round
 * it, one on a line of its own, a watermark behind the text, a cropped picture, and a box wrapped right. */
export function floats(): Promise<Uint8Array> {
  const long =
    "The Tenant shall keep the Premises in good repair and condition throughout the Term and shall make good any damage caused by the Tenant's use of them, fair wear and tear excepted. ";
  const body = [
    p(
      anchor(pic(), {
        id: 1,
        wrap: `<wp:wrapNone/>`,
        h: posH("page", align("right")),
        v: posV("page", off(30)),
        w: 120,
        hgt: 60,
      }) + r("Letter with a logo at the top right of the page."),
    ),
    p(
      anchor(pic(), {
        id: 2,
        wrap: `<wp:wrapSquare wrapText="bothSides"/>`,
        h: posH("column", align("left")),
        v: posV("paragraph", off(0)),
        w: 90,
        hgt: 90,
      }) + r(long.repeat(3)),
    ),
    p(
      anchor(pic(), {
        id: 3,
        wrap: `<wp:wrapTopAndBottom/>`,
        h: posH("column", align("center")),
        v: posV("paragraph", off(8)),
        w: 140,
        hgt: 70,
      }) + r("A picture on a line of its own, centred above this text."),
    ),
    p(
      anchor(pic(), {
        id: 4,
        behind: true,
        wrap: `<wp:wrapNone/>`,
        h: posH("column", off(120)),
        v: posV("paragraph", off(-10)),
        w: 260,
        hgt: 80,
      }) + r(long.repeat(2)),
    ),
    p(
      r("A cropped picture (its left and top quarters cut): ") +
        `<w:r><w:drawing><wp:inline><wp:extent cx="${60 * EMU}" cy="${60 * EMU}"/><wp:docPr id="5" name="Crop" descr="Cropped"/><a:graphic><a:graphicData uri="x">${pic(`<a:srcRect l="50000" t="50000"/>`)}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
    ),
    p(
      anchor(
        `<wps:wsp><wps:txbx><w:txbxContent>${p(r("A box wrapped to the right of the text, as a side note."))}</w:txbxContent></wps:txbx></wps:wsp>`,
        {
          id: 6,
          wrap: `<wp:wrapSquare wrapText="left"/>`,
          h: posH("column", align("right")),
          v: posV("paragraph", off(0)),
          w: 180,
          hgt: 70,
        },
      ) + r(long.repeat(2)),
    ),
    p(
      r("Signed: ") +
        anchor(pic(), {
          id: 7,
          wrap: `<wp:wrapNone/>`,
          h: posH("column", off(60)),
          v: posV("line", off(-20)),
          w: 100,
          hgt: 40,
        }),
    ),
  ].join("");
  const PNG = Uint8Array.from(atob(PICTURE), (c) => c.charCodeAt(0));
  return docx(
    base(body, {
      rels: `<Relationship Id="rP" Type="${T}/image" Target="media/picture.png"/>`,
      extra: [{ name: "word/media/picture.png", data: PNG }],
    }),
  );
}

/** Symbol fonts: Wingdings and Symbol bullets, a Webdings bullet no table maps, and symbols in the text. */
export function symbols(): Promise<Uint8Array> {
  const lvl = (id: number, font: string, ch: string) =>
    `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${ch}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`;
  const numbering =
    lvl(11, "Wingdings", "") +
    lvl(12, "Wingdings", "") +
    lvl(13, "Symbol", "") +
    lvl(14, "Webdings", "");
  const body = [
    p(r("An arrow bullet (Wingdings)."), num(11)),
    p(r("A square bullet (Wingdings)."), num(12)),
    p(r("A round bullet (Symbol)."), num(13)),
    p(r("A Webdings bullet."), num(14)),
    p(
      r("Ticked ") +
        `<w:r><w:sym w:font="Wingdings" w:char="F0FE"/></w:r>` +
        r(", crossed ") +
        `<w:r><w:sym w:font="Wingdings" w:char="F0FD"/></w:r>` +
        r(", ten degrees ") +
        `<w:r><w:sym w:font="Symbol" w:char="F0B0"/></w:r>` +
        r(", alpha ") +
        `<w:r><w:sym w:font="Symbol" w:char="F061"/></w:r>` +
        r("."),
    ),
  ].join("");
  return docx(base(body, { numbering }));
}

/** Decimal tabs aligning amounts on their points, and a bar tab between two columns of words. */
export function amounts(): Promise<Uint8Array> {
  const stops = `<w:tabs><w:tab w:val="decimal" w:pos="5760"/><w:tab w:val="bar" w:pos="3600"/></w:tabs>`;
  const row = (what: string, amount: string) =>
    p(r(what) + `<w:r><w:tab/></w:r>` + r(amount), stops);
  return docx(
    base(
      [
        row("Rent", "1,25,000.00"),
        row("Deposit", "50,000.5"),
        row("Interest", "312.75"),
        row("Fees", "15"),
      ].join(""),
    ),
  );
}

/** The order styles stack in: Strong in a bold heading is not bold (a toggle flips); a table style's size gives way to
 * the paragraph style's; an exact row cuts its content, an at-least row grows. */
export function order(): Promise<Uint8Array> {
  const styles =
    STYLES +
    `<w:style w:type="table" w:styleId="Small"><w:name w:val="Small"/><w:rPr><w:sz w:val="16"/><w:i/></w:rPr></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Cell"><w:name w:val="Cell"/><w:rPr><w:sz w:val="28"/></w:rPr></w:style>`;
  const tc = (body: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${body}</w:tc>`;
  const body = [
    p(
      r("A heading with ") + r("Strong", `<w:rStyle w:val="Strong"/>`) + r(" inside"),
      `<w:pStyle w:val="Heading1"/>`,
    ),
    `<w:tbl><w:tblPr><w:tblStyle w:val="Small"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
      `<w:tr><w:trPr><w:trHeight w:val="300" w:hRule="exact"/></w:trPr>${tc(p(r("Exact row: one line shows; this second line is cut off by the row's height.")))}${tc(p(r("Cell style, 14 pt"), `<w:pStyle w:val="Cell"/>`))}</w:tr>` +
      `<w:tr><w:trPr><w:trHeight w:val="900" w:hRule="atLeast"/></w:trPr>${tc(p(r("At least 45 pt")))}${tc(p(r("Table style, 8 pt italic")))}</w:tr></w:tbl>`,
  ].join("");
  return docx({ ...base(body), styles });
}

/** These samples by name, for the gallery. */
export const MORE: Readonly<Record<string, () => Promise<Uint8Array>>> = {
  views,
  sections,
  floats,
  symbols,
  amounts,
  order,
};
