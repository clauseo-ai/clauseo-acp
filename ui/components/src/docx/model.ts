// A Word file as the view draws it: plain data the worker makes from the file and posts to the window (structured
// clone, no functions, no markup). Every length is in CSS px at 100% (a twip is 1/15 px, a point 4/3 px). Text is
// text: the renderer only ever sets it as a text node's data, never as markup.
import type { MathNode } from "./math.ts";

/** A run's look, resolved through the styles; shared in Doc.fmts by index, so each look is sent once. */
export type RunFmt = {
  /** The font as the file names it; the window maps it to an installed family. */
  ff?: string;
  /** The East Asian or complex-script font, where the run's script takes it. */
  ffcs?: string;
  /** Size in px. */
  sz?: number;
  b?: boolean;
  i?: boolean;
  /** Underline: single, double, dotted, dashed, wavy, thick, or words (single under words only). */
  u?: string;
  /** Underline colour, as #rrggbb. */
  uc?: string;
  s?: boolean;
  ds?: boolean;
  caps?: boolean;
  sc?: boolean;
  /** Text colour, #rrggbb. */
  col?: string;
  /** Highlight or shading behind the text, #rrggbb. */
  bg?: string;
  va?: "sup" | "sub";
  /** Letter spacing, px. */
  sp?: number;
  /** Raised or lowered by this many px. */
  pos?: number;
  rtl?: boolean;
  /** Hidden text (w:vanish): kept out of the page as Word keeps it out of print. */
  hide?: boolean;
  /** Horizontal scale, percent. */
  w?: number;
  outline?: boolean;
  shadow?: boolean;
  emboss?: boolean;
  /** Engraved (w:imprint): pressed into the page, the opposite of emboss. */
  imprint?: boolean;
  /** An East Asian emphasis mark over (or, underDot, under) each character. */
  em?: "dot" | "comma" | "circle" | "underDot";
};

/** One side of a border: CSS width (px), style and colour. */
/** A border: width in px, CSS style, colour, and its distance from the words (w:space) in px. */
export type Side = { w: number; s: string; c: string; p?: number };
export type Borders = { t?: Side; r?: Side; b?: Side; l?: Side; between?: Side };

export type TabStop = {
  pos: number;
  align: "left" | "center" | "right" | "decimal" | "bar";
  leader?: string;
};

/** A paragraph's look, shared in Doc.pfmts by index. */
export type ParaFmt = {
  align?: "left" | "center" | "right" | "justify";
  /** Start and end indent, and first-line indent (negative: hanging), px. */
  ml?: number;
  mr?: number;
  ti?: number;
  mt?: number;
  mb?: number;
  /** Line height: px when `lhExact`, else a multiple of the font's single line. */
  lh?: number;
  lhExact?: boolean;
  /** At least `lh` px (lineRule atLeast). */
  lhMin?: boolean;
  rtl?: boolean;
  bg?: string;
  bd?: Borders;
  tabs?: TabStop[];
  /** The run look the paragraph's own text starts from (its style's run properties), index into fmts. */
  rf: number;
  /** A heading's outline level, 0-based, for Find's sense of place and screen readers. */
  lvl?: number;
  /** Kept on one page with the paragraph after it (w:keepNext), kept whole on one page (w:keepLines), and kept from
   * leaving a single line at the foot or head of a page (w:widowControl, off unless the file sets it): what the page
   * estimate (render/pagination.ts) honours where it breaks pages. */
  keepNext?: boolean;
  keepLines?: boolean;
  widows?: boolean;
};

/** Where a floating picture or text box stands, px, and how text wraps round it: floated to a side, on a line of
 * its own (block), or out of the text's flow behind or in front of it. Offsets are from the column (or margin,
 * page) and from the anchor's paragraph (or line, margin, page); an alignment, where given, stands instead. */
export type Float = {
  wrap: "left" | "right" | "block" | "behind" | "front";
  x: number;
  y: number;
  xFrom: "column" | "margin" | "page" | "char";
  yFrom: "para" | "line" | "margin" | "page";
  hAlign?: "left" | "center" | "right";
  vAlign?: "top" | "center" | "bottom";
  /** Space kept round it: top, right, bottom, left. */
  dist: [number, number, number, number];
};

/** A tracked change as the text carries it: its kind and the change's index in Doc.changes; `under`, the change it
 * sits inside, where changes nest (words one author inserted and another deleted are a deletion under an insertion:
 * gone in Final, never there in Original, each change its own in Changes). */
/** A revision element: its kind, its change (a handle while the walk runs, the change's index after), and its own
 * w:id (`w`), which a change joined from several (a move's two sides, a paragraph inserted whole) keeps per element,
 * so the page can say which of a change's ids it drew. */
