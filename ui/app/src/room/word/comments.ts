// A Word file's comment threads written from its preview (decision record 0068): a reply under the lawyer's name, a
// resolve or a reopen, each `write_comment` naming the comment by Word's id (`w:id`, the id the preview reads) and the
// version of the exact bytes the preview drew that id from (the hash of the document on screen), so the host refuses
// (`word.revisions_stale`) a write whose comment belongs to other bytes, whatever list was read since. Every act
// answers what it came to (revisions.ts's Outcome), never a quiet success: "done" once written; "not-sent" when there
// was nothing to name it by or a write was on its way; a refusal rejects, for the preview to say under the thread. A
// file Word holds opens the lock's dialog and the act waits on it: Try again sends it again with the same version, so a
// file changed meanwhile is refused, not written; Cancel answers "cancelled"; a Try again refused for another reason
// closes the dialog and rejects. The latest write can be undone (`undo_word_edit`) while the file is still what it
// left. After each write the list is read again. Not a component: the Word tab binds it to the view's `comments`.
import { toHostError, type HostTransport } from "../../transport/host-transport.ts";
import type {
  CheckpointId,
  DocVersion,
  HostError,
  MatterId,
  ShownThread,
} from "../../transport/protocol.ts";
import { outcomeOf, type Outcome, type Revisions } from "./revisions.ts";

/** The lock's code, as the decision's path names it. */
const LOCKED = "matter.file_locked";

type Act = "resolve" | "reopen" | { reply: { text: string } };

/** The latest write Undo takes back: its thread, what it was, its `before`, and the bytes it left, as the host
 * answered them. */
export type Written = {
  id: string;
  act: "reply" | "resolve" | "reopen";
  before: CheckpointId;
  left: DocVersion;
};

export type CommentsView = {
  /** A write is on its way. */
  busy: boolean;
  /** Word holds the file: the lock's dialog is open. */
  held: boolean;
  /** The lock dialog's Try again is on its way: its answer, not a Cancel, is the write's outcome. */
  retrying: boolean;
  /** The last write's refusal, by its code, while it stands. */
  refused: string | null;
  /** The latest write, while Undo can take it back. */
  last: Written | null;
  /** The latest write went in but no version was kept after it: Versions won't list it, nothing undoes it. */
  unversioned: boolean;
};

const START: CommentsView = {
  busy: false,
  held: false,
  retrying: false,
  refused: null,
  last: null,
  unversioned: false,
};

/** A write the lock held back, and its caller's answer. */
type Waiting = {
  id: string;
  act: Act;
  shown: ShownThread;
  version: DocVersion;
  resolve: (outcome: Outcome) => void;
  reject: (error: HostError) => void;
};

const actName = (act: Act): Written["act"] => (typeof act === "string" ? act : "reply");

export class CommentWrites {
  #view: CommentsView = START;
  #listeners = new Set<() => void>();
  #waiting: Waiting | null = null;
  readonly #transport: HostTransport;
  readonly #matter: MatterId;
  readonly #path: string;
  readonly #revisions: Revisions;

