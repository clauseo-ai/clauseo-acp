// A helper as the answer shows it (H1 of the helpers design, round 24): which of an answer's rows
// are the lead's and which a helper's, where a helper's card stands, what its card says. Pure;
// every view entry is read through helper-entries.ts. A helper's card stands where the step that
// launched it stood (C2's `call`; Claude's Agent step), else where its own entry arrived (ChatGPT
// has no launching step). Its steps and words leave the lead's step groups and show on its card. A
// step or words of a helper the window has no entry for stays flat, never dropped. A helper a
// helper started (ChatGPT nests) has its own small card inside its parent's.
import type { Lang } from "@clauseo/components/lib/display.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { stepLive } from "@clauseo/components/lib/words-steps-live.ts";
import type { StreamView } from "../../store/view.ts";
import type { EntryId, TextOrBlob, ViewEntry } from "../../transport/protocol.ts";
import {
  HELPER_PREFIX,
  helperEntryId,
  helperPartOf,
  type HelperEntry,
  type HelperId,
} from "./helper-entries.ts";

/** How a helper stands. H1 draws these four; H3 adds its own (waiting for the lawyer, refused) to
 * this union. An `unknown` outcome reads as stopped. The host owns every end (#1289 on main): a
 * foreground helper ends with its turn; a background one stays open when its turn ends by itself
 * and ends later on its own end frame, or stopped on a cancel, Stop, the agent's exit or the load
 * after a restart. So a helper with no outcome is working, whatever its turn's state: after its
 * turn it works in the background. */
export type HelperState = "working" | "done" | "failed" | "stopped";

export function stateOf(h: HelperEntry): HelperState {
  if (h.outcome === undefined) return "working";
  return h.outcome === "done" || h.outcome === "failed" ? h.outcome : "stopped";
}

export const settled = (s: HelperState): boolean => s !== "working";

const STEP = "step:";

/** When a helper's turn ended (its step entry's time); undefined while that turn runs. An open
 * helper of an ended turn works in the background. */
export function turnEndOf(
  h: HelperEntry,
  v: StreamView | undefined,
  paged?: ReadonlyMap<EntryId, ViewEntry>,
): number | undefined {
  const id = `${STEP}${h.turn}` as EntryId;
  const ended = paged?.get(id)?.step ?? v?.entries.get(id)?.step;
  return ended?.ts;
}

/** The answer's rows without what belongs to a helper whose entry the window has (`entryOf`: an
 * older page's or the view's), each card at its launching step's place when this answer has that
 * step, else at its own entry's. A helper a helper started stands inside its parent's card. */
export function leadRows(
  ids: readonly EntryId[],
  entryOf: (id: EntryId) => ViewEntry | undefined,
): EntryId[] {
  const known = (h: HelperId) => helperPartOf(entryOf(helperEntryId(h)))?.kind === "helper";
  const here = new Set(ids);
  // a launching step's id, to the card that takes its place
  const at = new Map<EntryId, EntryId>();
  const placed = new Set<EntryId>();
  for (const id of ids) {
    const part = helperPartOf(entryOf(id));
    if (part?.kind !== "helper") continue;
    const h = part.entry;
    if (h.parent !== undefined && known(h.parent)) continue;
    const call = h.call === undefined ? null : (`tool_call:${h.call}` as EntryId);
    if (call !== null && here.has(call) && !at.has(call)) {
      at.set(call, id);
      placed.add(id);
    }
  }
  const out: EntryId[] = [];
  for (const id of ids) {
    const card = at.get(id);
    if (card !== undefined) {
      out.push(card);
      continue;
    }
    const part = helperPartOf(entryOf(id));
    if (part === null) out.push(id);
    else if (part.kind === "helper") {
      const h = part.entry;
      if (!placed.has(id) && !(h.parent !== undefined && known(h.parent))) out.push(id);
    } else if (part.kind === "text") {
      if (!known(part.entry.helper)) out.push(id);
    } else if (part.helper === null || !known(part.helper)) out.push(id);
  }
  return out;
}

/** A helper's card: its entry, its own steps and words in order (a step that launched a helper it
 * started left out), the entry ids of the helpers it started, and when its turn ended (turnEndOf).
 * A child's card (`fold`) takes the steps and words of every helper under it and draws no cards. */
