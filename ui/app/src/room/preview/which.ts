// The one switch point for previews (decision record 0068): which papers open inside Clauseo, as a tab of the
// right-hand pane, and with which view. Every press that opens a paper asks here; a paper with no preview keeps what
// its press did before (its program, through open_file). The desktop serves a paper's bytes only for the types its own
// list names (crates/desktop/src/paper_scheme/read.rs, PREVIEW_TYPES); which.test.ts holds the two lists together.
//
// A .docx opens in the Word view (word-tab.tsx over word/word-view.tsx), a PDF in the PDF view (pdf/pdf-view.tsx).

/** The views a tab can hold. */
export type PreviewKind = "pdf" | "word";

/** The view for each previewed type, lower case, without the dot. */
const VIEWS: Readonly<Record<string, PreviewKind>> = { pdf: "pdf", docx: "word" };

/** The types the desktop also serves for a preview, which no view takes yet. */
export const SERVED_NOT_SHOWN: readonly string[] = [];

/** The view a paper at `path` opens in, or null: it opens as it always did. */
export function previewOf(path: string): PreviewKind | null {
  const dot = path.lastIndexOf(".");
  if (dot < 0 || dot < path.lastIndexOf("/")) return null;
  return VIEWS[path.slice(dot + 1).toLowerCase()] ?? null;
}

/** The types a view takes, for which.test.ts. */
export const PREVIEWED: readonly string[] = Object.keys(VIEWS);
