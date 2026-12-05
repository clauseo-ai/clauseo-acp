// The Word preview's samples: one small file per feature in the brief's fidelity and changes lists, each written
// out as OOXML so a reviewer reads what it holds. The tests (docx.test.ts, the view's tests) and the dev gallery
// (app/src/gallery/word/) read the same files. Never imported by shipped code.
import {
  anchoredDrawing,
  docx,
  inlineDrawing,
  picture,
  textBoxShape,
  type DocxParts,
} from "./samples-build.ts";
import { CHART, emf, tiff, wmf } from "./samples-pictures.ts";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const r = (text: string, rPr = "") =>
  `<w:r>${rPr === "" ? "" : `<w:rPr>${rPr}</w:rPr>`}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
export const p = (runs: string, pPr = "") =>
  `<w:p>${pPr === "" ? "" : `<w:pPr>${pPr}</w:pPr>`}${runs}</w:p>`;
const AT = "2026-12-05T20:39:00Z";
const who = (id: number, author: string, date = AT) =>
  `w:id="${id}" w:author="${author}" w:date="${date}"`;
export const ins = (id: number, author: string, runs: string, date = AT) =>
  `<w:ins ${who(id, author, date)}>${runs}</w:ins>`;
export const del = (id: number, author: string, text: string, date = AT) =>
  `<w:del ${who(id, author, date)}><w:r><w:delText xml:space="preserve">${esc(text)}</w:delText></w:r></w:del>`;

/** Styles most samples share: Times New Roman 12 pt, a heading, a list paragraph, a link style and a table grid. */
export const STYLES = `
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Mangal"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:caps/><w:spacing w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/><w:b/><w:color w:val="1F3864" w:themeColor="accent1" w:themeShade="80"/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="auto"/><w:left w:val="single" w:sz="4" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:color="auto"/><w:right w:val="single" w:sz="4" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:color="auto"/></w:tblBorders></w:tblPr>
<w:tblStylePr w:type="firstRow"><w:rPr><w:b/></w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/></w:tcPr></w:tblStylePr></w:style>`;

export const THEME = `<?xml version="1.0" encoding="UTF-8"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office"><a:themeElements>
<a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>
<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Cambria"/><a:ea typeface=""/><a:cs typeface=""/><a:font script="Deva" typeface="Mangal"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/><a:font script="Deva" typeface="Mangal"/></a:minorFont></a:fontScheme>
<a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

/** Legal numbering: 1. / 1.1 / (a) / (i), with a list that restarts and a legal-style level. */
export const NUMBERING = `
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr><w:rPr><w:b/></w:rPr></w:lvl>
<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr></w:lvl>
<w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="(%3)"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="720"/></w:pPr></w:lvl>
<w:lvl w:ilvl="3"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="(%4)"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2160" w:hanging="720"/></w:pPr></w:lvl>
<w:lvl w:ilvl="4"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:isLgl/><w:lvlText w:val="%5."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="2880" w:hanging="720"/></w:pPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val=""/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:suff w:val="space"/><w:lvlText w:val="Article %1"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
<w:num w:numId="3"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
<w:num w:numId="4"><w:abstractNumId w:val="3"/></w:num>`;

export const num = (n: number, lvl = 0) =>
  `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${n}"/></w:numPr>`;