export type HelperContent = {
  readonly helper: HelperEntry | undefined;
  readonly items: readonly (readonly [EntryId, ViewEntry])[];
  readonly children: readonly EntryId[];
  readonly turnEnd: number | undefined;
};

const EMPTY: HelperContent = { helper: undefined, items: [], children: [], turnEnd: undefined };

/** Of an older page's and the view's entries, in order: `helper`'s own steps and words, and the
 * helpers it started. Any page holding a helper's step also holds its entry (C2), so a card fills
 * in as older pages load. */
function membersOf(
  helper: HelperId,
  fold: boolean,
  all: readonly EntryId[],
  entryOf: (id: EntryId) => ViewEntry | undefined,
): { items: EntryId[]; children: EntryId[] } {
  const children: EntryId[] = [];
  const calls = new Set<string>();
  const parents = new Map<HelperId, HelperId | undefined>();
  for (const id of all) {
    const part = helperPartOf(entryOf(id));
    if (part?.kind !== "helper") continue;
    parents.set(part.entry.helper, part.entry.parent);
    if (!fold && part.entry.parent === helper) {
      children.push(id);
      if (part.entry.call !== undefined) calls.add(part.entry.call);
    }
  }
  // folded: a helper under this one, at any depth, is this one's
  const mine = (h: HelperId | null): boolean => {
    if (!fold) return h === helper;
    for (let at = h ?? undefined, n = 0; at !== undefined && n < 16; n += 1) {
      if (at === helper) return true;
      at = parents.get(at);
    }
    return false;
  };
  const items = all.filter((id) => {
    const e = entryOf(id);
    const part = helperPartOf(e);
    if (part?.kind === "text") return mine(part.entry.helper);
    if (part?.kind === "step")
      return mine(part.helper) && !calls.has(e?.tool_call?.tool_call ?? "");
    return false;
  });
  return { items, children };
}

/** A pick of one helper's card content over an older page (`paged`) and the view: the same object
 * while each part of it is the same. */
export function contentPick(
  helper: HelperId,
  paged: ReadonlyMap<EntryId, ViewEntry>,
  fold = false,
) {
  let ids: readonly EntryId[] | null = null;
  let members: { items: EntryId[]; children: EntryId[] } = { items: [], children: [] };
  let last = EMPTY;
  const self = helperEntryId(helper);
  return (v: StreamView | undefined): HelperContent => {
    const entryOf = (id: EntryId) => paged.get(id) ?? v?.entries.get(id);
    if (v === undefined || v.ids !== ids) {
      ids = v?.ids ?? null;
      members = membersOf(helper, fold, [...paged.keys(), ...(v?.ids ?? [])], entryOf);
    }
    const part = helperPartOf(entryOf(self));
    const entry = part?.kind === "helper" ? part.entry : undefined;
    const turnEnd = entry === undefined ? undefined : turnEndOf(entry, v, paged);
    const items = members.items.flatMap((id) => {
      const e = entryOf(id);
      return e === undefined ? [] : [[id, e] as const];
    });
    const children = members.children;
    if (
      entry === last.helper &&
      turnEnd === last.turnEnd &&
      children.length === last.children.length &&
      children.every((c, i) => c === last.children[i]) &&
      items.length === last.items.length &&
      items.every((x, i) => x[1] === last.items[i]![1])
    )
      return last;
    last = { helper: entry, items, children, turnEnd };
    return last;
  };
}

const helperIdsOf = new WeakMap<readonly EntryId[], readonly EntryId[]>();
/** The view's helper entry ids, kept per id list. */
export function helperIds(ids: readonly EntryId[]): readonly EntryId[] {
  let found = helperIdsOf.get(ids);
  if (found === undefined) {
    found = ids.filter((id) => id.startsWith(HELPER_PREFIX));
    helperIdsOf.set(ids, found);
  }
  return found;
}

/** How many top helpers still work in the running turn: the working line waits on them. One still
 * working in the background after an older turn (turnEndOf) doesn't count: the lead is not waiting
 * on it, and its card says it works. */
