// The third round's samples, for the gallery, the tests and comparing with Word: what Word draws itself (a chart, a
// SmartArt diagram), a picture with no name, a table style with every condition. Never imported by shipped code.
import { CHART } from "./samples-pictures.ts";
import { base, del, ins, num, p, r, STYLES } from "./samples.ts";
import {
  anchoredDrawing,
  docx,
  inlineDrawing,
  NAMESPACES,
  picture,
  textBoxShape,
} from "./samples-build.ts";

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

/** Paragraphs of a lease's covenants, Clauseo's own words, for setting in each face legal files name. */
const COVENANTS = [
  "The Tenant shall keep the interior of the Premises, the landlord's fixtures and the windows in good and substantial repair and condition, fair wear and tear excepted, and shall make good at its own cost any damage caused by the Tenant, its employees or its visitors within twenty-one days of written notice from the Landlord.",
  "Rent shall be paid in advance on the first day of each month by electronic transfer to the account the Landlord names in writing, without any deduction or set-off, and interest at four per cent above the base rate of the State Bank of India shall run on any sum unpaid for more than fourteen days after it fell due.",
  "Either party may end this Lease by giving the other not less than three months' notice in writing expiring on the last day of a month, provided that no notice given by the Tenant shall take effect while any rent or other sum due under this Lease remains unpaid or any breach of covenant remains unremedied.",
  "Any dispute arising out of or in connection with this Lease, including any question about its existence, validity or termination, shall be referred to and finally resolved by arbitration before a sole arbitrator appointed by agreement of the parties, failing which by the court having jurisdiction over the seat.",
];
const COVENANTS_HI = [
  "किरायेदार परिसर के भीतरी भाग, मकान मालिक की फिटिंग और खिड़कियों को अच्छी और ठोस मरम्मत की स्थिति में रखेगा, सामान्य टूट-फूट को छोड़कर, और लिखित सूचना के इक्कीस दिनों के भीतर अपनी लागत पर किसी भी क्षति की भरपाई करेगा।",
  "किराया प्रत्येक माह के पहले दिन अग्रिम रूप से उस खाते में इलेक्ट्रॉनिक अंतरण द्वारा दिया जाएगा जिसे मकान मालिक लिखित रूप में बताए, बिना किसी कटौती या समायोजन के, और देय तिथि के चौदह दिन बाद तक न चुकाई गई राशि पर ब्याज लगेगा।",
];

/** The faces legal files name, each over the same paragraphs at 11 pt on a 6.5 in measure, for comparing where Word
 * and the preview break their lines. */
export function typefaces(): Promise<Uint8Array> {
  const faces = [
    "Aptos",
    "Calibri",
    "Cambria",
    "Times New Roman",
    "Arial",
    "Garamond",
    "Book Antiqua",
    "Century Schoolbook",
    "Georgia",
    "Verdana",
    "Tahoma",
    "Segoe UI",
  ];
  const set = (face: string, words: string) =>
    `<w:p><w:pPr><w:spacing w:after="120" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:cs="${face}"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`;
  const body = [
    ...faces.flatMap((f) => [p(r(`${f}:`, "<w:b/>")), ...COVENANTS.map((c) => set(f, c))]),
    p(r("Mangal:", "<w:b/>")),
    ...COVENANTS_HI.map((c) => set("Mangal", c)),
    `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>`,
  ].join("");
  return docx({ ...base(""), body });
}

/** A letter written as some tools write it: its document part names w14 and wp14 in mc:Ignorable without declaring
 * them, so Word calls it damaged and offers to repair it, though nothing in it is lost. */
export function repairing(): Promise<Uint8Array> {
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const root = `xmlns:w="${W}" xmlns:r="${T}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14 wp14"`;
  return docx({
    ...base(
      `${p(r("Commitment letter"), '<w:pStyle w:val="Heading1"/>')}${p(r("Northpoint Capital Markets LLC is pleased to set out the terms on which it commits to provide the facilities."))}`,
    ),
    documentRoot: root,
  });
}

/** A footer that numbers its pages as Word does with fields: "Page" and PAGE (a field whose stored result is empty,
 * as tools write it), "of" and NUMPAGES as a simple field; the second section, a schedule, restarts at i. */
