// The room's words for bringing a file or folder from elsewhere on the computer into the open matter: the line over
// the composer that offers it for a path the lawyer pasted, says how to when they name one without a path, invites a
// drop while files are dragged over the window, and says what came in or why something can't. The native confirm's
// words are Rust's (crates/desktop/src/bring_in/words.rs). As in words.ts the English is the key; {name} is the item's
// own name and {n} a count.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-bring-in.hi.ts";

export type BringInKey = keyof typeof HI;

/** The bring-in line's words in `lang`, their slots filled. */
export const bi = wordsOf("bring-in");