export type Rev = { t: "ins" | "del" | "mf" | "mt"; c: number; w?: number; under?: Rev };

/** A view a paragraph is hidden in or joined to the next in: Final, Original, or both (inserted, then deleted). */
export type Views = "final" | "original" | "final original";

/** A number's text in each view: Changes, Final (every change accepted) and Original (every change rejected). Null
 * where the paragraph has no number in that view. */
export type NumText = { c: string | null; f: string | null; o: string | null };

export type Num = {
  text: NumText;
  /** The number's own look (the level's run properties). */
  rf: number;
  /** Its look in Original, where a tracked change moved it from another list level. */
  rfo?: number;
  /** What follows the number. */
  suff: "tab" | "space" | "nothing";
  /** The label's alignment within its hanging indent. */
  jc?: "left" | "center" | "right";
};

export type Inline =
  | {
      k: "t";
      x: string;
      f: number;
      rev?: Rev;
      cm?: number[];
      link?: string;
      fc?: number;
      fw?: number;
      /** The paragraph's base look before a tracked change of its style, which `fw` is drawn against. */
      fb?: number;
    }
  | { k: "tab"; f: number; rev?: Rev; cm?: number[] }
  | { k: "br"; type: "line" | "page" | "column"; rev?: Rev }
  /** Where Word last broke the page when it laid the file out (w:lastRenderedPageBreak). */
  | { k: "pm" }
  | {
      k: "img";
      src: string | null;
      w: number;
      h: number;
      alt: string;
      rev?: Rev;
      /** The crop: left, top, right and bottom, as fractions of the whole picture. */
      crop?: [number, number, number, number];
      fl?: Float;
    }
  /** A footnote or endnote's mark, linking to Doc.notes[n]. */
  | { k: "note"; n: number; label: string; f: number; rev?: Rev }
  /** A comment's mark (the place a comment with no range stands). */
  | { k: "cref"; cm: number }
  /** A text box or shape's text, drawn as a framed block where it is anchored. */
  | { k: "box"; blocks: Block[]; w: number | null; h?: number; fl?: Float }
  /** A bookmark, which an internal link can go to. */
  | { k: "bm"; name: string }
  /** A page-number field (PAGE, NUMPAGES, SECTIONPAGES): the page fills in the number where it stands, in `fmt`
   * (a list format, from its \* switch) or else the section's page-number format. */
  | { k: "pg"; what: "page" | "numpages" | "sectionpages"; fmt?: string; f: number; rev?: Rev }
  /** An equation (Office Math), as MathML: inline, or a display equation on a line of its own. */
  | { k: "math"; m: MathNode; display: boolean; f: number; rev?: Rev }
  /** Ruby: small words (a reading, a gloss) set over their base. */
  | {
      k: "ruby";
      base: Inline[];
      text: string;
      f: number;
      /** How the ruby's words sit over the base: centred, or spread (Word's distribute) */
      align: "center" | "spread" | "start" | "end";
      rev?: Rev;
    }
  /** Something that cannot be drawn exactly, shown as words in place: an equation's text, a field's result. */
  | { k: "ph"; x: string; f: number; rev?: Rev }
  /** A chart or a SmartArt diagram that Word draws itself and the file holds no picture of: a placeholder of its
   * size that says what it is, its title, and its words, with Open in Word. */
  | {
      k: "obj";
      what: "chart" | "diagram";
      title: string;
      words: string[];
      w: number;
      h: number;
      fl?: Float;
      rev?: Rev;
    };

export type Para = {
  k: "p";
  /** The paragraph's style, index into Doc.pfmts. */
  pf: number;
  num?: Num;
  r: Inline[];
  /** The paragraph mark's look, where it differs from the paragraph's: an empty paragraph's line takes it. */
  mf?: number;
  /** The paragraph mark's own change: inserted or deleted. */
  mark?: Rev;
  /** A page break before it (pageBreakBefore, or a section that starts a new page). */
  pageBefore?: boolean;
  /** Its place in a run of paragraphs Word draws in one bordered box (the same borders and indents, one after
   * another): absent when it stands alone or has no border. */
  box?: "first" | "middle" | "last";
  /** Hidden in a view: every bit of it is inserted (Original) or deleted (Final), mark included. */
  gone?: Views;
  /** Its mark alone was deleted (it joins the next paragraph in Final) or inserted (it joins it in Original); both,
   * where the mark was inserted and then deleted. */
  join?: Views;
  /** The changes in it, for the margin bar. */
  ch?: number[];
  /** A formatting change on the paragraph itself (pPrChange), and the look it had before. */
  pc?: number;
  pfw?: number;
};

