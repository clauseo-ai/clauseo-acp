// A helper's steps and words as its pane lists them (helper-pane-view.tsx), pure: a run of its words with no step
// between as one text, each step a row, and a step still waiting that says just what the step before it says, also
// waiting, left out, so three reads of one site queued together read as one waiting row, not three.
import type { Lang } from "@clauseo/components/lib/display.ts";
import type { EntryId, ToolCallEntry, ViewEntry } from "../../transport/protocol.ts";
import { helperPartOf } from "./helper-entries.ts";
import { doneOf, markOf } from "./steps.ts";
import { unsettled } from "./step-names.ts";

export type PaneItem =
  | { readonly kind: "words"; readonly key: EntryId; readonly text: string }
  | { readonly kind: "step"; readonly key: EntryId; readonly call: ToolCallEntry };

/** What a waiting row says, its words and its mark, by language, kept per step entry: the store replaces an entry it
 * changes and keeps the others, so a streamed chunk words only the steps it touched (the pane renders on each). */
const saidOf = {
  en: new WeakMap<ToolCallEntry, string>(),
  hi: new WeakMap<ToolCallEntry, string>(),
};
const said = (lang: Lang, call: ToolCallEntry): string => {
  const kept = saidOf[lang].get(call);
  if (kept !== undefined) return kept;
  const words = `${doneOf(lang, call)}\u0000${markOf(lang, call) ?? ""}`;
  saidOf[lang].set(call, words);
  return words;
};

export function paneItems(
  lang: Lang,
  items: readonly (readonly [EntryId, ViewEntry])[],
): PaneItem[] {
  const out: PaneItem[] = [];
  let last: PaneItem | undefined;
  for (const [key, e] of items) {
    const part = helperPartOf(e);
    if (part?.kind === "text") {
      if (last?.kind === "words") {
        last = { kind: "words", key: last.key, text: last.text + part.entry.text };
        out[out.length - 1] = last;
      } else {
        last = { kind: "words", key, text: part.entry.text };
        out.push(last);
      }
      continue;
    }
    const call = e.tool_call;
    if (call === undefined) continue;
    const same =
      last?.kind === "step" &&
      unsettled(call) &&
      unsettled(last.call) &&
      said(lang, call) === said(lang, last.call);
    if (same) continue;
    last = { kind: "step", key, call };
    out.push(last);
  }
  return out;
}
