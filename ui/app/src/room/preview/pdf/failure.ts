// Why a PDF did not open (pdf-said.tsx says it): the paper's own failure as the desktop answered (paper-bytes.ts), a
// file pdf.js could not read, or something else. Apart from engine.ts so it is tested without pdf.js.
import { PaperError } from "../../../transport/paper-bytes.ts";

/** Why a PDF did not open, as the view says it. */
export type PdfFailure =
  | "broken"
  | "gone"
  | "changed"
  | "late"
  | "too-large"
  | "not-previewed"
  | "unknown"
  /** The view itself could not load: a webview too old for pdf.js (decision record 0068). Open, never Try again. */
  | "unsupported";

/** A failure's kind from what a load threw. */
export function failureOf(error: unknown): PdfFailure {
  // a folder still busy after every try is a folder that did not answer in time, as the view says it
  if (error instanceof PaperError) return error.failure === "busy" ? "late" : error.failure;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "InvalidPDFException" || name === "FormatError") return "broken";
  return "unknown";
}
