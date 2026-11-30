// Review cells' wrappers that press a control once it shows: an info tip (ui/info-tip.tsx), so the cell shows the words
// behind the icon, or any button a selector names (PressOnce), so the cell shows what the press brings.
import { useEffect, useRef, type ReactNode } from "react";

/** Presses the info tip named `label` once its button is on the page (the settings load after the first paint), so
 * the cell shows what the tip holds. */
export function OpenTip({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const press = () => {
      const button = el.querySelector<HTMLElement>(`button[aria-label="${label}"]`);
      if (button === null) return false;
      button.click();
      return true;
    };
    if (press()) return;
    const watch = new MutationObserver(() => {
      if (press()) watch.disconnect();
    });
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [label]);
  return <div ref={box}>{children}</div>;
}

/** Presses the first element `selector` names inside, once, as soon as it shows. */
export function PressOnce({ selector, children }: { selector: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const press = () => {
      if (pressed.current) return true;
      const target = el.querySelector<HTMLElement>(selector);
      if (target === null) return false;
      pressed.current = true;
      target.click();
      return true;
    };
    if (press()) return;
    const watch = new MutationObserver(() => {
      if (press()) watch.disconnect();
    });
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [selector]);
  return <div ref={box}>{children}</div>;
}
