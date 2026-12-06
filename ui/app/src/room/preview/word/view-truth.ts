// What a reader sees of a drawn Word page in a view, for the tests that hold Final and Original to what accepting and
// rejecting every change leave (view-truth.test.tsx): each paragraph shown, in order, with its list label, its own
// look, its cell's, row's and table's, and its words cut where the look of a run changes. Read from the elements the
// page draws and the styles the builder sets on them; what each view hides is word-view.css's rule, repeated here
// (a test there holds the two together). Not shipped: tests import it.

/** What each view hides, as word-view.css hides it. */
export const HIDDEN = {
  changes: [
    ".wv-marks",
    ".wv-pins",
    ".wp[data-joined]",
    ".wn:not([data-c]) + .wn-tab",
    ".wn-tab-off",
  ],
  final: [
    ".wv-marks",
    ".wv-pins",
    ".r-del",
    ".r-mf",
    ".wp[data-gone~='final']",
    "tr.r-row-del",
    ".wcr",
    ".wp[data-joined]",
    ".wn:not([data-f]) + .wn-tab",
    ".wn-tab-off",
  ],
  original: [
    ".wv-marks",
    ".wv-pins",
    ".r-ins",
    ".r-mt",
    ".wp[data-gone~='original']",
    "tr.r-row-ins",
    ".wcr",
    ".wp[data-joined]",
    ".wn:not([data-o]) + .wn-tab",
    ".wn-tab-off",
  ],
} as const;

type View = keyof typeof HIDDEN;

const RUN = [
  "color",
  "font-weight",
  "font-style",
  "text-decoration-line",
  "background-color",
  "font-size",
  "font-family",
  "vertical-align",
  "text-transform",
  "font-variant-caps",
  "letter-spacing",
];
const PARA = [
  "text-align",
  "margin-left",
  "margin-right",
  "text-indent",
  "padding-left",
  "margin-top",
  "margin-bottom",
  "line-height",
  "border-top",
  "border-bottom",
  "border-left",
  "border-right",
  "background-color",
];
const CELL = [
  "background-color",
  "border-top",
  "border-bottom",
  "border-left",
  "border-right",
  "vertical-align",
  "padding",
  "box-shadow",
];

const own = (el: Element | null, props: readonly string[]) =>
  el === null
    ? ""
    : props
        .map((p) => [p, (el as HTMLElement).style.getPropertyValue(p)] as const)
        .filter(([, v]) => v !== "")
        .map(([p, v]) => `${p}:${v}`)
        .join(";");

/** A run's look: each property as the nearest element up to its paragraph sets it. */
function runLook(node: Node, para: Element): string {
  const seen = new Map<string, string>();
  for (let el = node.parentElement; el !== null; el = el.parentElement) {
    for (const p of RUN) {
      const v = el.style.getPropertyValue(p);
      if (v !== "" && !seen.has(p)) seen.set(p, v);
    }
    if (el === para) break;
  }
  return [...seen]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([p, v]) => `${p}:${v}`)
    .join(";");
}

/** The reader's page in `view`: a line per paragraph shown. */
export function readPage(sheet: HTMLElement, view: View): string[] {
  const hidden = HIDDEN[view].join(", ");
  const label = view === "changes" ? "c" : view === "final" ? "f" : "o";
  const out: string[] = [];
  for (const para of sheet.querySelectorAll(".wp")) {
    if (para.closest(hidden) !== null || para.closest("[hidden]") !== null) continue;
    // a paragraph inside another (a cell's, a text box's) is read as its own line
    const parts: string[] = [];
    let last = "";
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (parent === null || parent.closest(".wp") !== para) continue;
      if (parent.closest(hidden) !== null) continue;
      const text = n.textContent ?? "";
      if (text === "") continue;
      const look = runLook(n, para);
      if (look === last && parts.length > 0) parts[parts.length - 1] += text;
      else parts.push(`[${look}]${text}`);
      last = look;
    }
    const num = para.querySelector(":scope > .wn") as HTMLElement | null;
    const td = para.closest("td");
    const tr = para.closest("tr");
    const tbl = para.closest("table");
    out.push(
      [
        // the number, and its look as the label draws it
        num?.dataset[label] === undefined ? "" : `${num.dataset[label]}{${own(num, RUN)}}`,
        own(para, PARA),
        td === null
          ? ""
          : `cell{${own(td, CELL)}} row{${own(tr, ["height"])}} table{${own(tbl, ["margin-left", "margin-inline"])}}`,
        parts.join(""),
      ].join(" | "),
    );
  }
  return out;
}
