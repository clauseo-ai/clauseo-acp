// The Word preview's words (app/src/room/preview/word/): a .docx drawn inside Clauseo, with its three views, Find,
// the review bar and the margin's comments. Accept, Reject, Accept all, Open in Word and the kinds of change are the
// reader's (words-reader.ts), as the tracked changes' panel says them. As in words.ts the English is the key.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-docx.hi.ts";

export type DocxKey = keyof typeof HI;

/** The Word preview's words in `lang`, their slots filled. */
export const dw = wordsOf("docx");
