// The room's two panels, the sidebar (the rail) and the papers (the wall), each shown or hidden by one toggle on the
// toolbar at every width, and by the View menu's items on the Mac or Ctrl+B and Ctrl+Alt+B elsewhere (room-commands.ts).
// From 1200 px the sidebar's toggle hides or shows the rail's column, and the choice is kept for the window
// (layout-store.ts); below, where the rail is folded, the same toggle opens and closes the folded rail's panel over the
// work, the room's `railOpen`, and leaves the kept choice alone. The papers' toggle hides or shows the wall at every
// width: its column from 1000 px (between 1000 and 1199 px it keeps its column, as the rail folds alone there), a
// panel over the work from 640 to 999 px (below), the papers stacked under the conversation at a phone's width. The reading column keeps its measure either way (shell.css's
// --gutter-start and --gutter-end). The window carries data-rail and data-wall, "hidden" for a hidden panel, for responsive.css; a panel
// hidden while it held the focus gives the focus to its toggle. On the Mac the desktop's View menu says what each item
// would do, so the page tells it the two shown flags whenever they change: below 1200 px the sidebar's is the panel's.
// From 640 to 999 px the papers stand as a panel over the work (rail-shown.ts's usePapersOver): their toggle opens and
// closes that panel, the room's own `paneOpen`, which starts closed and leaves the kept choice alone, as the folded
// rail's does: the focus goes into it as it opens, Escape inside it closes it and gives the focus back to the toggle,
// and it never stands open with the folded rail's panel or Versions' timeline.
import { usePapersOver, useRailShown } from "@clauseo/components/clauseo/rail-shown.ts";
import type { RoomScope } from "@clauseo/components/clauseo/room-scope.ts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { HostTransport } from "../transport/host-transport.ts";
import { windowLabel } from "../transport/window-label.ts";
import { readLayout, writeLayout, type Layout } from "./layout-store.ts";

export type RoomLayout = {
  /** Whether the rail stands beside the work: 1200 px and up, and the sidebar shown. */
  railBeside: boolean;
  /** The sidebar's toggle: shown (aria-expanded) and its press. */
  rail: { shown: boolean; toggle: () => void };
  /** The papers' toggle: shown and its press, the wall's id, and the button for the focus. */
  papers: {
    shown: boolean;
    onToggle: () => void;
    controls: string;
    ref: RefObject<HTMLButtonElement | null>;
  };
  /** Closes the papers' panel where they stand over the work, the focus back to their toggle; false elsewhere. */
  closePane: () => boolean;
  /** Opens the sidebar where Find needs it: the folded rail's panel, or a hidden rail's column. */
  openRail: () => void;
  /** Closes the folded rail's panel, and the focus goes back to the sidebar's toggle, which opened it. */
  fold: () => void;
  /** The papers' panel's keys: Escape closes it where it stands over the work, as the matters' does. */
  paneKeys: { onKeyDown: (e: KeyboardEvent) => void };
  /** The window's attributes for responsive.css. */
  attrs: { "data-rail"?: "hidden"; "data-wall"?: "hidden" };
};

