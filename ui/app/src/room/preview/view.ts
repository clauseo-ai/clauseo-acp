// What a document tab gives the view it holds (decision record 0068). Every view (the PDF's, and the Word view when it
// joins) is a lazily loaded component that takes these plain props and nothing from the room's contexts, so the tab
// (doc-tab.tsx) holds any of them the same way. The tab keeps the view's place (`kept`, `onKeep`) while it is open, so
// a view taken off the page (a tab long out of front) comes back where it was.
import type { ComponentType } from "react";
import type { PaperReader } from "../../transport/paper-bytes.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { MatterId } from "../../transport/protocol.ts";

/** One passage an answer links in a document: its number among that answer's links into it (1 on), the page its
 * link names (a PDF's), and its words. */
export type AnswerMark = { readonly n: number; readonly page?: number; readonly words: string };

/** Where a press asked the document to open: a page (1-based), the words to mark there, or a .docx's first tracked
 * change in the Changes view. A link in an answer also brings every passage that answer links in the document
 * (`marks`), the pressed link's in hand (`hand`), and the way back to each one's sentence in the answer (`onMark`).
 * `n` changes with each press, so the same place asked twice goes there twice. */
export type OpenAt = {
  readonly n: number;
  readonly page?: number;
  readonly words?: string;
  readonly change?: "first";
  readonly marks?: readonly AnswerMark[];
  readonly hand?: number;
  readonly onMark?: (n: number) => boolean | void;
  /** The view already went there once and now mounts again (a tab put away and brought back): it starts at its kept
   * place and shows the press's marks without going to them. */
  readonly again?: boolean;
};

/** Words the lawyer chose in a document, for Ask about this: the words, and the page they stand on where the view
 * has pages. */
export type Quote = { readonly text: string; readonly page?: number };

export type DocViewProps = {
  /** The paper's bytes: its head and ranges (a PDF), or all of it (a Word document). */
  readonly reader: PaperReader;
  /** Changes when the file changes on disk (an edit, an accept, a save from Word): the view reads it again and keeps
   * its place, with nothing flashing. */
  readonly version: string;
  /** The file's name, and its path in the matter. */
  readonly name: string;
  readonly path: string;
  /** Over the whole window. */
  readonly expanded: boolean;
  readonly onExpand: () => void;
  readonly onCollapse: () => void;
  /** Opens the file with its program, as its line did before ("Open in Word", or for a PDF "Open"). */
  readonly onOpenOutside: () => void;
  /** Where to go, from the press that opened the tab; null for none. */
  readonly at: OpenAt | null;
  /** The place the view last reported, to start from when it mounts again; null the first time. The shape is the
   * view's own. */
  readonly kept: unknown;
  readonly onKeep: (place: unknown) => void;
  /** A link inside the file to the web: opens as an answer's link does (the host's confirm). */
  readonly onLinkOut: (url: string, shown: string) => void;
  /** Ask about this, with the words chosen; absent, the view offers Copy alone. */
  readonly onAsk?: (quote: Quote) => void;
  /** Opens this file's tracked changes in the papers' panel, where they are decided while the Word page reads only
   * (word-writes.ts); absent where the room has no list to show. */
  readonly onReview?: () => void;
  /** Where a .docx's tracked changes are read and decided, through the path that exists (word/revisions.ts, which
   * the Word view's chunk loads): the transport and the matter. Absent for a PDF, and where the room has no host. */
  readonly host?: { readonly transport: HostTransport; readonly matter: MatterId };
};

/** A view, as its lazy chunk's default export. */
export type DocView = ComponentType<DocViewProps>;
