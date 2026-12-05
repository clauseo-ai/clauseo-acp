// A Word file's comment threads written from its preview (decision record 0068): a reply under the lawyer's name, a
// resolve or a reopen, each `write_comment` naming the comment by Word's id (`w:id`, the id the preview reads) and the
// version of the file the tracked changes' list was read from (revisions.ts), so a write made from an old view of the
// file is refused (`word.revisions_stale`) rather than landing on a thread that moved. After each write the list is
// read again, and the preview's version changes with the file. A file Word holds asks for the lock's dialog, as a
// decision does, and the lock's Try again sends the same act again; any other refusal rejects the act's promise, which
// the view says as a sentence under the thread. Not a component: the Word tab binds it to the view's `comments` prop.
import { toHostError, type HostTransport } from "../../transport/host-transport.ts";
import type { CheckpointId, MatterId } from "../../transport/protocol.ts";
import type { Revisions } from "./revisions.ts";

/** The lock's code, as the decision's path names it. */
const LOCKED = "matter.file_locked";

export type CommentsView = {
  /** A write is on its way. */
  busy: boolean;
  /** Word holds the file: the lock's dialog is open. */
  held: boolean;
  /** The last write's refusal, by its code, while it stands. */
  refused: string | null;
  /** The checkpoint holding the file before the last write: Undo restores it. */
  before: CheckpointId | null;
};

type Act = "resolve" | "reopen" | { reply: { text: string } };

const START: CommentsView = { busy: false, held: false, refused: null, before: null };

export class CommentWrites {
  #view: CommentsView = START;
  #listeners = new Set<() => void>();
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

  /** The act Word held the file against, for the lock dialog's Try again. */
  #waiting: { id: string; act: Act } | null = null;

  reply(id: string, text: string): Promise<void> {
    return this.#write(id, { reply: { text } });
  }

  resolve(id: string): Promise<void> {
    return this.#write(id, "resolve");
  }

  reopen(id: string): Promise<void> {
    return this.#write(id, "reopen");
  }

  /** The lock dialog's Cancel. */
  closeLock(): void {
    this.#waiting = null;
    this.#set({ held: false });
  }

  /** The lock dialog's Try again: the act Word held the file against, sent again. */
  again(): Promise<void> {
    const waiting = this.#waiting;
    if (waiting === null) return Promise.resolve();
    return this.#write(waiting.id, waiting.act);
  }

  /** Writes `act`; rejects with the host's refusal (by its code) unless Word held the file. */
  async #write(id: string, act: Act): Promise<void> {
    const list = this.#revisions.view().list;
    const comment = Number(id);
    if (this.#view.busy || list === null || !Number.isSafeInteger(comment) || comment < 0) return;
    this.#set({ busy: true, refused: null });
    let refusal: unknown = null;
    try {
      const outcome = await this.#transport.dispatch({
        command_id: crypto.randomUUID(),
        command: {
          write_comment: {
            matter: this.#matter,
            path: this.#path,
            version: list.version,
            comment,
            act,
          },
        },
      });
      if (typeof outcome === "object" && outcome.comment_written !== undefined) {
        this.#waiting = null;
        this.#set({ held: false, before: outcome.comment_written.before });
      }
    } catch (error) {
      const refused = toHostError(error);
      if (refused.code === LOCKED) {
        this.#waiting = { id, act };
        this.#set({ held: true });
      } else {
        this.#set({ refused: refused.code });
        refusal = refused;
      }
    } finally {
      this.#set({ busy: false });
      // the file as it is now: its new version for the next write
      await this.#revisions.read();
    }
    if (refusal !== null) throw refusal;
  }
}
