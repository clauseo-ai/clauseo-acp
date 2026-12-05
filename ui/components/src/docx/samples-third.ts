// The third round's samples, for the gallery, the tests and comparing with Word: what Word draws itself (a chart, a
// SmartArt diagram), a picture with no name, a table style with every condition. Never imported by shipped code.
import { CHART } from "./samples-pictures.ts";
import { base, p, r, STYLES } from "./samples.ts";
import { anchoredDrawing, docx, inlineDrawing, picture, textBoxShape } from "./samples-build.ts";

const T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const D = "http://schemas.openxmlformats.org/drawingml/2006/diagram";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const EMU = 9525;

const graphicFrame = (
  uri: string,
  inner: string,
  w: number,
  h: number,
  descr: string,
  id: number,
) =>
  `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w * EMU}" cy="${h * EMU}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Object ${id}" descr="${descr}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

const point = (id: string, words: string, type = "") =>
  `<dgm:pt modelId="${id}"${type === "" ? "" : ` type="${type}"`}>${type === "doc" ? "" : `<dgm:prSet/><dgm:spPr/>`}<dgm:t><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>${words}</a:t></a:r></a:p></dgm:t></dgm:pt>`;

/** A SmartArt process's parts: its data, and the least layout, style and colours Word takes. */
function diagram(): { name: string; data: string }[] {
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  const data = `${head}<dgm:dataModel xmlns:dgm="${D}" xmlns:a="${A}"><dgm:ptLst>${point("{0}", "", "doc")}${point("{1}", "Notice served")}${point("{2}", "Reply due")}${point("{3}", "Hearing")}</dgm:ptLst><dgm:cxnLst><dgm:cxn modelId="{4}" srcId="{0}" destId="{1}" srcOrd="0" destOrd="0"/><dgm:cxn modelId="{5}" srcId="{0}" destId="{2}" srcOrd="1" destOrd="0"/><dgm:cxn modelId="{6}" srcId="{0}" destId="{3}" srcOrd="2" destOrd="0"/></dgm:cxnLst><dgm:bg/><dgm:whole/></dgm:dataModel>`;
  return [
    { name: "word/diagrams/data1.xml", data },
    {
      name: "word/diagrams/layout1.xml",
      data: `${head}<dgm:layoutDef xmlns:dgm="${D}" xmlns:a="${A}" uniqueId="urn:microsoft.com/office/officeart/2005/8/layout/process1"><dgm:layoutNode name="Name0"/></dgm:layoutDef>`,
    },
    {
      name: "word/diagrams/quickStyle1.xml",
      data: `${head}<dgm:styleDef xmlns:dgm="${D}" xmlns:a="${A}" uniqueId="urn:microsoft.com/office/officeart/2005/8/quickstyle/simple1"><dgm:scene3d><a:camera prst="orthographicFront"/><a:lightRig rig="threePt" dir="t"/></dgm:scene3d></dgm:styleDef>`,
    },
    {
      name: "word/diagrams/colors1.xml",
      data: `${head}<dgm:colorsDef xmlns:dgm="${D}" xmlns:a="${A}" uniqueId="urn:microsoft.com/office/officeart/2005/8/colors/accent1_2"/>`,
    },
  ];
}

/** What Word draws itself, as its placeholder: a chart with its title and series; and a picture with no name that the
 * file only links to. Word opens this one. */
export function objects(): Promise<Uint8Array> {
  const chart = graphicFrame(
    `http://schemas.openxmlformats.org/drawingml/2006/chart`,
    `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdC"/>`,
    360,
    180,
    "",
    11,
  );
  const linked = inlineDrawing(picture("rIdW", 160, 90, { link: true, name: "" }), 160, 90, "");
  const body = [
    p(r("The rent, as the landlord's chart has it:")),
    p(chart),
    p(r("A picture the file only links to, with no name: ") + linked),
  ].join("");
  return docx(
    base(body, {
      rels: `<Relationship Id="rIdC" Type="${T}/chart" Target="charts/chart1.xml"/><Relationship Id="rIdW" Type="${T}/image" Target="https://example.invalid/stamp.png" TargetMode="External"/>`,
      extra: [{ name: "word/charts/chart1.xml", data: CHART }],
    }),
  );
}

/** A SmartArt diagram's placeholder, with its steps' words. Its parts are the least the reader reads: Word itself
 * refuses the file, as it needs a full layout to draw the diagram, so this sample is for the preview and its tests
 * only, never for comparing with Word. */
