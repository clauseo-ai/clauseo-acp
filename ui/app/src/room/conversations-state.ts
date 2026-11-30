// One visited matter's conversations as conversations.ts keeps them, and a fresh one. Apart from conversations.ts to
// keep that file under the size limit.
import type { AgentId, ErrorCode, MatterId, ThreadId, Timestamp } from "../transport/protocol.ts";
import type { DraftPicks } from "./conversations-agents.ts";
import type { ConversationsView, Known } from "./conversations-view.ts";
import type { ThreadsChanged } from "./host-next.ts";

/** Each visited matter's conversations, kept while the room lives. */
export type MatterState = {
  matter: MatterId;
  threads: Map<ThreadId, Known>;
  /** Threads known to the room by a key other than their id. */
  keys: Map<ThreadId, string>;
  /** The draft: its key, whether its row shows (New conversation was pressed), the plan chosen for it, and the model
   * and effort picked for each plan. */
  draft: { key: string; shown: boolean; chosen: AgentId | null; picks?: DraftPicks } | null;
  /** The conversation open, by key; null before the matter is first opened. */
  open: string | null;
  /** The key that stands for what opens before the list says what that is: the thread to reopen, or a draft. */
  pending: string | null;
  phase: ConversationsView["phase"];
  refused: ErrorCode | null;
  /** The refused list's error, for a first send that can't go without it. */
  refusal: unknown;
  /** The list read in flight, for a first send while it loads. */
  listing: Promise<void> | null;
  ticket: number;
  /** Each thread a threads_changed told of (upserted or removed), by the count of changes heard when it did: a list
   * answer travels apart from the app feed, so one asked before that change may land after it, and the change stands. */
  heard: Map<ThreadId, number>;
  /** How many partial threads_changed this matter has heard. */
  heardN: number;
  /** Threads given a rename by this room: one each. */
  renamed: Set<ThreadId>;
  /** A name the lawyer typed (Rename), by thread, until the thread's header says it: a header or a list row from
   * before the rename never puts the old name back meanwhile. */
  typed: Map<ThreadId, string>;
  /** A rename the host refused, by thread: the code, said on the row until the next rename of it. */
  renameRefused: Map<ThreadId, string>;
  /** The renames the host hasn't answered yet, by thread: the latest attempt's number, and what a refusal of it puts
   * back (whether the thread was renamed, and its title, before the first of them, or after the last one the host
   * took). An earlier attempt's answer never speaks for a later one. */
  renaming: Map<
    ThreadId,
    { attempt: number; base: { renamed: boolean; title: string | undefined } }
  >;
  /** H13: threads this room retried, with the thread and the time of the question they came from. */
  retried: Map<ThreadId, { from: ThreadId; at: Timestamp }>;
  /** Threads this room made (create_thread, retry_from): a list read that started before one was made still keeps it. */
  made: Set<ThreadId>;
  /** Threads this room made whose first question the host hasn't accepted yet (send_prompt refused): left with
   * nothing typed, they are archived, so no empty thread stays on the list. */
  unsent: Set<ThreadId>;
  /** A thread opened with its summary (Find's archived result) that the host's list leaves out: kept among the
   * threads, over the list's reads, while it is the one open. */
  kept: Known | null;
};

/** A matter visited for the first time: nothing open yet, its list on its way. */
export const freshState = (matter: MatterId): MatterState => ({
  matter,
  threads: new Map(),
  keys: new Map(),
  draft: null,
  open: null,
  pending: null,
  phase: "loading",
  refused: null,
  refusal: null,
  listing: null,
  ticket: 0,
  heard: new Map(),
  heardN: 0,
  renamed: new Set(),
  typed: new Map(),
  renameRefused: new Map(),
  renaming: new Map(),
  retried: new Map(),
  made: new Set(),
  unsent: new Set(),
  kept: null,
});

/** A list read (`listed`) that was asked when `since` changes had been heard: each thread a later threads_changed told
 * of keeps what it said (or stays gone), as that change is newer than the answer. */
export function keepHeard(m: MatterState, listed: Map<ThreadId, Known>, since: number): void {
  for (const [thread, n] of m.heard) {
    if (n <= since) continue;
    const now = m.threads.get(thread);
    if (now === undefined) listed.delete(thread);
    else listed.set(thread, now);
  }
  m.heard.clear();
}

/** A list just read or heard (`threads`) keeps the thread opened with its summary, while it is still the one open; once
 * another opens it is let go. */
export function keepKept(m: MatterState, threads: Map<ThreadId, Known>): void {
  const kept = m.kept;
  if (kept === null) return;
  if (m.open !== (m.keys.get(kept.thread) ?? kept.thread)) m.kept = null;
  else if (!threads.has(kept.thread)) threads.set(kept.thread, kept);
}

/** H4's threads_changed into a visited matter's threads: a whole list, or what changed in it, each with its header
 * where the store holds its view (`withHeader`). A whole list that predates a thread this room made keeps it, as a
 * read does, and is as good as a read: one in flight is older. */
export function applyChange(
  m: MatterState,
  change: ThreadsChanged,
  withHeader: (t: Known) => Known,
): void {
  const threads = change.all ? new Map<ThreadId, Known>() : new Map(m.threads);
  for (const t of change.threads) threads.set(t.thread, withHeader(t));
  if (change.all)
    for (const made of m.made) {
      const known = m.threads.get(made);
      if (!threads.has(made) && known !== undefined) threads.set(made, known);
    }
  keepKept(m, threads);
  for (const gone of change.removed) {
    threads.delete(gone);
    m.made.delete(gone);
    m.unsent.delete(gone);
  }
  m.threads = threads;
  if (!change.all) {
    m.heardN += 1;
    for (const t of change.threads) m.heard.set(t.thread, m.heardN);
    for (const gone of change.removed) m.heard.set(gone, m.heardN);
  } else {
    // every read in flight is older and is dropped, so none needs what was heard
    m.heard.clear();
    m.ticket += 1;
    m.phase = "ready";
    m.refused = null;
  }
}
