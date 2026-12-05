// Bring over from other apps: the page's sentences that depend on a count or an answer, apart from its parts (a
// component file exports only components): a count's words, why no chats are listed, and the lines once they came over.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { bo, type BringOverKey } from "@clauseo/components/lib/words-bring-over.ts";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import type { ChatsRefusal } from "../../transport/bindings.ts";
import type { ChatsTrouble } from "./bring-over-model.ts";

/** `one` for 1, else `many` with {n} grouped in thousands; `slots` fill the rest. */
export const count = (
  lang: Lang,
  n: number,
  one: BringOverKey,
  many: BringOverKey,
  slots: Record<string, string> = {},
): string => (n === 1 ? bo(lang, one, slots) : bo(lang, many, { ...slots, n: n.toLocaleString() }));

/** Why nothing is listed, in the page's words. */
export function troubleLine(lang: Lang, trouble: ChatsTrouble, export_: boolean): string {
  if (trouble.k === "expired") return bo(lang, "This list is out of date.");
  if (trouble.k === "picker") return bo(lang, "Clauseo couldn't open the file picker.");
  if (trouble.k === "failed") {
    return trouble.code === "internal" || trouble.code.startsWith("transport.")
      ? bo(lang, "Clauseo couldn't bring those chats over, so nothing was changed.")
      : errorWords(lang, trouble.code);
  }
  const words: Record<ChatsRefusal, BringOverKey> = {
    nothing_found: export_
      ? "There are no chats in that file. Choose the zip from ChatGPT's or Claude's email."
      : "No chats were found on this computer.",
    damaged:
      "That file didn't open. It may not have finished downloading: download it again from the email, then choose it here.",
    unsafe:
      "Clauseo didn't open that zip, because some of what's in it isn't safe to read. Download it again from the email.",
    too_big: "That file is larger than Clauseo can read.",
    unknown_shape:
      "Clauseo doesn't recognise the chats in that file. Choose the zip from ChatGPT's or Claude's email.",
  };
  return bo(lang, words[trouble.why]);
}

/** The lines once chats came over. */
export function doneLines(lang: Lang, written: number, already: number, matter: string): string[] {
  if (written === 0) return [bo(lang, "Nothing new to bring over: those chats are there already.")];
  const lines = [
    written === 1
      ? bo(lang, "Brought over 1 chat into {matter}.", { matter })
      : bo(lang, "Brought over {n} chats into {matter}.", { n: written.toLocaleString(), matter }),
    bo(lang, "Each is a document in the folder named for its app."),
  ];
  if (already > 0)
    lines.push(bo(lang, "{n} were there already and were left as they are.", { n: already }));
  return lines;
}
