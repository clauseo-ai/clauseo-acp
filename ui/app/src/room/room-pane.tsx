// The right-hand pane's head and its parts: "Papers" and how many, over the matter's papers (paper-wall.tsx); with a
// helper opened from its line in the answer (thread/helper-pane.ts), two tabs, "Papers | Helper: <task>", and a close
// for the helper's tab, which gives the pane back to the papers. The helper's tab is a slot the thread fills
// (thread/helper-pane-view.tsx). The head is quiet, on the pane's ground, as the wall's heads always were (wall.css).
// The papers stand in one panel, the same element with or without the tabs and kept on the page, hidden, while the
// helper's tab is in front: a helper opening, closing or a press of a tab never builds the list again, so its folders,
// its tracked changes and where the pane stood scrolled in it stay. The close's press gives the focus to the papers,
// or with none listed to the helper's line it came from.
import { useRoom } from "@clauseo/components/clauseo/room-scope.ts";
import { Heading } from "@clauseo/components/clauseo/heading.tsx";
import { IconCross } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { rt } from "@clauseo/components/lib/words-room.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tabs, TabsList, TabsPanel } from "@clauseo/components/ui/tabs.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { EntryId } from "../transport/protocol.ts";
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
  const { id, nodes } = useRoom();
  const papersWord = rt(lang, "Papers");
  const alone = shown === null;
  const papersPanel = useRef<HTMLDivElement>(null);
  // the close was pressed, for this helper: once the close is gone, the focus goes to the papers or, with none
  // listed, back to the helper's line in the answer, never to the page's body
  const closing = useRef<EntryId | null>(null);
  useLayoutEffect(() => {
    const from = closing.current;
    if (!alone || from === null) return;
    closing.current = null;
    const line = () =>
      nodes
        .get("window")
        ?.querySelector<HTMLElement>(
          `.helper-card[data-entry-id="${CSS.escape(from)}"] > .helper-open`,
        );
    (papersPanel.current ?? line())?.focus();
  }, [alone, nodes]);
  // what stands in front: the papers, or the helper shown, by its entry; each keeps where the pane stood scrolled in it
  const front = shown === null || tab === "papers" ? "papers" : `helper:${shown.id}`;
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
    if (inFront.current === front) return;
    inFront.current = front;
    // a helper closed keeps no place: opened again, it starts at its top
    if (alone)
      for (const k of scrolled.current.keys()) if (k !== "papers") scrolled.current.delete(k);
    const pane = nodes.get("pane");
    if (pane !== null) pane.scrollTop = scrolled.current.get(front) ?? 0;
  }, [front, alone, nodes]);
  // nothing listed and no helper: the pane keeps its bare surface
  if (alone && count === null && papers == null) return null;
  const closeWords = rt(lang, "Close the helper");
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
              {papersWord} <span className="wall-count">{count}</span>
            </Heading>
          ) : (
            <>
              <TabsList<PaneTab>
                label={rt(lang, "Papers and the helper")}
                className="pane-tab-list flex-nowrap"
                tabs={[
                  {
                    value: "papers",
                    label: count === null ? papersWord : `${papersWord} ${count}`,
                  },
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
                  onClick={() => {
                    closing.current = shown.id;
                    onClose();
                  }}
                >
                  <IconCross size={16} />
                </Button>
              </Tooltip>
            </>
          )}
        </header>
      )}
      <TabsPanel value="papers" className="pane-panel" keepMounted alone={alone} ref={papersPanel}>
        {papers}
      </TabsPanel>
      {!alone && (
        <TabsPanel value="helper" className="pane-panel">
          <div
            className="helper-slot"
            id={id("helper-pane")}
            ref={slot}
            data-testid="helper-pane"
          />
        </TabsPanel>
      )}
    </Tabs>
  );
}
