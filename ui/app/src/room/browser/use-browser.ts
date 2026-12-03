// The room's hold on the browser panels (decision record 0065): one feed per transport and platform, the desktop's
// address in the app (transport kind "tauri") and none elsewhere; every panel's state as it changes; and the open
// conversation's panel, with whether it came to need the lawyer just now, so the room brings it forward once.
import { useDisplay, type Platform } from "@clauseo/components/lib/display.ts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  browserOrigin,
  noBrowserFeed,
  schemeFeed,
  type BrowserFeed,
  type BrowserPanel,
} from "../../transport/browser-feed.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import type { PaneTab } from "../thread/helper-pane.ts";

/** The feed for `transport` on `platform`: the desktop's address in the app, none for any other transport. */
export function useBrowserFeed(transport: HostTransport, platform: Platform): BrowserFeed {
  return useMemo(
    () => (transport.kind === "tauri" ? schemeFeed(browserOrigin(platform)) : noBrowserFeed),
    [transport, platform],
  );
}

/** The running panel of conversation `thread`, or null; `onNeeded` once each time it comes to need the lawyer. */
export function useBrowserPanel(
  feed: BrowserFeed,
  thread: string | null,
  onNeeded: () => void,
): BrowserPanel | null {
  const [panels, setPanels] = useState<readonly BrowserPanel[]>([]);
  useEffect(() => feed.panels(setPanels), [feed]);
  const panel = thread === null ? null : (panelOf(panels, thread) ?? null);
  const needed = panel !== null && needsLawyer(panel);
  const was = useRef(false);
  const calling = useRef(onNeeded);
  useEffect(() => {
    calling.current = onNeeded;
  }, [onNeeded]);
  useEffect(() => {
    if (needed && !was.current) calling.current();
    was.current = needed;
  }, [needed]);
  return panel;
}

/** `thread`'s panel among `panels`, while its browser runs. */
export const panelOf = (
  panels: readonly BrowserPanel[],
  thread: string,
): BrowserPanel | undefined => panels.find((p) => p.thread === thread && p.running);

/** Whether the panel needs the lawyer: the agent asked, or the page asks a question only a person answers. */
export const needsLawyer = (panel: BrowserPanel): boolean =>
  panel.needs || panel.dialog?.kind === "confirm" || panel.dialog?.kind === "prompt";

/** The room's browser: the open conversation's panel, its feed, whether it fills the window, and the pane's tab in
 * front (the browser's only while one runs). */
export type RoomBrowser = {
  readonly feed: BrowserFeed;
  readonly panel: BrowserPanel | null;
  readonly full: boolean;
  readonly setFull: (full: boolean) => void;
  readonly tab: PaneTab;
};

/** The room's browser for `transport` and conversation `thread`, on the display's platform. When it comes to need the lawyer, it
 * fills the window, with the pane shown (`papers`, the room's toggle) and its Browser tab in front under it (`pane`, the
 * helper pane's tab, which `tab` is now). */
export function useRoomBrowser(
  transport: HostTransport,
  thread: string | null,
  papers: { readonly shown: boolean; readonly onToggle: () => void },
  pane: { readonly setTab: (tab: PaneTab) => void },
  tab: PaneTab,
): RoomBrowser {
  const feed = useBrowserFeed(transport, useDisplay().platform);
  // the conversation whose browser fills the window, so another's never opens over it
  const [fullFor, setFullFor] = useState<string | null>(null);
  const { shown, onToggle } = papers;
  const { setTab } = pane;
  const panel = useBrowserPanel(
    feed,
    thread,
    useCallback(() => {
      if (!shown) onToggle();
      setTab("browser");
      setFullFor(thread);
    }, [shown, onToggle, setTab, thread]),
  );
  const inFront = tab === "browser" && panel === null ? "papers" : tab;
  const full = panel !== null && fullFor === panel.thread;
  const setFull = useCallback((on: boolean) => setFullFor(on ? thread : null), [thread]);
  return { feed, panel, full, setFull, tab: inFront };
}
