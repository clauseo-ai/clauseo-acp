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
  | "unknown";

/** A failure's kind from what a load threw. */
export function failureOf(error: unknown): PdfFailure {
  if (error instanceof PaperError) return error.failure;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "InvalidPDFException" || name === "FormatError") return "broken";
  return "unknown";
}
