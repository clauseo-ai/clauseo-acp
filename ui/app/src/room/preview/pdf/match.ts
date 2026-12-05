// The PDF view's reckonings that need no page (stage.ts): the zoom's steps, and words compared loosely, as an answer
// quotes a passage and the PDF's text layer holds it (curly quotes, dashes and line breaks differing).

/** The zooms the minus and plus step through. */
export const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const;

/** The next zoom from `scale` in direction `by` (+1 or -1), held to ZOOMS's ends. */
export function nextZoom(scale: number, by: 1 | -1): number {
  if (by > 0) return ZOOMS.find((z) => z > scale + 0.001) ?? ZOOMS.at(-1) ?? 4;
  return [...ZOOMS].reverse().find((z) => z < scale - 0.001) ?? ZOOMS[0];
}

/** Words for comparing: lower case, curly quotes straight, dashes and every run of space one space. */
export function loose(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether `text` holds `words`, compared loosely (loose), and also with a word broken over two lines by a hyphen
 * joined again. */
export function looselyHas(text: string, words: string): boolean {
  const want = loose(words);
  if (want === "") return false;
  const have = loose(text);
  return have.includes(want) || have.replace(/- /g, "").includes(want.replace(/- /g, ""));
}