export type Cell = {
  blocks: Block[];
  /** Columns spanned, and rows spanned (0 for a cell a merge above covers, which is not drawn). */
  cs: number;
  rs: number;
  w?: number;
  bg?: string;
  bd?: Borders;
  va?: "top" | "middle" | "bottom";
  pad?: [number, number, number, number];
  /** The sides whose border is the cell's own setting (its tcBorders, or its table style's for its place), not the
   * table's inside lines: where two cells' borders meet, Word draws the cell's own over the table's ("tblr"). */
  own?: string;
  /** Its look before a tracked change of its formatting (w:tcPrChange), as Original draws it and rejecting leaves
   * it. */
  was?: {
    bg?: string;
    bd?: Borders;
    va?: "top" | "middle" | "bottom";
    pad?: [number, number, number, number];
  };
};

export type Row = {
  cells: Cell[];
  h?: number;
  hExact?: boolean;
  rev?: Rev;
  header?: boolean;
  /** Its height before a tracked change of its formatting (w:trPrChange). */
  was?: { h?: number; hExact?: boolean };
};

export type Table = {
  k: "tbl";
  rows: Row[];
  cols: number[];
  ind?: number;
  align?: "left" | "center" | "right";
  /** Its indent and alignment before a tracked change of its formatting (w:tblPrChange). */
  was?: { ind?: number; align?: "left" | "center" | "right" };
  bd?: Borders;
  /** Inner borders, drawn on the cells. */
  ih?: Side;
  iv?: Side;
  pad: [number, number, number, number];
  rtl?: boolean;
  fixed?: boolean;
  ch?: number[];
  /** A page starts here (a new section's first block). */
  pageBefore?: boolean;
};

export type Block = Para | Table;

/** One tracked change as a decision names it: the w:ids it covers, ascending, as the host's revisions list them. */
export type Change = {
  /** What the page's elements name it by, the same across reloads: its part and first w:id ("body:3",
   * "word/header2.xml:3", "comment:3", "notes:foot:3"), so an id used again in another part is another change. */
  key: string;
  ids: number[];
  kind: "insert" | "delete" | "move" | "format";
  author: string;
  /** Every author whose revision it holds (a change joined from several, as the host groups them): the first is
   * `author`. A filter by person passes it only where all are that person. */
  authors?: string[];
  /** w:date as written, or null. */
  at: string | null;
  place: "header_footer" | "note" | "comment" | null;
  /** The words it inserts, deletes or moves, cut to 200 characters; "" for formatting. */
  text: string;
  /** A fingerprint of all its words, so two changes alike in their first 200 characters are told apart. */
  sum?: string;
};

export type Comment = {
  /** The file's w:id. */
  id: string;
  author: string;
  initials: string;
  at: string | null;
  /** The comment's own text, as blocks. */
  blocks: Block[];
  /** Index of the comment it replies to, from commentsExtended or the older w15 thread. */
  parent: number | null;
  done: boolean;
};

export type Note = { kind: "foot" | "end"; label: string; blocks: Block[] };

/** A section's page: width and margins, px; how far its header and footer stand from the page's edge; whether it
 * reads right to left; `tab` is the file's default tab stop, px. */
export type Page = {
  w: number;
  /** The page's height, px. */
  h: number;
  ml: number;
  mr: number;
  mt: number;
  mb: number;
  hd: number;
  fd: number;
  rtl: boolean;
  tab: number;
};

/** A section of the body: its page from where it starts, its columns, and the header drawn at its start and the
 * footer at its end, where they change (null: the one in place goes on). */
export type Section = {
  page: Page;
  /** Its body blocks, `from` to `to` (exclusive). */
  from: number;
  to: number;
  cols: number;
  gap: number;
  sep: boolean;
  /** It starts on the same page as the section before (w:type continuous). */
  continuous: boolean;
  header: Block[] | null;
  footer: Block[] | null;
  /** Its page numbering (w:pgNumType): where it restarts, and the format its numbers take. */
  pgStart?: number;
  pgFmt?: string;
};

export type Doc = {
  /** The first section's page. */
  page: Page;
  body: Block[];
  sections: Section[];
  notes: Note[];
  comments: Comment[];
  changes: Change[];
  fmts: RunFmt[];
  pfmts: ParaFmt[];
  /** Each body block's hash, so a reload keeps every block that did not change. */
  hashes: string[];
  /** The fonts the file names, for mapping before the first paint. */
  fonts: string[];
  /** The file's parts and features drawn in a lesser way, by name, for the fidelity list. */
  degraded: string[];
  /** Word calls the file damaged and offers to repair it when it opens it (a part names namespaces it never
   * declares); the view still shows it. */
  repair?: true;
};

/** Why a file could not be drawn, for the sentence the view says. */
export type ParseFailure = "not_docx" | "protected" | "too_large" | "broken";