export function pageNumbers(): Promise<Uint8Array> {
  const refs = `<w:footerReference w:type="default" r:id="rIdF"/>`;
  const margins = `<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/>`;
  const field = (instr: string) =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const body = [
    p(r("Share purchase agreement"), '<w:pStyle w:val="Heading1"/>'),
    `<w:p><w:pPr><w:sectPr>${refs}${margins}</w:sectPr></w:pPr>${r("The parties agree as follows.")}</w:p>`,
    p(r("Schedule 1"), '<w:pStyle w:val="Heading1"/>'),
    p(r("The warranties.")),
    `<w:sectPr>${refs}${margins}<w:pgNumType w:fmt="lowerRoman" w:start="1"/></w:sectPr>`,
  ].join("");
  return docx({
    ...base(body),
    footer: `<w:p>${r("Page ")}${field("PAGE")}${r(" of ")}<w:fldSimple w:instr=" NUMPAGES \\* MERGEFORMAT "><w:r><w:t>9</w:t></w:r></w:fldSimple></w:p>`,
    rels: `<Relationship Id="rIdF" Type="${T}/footer" Target="footer1.xml"/>`,
  });
}

/** Changes inside changes, as files from more than one reviewer carry them: words one author inserted and another
 * deleted; a move whose landing holds an insertion a third deleted; a paragraph mark inserted and then deleted; a
 * formatting change on inserted words. Each change drawn and decided on its own; Final and Original from the stack. */
export function nested(): Promise<Uint8Array> {
  const at = (id: number, who: string) =>
    `w:id="${id}" w:author="${who}" w:date="2026-12-05T20:39:00Z"`;
  const [A, B, C] = ["Asha Rao", "Ben Cole", "Chitra Iyer"];
  const gone = (id: number, who: string, text: string) =>
    `<w:del ${at(id, who)}><w:r><w:delText xml:space="preserve">${text}</w:delText></w:r></w:del>`;
  const body = [
    p(
      r("1. Fee: ") +
        `<w:ins ${at(1, A)}>${gone(2, B, "plus interest ")}</w:ins>` +
        r("payable monthly."),
    ),
    p(
      r("2. Old place: ") +
        `<w:moveFromRangeStart w:id="20" w:name="move1" ${at(20, A).slice(9)}/><w:moveFrom ${at(3, A)}>${r("Notice period of thirty days.")}</w:moveFrom><w:moveFromRangeEnd w:id="20"/>`,
    ),
    p(
      r("3. New place: ") +
        `<w:moveToRangeStart w:id="21" w:name="move1" ${at(21, A).slice(9)}/><w:moveTo ${at(4, A)}>${r("Notice period of ")}<w:ins ${at(5, B)}>${gone(6, C, "thirty ")}</w:ins>${r("days.")}</w:moveTo><w:moveToRangeEnd w:id="21"/>`,
    ),
    `<w:p><w:pPr><w:rPr><w:ins ${at(7, A)}/><w:del ${at(8, B)}/></w:rPr></w:pPr>${r("4. A mark inserted, then deleted.")}</w:p>`,
    p(r("5. The next paragraph.")),
    p(
      r("6. ") +
        `<w:ins ${at(9, A)}><w:r><w:rPr><w:b/><w:rPrChange ${at(10, B)}><w:rPr/></w:rPrChange></w:rPr><w:t>Bold insert.</w:t></w:r></w:ins>`,
    ),
    `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>`,
  ].join("");
  return docx({ ...base(""), body });
}

/** A letter with its letterhead on the first page only: a tracked change in the later pages' header, one inside a
 * comment's words, and one in the body. The view draws the first page's header and not the later pages', and a
 * comment's words in the lane: only the body's change is one the bar steps to; the other two are counted as not shown
 * here. */
