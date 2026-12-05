// The document previews' words (decision record 0068): a document opened as a tab of the right-hand pane, or over the
// whole window, and the PDF view's bar, find, password ask and failures. As in words.ts the English is the key.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-preview.hi.ts";

export type PreviewKey = keyof typeof HI;

/** The previews' words in `lang`, their slots filled. */
export const pw = wordsOf("preview");
