// The authors' inks: how many word-view.css holds, and which each of a file's people takes.
import type { Doc } from "@clauseo/components/docx/model.ts";

/** The inks word-view.css holds; the last is the slate an unknown author takes. */
export const INKS = 10;

/** An author's ink: authors in name order take the inks in turn, so each file's people are told apart. */
export function inks(doc: Doc): Map<string, number> {
  const names = [
    ...new Set([...doc.changes.map((c) => c.author), ...doc.comments.map((c) => c.author)]),
  ].sort();
  return new Map(names.map((n, i) => [n, i % INKS]));
}