export function smartArt(): Promise<Uint8Array> {
  const smart = graphicFrame(
    D,
    `<dgm:relIds xmlns:dgm="${D}" r:dm="rIdD" r:lo="rIdL" r:qs="rIdQ" r:cs="rIdS"/>`,
    420,
    120,
    "",
    12,
  );
  const body = [p(r("The steps, as the firm's SmartArt has them:")), p(smart)].join("");
  return docx(
    base(body, {
      rels: `<Relationship Id="rIdD" Type="${T}/diagramData" Target="diagrams/data1.xml"/><Relationship Id="rIdL" Type="${T}/diagramLayout" Target="diagrams/layout1.xml"/><Relationship Id="rIdQ" Type="${T}/diagramQuickStyle" Target="diagrams/quickStyle1.xml"/><Relationship Id="rIdS" Type="${T}/diagramColors" Target="diagrams/colors1.xml"/>`,
      extra: diagram(),
    }),
  );
}

const cond = (type: string, inner: string) =>
  `<w:tblStylePr w:type="${type}">${inner}</w:tblStylePr>`;
const fill = (hex: string) =>
  `<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${hex}"/></w:tcPr>`;

/** A table style with every condition: header and total rows, first and last columns, row bands, two corners, so
 * Word's order shows (the first row over the last column, the last row over the first column, a corner over both). */
export const TABLE_LOOKS = `<w:style w:type="table" w:styleId="Ledger"><w:name w:val="Ledger"/><w:tblPr><w:tblStyleRowBandSize w:val="1"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="8EAADB"/><w:bottom w:val="single" w:sz="4" w:color="8EAADB"/><w:insideH w:val="single" w:sz="4" w:color="8EAADB"/></w:tblBorders></w:tblPr>${cond("band1Horz", fill("D9E2F3"))}${cond("firstRow", `<w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr>${fill("4472C4")}`)}${cond("lastRow", `<w:rPr><w:b/></w:rPr><w:tcPr><w:tcBorders><w:top w:val="double" w:sz="4" w:color="4472C4"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/></w:tcPr>`)}${cond("firstCol", `<w:rPr><w:b/></w:rPr>${fill("F2F2F2")}`)}${cond("lastCol", fill("FFF2CC"))}${cond("nwCell", fill("1F3864"))}${cond("seCell", fill("7F7F7F"))}</w:style>`;