/** The room's layout, over the room's own folded-rail state and Versions, which stands in the rail's place. */
export function useRoomLayout({
  transport,
  room,
  mac,
  railOpen,
  setRailOpen,
  railToggle,
  versions,
}: {
  transport: HostTransport;
  room: RoomScope;
  mac: boolean;
  railOpen: boolean;
  setRailOpen: (open: boolean | ((open: boolean) => boolean)) => void;
  railToggle: RefObject<HTMLButtonElement | null>;
  versions: { open: boolean; close: () => unknown };
}): RoomLayout {
  const [label] = useState(windowLabel);
  const [layout, setLayout] = useState<Layout>(() => readLayout(label));
  const wide = useRailShown();
  const over = usePapersOver();
  const [paneOpen, setPaneOpen] = useState(false);
  // the panel belongs to the width that has it: leaving it, and coming back, finds it closed (state set while
  // rendering, as React's guide has it for state that follows another)
  const [wasOver, setWasOver] = useState(over);
  if (wasOver !== over) {
    setWasOver(over);
    setPaneOpen(false);
  }
  // Versions' timeline opening stands over the work too: the papers' panel gives way to it
  const [wasVersions, setWasVersions] = useState(versions.open);
  if (wasVersions !== versions.open) {
    setWasVersions(versions.open);
    if (versions.open) setPaneOpen(false);
  }
  const papersToggle = useRef<HTMLButtonElement>(null);
  const keep = (next: Layout) => {
    writeLayout(label, next);
    setLayout(next);
  };
  /** Whether the focus is inside the room's part `name` (its id), or inside what `selector` names. */
  const holds = (name: string, selector?: string) => {
    const at = document.activeElement;
    if (at === null) return false;
    return (
      document.getElementById(room.id(name))?.contains(at) === true ||
      (selector !== undefined && at.closest(selector) !== null)
    );
  };
  const fold = () => {
    if (!railOpen) return;
    setRailOpen(false);
    railToggle.current?.focus();
  };
  const toggleRail = () => {
    // the rail's place holds Versions' timeline: the toggle closes it, so the column ends as the toggle said
    if (versions.open) versions.close();
    if (!wide) {
      // closed by its key or the menu from inside the panel, the focus would drop to the page: fold() gives it back
      if (railOpen) fold();
      else {
        // one panel over the work at a time: the matters' opening closes the papers'
        setPaneOpen(false);
        setRailOpen(true);
      }
      return;
    }
    if (layout.sidebar && holds("rail", ".ver-panel")) railToggle.current?.focus();
    keep({ ...layout, sidebar: !layout.sidebar });
  };
  const togglePapers = () => {
    if (over) {
      if (paneOpen && holds("pane")) papersToggle.current?.focus();
      if (!paneOpen) {
        // one panel over the work at a time, and the focus goes into it: it comes last in the page's order. With tabs,
        // to the tab in front, so the tabs' activate-on-focus never turns the pane back to the first (a document
        // opened from the conversation stays in front)
        setRailOpen(false);
        if (versions.open) versions.close();
        requestAnimationFrame(() => {
          const pane = document.getElementById(room.id("pane"));
          (
            pane?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
            pane?.querySelector<HTMLElement>("button, a[href], input, [tabindex='0']")
          )?.focus();
        });
      }
      setPaneOpen(!paneOpen);
      return;
    }
    if (layout.papers && holds("pane")) papersToggle.current?.focus();
    keep({ ...layout, papers: !layout.papers });
  };
  // one function while the panel's place holds, so what keeps it (the document tabs' acts) keeps its own
  const closePane = useCallback(() => {
    if (!over || !paneOpen) return false;
    setPaneOpen(false);
    papersToggle.current?.focus();
    return true;
  }, [over, paneOpen]);
  const papersShown = over ? paneOpen : layout.papers;
  const openRail = () => {
    if (wide && !layout.sidebar) keep({ ...layout, sidebar: true });
    else {
      setPaneOpen(false);
      setRailOpen(true);
    }
  };
  const sidebarShown = wide ? layout.sidebar : railOpen;
  // the Mac's View menu says Hide or Show by what a press would do; the desktop does nothing off the Mac
  const tell = mac ? transport.layoutMenu : undefined;
  useEffect(() => {
    if (tell === undefined) return;
    tell
      .call(transport, sidebarShown, papersShown)
      .catch((error: unknown) => console.warn(`set_layout_menu failed: ${String(error)}`));
  }, [tell, transport, sidebarShown, papersShown]);
  return {
    railBeside: wide && layout.sidebar,
    rail: { shown: sidebarShown, toggle: toggleRail },
    papers: {
      shown: papersShown,
      onToggle: togglePapers,
      controls: room.id("pane"),
      ref: papersToggle,
    },
    openRail,
    fold,
    closePane,
    paneKeys: {
      onKeyDown: (e) => {
        // a key from the browser over the window, which React passes up its tree from outside the pane, is not
        // the pane's
        const inside = e.target instanceof Node && e.currentTarget.contains(e.target);
        if (e.key === "Escape" && inside && !e.defaultPrevented && closePane()) e.preventDefault();
      },
    },
    attrs: {
      ...(layout.sidebar ? {} : { "data-rail": "hidden" as const }),
      ...(papersShown ? {} : { "data-wall": "hidden" as const }),
    },
  };
}
