// The agent condensing the conversation (a compaction, GLOSSARY's Condense), pure: the host logs each one as one
// marker that turns from started into how it ended (reducer thread/compaction.rs), whether the agent did it by
// itself or the lawyer sent /compact. Here: what a marker says, whether one runs now (the working line's words, and
// the composer's line while no turn runs, for an agent that condenses between turns), which question is the lawyer's
// /compact, which exchange is nothing but that (drawn as its divider alone, with no "You" and no empty answer), and
// the `/` menu's plain words for /compact in place of the agent's own.
import type { SlashCommand } from "@clauseo/components/clauseo/composer.tsx";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { useMemo } from "react";
import { useStreamPart, useViewStore } from "../../store/hooks.ts";
import type { StreamView } from "../../store/view.ts";
import type {
  CompactionStatus,
  EntryId,
  StreamId,
  TextOrBlob,
  ViewEntry,
} from "../../transport/protocol.ts";
import { questionText } from "./live.ts";

/** The command both agents give for condensing: Claude Code's and codex-acp's `compact`. */
export const COMPACT = "compact";

/** A compaction marker's state and summary, or null for any other entry. */
export function compactionOf(
  entry: ViewEntry | undefined,
): { status: CompactionStatus; summary: TextOrBlob | undefined } | null {
  const kind = entry?.marker?.kind.compaction;
  return kind === undefined ? null : { status: kind.status, summary: kind.summary };
}

const MARKER = "marker:";

/** Whether the newest compaction in `ids` still runs: the line under the thread says so while it does. */
export function condensingIn(
  ids: readonly EntryId[],
  entries: ReadonlyMap<EntryId, ViewEntry>,
): boolean {
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const id = ids[i]!;
    if (!id.startsWith(MARKER)) continue;
    const found = compactionOf(entries.get(id));
    if (found !== null) return found.status === "started";
  }
  return false;
}

/** The view's pick: whether the conversation is being condensed now. */
export const condensingPick = (v: StreamView | undefined): boolean =>
  v !== undefined && condensingIn(v.ids, v.entries);

/** The lawyer's /compact: its note, the words after it ("" for none); null for any other question. */
export function condenseCommand(text: string): { note: string } | null {
  const found = /^\s*\/compact(?:\s+([\s\S]*))?$/u.exec(text);
  if (found === null) return null;
  return { note: (found[1] ?? "").trim() };
}

/** Whether an exchange's rows after its question are nothing but condensing: compaction markers, and the turn's step
 * when it ended with no failure. A /compact that answered with words, a step, or a failure draws as any exchange. */
export function onlyCondensing(rest: readonly (ViewEntry | undefined)[]): boolean {
  let marked = false;
  for (const entry of rest) {
    if (compactionOf(entry) !== null) {
      marked = true;
      continue;
    }
    const step = entry?.step;
    if (step === undefined || step.failure !== undefined || step.files.length > 0) return false;
  }
  // a /compact sent and not yet started: its line says it is condensing. One that ended with no compaction at all
  // draws as any exchange, which says what it did
  return marked || rest.length === 0;
}

/** The agent's commands for the `/` menu, its /compact in plain words and with no input hint (the agent's speaks of
 * "summarization instructions"); every other command as the agent gives it. The same list while nothing changes. */
export function plainCommands(
  commands: readonly SlashCommand[],
  lang: Lang,
): readonly SlashCommand[] {
  if (!commands.some((c) => c.name === COMPACT)) return commands;
  return commands.map((c) =>
    c.name === COMPACT
      ? {
          name: c.name,
          description: th(lang, "Condense the conversation so far, to leave room to keep going"),
        }
      : c,
  );
}

/** The note of an exchange that is a /compact and nothing else ("" for none), or null for any other exchange. */
export function useCondenseNote(
  ids: readonly EntryId[],
  asked: boolean,
  stream: StreamId,
  paged: ReadonlyMap<EntryId, ViewEntry>,
): string | null {
  const pick = useMemo(
    () =>
      (v: StreamView | undefined): string | null => {
        const first = ids[0];
        if (!asked || first === undefined) return null;
        const get = (id: EntryId) => v?.entries.get(id) ?? paged.get(id);
        const question = get(first)?.user_message;
        if (question === undefined) return null;
        const command = condenseCommand(questionText(first, question, v?.texts));
        if (command === null || !onlyCondensing(ids.slice(1).map(get))) return null;
        return command.note;
      },
    [ids, asked, paged],
  );
  return useStreamPart(useViewStore(), stream, pick);
}
