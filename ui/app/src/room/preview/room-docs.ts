// The room's documents (decision record 0068), apart from room.tsx: the press every paper's open goes through (the
// Documents list, a change note, an answer's link), the tabs it opens (doc-tabs.ts) and their panels (doc-tab.tsx),
// and what a tab does outside itself: Open with the file's program, a link to the web through the answers' host.
//
// The press is made before the pane's tab state exists, so it is one stable function for the room's life that reaches
// the tabs once they do (usePreviewPress). Ask about this puts the words chosen in the open conversation's composer as a
// quote's chip (ask-quote.ts), the reading size giving the conversation back first.
import {
  createElement,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MatterId, ThreadId } from "../../transport/protocol.ts";
import { quietly, type PreviewPress } from "../open.ts";
import type { RoomHosts } from "../room-hosts.ts";
import type { DocShown } from "../room-pane.tsx";
import type { PaneTab } from "../thread/helper-pane.ts";
import { quoteFor, useCanQuote } from "./ask-quote.ts";
import type { DocTabActs } from "./doc-tab.tsx";
import { fileOfTab, useRoomDocs, versionOf, type DocTab, type RoomDocs } from "./doc-tabs.ts";
import type { Quote } from "./view.ts";
// the tab row's look stands with the room from the first frame; a tab's panel, its view and its way to the bytes
// load the first time a document opens (doc-tab.tsx)
import "./preview.css";

const DocTabPanel = lazy(async () => ({ default: (await import("./doc-tab.tsx")).DocTabPanel }));

/** The press, stable for the room's life, and where the tabs bind to it. */
export type PreviewPressOf = {
  readonly press: PreviewPress;
  readonly bind: (to: PreviewPress) => void;
};

export function usePreviewPress(): PreviewPressOf {
  const target = useRef<PreviewPress>(() => false);
  const press = useCallback<PreviewPress>(
    (file, path, at, matter) => target.current(file, path, at, matter),
    [],
  );
  const bind = useCallback((to: PreviewPress) => {
    target.current = to;
  }, []);
  return useMemo(() => ({ press, bind }), [press, bind]);
}

export type RoomDocPane = {
  readonly docs: RoomDocs;
  /** The pane's `data-pane-tab`: "doc" for any document's tab. */
  readonly kind: string;
  /** RoomPane's props for the documents: the tab in front, the tabs as it shows them, and their close. */
  readonly pane: {
    readonly tab: PaneTab;
    readonly docs: readonly DocShown[];
    readonly onCloseDoc: (file: string) => void;
    /** The pane's tab pressed: a document's counts as the most recent in front (doc-tabs.ts's show). */
    readonly onTab: (tab: PaneTab) => void;
  };
  /** A tab's ask to show its file's tracked changes in the papers' panel (`n` counts the asks, so the same file asked
   * again shows again), and the way from that list back to the file's tab. An ask belongs to its matter: it reaches the
   * wall only while that matter is open, and the way back opens nothing in another. */
  readonly review: {
    readonly asked: {
      readonly matter: MatterId;
      readonly file: string;
      readonly path: string;
      readonly n: number;
    } | null;
    readonly toDocument: (file: string, path: string) => void;
  };
};

/** How many frames a mark's way back waits for its answer to be drawn after opening its conversation (about 4 s). */
const BACK_FRAMES = 240;

/** The documents' tabs for the room's hosts (room-hosts.ts): `tab` the pane's tab in front and `setTab` its setter,
 * `papers` the papers' toggle, which shows the pane where it is hidden. */