export function unshown(): Promise<Uint8Array> {
  const at = (id: number) => `w:id="${id}" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"`;
  const add = (id: number, words: string) => `<w:ins ${at(id)}>${r(words)}</w:ins>`;
  const body = [
    p(r("Dear Ms Rao,")),
    p(
      `<w:commentRangeStart w:id="5"/>${r("We enclose the draft ")}${add(1, "for signature ")}${r("as agreed.")}<w:commentRangeEnd w:id="5"/><w:r><w:commentReference w:id="5"/></w:r>`,
    ),
    `<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:headerReference w:type="first" r:id="rIdH2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/><w:titlePg/></w:sectPr>`,
  ].join("");
  const head2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NAMESPACES}>${p(r("Northgate Estates LLP"))}</w:hdr>`;
  return docx({
    ...base(""),
    body,
    header: p(r("Northgate Estates LLP ") + add(2, "Without prejudice")),
    comments: `<w:comment ${at(5)} w:initials="AR"><w:p>${r("Check the ")}${add(3, "final ")}${r("wording.")}</w:p></w:comment>`,
    rels: `<Relationship Id="rIdH" Type="${T}/header" Target="header1.xml"/><Relationship Id="rIdH2" Type="${T}/header" Target="header2.xml"/>`,
    extra: [{ name: "word/header2.xml", data: head2 }],
  });
}

/** Asha Rao's change in the body and Ben Cole's (or `headerBy`'s) in the later pages' header, which the view doesn't
 * draw; without Asha's when `asha` is false, as the file reads once hers is decided: filtered to Asha, the bar never
 * says the file has no changes left while Ben's is there, nor that she has none left while hers in the header is.
 * `ben`: one of Ben's in the body too, so there are two people to filter by. */
export function elsewhere(asha = true, headerBy = "Ben Cole", ben = false): Promise<Uint8Array> {
  const add = (id: number, who: string, words: string) =>
    `<w:ins w:id="${id}" w:author="${who}" w:date="2026-12-05T20:39:00Z">${r(words)}</w:ins>`;
  const head2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NAMESPACES}>${p(r("Northgate Estates LLP ") + add(2, headerBy, "Private"))}</w:hdr>`;
  return docx({
    ...base(""),
    body:
      p(r("The deposit is ") + (asha ? add(1, "Asha Rao", "refundable ") : "") + r("on exit.")) +
      (ben ? p(r("Rent is ") + add(3, "Ben Cole", "due monthly")) : "") +
      `<w:sectPr><w:headerReference w:type="first" r:id="rIdH"/><w:headerReference w:type="default" r:id="rIdH2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/><w:titlePg/></w:sectPr>`,
    header: p(r("Northgate Estates LLP")),
    rels: `<Relationship Id="rIdH" Type="${T}/header" Target="header1.xml"/><Relationship Id="rIdH2" Type="${T}/header" Target="header2.xml"/>`,
    extra: [{ name: "word/header2.xml", data: head2 }],
  });
}

/** Links inside and outside fields, as Word draws them (measured): in a table of contents, a link's Hyperlink style is
 * not drawn (another character style is, and direct formatting); in a page reference it is not drawn either; outside
 * them, in a cross reference and in a HYPERLINK field it is. */
export function links(): Promise<Uint8Array> {
  const styles = `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0000FF"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/><w:color w:val="C00000"/></w:rPr></w:style>`;
  const run = (t: string, rPr = "") =>
    `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;
  const link = (inner: string) =>
    `<w:hyperlink w:anchor="_Toc1" w:history="1">${inner}</w:hyperlink>`;
  const begin = (instr: string) =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
  const end = `<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const H = `<w:rStyle w:val="Hyperlink"/>`;
  const body = [
    `<w:p>${begin('TOC \\h \\o "1-3"')}${link(run("A contents link", H))}</w:p>`,
    `<w:p>${run("B contents, no link", H)}</w:p>`,
    `<w:p>${link(run("C contents link, Strong", `<w:rStyle w:val="Strong"/>`))}</w:p>`,
    `<w:p>${link(run("D contents link, direct red", `${H}<w:color w:val="FF0000"/>`))}${end}</w:p>`,
    `<w:p>${link(run("E a link", H))}</w:p>`,
    `<w:p>${begin("REF _Ref1 \\h")}${link(run("F a cross reference", H))}${end}</w:p>`,
    `<w:p>${begin('HYPERLINK "https://example.com"')}${run("G a HYPERLINK field", H)}${end}</w:p>`,
    `<w:p>${begin("PAGEREF _Toc1 \\h")}${run("H a page reference", H)}${end}</w:p>`,
  ].join("");
  return docx({ ...base(""), styles, body });
}

/** Two people's changes, Asha Rao's three before Bina Shah's two, and a comment from each; without Bina's changes
 * when `bina` is false, as the file reads once hers are decided: the review under a filter by person. `asha`: the
 * words of Asha's comment, as someone may change them while a reply to it is being typed. */