export function workingHelpers(v: StreamView): number {
  let n = 0;
  for (const id of helperIds(v.ids)) {
    const part = helperPartOf(v.entries.get(id));
    if (part?.kind !== "helper") continue;
    const h = part.entry;
    if (h.parent !== undefined || h.outcome !== undefined) continue;
    if (turnEndOf(h, v) === undefined) n += 1;
  }
  return n;
}

/** The working line while the lead waits on its helpers. */
export const waitingWords = (lang: Lang, n: number): string =>
  n === 1
    ? stepLive(lang, "Waiting for a helper to finish.")
    : stepLive(lang, "Waiting for {n} helpers to finish.", { n });

/** A helper's place among the conversation's helpers, from 1, older pages first: "Helper 2" on the line of a helper
 * the agent gave no task words (ChatGPT). No helper is named by its type or its model: each is a helper, said by its
 * task. */
export function placePick(helper: HelperId, paged: ReadonlyMap<EntryId, ViewEntry>) {
  return (v: StreamView | undefined): number => {
    let n = 0;
    for (const id of [...paged.keys(), ...helperIds(v?.ids ?? [])]) {
      const part = helperPartOf(paged.get(id) ?? v?.entries.get(id));
      if (part?.kind !== "helper") continue;
      n += 1;
      if (part.entry.helper === helper) return n;
    }
    return Math.max(1, n);
  };
}

/** The most of a task a helper's line shows when the agent gave no label: one line, cut with "…" by the line. */
const TASK_ON_LINE = 160;

/** The helper types Clauseo's profile gives (crates/profile/src/subagents.rs), and the adapter's "default": a type,
 * never what a helper was asked, so never its words on a line. */
const TYPES: ReadonlySet<string> = new Set(["paper-reader", "researcher", "default", ""]);

/** What a helper was asked, as its line says it: the agent's short label, else its task on one line, else its name
 * where the name says what it does (ChatGPT's "Read documents", which gives neither), as a sentence ("case-finder":
 * "Case finder"); null with none of these, or a name that is only a type ("researcher"). */
export function taskOf(h: HelperEntry): string | null {
  if (h.label !== undefined && h.label.trim() !== "") return h.label.trim();
  const task = inlineOf(h.task);
  if (task !== null && task.trim() !== "") return cut(task, TASK_ON_LINE);
  const name = h.name.trim();
  if (TYPES.has(name.toLowerCase())) return null;
  const said = name.replace(/[-_]+/g, " ").trim();
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** A run of helpers in an answer, as its block's head says it: how many, how many still work, when the first started
 * and the last ended, and whether those still working do so in the background (their turn over). The same object
 * while each part is the same. */
export type BlockState = {
  readonly total: number;
  /** How the block's one helper stands, where it has one: its head then says how it ended. */
  readonly single: HelperState | null;
  readonly working: number;
  readonly started: number;
  readonly ended: number | undefined;
  readonly background: boolean;
};

export function blockPick(ids: readonly EntryId[], paged: ReadonlyMap<EntryId, ViewEntry>) {
  let last: BlockState | null = null;
  return (v: StreamView | undefined): BlockState => {
    let working = 0;
    let single: HelperState | null = null;
    let background = true;
    let started = Number.POSITIVE_INFINITY;
    let ended: number | undefined;
    for (const id of ids) {
      const part = helperPartOf(paged.get(id) ?? v?.entries.get(id));
      if (part?.kind !== "helper") continue;
      const h = part.entry;
      if (ids.length === 1) single = stateOf(h);
      started = Math.min(started, h.started_at);
      if (stateOf(h) === "working") {
        working += 1;
        if (turnEndOf(h, v, paged) === undefined) background = false;
      } else if (h.finished_at !== undefined) ended = Math.max(ended ?? 0, h.finished_at);
    }
    const next: BlockState = {
      total: ids.length,
      single,
      working,
      started: Number.isFinite(started) ? started : 0,
      ended: working === 0 ? ended : undefined,
      background: working > 0 && background,
    };
    if (
      last !== null &&
      last.total === next.total &&
      last.single === next.single &&
      last.working === next.working &&
      last.started === next.started &&
      last.ended === next.ended &&
      last.background === next.background
    )
      return last;
    last = next;
    return next;
  };
}

/** The block's head: "Working with 2 helpers", "Worked with a helper". */
export function blockWords(lang: Lang, b: BlockState): string {
  if (b.working > 0)
    return b.total === 1
      ? steps(lang, "Working with a helper")
      : steps(lang, "Working with {n} helpers", { n: b.total });
  return b.total === 1
    ? steps(lang, "Worked with a helper")
    : steps(lang, "Worked with {n} helpers", { n: b.total });
}

/** The block's time, on its head's right: how long it has worked, in whole minutes; once all have ended, how long it
 * took ("Took 4 min"), or for a block of one, how it ended ("Failed after 2 min", "Stopped after 1 min"); "Working in
 * the background" once the answer it works for has ended. "" once ended with no end time. */
export function blockTime(lang: Lang, b: BlockState, now: number): string {
  if (b.background) return steps(lang, "Working in the background");
  if (b.working > 0) return minutesWords(lang, now - b.started);
  if (b.ended === undefined) return "";
  const time = minutesWords(lang, b.ended - b.started);
  if (b.single === "failed") return steps(lang, "Failed after {time}", { time });
  if (b.single === "stopped") return steps(lang, "Stopped after {time}", { time });
  return steps(lang, "Took {time}", { time });
}

/** Words cut to `max` characters at a word, with "…"; whole when short. One line: whitespace one
 * space. */
export function cut(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(line);
  if (chars.length <= max) return line;
  const head = chars.slice(0, max - 1).join("");
  const at = head.lastIndexOf(" ");
  return `${(at > max * 0.6 ? head.slice(0, at) : head).trimEnd()}…`;
}

/** The note Claude's adapter puts first in what a helper cut at its turn limit reported (C2's
 * recorded run L4), and the lines it adds for the lead, not the lawyer, when the helper never
 * reported. */
const LIMIT_NOTE = /^\[Agent stopped at its turn limit[^\]\n]*\]\s*/;
const LIMIT_FOR_LEAD = /^The subagent ended without delivering a report[\s\S]*?(?:\n\s*\n|$)/;

