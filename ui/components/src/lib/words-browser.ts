// The browser panel's words (decision record 0065): the agent's hidden browser shown in the room, which the lawyer
// watches and can take over to sign in, enter a code, solve a check or pay. As in words.ts the English is the key.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-browser.hi.ts";

export type BrowserKey = keyof typeof HI;

/** The browser panel's words in `lang`, their slots filled. */
export const bw = wordsOf("browser");
