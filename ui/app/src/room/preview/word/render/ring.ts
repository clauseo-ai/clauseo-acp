// The change in hand ringed on the page: every change one decision on it decides (its step's members), each wherever
// it is drawn, so the ring shows all that Accept or Reject will write. The anchor returned is the first member's.
import { changeAnchor } from "./lane.ts";

export function ring(
  sheet: HTMLElement,
  step: { members: readonly { c: { key: string } }[] },
): HTMLElement | null {
  const keys = step.members.map((m) => m.c.key);
  for (const el of sheet.querySelectorAll(".wv-ring")) el.classList.remove("wv-ring");
  for (const key of keys) {
    const k = CSS.escape(key);
    if (k === "") continue;
    let any = false;
    for (const el of sheet.querySelectorAll<HTMLElement>(`[data-c="${k}"]`)) {
      el.classList.add("wv-ring");
      any = true;
    }
    if (!any) sheet.querySelector(`[data-cs~="${k}"], [data-ck~="${k}"]`)?.classList.add("wv-ring");
  }
  return keys[0] === undefined ? null : changeAnchor(sheet, CSS.escape(keys[0]));
}
