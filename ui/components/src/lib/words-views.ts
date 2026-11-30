// An interactive view's words: the line under a view in the thread, its frame's wait, the pane beside with its
// versions, the expanded view, the kit's filter inside a view, and the Settings switch. English is the key; its Hindi
// is in words-views.hi.ts. The room loads these with the views' own chunk (ui/app/src/room/views/), so an answer
// without a view carries none of them.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-views.hi.ts";

/** Every string of an interactive view, in English. */
export type ViewsKey = keyof typeof HI;

/** A view's string in the language, its slots filled. */
export const vw = wordsOf("views");