export const sect = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>`;
export const base = (body: string, more: Partial<DocxParts> = {}): DocxParts => ({
  styles: STYLES,
  theme: THEME,
  numbering: NUMBERING,
  settings: `<w:defaultTabStop w:val="720"/>`,
  body: body + sect,
  ...more,
});

/** The approved mockup's notice: numbered clauses, changes by three people (Clauseo's among them), comments with a
 * reply, a resolved thread, and a deleted paragraph. */
export function notice(): Promise<Uint8Array> {
  const C = "Clauseo";
  const D = "Dana Whitfield";
  const P = "Priya Nair";
  const body = [
    p(r("Notice to quit"), `<w:pStyle w:val="Title"/>`),
    p(
      r('To: Harbour Mills Ltd, Unit 4, Quay Street ("the Tenant")') +
        `<w:r><w:br/></w:r>` +
        r('From: Northgate Estates LLP ("the Landlord")') +
        `<w:r><w:br/></w:r>` +
        r("Date: 5 December 2026"),
    ),
    p(
      r(
        'The Landlord gives the Tenant notice to quit and deliver up possession of Unit 4, Quay Street ("the Premises"), held under a lease dated 12 March 2019 ("the Lease").',
      ),
      num(1),
    ),
    p(
      r("This notice expires on ") +
        del(1, C, "28 February 2027") +
        ins(2, C, r("31 March 2027")) +
        r(", being not less than ") +
        del(3, C, "two") +
        ins(4, C, r("three")) +
        r(" months from the date of service, as clause 14.2 of the Lease requires."),
      num(1),
    ),
    p(
      r("The Tenant owes rent of ") +
        del(5, P, "£18,400") +
        ins(6, P, r("£21,150")) +
        r(" ") +
        // a reply has its own range on the same words, as Word writes one
        `<w:commentRangeStart w:id="10"/><w:commentRangeStart w:id="11"/>` +
        r("as at the date of this notice") +
        `<w:commentRangeEnd w:id="10"/><w:r><w:commentReference w:id="10"/></w:r><w:commentRangeEnd w:id="11"/><w:r><w:commentReference w:id="11"/></w:r>` +
        r(". ") +
        ins(
          7,
          C,
          r("Nothing in this notice waives the Landlord's right to recover those arrears."),
        ),
      num(1),
    ),
    `<w:p><w:pPr>${num(1)}<w:rPr><w:del ${who(8, D)}/></w:rPr></w:pPr>${del(9, D, "The Landlord reserves the right to re-enter the Premises without further notice.")}</w:p>`,
    p(
      `<w:commentRangeStart w:id="12"/>` +
        r(
          "The Tenant must leave the Premises clean, in repair and free of the Tenant's goods on or before the day this notice expires.",
        ) +
        `<w:commentRangeEnd w:id="12"/><w:r><w:commentReference w:id="12"/></w:r>`,
      num(1),
    ),
    p(r("Signed for Northgate Estates LLP")),
    p(
      r(".......................................................") +
        `<w:r><w:br/></w:r>` +
        r("Partner"),
    ),
  ].join("");
  const comment = (
    id: number,
    author: string,
    initials: string,
    text: string,
    para: string,
    date = AT,
  ) =>
    `<w:comment w:id="${id}" w:author="${author}" w:date="${date}" w:initials="${initials}"><w:p w14:paraId="${para}"><w:r><w:annotationRef/></w:r>${r(text)}</w:p></w:comment>`;
  return docx(
    base(body, {
      comments:
        comment(
          10,
          P,
          "Pri",
          "Check the figure against the December receipts before this goes out.",
          "0000000A",
          "2026-12-02T10:15:00Z",
        ) +
        comment(11, "You", "Y", "The receipts are in the folder now.", "0000000B") +
        comment(12, D, "DW", "Clause 22 already covers this.", "0000000C", "2026-11-30T09:00:00Z"),
      commentsExtended: `<w15:commentEx w15:paraId="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000B" w15:paraIdParent="0000000A" w15:done="0"/><w15:commentEx w15:paraId="0000000C" w15:done="1"/>`,
    }),
  );
}

/** Every kind of tracked change: runs, a paragraph and a row inserted and deleted, moved text, formatting of a run
 * and of a paragraph, and changes inside the header, the footer, a footnote and a comment. */
export function everyChange(): Promise<Uint8Array> {
  const A = "Asha Rao";
  const B = "Ben Okafor";
  const cell = (t: string, rPr = "") =>
    `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>${p(r(t, rPr))}</w:tc>`;
  const insCell = (t: string, id: number) =>
    `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:rPr><w:ins ${who(id, B)}/></w:rPr></w:pPr>${ins(id + 1, B, r(t))}</w:p></w:tc>`;
  const body = [
    p(
      r("Runs: the price is ") +
        del(1, A, "fixed") +
        ins(2, A, r("variable")) +
        r(" and payable monthly."),
    ),
    `<w:p><w:pPr><w:rPr><w:ins ${who(3, B)}/></w:rPr></w:pPr>${ins(4, B, r("A paragraph inserted whole."))}</w:p>`,
    `<w:p><w:pPr><w:rPr><w:del ${who(5, A)}/></w:rPr></w:pPr>${del(6, A, "A paragraph deleted whole.")}</w:p>`,
    p(
      r("Moved: ") +
        `<w:moveFrom ${who(7, A)}><w:r><w:t>the old place</w:t></w:r></w:moveFrom>` +
        r(" stays."),
    ),
    p(
      r("Landing: ") +
        `<w:moveTo ${who(8, A)}><w:r><w:t>the old place</w:t></w:r></w:moveTo>` +
        r(" arrives here."),
    ),
    p(
      r("Formatting: ") +
        `<w:r><w:rPr><w:b/><w:rPrChange ${who(9, B)}><w:rPr/></w:rPrChange></w:rPr><w:t>now bold</w:t></w:r>` +
        r(" in a run."),
    ),
    p(
      r("A paragraph whose alignment changed."),
      `<w:jc w:val="center"/><w:pPrChange ${who(10, B)}><w:pPr/></w:pPrChange>`,
    ),
    `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>
