// The third round's samples, for the gallery, the tests and comparing with Word: what Word draws itself (a chart, a
// SmartArt diagram), a picture with no name. Never imported by shipped code.
import { CHART } from "./samples-pictures.ts";
import { base, p, r } from "./samples.ts";
import { docx, inlineDrawing, picture } from "./samples-build.ts";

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

/** What Word draws itself, as its placeholders: a chart with its title and series, a SmartArt diagram's words, and a
 * picture with no name that the file only links to. */
export function objects(): Promise<Uint8Array> {
  const chart = graphicFrame(
    `http://schemas.openxmlformats.org/drawingml/2006/chart`,
    `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdC"/>`,
    360,
    180,
    "",
    11,
  );
  const smart = graphicFrame(
    D,
    `<dgm:relIds xmlns:dgm="${D}" r:dm="rIdD" r:lo="rIdL" r:qs="rIdQ" r:cs="rIdS"/>`,
    420,
    120,
    "",
    12,
  );
  const linked = inlineDrawing(picture("rIdW", 160, 90, { link: true, name: "" }), 160, 90, "");
  const body = [
    p(r("The rent, as the landlord's chart has it:")),
    p(chart),
    p(r("The steps, as the firm's SmartArt has them:")),
    p(smart),
    p(r("A picture the file only links to, with no name: ") + linked),
  ].join("");
  return docx(
    base(body, {
      rels: `<Relationship Id="rIdC" Type="${T}/chart" Target="charts/chart1.xml"/><Relationship Id="rIdD" Type="${T}/diagramData" Target="diagrams/data1.xml"/><Relationship Id="rIdL" Type="${T}/diagramLayout" Target="diagrams/layout1.xml"/><Relationship Id="rIdQ" Type="${T}/diagramQuickStyle" Target="diagrams/quickStyle1.xml"/><Relationship Id="rIdS" Type="${T}/diagramColors" Target="diagrams/colors1.xml"/><Relationship Id="rIdW" Type="${T}/image" Target="https://example.invalid/stamp.png" TargetMode="External"/>`,
      extra: [{ name: "word/charts/chart1.xml", data: CHART }, ...diagram()],
    }),
  );
}

export const THIRD: Readonly<Record<string, () => Promise<Uint8Array>>> = { objects };