  constructor(transport: HostTransport, matter: MatterId, path: string, revisions: Revisions) {
    this.#transport = transport;
    this.#matter = matter;
    this.#path = path;
    this.#revisions = revisions;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  view = (): CommentsView => this.#view;

  #set(next: Partial<CommentsView>): void {
    this.#view = { ...this.#view, ...next };
    for (const listener of this.#listeners) listener();
  }

  /** A reply to comment `id`, its thread as `shown` (the host writes only where the file lists that thread for it),
   * named from the bytes `version` (the document on screen's hash; null: none known). */
  reply(
    id: string,
    text: string,
    shown: ShownThread,
    version: DocVersion | null,
  ): Promise<Outcome> {
    return this.#write(id, { reply: { text } }, shown, version);
  }

  resolve(id: string, shown: ShownThread, version: DocVersion | null): Promise<Outcome> {
    return this.#write(id, "resolve", shown, version);
  }

  reopen(id: string, shown: ShownThread, version: DocVersion | null): Promise<Outcome> {
    return this.#write(id, "reopen", shown, version);
  }

  /** The lock dialog's Cancel: the write held back comes to nothing. Not while its Try again is on its way: that
   * answer is the write's outcome (the dialog's keys wait for it too). */
  closeLock(): void {
    if (this.#view.retrying) return;
    const waiting = this.#waiting;
    this.#waiting = null;
    this.#set({ held: false });
    waiting?.resolve("cancelled");
  }

  /** The lock dialog's Try again: the write Word held the file against, sent again with the version it was named
   * from, so a file changed meanwhile is refused. Its answer goes to the act that first asked. */
  async again(): Promise<void> {
    const waiting = this.#waiting;
    if (waiting === null || this.#view.busy) return;
    this.#set({ retrying: true });
    try {
      const outcome = await this.#send(waiting.id, waiting.act, waiting.shown, waiting.version);
      if (outcome === "held") return;
      this.#waiting = null;
      waiting.resolve(outcome);
    } catch (error) {
      this.#waiting = null;
      waiting.reject(toHostError(error));
    } finally {
      this.#set({ retrying: false });
    }
  }

  async #write(
    id: string,
    act: Act,
    shown: ShownThread,
    version: DocVersion | null,
  ): Promise<Outcome> {
    const comment = Number(id);
    if (this.#view.busy || this.#waiting !== null || version === null) return "not-sent";
    if (!Number.isSafeInteger(comment) || comment < 0 || String(comment) !== id) return "not-sent";
    // the act waits on the lock's dialog from the moment Word is found holding the file, before the list is read
    // again: a Cancel pressed while that read runs answers it
    let resolve: (outcome: Outcome) => void = () => {};
    let reject: (error: HostError) => void = () => {};
    const held = new Promise<Outcome>((done, failed) => {
      resolve = done;
      reject = failed;
    });
    const outcome = await this.#send(id, act, shown, version, () => {
      this.#waiting = { id, act, shown, version, resolve, reject };
    });
    return outcome === "held" ? held : outcome;
  }

  /** One `write_comment`; "held" when Word holds the file (the dialog opens); "changed" or "refused" for the host's
   * other refusals, as outcomeOf says; throws a failure a second try may get past. */
  async #send(
    id: string,
    act: Act,
    shown: ShownThread,
    version: DocVersion,
    onHeld: () => void = () => {},
  ): Promise<Outcome | "held"> {
    this.#set({ busy: true, refused: null });
    try {
      const outcome = await this.#transport.dispatch({
        command_id: crypto.randomUUID(),
        command: {
          write_comment: {
            matter: this.#matter,
            path: this.#path,
            version,
            comment: Number(id),
            act,
            shown,
          },
        },
      });
      if (typeof outcome !== "object" || outcome.comment_written === undefined)
        throw {
          code: "internal",
          message: "write_comment answered something else",
          retryable: false,
        };
      const { before, checkpoint, left } = outcome.comment_written;
      const unversioned = checkpoint == null;
      this.#set({
        held: false,
        unversioned,
        last: unversioned ? null : { id, act: actName(act), before, left },
      });
      return "done";
    } catch (error) {
      const refused = toHostError(error);
      if (refused.code === LOCKED) {
        onHeld();
        this.#set({ held: true });
        return "held";
      }
      this.#set({ held: false, refused: refused.code });
      const outcome = outcomeOf(refused);
      if (outcome === null) throw refused;
      return outcome;
    } finally {
      // the file as it is now, read before a press may go again: one made while the list is read again would name
      // the bytes from before this write
      try {
        await this.#revisions.read();
      } finally {
        this.#set({ busy: false });
      }
    }
  }

  /** Takes the latest write back, only while the file is still what it left (the host refuses otherwise). */
  async undo(): Promise<Outcome> {
    const last = this.#view.last;
    if (last === null || this.#view.busy) return "not-sent";
    this.#set({ busy: true, refused: null });
    try {
      await this.#transport.dispatch({
        command_id: crypto.randomUUID(),
        command: {
          undo_word_edit: {
            matter: this.#matter,
            path: this.#path,
            before: last.before,
            left: last.left,
          },
        },
      });
      this.#set({ last: null });
      return "done";
    } catch (error) {
      const refused = toHostError(error);
      this.#set({ refused: refused.code });
      const outcome = outcomeOf(refused);
      if (outcome === null) throw refused;
      return outcome;
    } finally {
      try {
        await this.#revisions.read();
      } finally {
        this.#set({ busy: false });
      }
    }
  }
}