<w:tr>${cell("Item")}${cell("Amount")}</w:tr><w:tr>${cell("Rent")}${cell("100")}</w:tr>
<w:tr><w:trPr><w:ins ${who(11, B)}/></w:trPr>${insCell("Deposit", 12)}${insCell("50", 14)}</w:tr>
<w:tr><w:trPr><w:del ${who(16, A)}/></w:trPr><w:tc><w:p><w:pPr><w:rPr><w:del ${who(17, A)}/></w:rPr></w:pPr>${del(18, A, "Fees")}</w:p></w:tc><w:tc><w:p><w:pPr><w:rPr><w:del ${who(19, A)}/></w:rPr></w:pPr>${del(20, A, "10")}</w:p></w:tc></w:tr></w:tbl>`,
    p(
      r("A note") +
        `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>` +
        r(" and the end."),
    ),
  ].join("");
  return docx(
    base(body, {
      header: p(r("Header ") + ins(21, A, r("draft"))),
      footer: p(r("Footer ") + del(22, B, "confidential")),
      footnotes: `<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>${r(" The note's ")}${ins(23, B, r("added "))}${r("words.")}</w:p></w:footnote>`,
      comments: `<w:comment w:id="30" w:author="${A}" w:initials="AR"><w:p w14:paraId="00000030">${r("A comment with ")}${del(24, B, "struck ")}${r("words.")}</w:p></w:comment>`,
      body:
        body.replace(
          r(" and payable monthly."),
          `<w:commentRangeStart w:id="30"/>${r(" and payable monthly.")}<w:commentRangeEnd w:id="30"/><w:r><w:commentReference w:id="30"/></w:r>`,
        ) +
        sect.replace(
          "<w:sectPr>",
          `<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/>`,
        ),
      rels: `<Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`,
    }),
  );
}

/** Styles and inheritance, theme fonts and colours, legal numbering and its restart, highlights, small caps, caps,
 * strikes, super- and subscript, symbols. */
export function looks(): Promise<Uint8Array> {
  const body = [
    p(r("Definitions"), `<w:pStyle w:val="Heading1"/>`),
    p(r("Interpretation"), num(1, 0)),
    p(r("Clause one point one."), num(1, 1)),
    p(r("Its first limb;"), num(1, 2)),
    p(r("its sub-limb;"), num(1, 3)),
    p(r("Its second limb."), num(1, 2)),
    p(r("Clause one point two."), num(1, 1)),
    p(r("Obligations"), num(1, 0)),
    p(r("A bullet,"), num(2)),
    p(r("and another."), num(2)),
    p(r("The first article."), num(4)),
    p(r("A list that starts again at 1."), num(3, 0)),
    p(
      r("Highlighted", `<w:highlight w:val="yellow"/>`) +
        r(", ") +
        r("small caps", "<w:smallCaps/>") +
        r(", ") +
        r("caps", "<w:caps/>") +
        r(", ") +
        r("struck", "<w:strike/>") +
        r(", ") +
        r("twice struck", "<w:dstrike/>") +
        r(", x") +
        r("2", `<w:vertAlign w:val="superscript"/>`) +
        r(", H") +
        r("2", `<w:vertAlign w:val="subscript"/>`) +
        r("O, ") +
        r("theme accent", `<w:color w:val="4472C4" w:themeColor="accent1"/>`) +
        r(", ") +
        r(
          "Calibri from the theme",
          `<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/>`,
        ) +
        r(", a tick ") +
        `<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>` +
        r(" and a dagger †."),
    ),
    p(
      r("Italic and underlined, double underlined", `<w:i/><w:u w:val="double"/>`) +
        r(" and ") +
        r("strong", `<w:rStyle w:val="Strong"/>`) +
        r("."),
    ),
    p(
      r("Shaded paragraph with a border."),
      `<w:pBdr><w:top w:val="single" w:sz="8" w:space="1" w:color="2F5496"/><w:bottom w:val="single" w:sz="8" w:space="1" w:color="2F5496"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>`,
    ),
    p(
      r("Hidden text should not show:") +
        r(" HIDDEN", "<w:vanish/>") +
        r(" (nothing between the colon and this)."),
    ),
  ].join("");
  return docx(base(body));
}

/** Tab stops: a contents table with right tabs and dot leaders, a centred tab, a decimal tab and a hanging indent. */
export function tabs(): Promise<Uint8Array> {
  const toc = `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9016"/></w:tabs>`;
  const tab = `<w:r><w:tab/></w:r>`;
  const body = [
    p(r("Contents"), `<w:pStyle w:val="Heading1"/>`),
    `<w:p><w:pPr>${toc}</w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r("1. Definitions")}${tab}${r("1")}</w:p>`,
    p(r("2. Term and termination") + tab + r("4"), toc),
    `<w:p><w:pPr>${toc}</w:pPr>${r("3. Governing law")}${tab}${r("12")}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`,
    p(
      r("Left") + tab + r("Centred") + tab + r("Right"),
      `<w:tabs><w:tab w:val="center" w:pos="4513"/><w:tab w:val="right" w:pos="9026"/></w:tabs>`,
    ),
    p(r("Amount") + tab + r("1,250.00"), `<w:tabs><w:tab w:val="decimal" w:pos="6000"/></w:tabs>`),
    p(
      r("(a)") +
        tab +
        r(
          "A hanging indent: the first line's label stands in the margin and every line of the text lines up at the indent, as a legal limb does.",
        ),
      `<w:ind w:left="1440" w:hanging="720"/>`,
    ),
    p(r("Default stops:") + tab + r("one") + tab + r("two")),
  ].join("");
  return docx(base(body));
}

