// The right-hand pane's head and its parts: "Papers" and how many, over the matter's papers (paper-wall.tsx); with a
// helper opened from its line in the answer (thread/helper-pane.ts), or an interactive view put beside from its line
// (Open beside, views/beside.ts), a row of tabs, "Papers | Helper: <task> | View: <title>", and a close for the tab in
// front, which gives the pane back to the papers (with the papers in front and one other tab, the close is that tab's;
// with two, choose the tab to close). The helper's tab is a slot the thread fills (thread/helper-pane-view.tsx); the
// view's holds the view (views/view-tab.tsx). The head is quiet, on the pane's ground, as the wall's heads always were
// (wall.css).
// The papers stand in one panel, the same element with or without the tabs, and, as the view's panel, are kept on the
// page, hidden, while another tab is in front: a tab opening, closing or pressed never builds the list again (its
// folders, its tracked changes) nor the view's frame (its page's own state). The pane is "alone" with no helper and no
// view: no tabs, and the papers' panel no tab panel. Each tab keeps where the pane stood scrolled in it, the helper's by
// its entry and the view's by its name; a tab closed keeps no place. The helper's close gives the focus to the papers,
// or with none listed to the helper's line it came from; the view's close gives it back to its Open beside (beside.ts).
// Documents open as tabs of their own after these (preview/doc-tabs.ts, decision record 0068): each its type's icon,
// its name cut in the middle and a close a pointer presses; the head's close closes the one in front. A tab in the
// live set keeps its view on the page while another is in front; Documents stays at the row's start as it scrolls.
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconBrowser, IconCross, IconDocuments } from "@clauseo/components/icons/icons.tsx";
import { fileToneOf, fileTypeIcon } from "@clauseo/components/icons/file-type.ts";
import { chipLabel } from "@clauseo/components/clauseo/composer-papers.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import { useOverflows } from "./preview/overflow.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tabs, TabsList, TabsPanel, type TabOption } from "@clauseo/components/ui/tabs.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import {
  createElement,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import type { EntryId } from "../transport/protocol.ts";
import type { HelperShown, PaneTab } from "./thread/helper-pane.ts";

// the menu of the tabs the row cannot show loads the first time the row overflows
const DocMenu = lazy(async () => ({ default: (await import("./preview/doc-menu.tsx")).DocMenu }));

/** Scrolls the row of tabs so the tab in front stands in view beside Documents, pinned at the row's start; with
 * Documents in front, the row goes back to its start. */
function showFront(row: HTMLElement): void {
  const shown = row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  const pinned = row.querySelector<HTMLElement>('[role="tab"]');
  if (shown === null || shown === pinned) {
    row.scrollLeft = 0;
    return;
  }
  const after = pinned?.offsetWidth ?? 0;
  if (shown.offsetLeft - after < row.scrollLeft) row.scrollLeft = shown.offsetLeft - after;
  else if (shown.offsetLeft + shown.offsetWidth > row.scrollLeft + row.clientWidth)
    row.scrollLeft = shown.offsetLeft + shown.offsetWidth - row.clientWidth;
}

/** A document's tab as the pane shows it. */
export type DocShown = {
  readonly file: string;
  readonly name: string;
  readonly live: boolean;
  readonly panel: ReactNode;
};