/** What a helper reported, read for the turn limit: `limited` when the agent cut it there, and
 * `report` without the adapter's note or its lines for the lead (what the helper wrote, if any). */
export function reportOf(summary: string | null): { limited: boolean; report: string } {
  const text = (summary ?? "").trim();
  const note = LIMIT_NOTE.exec(text);
  if (note === null) return { limited: false, report: text };
  const rest = text.slice(note[0].length).trimStart();
  return { limited: true, report: rest.replace(LIMIT_FOR_LEAD, "").trim() };
}

/** A text the card can show without loading a blob: the inline one, else null. */
export const inlineOf = (t: TextOrBlob | undefined): string | null => t?.inline ?? null;

/** How long, in whole minutes: "less than a minute", "1 min", "4 min". No seconds, no ticking. */
export function minutesWords(lang: Lang, ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  return m === 0 ? steps(lang, "less than a minute") : steps(lang, "{n} min", { n: m });
}

/** The card's state on the right: "Working for 3 min" (now: the clock the card last read), "Working
 * in the background" once its turn ended (no minutes counting under a finished answer), "Took 4
 * min", "Failed after less than a minute", "Stopped after 2 min"; "" for an ended helper with no
 * end time. */
export function stateWords(
  lang: Lang,
  h: HelperEntry,
  now: number,
  turnEnd: number | undefined,
): string {
  const state = stateOf(h);
  if (state === "working")
    return turnEnd !== undefined
      ? steps(lang, "Working in the background")
      : steps(lang, "Working for {time}", { time: minutesWords(lang, now - h.started_at) });
  const end = h.finished_at;
  if (end === undefined) return "";
  const time = minutesWords(lang, end - h.started_at);
  if (state === "done") return steps(lang, "Took {time}", { time });
  if (state === "failed") return steps(lang, "Failed after {time}", { time });
  return steps(lang, "Stopped after {time}", { time });
}

/** The ms until the working line's minute next turns over, from when it started. */
export const untilNextMinute = (started: number, now: number): number =>
  60_000 - (Math.max(0, now - started) % 60_000);
