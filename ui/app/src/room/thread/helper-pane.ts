// A helper opened in the right-hand pane (H2 of the helpers design): its line in the answer (helper-card.tsx) puts it
// there, beside the papers, as a tab of its own ("Papers | Helper: <task>", room-pane.tsx), rather than opening its
// steps inside the answer. The pane's third tab, an interactive view put beside, is views/beside.ts's; the tab in front
// is held here for all three. The room holds which helper the pane shows (useHelperPaneState), one at a time: another
// helper's press takes the tab, and the tab's close gives the pane back to the papers. The pane's tab is a slot the
// thread fills through a portal (helper-pane-view.tsx), so the helper's steps and words render inside the thread's
// own contexts (its store, its Markdown host, the matter's folder). A helper belongs to its conversation: opening
// another conversation, or another matter, closes it. Opening one shows the papers' pane where it was hidden.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EntryId, StreamId, ViewEntry } from "../../transport/protocol.ts";

/** The helper the pane shows: its entry, its conversation's stream and the older page it came from, and the tab's
 * words for it. */
export type HelperShown = {
  readonly id: EntryId;
  readonly stream: StreamId;
  readonly paged: ReadonlyMap<EntryId, ViewEntry>;
  /** What the helper was asked, as its line in the answer says it: the tab's "Helper: {task}". */
  readonly task: string;
  /** A helper a helper started: its pane folds in the steps of any helper under it, as its line does. */
  readonly fold: boolean;
};

/** The pane's tabs: the papers, the helper shown, the interactive view put beside (views/beside.ts), or the agent's
 * browser while it runs (browser/browser-pane.tsx). */
export type PaneTab = "papers" | "helper" | "view" | "browser" | `doc:${string}`;

export type HelperPane = {
  readonly shown: HelperShown | null;
  /** The tab in front: the helper's only while one is shown. */
  readonly tab: PaneTab;
  readonly setTab: (tab: PaneTab) => void;
  readonly show: (helper: HelperShown) => void;
  readonly close: () => void;
  /** The helper tab's panel, which the thread renders the helper into. */
  readonly slot: HTMLElement | null;
  readonly setSlot: (el: HTMLElement | null) => void;
};

export const HelperPaneContext = createContext<HelperPane | null>(null);

/** The pane's helper, where the room gives one (a part rendered alone, as in a test, has none). */
export const useHelperPane = (): HelperPane | null => useContext(HelperPaneContext);

/** The room's pane state, for the conversation `scope` (its open conversation, or its matter): a helper shown in
 * another scope is shown no more. `reveal` shows the papers' pane where it is hidden. */
export function useHelperPaneState(scope: string | null, reveal: () => void): HelperPane {
  const [held, setHeld] = useState<{ scope: string | null; shown: HelperShown } | null>(null);
  const [tab, setTab] = useState<PaneTab>("papers");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // the newest reveal, read only on a press: the value below stays the same object while nothing it shows changes,
  // so the room rendering again (a streamed chunk) renders no helper's line again
  const revealing = useRef(reveal);
  useEffect(() => {
    revealing.current = reveal;
  }, [reveal]);
  const shown = held !== null && held.scope === scope ? held.shown : null;
  const show = useCallback(
    (helper: HelperShown) => {
      setHeld({ scope, shown: helper });
      setTab("helper");
      revealing.current();
    },
    [scope],
  );
  const close = useCallback(() => {
    setHeld(null);
    setTab("papers");
  }, []);
  return useMemo(
    () => ({
      shown,
      // the helper's tab only while one is shown; the view's, the room keeps to a view beside (views/beside.ts)
      tab: shown === null && tab === "helper" ? "papers" : tab,
      setTab,
      show,
      close,
      slot,
      setSlot,
    }),
    [shown, tab, show, close, slot],
  );
}
