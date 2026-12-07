// A .docx's tracked changes, read and decided through the host: list_revisions reads them, decide_revisions accepts or
// rejects the ones named, each as it was shown, against the bytes the view drew them from, and the latest decision is undone
// (undo_word_edit) only while the file is still what it left. Every send carries a
// command id of its own, so Try again is a new command. After each decision and undo the list is read again: the
// decided changes leave it. A file Word holds asks for the lock's dialog, whose Try again sends the same decision; every
// refused decision or undo reads the list again; a failed edit offers Try again. Not a component: the panel
// (changes-pane.tsx) reads it with useSyncExternalStore.
import { internalError, toHostError, type HostTransport } from "../../transport/host-transport.ts";
import type {
  CheckpointId,
  DocVersion,
  HostError,
  HostQuery,
  MatterId,
  QueryResult,
  Revision,
  RevisionDecision,
  RevisionList,
  ShownChange,
  WholeSet,
} from "../../transport/protocol.ts";
import { cutShown } from "../preview/word/render/shown.ts";

/** A decision as sent: each change as it was shown (its ids, kind, author, part and words: the host decides only where
 * the file lists exactly that, decision record 0068), Accept all's set where it is one, accept or reject, and the
 * version of the bytes they were shown from. */
export type Decision = {
  shown: readonly ShownChange[];
  whole: WholeSet | null;
  decision: RevisionDecision;
  version: DocVersion;
};

/** The listed changes holding any of `ids`, as the list shows them: what the tracked-changes list sends. */
export const shownOfList = (list: readonly Revision[], ids: readonly number[]): ShownChange[] =>
  list
    .filter((r) => r.ids.some((id) => ids.includes(id)))
    .map((r) => ({
      ids: [...r.ids],
      kind: r.kind,
      author: cutShown(r.author),
      ...(r.place !== undefined && { place: r.place }),
      text: cutShown(r.text ?? ""),
    }));

/**
 * The latest decision the host wrote: the checkpoint before it (Undo restores the file from it), when, and the version
 * of the list read right after it (null until that read).
 */
export type Decided = {
  before: CheckpointId;
  decision: RevisionDecision;
  at: number;
  version: DocVersion | null;
};

export type RevisionsView = {
  /** The list as last read; null before it is read and while the host can't read it. */
  list: RevisionList | null;
  /** When it was read: the "now" its changes' times are told against ("Today, 3:42 pm"). */
  readAt: number;
  /** list_revisions' refusal, by its code, while the list can't be read. */
  unread: string | null;
  /** A decision or an undo is on its way. */
  sending: boolean;
  /** What the last decision or undo was refused with (its code, and the files, refusal and write failure
   * matter.file_refused's and matter.file_write_failed's lines name), and the decision Try again sends again, where it
   * offers one. */
  refused: (Refused & { again: Decision | null; undo?: true }) | null;
  /** The decision a file Word holds kept back: the lock's dialog is open while it is set. */
  locked: Decision | null;
  /** The dialog's act, kept past its closing, so its words don't change as it fades. */
  lockAct: RevisionDecision;
  /** The latest decision, while Undo can take it back here. */
  last: Decided | null;
};

const START: RevisionsView = {
  list: null,
  readAt: 0,
  unread: null,
  sending: false,
  refused: null,
  locked: null,
  lockAct: "accept",
  last: null,
};

/** The latest decision as a read of `version` leaves it: the read after it records the version, and a later read of
 * another version means the file changed after it, so Undo would undo more than it. */
function seen(last: Decided, version: DocVersion): Decided | null {
  if (last.version === null) return { ...last, version };
  return last.version === version ? last : null;
}

const LOCKED = "matter.file_locked";
/** The code whose words say a write went in but no version of it was kept (Versions won't list it, nothing undoes
 * it): the matter's checkpoint failure's. */
export const UNVERSIONED = "matter.checkpoint_failed";
const EDIT_FAILED = "word.edit_failed";

type Refused = Pick<HostError, "code" | "files" | "refusal" | "write_failure">;
/** A refusal as the panel's line reads it: its code, and the files, refusal and write failure it names. */
const refusedOf = ({ code, files, refusal, write_failure }: HostError): Refused => ({
  code,
  ...(files && { files }),
  ...(refusal && { refusal }),
  ...(write_failure && { write_failure }),
});

type ListRevisionsQuery = Extract<HostQuery, { list_revisions: unknown }>;