export function twoHands(bina = true, asha = "Check the date."): Promise<Uint8Array> {
  const cm = (id: number, author: string, text: string) =>
    `<w:comment w:id="${id}" w:author="${author}" w:date="2026-12-05T20:39:00Z" w:initials="${author[0]}"><w:p><w:r><w:annotationRef/></w:r>${r(text)}</w:p></w:comment>`;
  const around = (id: number, runs: string) =>
    `<w:commentRangeStart w:id="${id}"/>${runs}<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
  return docx({
    ...base(
      p(r("The tenant ") + ins(1, "Asha Rao", r("shall")) + del(2, "Asha Rao", " may")) +
        p(
          r("Rent is ") +
            (bina ? ins(3, "Bina Shah", r("due monthly")) : "") +
            around(20, r(" in advance")),
        ) +
        p(
          r("Notice ") +
            ins(4, "Asha Rao", r("in writing")) +
            (bina ? del(5, "Bina Shah", " by phone") : "") +
            around(21, r(" to the landlord")),
        ),
    ),
    comments: cm(20, "Asha Rao", asha) + cm(21, "Bina Shah", "Agreed."),
  });
}

/** Tracked changes of formatting only, each as Word writes them: a black sentence made red (w:rPrChange), a paragraph
 * centred (w:pPrChange), a cell shaded (w:tcPrChange), a row made taller (w:trPrChange) and a table indented
 * (w:tblPrChange). Final draws each as it is now, Original as it was: what accepting and rejecting all leave. */
export function formatChanges(): Promise<Uint8Array> {
  const at = (id: number) => `w:id="${id}" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"`;
  const red = `<w:r><w:rPr><w:color w:val="C00000"/><w:rPrChange ${at(1)}><w:rPr/></w:rPrChange></w:rPr><w:t xml:space="preserve">This sentence was black.</w:t></w:r>`;
  const centred = `<w:p><w:pPr><w:jc w:val="center"/><w:pPrChange ${at(2)}><w:pPr/></w:pPrChange></w:pPr>${r("A centred heading")}</w:p>`;
  const cell = (pr: string, words: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${pr}</w:tcPr>${p(r(words))}</w:tc>`;
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="6000" w:type="dxa"/><w:tblInd w:w="720" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/></w:tblBorders>` +
    `<w:tblPrChange ${at(3)}><w:tblPr><w:tblW w:w="6000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/></w:tblBorders></w:tblPr></w:tblPrChange></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:trHeight w:val="720"/><w:trPrChange ${at(4)}><w:trPr/></w:trPrChange></w:trPr>` +
    cell(
      `<w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/><w:tcPrChange ${at(5)}><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr></w:tcPrChange>`,
      "Rent",
    ) +
    cell("", "1,000") +
    `</w:tr></w:tbl>`;
  return docx({ ...base(`<w:p>${red}</w:p>${centred}${table}${p(r("After the table."))}`) });
}

/** Every kind of tracked formatting change, each on its own line that says what it was and is: a run's colour, weight,
 * highlight and italic; a paragraph's alignment, indent, spacing, border, style, list level, and numbering added and
 * taken away; a table's indent, a row's height, a cell's shading, borders and vertical alignment. For holding Final
 * and Original to Word's No Markup and Original. */
export function formatEvery(): Promise<Uint8Array> {
  let id = 0;
  const at = () => `w:id="${++id}" w:author="Asha Rao" w:date="2026-12-05T20:39:00Z"`;
  const run = (now: string, was: string, words: string) =>
    `<w:r><w:rPr>${now}<w:rPrChange ${at()}><w:rPr>${was}</w:rPr></w:rPrChange></w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`;
  const line = (words: string, now: string, was: string) =>
    `<w:p><w:pPr>${now}<w:pPrChange ${at()}><w:pPr>${was}</w:pPr></w:pPrChange></w:pPr>${r(words)}</w:p>`;
  const box = `<w:pBdr><w:top w:val="single" w:sz="8" w:space="1" w:color="000000"/><w:left w:val="single" w:sz="8" w:space="4" w:color="000000"/><w:bottom w:val="single" w:sz="8" w:space="1" w:color="000000"/><w:right w:val="single" w:sz="8" w:space="4" w:color="000000"/></w:pBdr>`;
  const body = [
    `<w:p>${run(`<w:color w:val="C00000"/>`, "", "Colour: red now, black before.")}</w:p>`,
    `<w:p>${run("<w:b/>", "", "Weight: bold now, plain before.")}</w:p>`,
    `<w:p>${run(`<w:highlight w:val="yellow"/>`, "", "Highlight: yellow now, none before.")}</w:p>`,
    `<w:p>${run("", "<w:i/>", "Italic: plain now, italic before.")}</w:p>`,
    line("Alignment: centred now, left before.", `<w:jc w:val="center"/>`, ""),
    line("Indent: one inch now, none before.", `<w:ind w:left="1440"/>`, ""),
    line("Spacing: 24 pt before now, none before.", `<w:spacing w:before="480"/>`, ""),
    line("Border: a box now, none before.", box, ""),
    line("Style: Heading 1 now, Normal before.", `<w:pStyle w:val="Heading1"/>`, ""),
    line("List level: 1.1 now, 2. before.", num(1, 1), num(1, 0)),
    line("Numbering added: numbered now, plain before.", num(1, 0), ""),
    line("Numbering taken away: plain now, numbered before.", "", num(1, 0)),
    p(r("After the lists.")),
  ].join("");
  const cell = (pr: string, words: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/>${pr}</w:tcPr>${p(r(words))}</w:tc>`;
  const edges = `<w:tcBorders><w:top w:val="single" w:sz="12" w:color="C00000"/><w:bottom w:val="single" w:sz="12" w:color="C00000"/></w:tcBorders>`;
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="6000" w:type="dxa"/><w:tblInd w:w="720" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/></w:tblBorders>` +
    `<w:tblPrChange ${at()}><w:tblPr><w:tblW w:w="6000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/></w:tblBorders></w:tblPr></w:tblPrChange></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:trHeight w:val="1080"/><w:trPrChange ${at()}><w:trPr/></w:trPrChange></w:trPr>` +
    cell(
      `<w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/><w:vAlign w:val="center"/><w:tcPrChange ${at()}><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr></w:tcPrChange>`,
      "Shaded and centred now",
    ) +
    cell(
      `${edges}<w:tcPrChange ${at()}><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr></w:tcPrChange>`,
      "Red edges now",
    ) +
    `</w:tr><w:tr>${cell("", "A row as it was")}${cell("", "unchanged")}</w:tr></w:tbl>`;
  return docx({ ...base(`${body}${table}${p(r("After the table."))}`) });
}

/** Where a cell's own borders meet a table's: a red boxed cell in a gridded table, a header row with a heavy bottom
 * line, a cell with no borders in a gridded table, and merged cells, as Word decides which line is drawn where two
 * meet (the cell's own over the table's, then the heavier, then the style, then the darker). */
export function tableEdges(): Promise<Uint8Array> {
  const grid = `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:color="000000"/>`).join("")}</w:tblBorders>`;
  const edges = (sides: Record<string, string>) =>
    `<w:tcBorders>${Object.entries(sides)
      .map(([s, v]) => `<w:${s} ${v}/>`)
      .join("")}</w:tcBorders>`;
  const red = `w:val="single" w:sz="12" w:color="C00000"`;
  const heavy = `w:val="single" w:sz="18" w:color="000000"`;
  const cell = (words: string, pr = "") =>
    `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/>${pr}</w:tcPr>${p(r(words))}</w:tc>`;
  const table = (rows: string[]) =>
    `<w:tbl><w:tblPr><w:tblW w:w="6000" w:type="dxa"/>${grid}</w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>${rows.map((x) => `<w:tr>${x}</w:tr>`).join("")}</w:tbl>`;
  const plain = (n: string) => cell(`${n}1`) + cell(`${n}2`) + cell(`${n}3`);
  const boxed = table([
    plain("a"),
    cell("b1") +
      cell("b2 boxed red", edges({ top: red, left: red, bottom: red, right: red })) +
      cell("b3"),
    plain("c"),
  ]);
  const header = table([
    ["Item", "Term", "Amount"].map((w) => cell(w, edges({ bottom: heavy }))).join(""),
    plain("d"),
    plain("e"),
  ]);
  const nil = `w:val="nil"`;
  const bare = table([
    plain("f"),
    cell("g1") +
      cell("g2 no borders", edges({ top: nil, left: nil, bottom: nil, right: nil })) +
      cell("g3"),
    plain("h"),
  ]);
  const merged = table([
    cell("i1 and i2", `<w:gridSpan w:val="2"/>`) + cell("i3 down", `<w:vMerge w:val="restart"/>`),
    cell("j1") + cell("j2") + cell("", `<w:vMerge/>`),
    plain("k"),
  ]);
  return docx({
    ...base(
      [
        p(r("A red boxed cell in a gridded table:")),
        boxed,
        p(r("A header row with a heavy bottom line:")),
        header,
        p(r("A cell with no borders in a gridded table:")),
        bare,
        p(r("Merged cells:")),
        merged,
        p(r("After the tables.")),
      ].join(""),
    ),
  });
}

export const THIRD: Readonly<Record<string, () => Promise<Uint8Array>>> = {
  objects,
  smartArt,
  tableLooks,
  effects,
  equations,
  pageFloats,
  typefaces,
  repairing,
  pageNumbers,
  nested,
  unshown,
  links,
  twoHands: () => twoHands(),
  elsewhere: () => elsewhere(),
  formatChanges,
  formatEvery,
  tableEdges,
};
