// What the Word preview (word-view.tsx) takes, for the one who binds it. It imports nothing from the transport or the
// host: everything comes in as these props and goes out as their callbacks. The names follow the document tab's own
// (room/preview/view.ts) where it has one: `marks`, `hand`, `onMark`, `kept`, `onKeep`.
import type { MarkAsk } from "./render/marks.ts";
import type { ShownChange, ShownThread } from "./render/shown.ts";

export type { ShownChange, ShownThread };

/** Where changes can be decided: bind them to revisions.ts's Revisions: decide(shown, …), undo(),
 * s.last, s.sending and s.locked !== null; its lock dialog (WordLockDialog) is the binder's to show, as
 * changes-pane.tsx shows it. */
/** What a write came to, as the tab knows it: written; refused by the host (its sentence comes through `refused`);
 * refused because the file changed after it was drawn ("changed": nothing written, and the page shows the file as it
 * is once it comes in; the view says so, never "Try again"); cancelled by the lawyer (the lock dialog's Cancel); or
 * never sent (the list not read yet, nothing to name, a newer file on its way). The view says a write was done, and
 * clears a reply's words, only on "done"; a call that returns nothing is taken as no news, and the view says nothing
 * of it. A call that rejects is a failure a second try may get past, and the comment card says "Try again". */
export type WordOutcome = "done" | "refused" | "changed" | "unlike" | "cancelled" | "not-sent";

/** Every write also carries `drawn`: the `version` string the document on screen was loaded with (the identity of
 * the bytes the change and comment ids came from), so the tab can refuse a write whose ids belong to other bytes.
 * From the moment a newer `version` comes in until its document is drawn, the view sends no write at all. */
export type WordReviewProps = {
  /** Each change as the page shows it at the press (render/shown.ts): the host decides only where the file lists
   * exactly that, and answers "unlike" otherwise, when the page draws the file again. */
  accept: (shown: readonly ShownChange[], drawn: string) => void | Promise<WordOutcome>;
  reject: (shown: readonly ShownChange[], drawn: string) => void | Promise<WordOutcome>;
  /** Every change of a set as the page shows it: everyone's, or, filtered, `only`'s ("Accept all 3 from Asha Rao").
   * The host refuses it unless it is the whole set in the file. */
  acceptAll: (
    shown: readonly ShownChange[],
    only: string | null,
    drawn: string,
  ) => void | Promise<WordOutcome>;
  undo: () => void;
  /** The latest decision Undo can take back, or null. The bar stays up while there is one, so Undo can be reached
   * after the last change is decided. */
  decided: "accept" | "reject" | null;
  /** A decision is on its way. */
  busy: boolean;
  /** Word holds the file. */
  held: boolean;
  /** The host refused the latest decision: its sentence, already in the lawyer's language, and the way on, if any
   * (Try again, Open in Word). The bar shows it in place of what the decision would have said; null when none. */
  refused?: { sentence: string; way?: { label: string; onPress: () => void } } | null;
};

/** Where the host can write comment threads: each call names the thread by its first comment's w:id and says what
 * the page shows of it (render/shown.ts's ShownThread), which the host checks against the file before it writes. */
export type WordCommentProps = {
  reply: (
    id: string,
    text: string,
    shown: ShownThread,
    drawn: string,
  ) => Promise<void | WordOutcome> | void;
  resolve: (id: string, shown: ShownThread, drawn: string) => Promise<void | WordOutcome> | void;
  reopen: (id: string, shown: ShownThread, drawn: string) => Promise<void | WordOutcome> | void;
  /** The latest write Undo can take back, by its thread, and how to take it back; absent where the tab can't. */
  undoable?: { id: string; act: "reply" | "resolve" | "reopen" } | null;
  undo?: () => Promise<void | WordOutcome> | void;
  /** A call is on its way. */
  busy: boolean;
  /** Word holds the file: nothing can be written until it lets go. */
  held: boolean;
};

