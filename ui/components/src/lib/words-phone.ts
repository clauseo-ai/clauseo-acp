// Settings › Phone's words: a page about reaching Clauseo from a phone, which is coming and not built, so every line
// says what will be, and nothing on the page is a control. As in words.ts the English is the key.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-phone.hi.ts";

export type PhoneKey = keyof typeof HI;

/** Settings › Phone's words in `lang`, their slots filled. */
export const ph = wordsOf("phone");
