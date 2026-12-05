// Settings › Bring over from other apps (decision record 0066) and Home's card that opens it: old chats from ChatGPT,
// Claude, Claude Code and Codex as documents in a matter, each app's steps for its data export, an app's skills and
// tools. As in words.ts the English is the key; {n}, {name}, {folder}, {matter} and {source} are filled in.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-bring-over.hi.ts";

export type BringOverKey = keyof typeof HI;

/** The bring-over page's words in `lang`, their slots filled. */
export const bo = wordsOf("bring-over");