export type WordViewProps = {
  /** The file's name, as the sentences say it. */
  name: string;
  /** The file's bytes. Called again, with a new signal, whenever `version` changes; a rejection that is not the
   * signal's abort says "Clauseo couldn't open this file." with Try again. */
  load: (signal: AbortSignal) => Promise<ArrayBuffer>;
  /** Any string that changes when the file changed on disk (the agent's edit, an accept or a reject, a save from
   * Word). The page then reloads in place, keeps its place, and drops what the review bar last said. */
  version: string;
  /** Over the whole window: the view itself then stands over the window (fixed, as the PDF view does), its bar clear
   * of the Mac's window buttons; the binder wraps nothing. onExpand, onCollapse: the two ways in and out (Escape
   * collapses). */
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  /** What the Documents line's press did before; the bar's Open in Word and every failure offer it. */
  onOpenInWord: () => void;
  /** Where a press asked the file to open: { change: "first" } (the Changes view, at the first change), or { words }
   * (the words an answer named, marked in the relied tone when found, else the page opens where it was). Applied
   * every time a new object comes in, so a second link into an open tab goes there too. */
  openAt?: { change: "first" } | { words: string } | null;
  /** The host's list of changes as each Revision's `ids` (revisions.ts's RevisionsView.list), when it has been read.
   * A decision then names every id of each host revision the change touches. Without it the view names the change's
   * own ids, grouped as the host groups them (docx/changes.ts). */
  revisions?: readonly (readonly number[])[] | null;
  /** Null where changes can't be decided here. */
  review?: WordReviewProps | null;
  /** The author Clauseo's own changes carry, so they take the court-yellow bar. */
  clauseoAuthor?: string | null;
  /** Ask about this, with the selected words as they read in the view in front; without it (no composer to take a
   * quote) a selection offers Copy alone. */
  onAsk?: (words: string) => void;
  /** A link to the web pressed in the document; without it such links are drawn as plain words, never as something
   * to press. `label` is the text
   * the lawyer sees on the link (all its words in the view in front, trimmed, never cut: a prefix of a long label can
   * name a place its end contradicts), so the app can ask before opening a link whose words name another place than
   * it goes to; a check that cannot read that many asks. */
  onOpenLink?: (url: string, label?: string) => void;
  /** The `version` the document now on screen was loaded with, told once it is drawn (not when its bytes come in):
   * the identity every write carries as `drawn`. */
  onDrawn?: (version: string) => void;
  /** A write of this tab's went in and the file it left is not the one drawn yet (what it left is not the drawn
   * bytes' hash): nothing is sent until it is, so a second press waits for the redraw instead of going out against
   * the bytes before the write and being refused. Left out, the view waits on its own after any write it saw done,
   * until the next file is drawn. */
  redrawing?: boolean;
  /** Where the host can write comment threads (word-thread.tsx); without it the threads are read only. Each call names
   * the thread by its first comment's w:id in word/comments.xml, as the file writes it ("0", "11"): a reply answers
   * that comment, Resolve and Reopen set that thread's done flag (commentsExtended's w15:done on its paragraph). A
   * returned promise that rejects shows a sentence under the thread. */
  comments?: WordCommentProps | null;
  /** Numbered marks over quoted words, [{ n, words }] (an answer's links into the file, numbered as the answer numbers
   * them; a page, where one comes, is a PDF's and is not read here). Each is found in the view in front, loosely
   * (curly and straight quotes, dashes, spaces and line breaks alike), painted in the relied tone with its number in
   * the margin; one that isn't found draws nothing. Marks never touch the file and never count as changes. */
  marks?: readonly MarkAsk[];
  /** The mark in hand: drawn stronger and brought into view each time it changes. */
  hand?: number | null;
  /** A mark's number pressed. */
  onMark?: (n: number) => void;
  /** The place the view last reported through onKeep, to start from when it mounts again (a tab put away comes back
   * where it was: its view, zoom and scroll); null or absent the first time. The shape is the view's own. */
  kept?: unknown;
  onKeep?: (place: unknown) => void;
};
