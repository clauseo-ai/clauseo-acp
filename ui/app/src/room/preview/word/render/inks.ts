// The authors' inks: how many word-view.css holds, and which each of a file's people takes.
import type { Doc } from "@clauseo/components/docx/model.ts";

/** The inks word-view.css holds; the last is the slate an unknown author takes. */
export const INKS = 10;

/** A name's own ink: the same name, the same ink, in every file and on every reload (FNV-1a over the name). */
function inkOfName(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return (h >>> 0) % INKS;
}

/** Each author's ink, kept in `held` for as long as the view is open: an author who has one keeps it whoever comes
 * after; a new author takes their name's own ink, or, where someone here already has it, the next free one (in name
 * order, so the same people get the same inks on every reload). */
export function inks(doc: Doc, held: Map<string, number> = new Map()): Map<string, number> {
  const names = [
    ...new Set([...doc.changes.map((c) => c.author), ...doc.comments.map((c) => c.author)]),
  ].sort();
  const taken = new Set(held.values());
  for (const n of names) {
    if (held.has(n)) continue;
    let ink = inkOfName(n);
    for (let k = 0; k < INKS && taken.has(ink); k++) ink = (ink + 1) % INKS;
    held.set(n, ink);
    taken.add(ink);
  }
  return held;
}
