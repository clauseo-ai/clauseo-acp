// The tools' words Settings says under its tool switches: "Changes apply to new conversations." (the tool line's popover,
// which held the rest, is gone: run 2). As in words-settings.ts the English is the key, the exact string on screen.
// Its Hindi is in words-tools.hi.ts.
import { useDisplay } from "./display.ts";
import { wordsOf, type Slots } from "./words-core.ts";
import type { HI } from "./words-tools.hi.ts";

/** Every string of these, in English. */
export type ToolsKey = keyof typeof HI;

/** A popover string in the language, its slots filled. */
export const tw = wordsOf("tools");

/** The popover's words in the page's language, bound: const w = useToolsWords(); w.t("Open Settings"). */
export function useToolsWords() {
  const { lang } = useDisplay();
  return { lang, t: (key: ToolsKey, slots?: Slots) => tw(lang, key, slots) };
}
