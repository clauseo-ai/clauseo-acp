// The right-hand pane's head and its parts: "Papers" and how many, over the matter's papers (paper-wall.tsx); with a
// helper opened from its line in the answer (thread/helper-pane.ts), or an interactive view put beside from its line
// (Open beside, views/beside.ts), a row of tabs, "Papers | Helper: <task> | View: <title>", and a close for the tab in
// front, which gives the pane back to the papers (with the papers in front and one other tab, the close is that tab's;
// with two, choose the tab to close). The helper's tab is a slot the thread fills (thread/helper-pane-view.tsx); the
// view's holds the view, kept while another tab is in front so its frame keeps its state (views/view-tab.tsx). The
// head is quiet, on the pane's ground, as the wall's heads always were (wall.css).
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconCross } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tabs, TabsList, TabsPanel, type TabOption } from "@clauseo/components/ui/tabs.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import type { ReactNode } from "react";
import type { HelperShown, PaneTab } from "./thread/helper-pane.ts";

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
  /** The interactive view put beside, or null: its tab's "View: {title}". */
  view?: { title: string } | null;
  /** The view's tab's panel (views/view-tab.tsx). */
  viewPanel?: ReactNode;
  onCloseView?: () => void;
}) {
  const { lang } = useDisplay();
  const { id } = useRoom();
  const papersWord = rt(lang, "Papers");
  if (shown === null && view === null)
    return (
      <>
        {count !== null && (
          <header className="wall-head pane-head">
            <Heading level={2} className="wall-title" id={id("papers-head")}>
              {papersWord} <span className="wall-count">{count}</span>
            </Heading>
          </header>
        )}
        {papers}
      </>
    );
  const tabs: TabOption<PaneTab>[] = [
    { value: "papers", label: count === null ? papersWord : `${papersWord} ${count}` },
  ];
  if (shown !== null)
    tabs.push({ value: "helper", label: rt(lang, "Helper: {task}", { task: shown.task }) });
  if (view !== null)
    tabs.push({ value: "view", label: rt(lang, "View: {title}", { title: view.title }) });
  // what the close closes: the tab in front, or, with the papers in front, the one other tab there is
  const closing: "helper" | "view" | null =
    tab !== "papers" ? tab : shown === null ? "view" : view === null ? "helper" : null;
  const closeWords = rt(lang, closing === "view" ? "Close the view" : "Close the helper");
  return (
    <Tabs className="pane-tabs" value={tab} onValueChange={(value: PaneTab) => onTab(value)}>
      <header className="wall-head pane-head">
        <TabsList<PaneTab>
          label={rt(
            lang,
            shown === null
              ? "Papers and the view"
              : view === null
                ? "Papers and the helper"
                : "Papers, the helper and the view",
          )}
          className="pane-tab-list flex-nowrap"
          tabs={tabs}
        />
        {closing !== null && (
          <Tooltip content={closeWords} side="bottom">
            <Button
              kind="quiet"
              size="small"
              shape="icon"
              className="pane-close"
              aria-label={closeWords}
              data-testid={closing === "view" ? "view-close" : "helper-close"}
              onClick={closing === "view" ? onCloseView : onClose}
            >
              <IconCross size={16} />
            </Button>
          </Tooltip>
        )}
      </header>
      <TabsPanel value="papers" className="pane-panel">
        {papers}
      </TabsPanel>
      {shown !== null && (
        <TabsPanel value="helper" className="pane-panel">
          <div className="helper-slot" ref={slot} data-testid="helper-pane" />
        </TabsPanel>
      )}
      {view !== null && (
        <TabsPanel value="view" className="pane-panel" keepMounted>
          {viewPanel}
        </TabsPanel>
      )}
    </Tabs>
  );
}