/** A ledger in the style above: four rows of three, every look on but column bands. */
export function tableLooks(): Promise<Uint8Array> {
  const tc = (t: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${p(r(t))}</w:tc>`;
  const tr = (cells: string[]) => `<w:tr>${cells.map(tc).join("")}</w:tr>`;
  const table = `<w:tbl><w:tblPr><w:tblStyle w:val="Ledger"/><w:tblW w:w="7200" w:type="dxa"/><w:tblLook w:firstRow="1" w:lastRow="1" w:firstColumn="1" w:lastColumn="1" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${'<w:gridCol w:w="2400"/>'.repeat(3)}</w:tblGrid>${tr(["Instalment", "Due", "Amount"])}${tr(["First", "1 Jan", "₹1,25,000"])}${tr(["Second", "1 Feb", "₹1,25,000"])}${tr(["Total", "", "₹2,50,000"])}</w:tbl>`;
  return docx(
    base(`${p(r("The ledger, in its table style:"))}${table}${p(r("After the ledger."))}`, {
      styles: STYLES + TABLE_LOOKS,
    }),
  );
}

/** Word's character effects: words scaled narrower and wider, ruby over its base, outline, shadow, emboss, engrave,
 * emphasis dots. */
export function effects(): Promise<Uint8Array> {
  const run = (t: string, rPr: string) => r(t, rPr);
  const ruby = `<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="center"/><w:hps w:val="11"/><w:hpsRaise w:val="20"/><w:hpsBaseText w:val="22"/><w:lid w:val="en-GB"/></w:rubyPr><w:rt><w:r><w:rPr><w:sz w:val="11"/></w:rPr><w:t>a suit pending</w:t></w:r></w:rt><w:rubyBase><w:r><w:rPr><w:i/></w:rPr><w:t>lis pendens</w:t></w:r></w:rubyBase></w:ruby></w:r>`;
  const body = [
    p(run("Scaled to 70 per cent: the Schedule of Payments", '<w:w w:val="70"/>')),
    p(run("Scaled to 150 per cent: NOTICE", '<w:w w:val="150"/>')),
    p(`${run("The doctrine of ", "")}${ruby}${run(" binds a buyer.", "")}`),
    p(
      [
        run("Outline", "<w:outline/>"),
        run(", ", ""),
        run("shadow", "<w:shadow/>"),
        run(", ", ""),
        run("emboss", "<w:emboss/>"),
        run(", ", ""),
        run("engrave", "<w:imprint/>"),
        run(", and ", ""),
        run("emphasis", '<w:em w:val="dot"/>'),
        run(".", ""),
      ].join(""),
    ),
  ].join("");
  return docx(base(body));
}

const M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const mr = (t: string, plain = false) =>
  `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ""}<m:t>${t}</m:t></m:r>`;
const e = (inner: string) => `<m:e>${inner}</m:e>`;

/** Equations a schedule of damages or a valuation carries: interest as a fraction with a power, a square root, a sum
 * with its limits, brackets, a matrix, an accent, a function, and one standing as its own line. */
export function equations(): Promise<Uint8Array> {
  const interest = `<m:oMath xmlns:m="${M}">${mr("A=P")}<m:sSup>${e(`<m:d>${e(`${mr("1+")}<m:f><m:num>${mr("r")}</m:num><m:den>${mr("n")}</m:den></m:f>`)}</m:d>`)}<m:sup>${mr("nt")}</m:sup></m:sSup></m:oMath>`;
  const root = `<m:oMath xmlns:m="${M}"><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${e(mr("x"))}</m:rad>${mr("+")}<m:rad><m:deg>${mr("3")}</m:deg>${e(mr("y"))}</m:rad></m:oMath>`;
  const sum = `<m:oMathPara xmlns:m="${M}"><m:oMath>${mr("D=")}<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${mr("i=1")}</m:sub><m:sup>${mr("n")}</m:sup>${e(`<m:sSub>${e(mr("d"))}<m:sub>${mr("i")}</m:sub></m:sSub>`)}</m:nary></m:oMath></m:oMathPara>`;
  const matrix = `<m:oMath xmlns:m="${M}"><m:d>${e(`<m:m><m:mr>${e(mr("a"))}${e(mr("b"))}</m:mr><m:mr>${e(mr("c"))}${e(mr("d"))}</m:mr></m:m>`)}</m:d>${mr("+")}<m:acc><m:accPr><m:chr m:val="̂"/></m:accPr>${e(mr("x"))}</m:acc>${mr("+")}<m:func><m:fName>${mr("log", true)}</m:fName>${e(mr("x"))}</m:func></m:oMath>`;
  const body = [
    `<w:p>${r("Compound interest: ")}${interest}${r(".")}</w:p>`,
    `<w:p>${r("Roots: ")}${root}</w:p>`,
    `<w:p>${r("The damages, summed:")}</w:p>`,
    `<w:p>${sum}</w:p>`,
    `<w:p>${r("A matrix, an accent and a function: ")}${matrix}</w:p>`,
  ].join("");
  return docx(base(body));
}

/** Two pages, the second carrying a stamp anchored to the page itself (a text box at its top right, 0.5 in from the
 * top edge), as a firm's "Without prejudice" stamp stands; Word puts it on that page, whatever the text does. */
export function pageFloats(): Promise<Uint8Array> {
  const stamp = anchoredDrawing(
    textBoxShape(p(r("WITHOUT PREJUDICE", "<w:b/>")), 180, 40),
    180,
    40,
    {
      h: `<wp:positionH relativeFrom="page"><wp:posOffset>${Math.round(560 * EMU)}</wp:posOffset></wp:positionH>`,
      v: `<wp:positionV relativeFrom="page"><wp:posOffset>${Math.round(48 * EMU)}</wp:posOffset></wp:positionV>`,
      wrap: "<wp:wrapNone/>",
      descr: "Stamp",
    },
  );
  const para = (t: string) => p(r(t));
  const page1 = Array.from({ length: 6 }, (_, i) =>
    para(`Page one, paragraph ${i + 1}: the terms as first offered.`),
  );
  const body = [
    ...page1,
    `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`,
    p(r("Page two begins here, under the stamp.") + stamp),
    para("The offer is made without prejudice to the Landlord's rights."),
  ].join("");
  return docx(base(body));
}

export const THIRD: Readonly<Record<string, () => Promise<Uint8Array>>> = {
  objects,
  smartArt,
  tableLooks,
  effects,
  equations,
  pageFloats,
};
