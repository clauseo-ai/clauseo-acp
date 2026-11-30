// The tools' words Settings shares with the room's other locked rows: "Managed by firm" (the tool line under the message
// box that first held them, and its On, Off and reasons, are gone: run 2). English is the key; its Hindi is in
// words-tools-line.hi.ts.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-tools-line.hi.ts";

/** Every string of these, in English. */
export type ToolsLineKey = keyof typeof HI;

/** One of these strings in the language, its slots filled. */
export const toolsLine = wordsOf("tools-line");