/** Tables: merged cells across and down, borders, shading, a header row from the table style, a nested table. */
export function tables(): Promise<Uint8Array> {
  const tc = (t: string, pr = "") =>
    `<w:tc><w:tcPr><w:tcW w:w="2250" w:type="dxa"/>${pr}</w:tcPr>${p(r(t))}</w:tc>`;
  const nested = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid><w:tr>${tc("in")}${tc("side")}</w:tr></w:tbl>`;
  const body = [
    p(r("A schedule of payments.")),
    `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid><w:gridCol w:w="2250"/><w:gridCol w:w="2250"/><w:gridCol w:w="2250"/><w:gridCol w:w="2250"/></w:tblGrid>
<w:tr><w:trPr><w:tblHeader/></w:trPr>${tc("Instalment")}${tc("Due")}${tc("Amount", `<w:gridSpan w:val="2"/>`)}</w:tr>
<w:tr>${tc("First", `<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>`)}${tc("1 Jan")}${tc("₹1,25,000")}${tc("paid", `<w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/>`)}</w:tr>
<w:tr>${tc("", "<w:vMerge/>")}${tc("1 Feb")}${tc("₹1,25,000")}${tc("due", `<w:tcBorders><w:bottom w:val="double" w:sz="6" w:color="C00000"/></w:tcBorders>`)}</w:tr>
<w:tr><w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/><w:gridSpan w:val="2"/></w:tcPr>${nested}${p("")}</w:tc>${tc("Total")}${tc("₹2,50,000")}</w:tr></w:tbl>`,
    p(r("After the table.")),
  ].join("");
  return docx(base(body));
}

/** Pictures: one in the file, one in a format a page can't draw, one the file links to on the web, a text box, a
 * chart, and links: to the web, to a bookmark, and a script link that must not be one. */
export function media(): Promise<Uint8Array> {
  const pic = (rid: string, name: string, link = false) =>
    inlineDrawing(picture(rid, 100, 100, { link, name }), 100, 100, name);
  const box = anchoredDrawing(textBoxShape(p(r("Words in a text box.")), 300, 60), 300, 60, {
    h: `<wp:positionH relativeFrom="column"><wp:posOffset>${120 * 9525}</wp:posOffset></wp:positionH>`,
    v: `<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>`,
    wrap: `<wp:wrapTopAndBottom/>`,
    descr: "Box",
  });
  const chart = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1905000" cy="952500"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="5" name="Chart" descr="Rent by year"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdC"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const body = [
    p(r("A seal: ") + pic("rIdP", "Company seal")),
    p(r("A drawing in EMF: ") + pic("rIdE", "Site plan")),
    p(r("A logo in WMF: ") + pic("rIdM", "Old logo")),
    p(r("A scan in TIFF: ") + pic("rIdF", "Scan")),
    p(r("A picture linked from the web: ") + pic("rIdW", "Remote logo", true)),
    p(r("A text box: ") + box),
    p(r("A chart: ") + chart),
    p(
      `<w:hyperlink r:id="rIdL">${r("The court's site", `<w:rStyle w:val="Hyperlink"/>`)}</w:hyperlink>` +
        r(", ") +
        `<w:hyperlink w:anchor="target">${r("a cross reference", `<w:rStyle w:val="Hyperlink"/>`)}</w:hyperlink>` +
        r(", ") +
        `<w:hyperlink r:id="rIdJ">${r("<img src=x onerror=alert(1)>", `<w:rStyle w:val="Hyperlink"/>`)}</w:hyperlink>`,
    ),
    p(
      `<w:bookmarkStart w:id="0" w:name="target"/>${r("The bookmarked paragraph.")}<w:bookmarkEnd w:id="0"/>`,
    ),
    p(
      `<w:sdt><w:sdtPr><w:alias w:val="Party"/></w:sdtPr><w:sdtContent>${r("Northgate Estates LLP")}</w:sdtContent></w:sdt>` +
        r(" signed on ") +
        `<w:fldSimple w:instr=" DATE \\@ &quot;d MMMM yyyy&quot; ">${r("5 December 2026")}</w:fldSimple>` +
        r(", see clause ") +
        `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> REF _Ref1 \\r \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${r("4.2")}<w:r><w:fldChar w:fldCharType="end"/></w:r>` +
        r("."),
    ),
  ].join("");
  const PNG = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPQj52GFTEMLQkAOqxIgTgBkOkAAAAASUVORK5CYII=",
    ),
    (c) => c.charCodeAt(0),
  );

  const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return docx(
    base(body, {
      rels: `<Relationship Id="rIdP" Type="${T}/image" Target="media/image1.png"/><Relationship Id="rIdE" Type="${T}/image" Target="media/image2.emf"/><Relationship Id="rIdM" Type="${T}/image" Target="media/image3.wmf"/><Relationship Id="rIdF" Type="${T}/image" Target="media/image4.tif"/><Relationship Id="rIdW" Type="${T}/image" Target="https://example.invalid/logo.png" TargetMode="External"/><Relationship Id="rIdL" Type="${T}/hyperlink" Target="https://main.sci.gov.in/" TargetMode="External"/><Relationship Id="rIdJ" Type="${T}/hyperlink" Target="javascript:alert(1)" TargetMode="External"/><Relationship Id="rIdC" Type="${T}/chart" Target="charts/chart1.xml"/><Relationship Id="rIdT" Type="${T}/attachedTemplate" Target="https://example.invalid/template.dotm" TargetMode="External"/>`,
      extra: [
        { name: "word/media/image1.png", data: PNG },
        { name: "word/media/image2.emf", data: emf() },
        { name: "word/media/image3.wmf", data: wmf() },
        { name: "word/media/image4.tif", data: tiff() },
        { name: "word/charts/chart1.xml", data: CHART },
      ],
    }),
  );
}

/** Where the file records page breaks: an explicit break, a paragraph that starts a page, a section break, and the
 * place Word last broke the page. */
export function pages(): Promise<Uint8Array> {
  const body = [
    p(r("Page one.")),
    p(
      r("Still page one.") +
        `<w:r><w:br w:type="page"/></w:r>` +
        r("Page two, after an explicit break."),
    ),
    p(r("Page three starts here."), "<w:pageBreakBefore/>"),
    `<w:p><w:pPr>${sect}</w:pPr>${r("The end of the first section.")}</w:p>`,
    p(
      `<w:r><w:lastRenderedPageBreak/><w:t>Word last broke the page before these words.</w:t></w:r>`,
    ),
  ].join("");
  return docx(base(body));
}

/** Right to left and Indic scripts: Hindi in Mangal, Arabic in a right-to-left paragraph, and a Hindi list. */
export function scripts(): Promise<Uint8Array> {
  const hi = `<w:rFonts w:ascii="Mangal" w:hAnsi="Mangal" w:cs="Mangal"/><w:cs/><w:lang w:bidi="hi-IN"/>`;
  const hiBold = `<w:rFonts w:ascii="Mangal" w:hAnsi="Mangal" w:cs="Mangal"/><w:b/><w:bCs/><w:cs/><w:lang w:bidi="hi-IN"/>`;
  const body = [
    p(r("कानूनी नोटिस", hiBold), `<w:jc w:val="center"/>`),
    p(r("सेवा में, श्री अरविंद राघवन, जिनका पता मकान संख्या १२, सेक्टर ४, नई दिल्ली है।", hi)),
    p(r("बीमा कंपनी ने दावा अस्वीकार कर दिया है।", hi), num(1)),
    p(r("यह नोटिस 15 दिनों के भीतर उत्तर देने के लिए है।", hi), num(1)),
    p(r("هذا نص عربي من اليمين إلى اليسار.", `<w:rFonts w:cs="Arial"/><w:rtl/>`), "<w:bidi/>"),
    p(r("Mixed: the Tenant (किरायेदार) shall pay.")),
  ].join("");
  return docx(base(body));
}

/** A long contract: about `pages` pages of numbered clauses, a table every so often, and changes sprinkled through. */
export function long(pages = 300): Promise<Uint8Array> {
  const parts: string[] = [];
  let id = 100;
  const words =
    "The Borrower shall procure that each Obligor complies with this clause and that no Default is continuing on the date of each Utilisation Request and the first day of each Interest Period, save as the Majority Lenders otherwise agree in writing.";
  for (let i = 0; i < pages * 9; i++) {
    if (i % 40 === 0) parts.push(p(r(`Article ${i / 40 + 1}`), `<w:pStyle w:val="Heading1"/>`));
    if (i % 90 === 45)
      parts.push(
        `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>${[1, 2, 3].map((n) => `<w:tr><w:tc>${p(r(`Ratio ${n}`))}</w:tc><w:tc>${p(r(`${n}.25:1`))}</w:tc></w:tr>`).join("")}</w:tbl>`,
      );
    const lvl = i % 5 === 0 ? 0 : i % 5 === 4 ? 2 : 1;
    const change =
      i % 23 === 7
        ? del(id++, "Lender's counsel", " in writing") +
          ins(id++, "Lender's counsel", r(" by email"))
        : "";
    parts.push(p(r(words.slice(0, 60 + ((i * 37) % 160))) + change + r("."), num(1, lvl)));
    if (i % 21 === 20) parts.push(p(`<w:r><w:lastRenderedPageBreak/></w:r>` + r("Continued.")));
  }
  return docx(base(parts.join("")));
}

/** Every sample by name, for the gallery. */
export const SAMPLES: Readonly<Record<string, () => Promise<Uint8Array>>> = {
  notice,
  everyChange,
  looks,
  tabs,
  tables,
  media,
  pages,
  scripts,
  long,
};
