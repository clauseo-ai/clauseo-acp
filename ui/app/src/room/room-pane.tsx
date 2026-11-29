// The right-hand pane's head and its parts: "Papers" and how many, over the matter's papers (paper-wall.tsx); with a
// helper opened from its line in the answer (thread/helper-pane.ts), two tabs, "Papers | Helper: <task>", and a close
// for the helper's tab, which gives the pane back to the papers. The helper's tab is a slot the thread fills
// (thread/helper-pane-view.tsx). The head is quiet, on the pane's ground, as the wall's heads always were (wall.css).
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconCross } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tabs, TabsList, TabsPanel } from "@clauseo/components/ui/tabs.tsx";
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
}) {
  const { lang } = useDisplay();
  const { id } = useRoom();
  const papersWord = rt(lang, "Papers");
  if (shown === null)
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
  const closeWords = rt(lang, "Close the helper");
  return (
    <Tabs className="pane-tabs" value={tab} onValueChange={(value: PaneTab) => onTab(value)}>
      <header className="wall-head pane-head">
        <TabsList<PaneTab>
          label={rt(lang, "Papers and the helper")}
          className="pane-tab-list flex-nowrap"
          tabs={[
            { value: "papers", label: count === null ? papersWord : `${papersWord} ${count}` },
            { value: "helper", label: rt(lang, "Helper: {task}", { task: shown.task }) },
          ]}
        />
        <Tooltip content={closeWords} side="bottom">
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            className="pane-close"
            aria-label={closeWords}
            data-testid="helper-close"
            onClick={onClose}
          >
            <IconCross size={16} />
          </Button>
        </Tooltip>
      </header>
      <TabsPanel value="papers" className="pane-panel">
        {papers}
      </TabsPanel>
      <TabsPanel value="helper" className="pane-panel">
        <div className="helper-slot" ref={slot} data-testid="helper-pane" />
      </TabsPanel>
    </Tabs>
  );
}