/** One file's tracked changes, in document order. */
export async function listRevisions(
  transport: HostTransport,
  matter: MatterId,
  path: string,
): Promise<RevisionList> {
  const query: ListRevisionsQuery = { list_revisions: { matter, path } };
  const answer: QueryResult = await transport.query(query);
  if (typeof answer !== "object" || !("revisions" in answer) || answer.revisions === undefined)
    throw internalError("list_revisions answered something else");
  return answer.revisions;
}

/** What a write came to (the Word view's WordOutcome): written; refused by the host for good (its line says why);
 * refused because the file is no longer the bytes drawn ("changed": the view says so itself); cancelled at the lock's
 * dialog; or never sent (no version to name, nothing to name, or one already on its way). A failure a second try may
 * get past (the edit failed, the folder didn't answer) is no outcome: the call rejects with it. */
export type Outcome = "done" | "refused" | "changed" | "unlike" | "cancelled" | "not-sent";

/** The host's refusal of a write named from bytes the file no longer is. */
export const STALE = "word.revisions_stale";

/** The host's refusal of a write whose changes or thread the file does not list as the page showed them. */
export const NOT_AS_SHOWN = "word.not_as_shown";

/** What a host refusal makes of a write: "changed" when the file is not the bytes drawn, "unlike" when what was shown
 * is not what the file lists (the page draws it again), "refused" when a second try would meet the same refusal;
 * null when one may not (the caller rejects with it). */
export const outcomeOf = (refused: HostError): "changed" | "unlike" | "refused" | null =>
  refused.code === STALE
    ? "changed"
    : refused.code === NOT_AS_SHOWN
      ? "unlike"
      : refused.retryable
        ? null
        : "refused";

/** One panel's tracked changes: its file's list, its sends and what they came back with. */
export class Revisions {
  #view: RevisionsView = START;
  #listeners = new Set<() => void>();
  // a closed panel's answers change nothing; StrictMode's second mount opens it again
  #open = false;
  /** The latest read asked for: an earlier read that answers after it changes nothing. */
  #reads = 0;
  /** The outcome a decision Word held the file against waits on, until Try again or Cancel. */
  #waiting: { resolve: (outcome: Outcome) => void; reject: (error: HostError) => void } | null =
    null;

  private readonly transport: HostTransport;
  private readonly matter: MatterId;
  private readonly path: string;

