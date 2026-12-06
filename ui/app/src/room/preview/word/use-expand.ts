// Expand and back: the Expand pressed goes once pressed, so the focus goes into the expanded view, which a screen
// reader names; back in the pane, it goes to Expand again. Only focus that is the view's to move: in it, or fallen out
// of it to the window's body. Not a component: word-view.tsx uses it.
import { useLayoutEffect, useRef, type RefObject } from "react";

export function useExpandFocus(root: RefObject<HTMLDivElement | null>, expanded: boolean) {
  const was = useRef(expanded);
  useLayoutEffect(() => {
    if (was.current === expanded) return;
    was.current = expanded;
    const r = root.current;
    const on = document.activeElement;
    if (r === null || (on !== null && on !== document.body && !r.contains(on))) return;
    if (expanded) r.focus({ preventScroll: true });
    else r.querySelector<HTMLElement>("[data-testid=wv-expand]")?.focus({ preventScroll: true });
  }, [root, expanded]);
}