export function RoomPane({
  count,
  papers,
  shown,
  tab,
  onTab,
  onClose,
  slot,
  view = null,
  viewPanel = null,
  onCloseView = () => {},
  browser = null,
  browserWaits = false,
  docs = [],
  onCloseDoc = () => {},
}: {
  /** How many papers the head counts; null while they are not listed. */
  count: number | null;
  papers: ReactNode;
  /** The helper opened from its line in the answer, or null (thread/helper-pane.ts). */
  shown: HelperShown | null;
  tab: PaneTab;
  onTab: (tab: PaneTab) => void;
  onClose: () => void;
  /** The helper tab's panel, which the thread renders the helper into. */
  slot: (el: HTMLElement | null) => void;
  /** The interactive view put beside, or null: its tab's "View: {title}", and its name, which its scroll place is
   * kept by. */
  view?: { title: string; name: string } | null;
  /** The view's tab's panel (views/view-tab.tsx). */
  viewPanel?: ReactNode;
  onCloseView?: () => void;
  /** The agent's browser while it runs (browser/browser-pane.tsx), its tab "Browser"; null while none runs. It has no
   * close of its own: it goes when the browser stops. */
  browser?: ReactNode;
  /** The browser waits on the lawyer: its tab carries the court-yellow dot. */
  browserWaits?: boolean;
  /** The documents open as tabs (preview/doc-tabs.ts), in their order: each its file ref, name, whether its view stays
   * drawn out of the front, and its panel (preview/doc-tab.tsx). */
  docs?: readonly DocShown[];
  onCloseDoc?: (file: string) => void;
}) {
  const { lang } = useDisplay();
  const { id, nodes } = useRoom();
  const papersWord = rt(lang, "Documents");
  // alone: no helper, no view and no browser, so no tabs
  const hasBrowser = browser !== null && browser !== undefined;
  const alone = shown === null && view === null && !hasBrowser && docs.length === 0;
  // the documents' row narrower or wider (the window, the pane): the tab in front stays in view
  useEffect(() => {
    const row = nodes.get("pane")?.querySelector<HTMLElement>(".pane-tab-docs");
    if (row === null || row === undefined) return;
    const seen = new ResizeObserver(() => showFront(row));
    seen.observe(row);
    return () => seen.disconnect();
  }, [nodes, docs.length]);
  // the documents' row holds more than it shows: every open document in one menu at its end
  const overflows = useOverflows(
    useCallback(() => nodes.get("pane")?.querySelector<HTMLElement>(".pane-tab-docs"), [nodes]),
    docs.length,
  );
  const docInFront = tab.startsWith("doc:") ? docs.find((d) => `doc:${d.file}` === tab) : undefined;
  const papersPanel = useRef<HTMLDivElement>(null);
  // the helper's close was pressed, for this helper: once the helper is gone, the focus goes to the papers or, with
  // none listed, back to the helper's line in the answer, never to the page's body
  const closing = useRef<EntryId | null>(null);
  useLayoutEffect(() => {
    const from = closing.current;
    if (shown !== null || from === null) return;
    closing.current = null;
    const line = () =>
      nodes
        .get("window")
        ?.querySelector<HTMLElement>(
          `.helper-card[data-entry-id="${CSS.escape(from)}"] > .helper-open`,
        );
    (papersPanel.current ?? line())?.focus();
  }, [shown, nodes]);
  // a document's tab closed from the head: once it is gone, the focus goes to what came to the front (the papers, or
  // the next document's panel), never to the page's body
  const closedDoc = useRef<string | null>(null);
  useLayoutEffect(() => {
    const gone = closedDoc.current;
    if (gone === null || docs.some((d) => d.file === gone)) return;
    closedDoc.current = null;
    const pane = nodes.get("pane");
    const panel = pane?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
    (panel ?? papersPanel.current)?.focus();
  }, [docs, nodes]);
  // what stands in front: the papers, the helper shown by its entry, or the view by its name; each keeps where the
  // pane stood scrolled in it
  const front =
    tab === "helper" && shown !== null
      ? `helper:${shown.id}`
      : tab === "view" && view !== null
        ? `view:${view.name}`
        : tab === "browser" && hasBrowser
          ? "browser"
          : docInFront !== undefined
            ? tab
            : "papers";
  const scrolled = useRef(new Map<string, number>());
  const inFront = useRef(front);
  useEffect(() => {
    const pane = nodes.get("pane");
    if (pane === null) return;
    const keep = () => void scrolled.current.set(inFront.current, pane.scrollTop);
    pane.addEventListener("scroll", keep, { passive: true });
    return () => pane.removeEventListener("scroll", keep);
  }, [nodes]);
  useLayoutEffect(() => {
    // a tab closed keeps no place: opened again, it starts at its top
    for (const k of scrolled.current.keys())
      if (
        (k.startsWith("helper:") && shown === null) ||
        (k.startsWith("view:") && view === null) ||
        (k.startsWith("doc:") && !docs.some((d) => `doc:${d.file}` === k))
      )
        scrolled.current.delete(k);
    // a document's tab brought to the front stands in view in its row, however many are open; Documents brings the
    // row back to its start
    const row = nodes.get("pane")?.querySelector<HTMLElement>(".pane-tab-docs");
    if (row) showFront(row);
    if (inFront.current === front) return;
    inFront.current = front;
    const pane = nodes.get("pane");
    if (pane !== null) pane.scrollTop = scrolled.current.get(front) ?? 0;
  }, [front, shown, view, docs, nodes]);
  // nothing listed, no helper and no view: the pane keeps its bare surface
  if (alone && count === null && papers == null) return null;
  const tabs: TabOption<PaneTab>[] = [
    {
      value: "papers",
      label: count === null ? papersWord : `${papersWord} ${count}`,
      icon: <IconDocuments size={16} />,
    },
  ];
  if (shown !== null)
    tabs.push({ value: "helper", label: rt(lang, "Helper: {task}", { task: shown.task }) });
  if (view !== null)
    tabs.push({ value: "view", label: rt(lang, "View: {title}", { title: view.title }) });
  if (hasBrowser)
    tabs.push({
      value: "browser",
      label: bw(lang, "Browser"),
      icon: <IconBrowser size={16} />,
      ...(browserWaits
        ? {
            mark: (
              <>
                <i className="pane-tab-wait" aria-hidden="true" />
                <span className="sr-only">{bw(lang, "Clauseo needs you in the browser")}</span>
              </>
            ),
          }
        : {}),
    });
  for (const d of docs) {
    tabs.push({
      value: `doc:${d.file}`,
      label: chipLabel(d.name),
      icon: (
        <span className="pane-doc-icon" data-tone={fileToneOf(d.name)} aria-hidden="true">
          {createElement(fileTypeIcon(d.name), { size: 16 })}
        </span>
      ),
      // a pointer's close; the keyboard's is the head's close, for the tab in front
      mark: (
        // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
        <span
          className="pane-doc-close"
          aria-hidden="true"
          data-testid="doc-tab-close"
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onCloseDoc(d.file);
          }}
        >
          <IconCross size={12} />
        </span>
      ),
    });
  }
  // what the close closes: the tab in front, or, with the papers in front, the one other tab there is; the browser's
  // tab has none
  const closes: "helper" | "view" | "doc" | null =
    docInFront !== undefined
      ? "doc"
      : tab === "browser" || tab.startsWith("doc:")
        ? null
        : tab !== "papers"
          ? (tab as "helper" | "view")
          : docs.length > 0
            ? null
            : shown === null && view !== null
              ? "view"
              : view === null && shown !== null
                ? "helper"
                : null;
  const closeWords =
    closes === "doc" && docInFront !== undefined
      ? pw(lang, "Close {name}", { name: docInFront.name })
      : rt(lang, closes === "view" ? "Close the view" : "Close the helper");
  return (
    <Tabs
      className="pane-tabs"
      data-alone={alone ? "" : undefined}
      value={alone ? "papers" : tab}
      onValueChange={(value: PaneTab) => onTab(value)}
    >
      {(!alone || count !== null) && (
        <header className="wall-head pane-head">
          {alone ? (
            <Heading level={2} className="wall-title" id={id("papers-head")}>
              <IconDocuments size={16} className="wall-title-icon" />
              {papersWord} <span className="wall-count">{count}</span>
            </Heading>
          ) : (
            <>
              <TabsList<PaneTab>
                label={
                  docs.length > 0
                    ? pw(lang, "Documents and open files")
                    : shown === null && view === null
                      ? bw(lang, "Documents and the browser")
                      : rt(
                          lang,
                          shown === null
                            ? "Documents and the view"
                            : view === null
                              ? "Documents and the helper"
                              : "Documents, the helper and the view",
                        )
                }
                className={
                  docs.length > 0
                    ? "pane-tab-list pane-tab-docs flex-nowrap"
                    : "pane-tab-list flex-nowrap"
                }
                tabs={tabs}
              />
              {overflows && (
                <Suspense fallback={null}>
                  <DocMenu docs={docs} onPick={(file) => onTab(`doc:${file}`)} />
                </Suspense>
              )}
              {closes !== null && (
                <Tooltip content={closeWords} side="bottom">
                  <Button
                    kind="quiet"
                    size="small"
                    shape="icon"
                    className="pane-close"
                    aria-label={closeWords}
                    data-testid={
                      closes === "doc"
                        ? "doc-close"
                        : closes === "view"
                          ? "view-close"
                          : "helper-close"
                    }
                    onClick={() => {
                      if (closes === "doc" && docInFront !== undefined) {
                        closedDoc.current = docInFront.file;
                        return onCloseDoc(docInFront.file);
                      }
                      if (closes === "view") return onCloseView();
                      closing.current = shown?.id ?? null;
                      onClose();
                    }}
                  >
                    <IconCross size={16} />
                  </Button>
                </Tooltip>
              )}
            </>
          )}
        </header>
      )}
      <TabsPanel value="papers" className="pane-panel" keepMounted alone={alone} ref={papersPanel}>
        {papers}
      </TabsPanel>
      {shown !== null && (
        <TabsPanel value="helper" className="pane-panel">
          <div
            className="helper-slot"
            id={id("helper-pane")}
            ref={slot}
            data-testid="helper-pane"
          />
        </TabsPanel>
      )}
      {view !== null && (
        <TabsPanel value="view" className="pane-panel" keepMounted>
          {viewPanel}
        </TabsPanel>
      )}
      {hasBrowser && (
        <TabsPanel value="browser" className="pane-panel">
          {browser}
        </TabsPanel>
      )}
      {docs.map((d) => (
        <TabsPanel
          key={d.file}
          value={`doc:${d.file}`}
          className="pane-panel pane-doc"
          keepMounted={d.live}
        >
          {d.panel}
        </TabsPanel>
      ))}
    </Tabs>
  );
}
