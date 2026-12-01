// The bring-in line's words for a view (bring-in.ts): one line per refusal, by the host's reason, and the done line's.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { bi, type BringInKey } from "@clauseo/components/lib/words-bring-in.ts";
import type { BringInRefusal } from "../../transport/protocol.ts";
import type { Refused } from "./bring-in.ts";

/** Each reason's line; `{name}` is the item's own name. */
export const REFUSAL_KEYS: Readonly<Record<BringInRefusal, BringInKey>> = {
  not_found: "Clauseo can't find “{name}”. Check the path, or drag it here.",
  link: "“{name}” is a shortcut. Drag in the file or folder itself.",
  hidden: "“{name}” is hidden or belongs to a program, so Clauseo leaves it alone.",
  instructions: "“{name}” holds instructions for AI agents, so Clauseo won't bring it in.",
  in_matter: "“{name}” is already in this matter.",
  matter: "“{name}” belongs to another matter or to Clauseo itself, so it can't come in here.",
  protected: "“{name}” is too broad to bring in. Choose a file, or a smaller folder.",
  too_big: "“{name}” is too big to bring in at once: up to 1,000 files and 2 GB.",
  empty: "“{name}” has nothing in it Clauseo can use.",
  unreadable: "Clauseo can't read “{name}”.",
};

/** The line for one item that can't come in. */
export const refusedLine = (lang: Lang, r: Refused): string =>
  bi(lang, REFUSAL_KEYS[r.why], { name: r.name });

/** The done line: the one item by name, or how many came in. */
export const doneLine = (lang: Lang, names: readonly string[]): string =>
  names.length === 1
    ? bi(lang, "Brought in “{name}”. The original stays where it was.", { name: names[0] ?? "" })
    : bi(lang, "Brought in {n} items. The originals stay where they were.", { n: names.length });