  constructor(transport: HostTransport, matter: MatterId, path: string) {
    this.transport = transport;
    this.matter = matter;
    this.path = path;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  view = (): RevisionsView => this.#view;

  /** Reads the list as the panel opens; the returned stop closes it. */
  start(): () => void {
    this.#open = true;
    void this.read();
    return () => {
      this.#open = false;
    };
  }

  #set(next: Partial<RevisionsView>): void {
    if (!this.#open) return;
    this.#view = { ...this.#view, ...next };
    for (const listener of this.#listeners) listener();
  }

  /** Reads the list again; a refusal leaves no list and its code. Of reads that overlap, the latest asked wins. */
  async read(): Promise<void> {
    const asked = ++this.#reads;
    try {
      const list = await listRevisions(this.transport, this.matter, this.path);
      if (asked !== this.#reads) return;
      const { last } = this.#view;
      this.#set({
        list,
        readAt: Date.now(),
        unread: null,
        last: last === null ? null : seen(last, list.version),
      });
    } catch (error) {
      if (asked !== this.#reads) return;
      // the file is not known: an Undo offered now could not be shown to hold, so it goes too
      this.#set({ list: null, unread: toHostError(error).code, last: null });
    }
  }

  /** Accepts or rejects these changes, as shown from the file's bytes `version` (the hash of the document on screen,
   * or the list's own where the list is what is shown): the host refuses them when the file is not those bytes, or
   * does not list them as shown. `whole`: Accept all's set, which the host refuses unless it is exactly what was
   * shown. Any number of ids: the host gives stetdoc a bounded number an edit. */
  decide(
    shown: readonly ShownChange[],
    decision: RevisionDecision,
    version: DocVersion | null,
    whole: WholeSet | null = null,
  ): Promise<Outcome> {
    if (version === null || shown.length === 0 || this.#view.sending)
      return Promise.resolve("not-sent");
    // a failed edit's press still waiting on its Try again is let go: the lawyer decided something else
    if (this.#view.locked === null) this.#settle("cancelled");
    return this.#send({ shown, whole, decision, version });
  }

  /** The failed edit's Try again, or the lock dialog's: the same decision, with the same version, as a new command. */
  again(): void {
    const decision = this.#view.locked ?? this.#view.refused?.again ?? null;
    // a failure a second try may pass is shown with its own Try again (refused.again)
    if (decision !== null) void this.#send(decision).catch(() => {});
  }

  /** The lock dialog's Cancel: the decision held back comes to nothing. Not while its Try again is on its way: that
   * answer is the decision's outcome (the dialog's keys wait for it too). */
  closeLock(): void {
    if (this.#view.sending) return;
    this.#set({ locked: null });
    this.#settle("cancelled");
  }

  /** Answers the decision waiting on the lock, if one is: its outcome, or the failure it met. */
  #settle(outcome: Outcome | { failed: HostError }): void {
    const waiting = this.#waiting;
    this.#waiting = null;
    if (typeof outcome === "string") waiting?.resolve(outcome);
    else waiting?.reject(outcome.failed);
  }

  /** The latest send: only it clears `sending`, so an earlier send's late reread never re-enables the lock dialog's
   * keys while a Try again sent since is on its way. */
  #sends = 0;

  /** `sending` off, if `mine` is still the latest send. */
  #done(mine: number): void {
    if (mine === this.#sends) this.#set({ sending: false });
  }

  async #send(d: Decision): Promise<Outcome> {
    if (this.#view.sending) return "not-sent";
    const mine = ++this.#sends;
    this.#set({ sending: true, refused: null });
    let outcome: Outcome | { failed: HostError } = "refused";
    try {
      const answer = await this.transport.dispatch({
        command_id: crypto.randomUUID(),
        command: {
          decide_revisions: {
            matter: this.matter,
            path: this.path,
            version: d.version,
            shown: [...d.shown],
            ...(d.whole !== null && { whole: d.whole }),
            decision: d.decision,
          },
        },
      });
      if (typeof answer !== "object" || answer.revisions_decided === undefined)
        throw internalError("decide_revisions answered something else");
      const { before, checkpoint, left } = answer.revisions_decided;
      // written, but with no version kept after it: Versions won't list it and the line says it can't be undone
      this.#set(
        checkpoint == null
          ? { locked: null, last: null, refused: { code: UNVERSIONED, again: null } }
          : { locked: null, last: { before, decision: d.decision, at: Date.now(), version: left } },
      );
      outcome = "done";
      await this.read();
    } catch (error) {
      const refused = refusedOf(toHostError(error));
      const { code } = refused;
      if (code === LOCKED || code === EDIT_FAILED) {
        this.#set(
          code === LOCKED
            ? { locked: d, lockAct: d.decision }
            : { locked: null, refused: { ...refused, again: d } },
        );
        // the first press's outcome waits on its Try again (the lock dialog's, or the bar's after a failed edit), or
        // on Cancel; a Try again that meets the same again leaves it waiting
        const held =
          this.#waiting === null
            ? new Promise<Outcome>((resolve, reject) => {
                this.#waiting = { resolve, reject };
              })
            : Promise.resolve<Outcome>("not-sent");
        // the list read again before a press may go again: one made meanwhile would name the bytes listed before
        await this.read();
        this.#done(mine);
        return held;
      }
      this.#set({ locked: null, refused: { ...refused, again: null } });
      outcome = outcomeOf(toHostError(error)) ?? { failed: toHostError(error) };
      // whatever refused it, the panel shows the list as the file is now
      await this.read();
    } finally {
      this.#done(mine);
    }
    this.#settle(outcome);
    if (typeof outcome !== "string") throw outcome.failed;
    return outcome;
  }

  /** Takes the latest decision back: the file as it was just before it, only while the file is still what the
   * decision left (the host refuses otherwise, and writes nothing); then the list again. */
  async undo(): Promise<Outcome> {
    const { last, sending } = this.#view;
    if (last === null || sending) return "not-sent";
    // what the decision left, as the host answered it: an Undo of a file changed since is refused there
    const left = last.version;
    if (left === null) return "not-sent";
    const mine = ++this.#sends;
    this.#set({ sending: true, refused: null });
    try {
      await this.transport.dispatch({
        command_id: crypto.randomUUID(),
        command: {
          undo_word_edit: { matter: this.matter, path: this.path, before: last.before, left },
        },
      });
      this.#set({ last: null });
      await this.read();
      return "done";
    } catch (error) {
      const refused = toHostError(error);
      this.#set({ refused: { ...refusedOf(refused), again: null, undo: true } });
      await this.read();
      const outcome = outcomeOf(refused);
      if (outcome === null) throw refused;
      return outcome;
    } finally {
      this.#done(mine);
    }
  }
}