export function useRoomDocPane(
  hosts: RoomHosts,
  tab: PaneTab,
  setTab: (tab: PaneTab) => void,
  layout: {
    readonly papers: { readonly shown: boolean; readonly onToggle: () => void };
    /** Closes the papers' panel where it stands over the work (a narrow window); false elsewhere. */
    readonly closePane: () => boolean;
  },
  /** The open conversation, and how to open another of the matter's: a mark's number goes back to its answer's
   * conversation when another is open by then. */
  talk: {
    readonly thread: ThreadId | null;
    readonly conversations: { openThread: (matter: MatterId, thread: ThreadId) => void };
  },
): RoomDocPane {
  const { papers, closePane } = layout;
  const { conversations } = talk;
  const thread = useRef(talk.thread);
  useEffect(() => {
    thread.current = talk.thread;
  });
  const pane = useMemo(() => ({ tab, setTab }), [tab, setTab]);
  const { transport, matter, listed, answers, refusals, bind } = hosts;
  const reveal = () => {
    if (!papers.shown) papers.onToggle();
  };
  const docs = useRoomDocs(matter, pane, reveal);
  const { preview, setExpanded } = docs;
  // the way back to the conversation, from a mark's number or Ask about this: out of the reading size, and out from
  // under the papers' panel where it stands over the work
  const backToWork = useCallback(() => {
    setExpanded(null);
    closePane();
  }, [setExpanded, closePane]);
  // a window with no way to a paper's bytes (a fake transport without them, as the room's tests run it) opens papers
  // as it always did; read at the press, so a test can give its transport bytes after the room is up
  useEffect(
    () =>
      bind((file, path, at, into) => {
        if (transport.kind !== "tauri" && transport.paperBytes === undefined) return false;
        const back = at?.onMark;
        // the conversation the press was made in: a number pressed after another was opened opens it again first
        const from = thread.current;
        const where = into ?? matter;
        const shown =
          back === undefined
            ? at
            : {
                ...at,
                onMark: (n: number) => {
                  backToWork();
                  if (back(n) === true || from === null || where === null) return;
                  conversations.openThread(where, from);
                  // its answer comes on the page once the conversation is drawn: tried each frame, for a few seconds
                  let tries = 0;
                  const again = () => {
                    if (back(n) === true || ++tries > BACK_FRAMES) return;
                    requestAnimationFrame(again);
                  };
                  requestAnimationFrame(again);
                },
              };
        return preview(file, path, shown, into);
      }),
    [bind, preview, transport, backToWork, conversations, matter],
  );
  const canQuote = useCanQuote(transport);
  const { kept, keep, gone, went } = docs;
  const [asked, setAsked] = useState<RoomDocPane["review"]["asked"]>(null);
  const show = docs.show;
  const onReview = useCallback(
    (tab: DocTab) => {
      if (matter === null) return;
      setExpanded(null);
      setAsked((before) => ({ matter, file: tab.file, path: tab.path, n: (before?.n ?? 0) + 1 }));
      show("papers");
    },
    [setExpanded, show, matter],
  );
  // an ask of another matter's file reaches nothing here, and its way back opens nothing
  const askedHere = asked !== null && asked.matter === matter ? asked : null;
  const toDocument = useCallback(
    (file: string, path: string) => {
      if (askedHere !== null && askedHere.file === file) void preview(file, path);
    },
    [preview, askedHere],
  );
  const acts = useMemo<DocTabActs>(
    () => ({
      transport,
      onOpenOutside: (tab: DocTab) => {
        const opened = transport.openFile(tab.file);
        void (matter === null
          ? quietly("open_file", opened)
          : refusals.track("open", matter, opened));
      },
      onLinkOut: (url, shown) => answers.openExternal(url, shown),
      ...(matter === null
        ? {}
        : {
            host: { transport, matter },
            // offered only while a composer can take the words (one does: a quote is made of any file's path), out of the
            // reading size and the panel first, so the field takes the focus last
            ...(canQuote
              ? {
                  onAsk: (tab: DocTab, quote: Quote) => {
                    const page = quote.page === undefined ? {} : { page: quote.page };
                    // asked first: a quote no composer can take (one closed since the button showed) moves nothing,
                    // and the words stay chosen in the document
                    const put = quoteFor(transport, { path: tab.path, words: quote.text, ...page });
                    if (put === null) return;
                    backToWork();
                    put();
                  },
                }
              : {}),
          }),
      onReview,
      setExpanded,
      kept,
      keep,
      gone,
      went,
    }),
    [
      onReview,
      transport,
      matter,
      refusals,
      answers,
      setExpanded,
      kept,
      keep,
      gone,
      went,
      backToWork,
      canQuote,
    ],
  );
  const shown = useMemo(
    () =>
      docs.tabs.map((tab) => ({
        file: tab.file,
        name: tab.name,
        live: docs.live.has(tab.file),
        // a blank page where the first page will stand while the panel's chunk loads, as the panel itself draws
        // while its view's loads
        panel: createElement(
          Suspense,
          { fallback: createElement("div", { className: "dt-blank", "aria-hidden": true }) },
          createElement(DocTabPanel, {
            tab,
            version: versionOf(listed, tab.file),
            expanded: docs.expanded === tab.file,
            acts,
          }),
        ),
      })),
    [docs.tabs, docs.live, docs.expanded, listed, acts],
  );
  return {
    docs,
    kind: fileOfTab(docs.tab) === null ? docs.tab : "doc",
    pane: { tab: docs.tab, docs: shown, onCloseDoc: docs.close, onTab: docs.show },
    review: { asked: askedHere, toDocument },
  };
}
