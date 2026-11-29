// Suggested tools (UC-1600 to UC-1669): the legal tools Clauseo suggests in Settings › Tools and on first start's step,
// each a card with what it covers, what it costs and where the agent's questions go (or, for a tool that runs on this
// computer, who made it and its install); the sign-in states of a tool the lawyer added; Clauseo's own case-law card
// and its panel; and the credit to Indian Kanoon in About. As in words.ts the English is the key, the exact string on
// screen; Hindi provisional. A tool's name and its maker ({maker}) are proper names, kept as their makers write them,
// never translated. The words other screens already say (Add, Sign in, Sign out, API key, Save, Cancel, "Powered by
// Indian Kanoon") are theirs, reused.
import { wordsOf } from "./words-core.ts";
import type { HI } from "./words-suggested-tools.hi.ts";

/** Every string of the suggested tools, in English. */
export type SuggestedToolsKey = keyof typeof HI;

/** A suggested tools string in the language, its slots filled. */
export const sg = wordsOf("suggested-tools");
