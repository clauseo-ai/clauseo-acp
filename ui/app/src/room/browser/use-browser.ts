// The room's hold on the browser panels (decision record 0065): one feed per transport and platform, the desktop's
// address in the app (transport kind "tauri") and none elsewhere; every panel's state as it changes, with the threads
// whose browser waits on the lawyer (the sidebar's rows, the Browser tab's dot); and the open conversation's panel.
//
// Clauseo asking for the lawyer brings nothing forward: its card stands in the conversation (browser-ask.tsx) and the
// lawyer opens the browser from it when they're ready. Only a question the page itself asks (a confirm or a prompt),
// which holds the page until a person answers it, opens the browser over the window on its own, once each time.
import { useDisplay, type Platform } from "@clauseo/components/lib/display.ts";
import { createContext, useEffect, useMemo, useRef, useState } from "react";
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

/** `thread`'s panel among `panels`, while its browser runs. */
export const panelOf = (
  panels: readonly BrowserPanel[],
  thread: string,
): BrowserPanel | undefined => panels.find((p) => p.thread === thread && p.running);

/** Whether the page asks a question only a person answers (a confirm or a prompt): the page waits on it. */
export const pageAsks = (panel: BrowserPanel): boolean =>
  panel.dialog?.kind === "confirm" || panel.dialog?.kind === "prompt";

/** Whether the panel waits on the lawyer: the browser is theirs (Clauseo asked, or they took it), or the page asks. */
export const waitsOnLawyer = (panel: BrowserPanel): boolean =>
  panel.holder === "lawyer" || panel.needs || pageAsks(panel);

/** The threads whose browser waits on the lawyer, among `panels`. */
export const waitingThreads = (panels: readonly BrowserPanel[]): ReadonlySet<string> =>
  new Set(panels.filter((p) => p.running && waitsOnLawyer(p)).map((p) => p.thread));

/** The room's browser: the open conversation's panel, its feed, whether it fills the window, the pane's tab in front
 * (the browser's only while one runs), the way to open it over the window, and every thread that waits on the lawyer
 * in its browser. */
export type RoomBrowser = {
  readonly feed: BrowserFeed;
  readonly panel: BrowserPanel | null;
  readonly full: boolean;
  readonly setFull: (full: boolean) => void;
  /** Opens the open conversation's browser over the window, its Browser tab in front behind it. */
  readonly open: () => void;
  readonly tab: PaneTab;
  readonly waiting: ReadonlySet<string>;
  /** The open conversation's browser waits on the lawyer. */
  readonly waits: boolean;
  /** Another conversation's browser waits on the lawyer. */
  readonly othersWait: boolean;
};

/** The room's browser for `transport` and conversation `thread`, on the display's platform. `pane` is the helper
 * pane's tab, which `tab` is now. */
export function useRoomBrowser(
  transport: HostTransport,
  thread: string | null,
  pane: { readonly setTab: (tab: PaneTab) => void },
  tab: PaneTab,
): RoomBrowser {
  const feed = useBrowserFeed(transport, useDisplay().platform);
  const [panels, setPanels] = useState<readonly BrowserPanel[]>([]);
  useEffect(() => feed.panels(setPanels), [feed]);
  const panel = thread === null ? null : (panelOf(panels, thread) ?? null);
  // the conversation whose browser fills the window, so another's never opens over it
  const [fullFor, setFullFor] = useState<string | null>(null);
  const { setTab } = pane;
  const open = () => {
    setTab("browser");
    setFullFor(thread);
  };
  // the page's own question opens the browser once each time it comes, in each conversation
  const asking = panel !== null && pageAsks(panel) ? panel.thread : null;
  const was = useRef<string | null>(null);
  const opening = useRef(open);
  // the latest open, which sees the latest thread
  useEffect(() => {
    opening.current = open;
  });
  useEffect(() => {
    if (asking !== null && asking !== was.current) opening.current();
    was.current = asking;
  }, [asking]);
  // a browser that stops leaves the window: started again later, it opens nothing on its own
  // (state set while rendering, as React's guide has it for state that follows a prop)
  const running = panel !== null;
  const [ran, setRan] = useState(running);
  if (ran !== running) {
    setRan(running);
    if (!running) setFullFor(null);
  }
  const waiting = useMemo(() => waitingThreads(panels), [panels]);
  const inFront = tab === "browser" && panel === null ? "papers" : tab;
  const full = panel !== null && fullFor === panel.thread;
  const setFull = (on: boolean) => setFullFor(on ? thread : null);
  const waits = panel !== null && waiting.has(panel.thread);
  const othersWait = [...waiting].some((t) => t !== thread);
  return { feed, panel, full, setFull, open, tab: inFront, waiting, waits, othersWait };
}

/** The room's browser, for the conversation's card and the composer's working line (thread/work.tsx); none outside a
 * room. */
export const RoomBrowserContext = createContext<RoomBrowser | null>(null);
