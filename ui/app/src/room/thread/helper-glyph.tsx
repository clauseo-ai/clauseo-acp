// A helper's state as a glyph, on its line in the answer and at its pane's head: the checking mark while it works, the
// tick once done, the break once failed, the stop once stopped. No spinner, no colour.
import { IconBreak, IconChecking, IconStop, IconTick } from "@clauseo/components/icons/icons.tsx";
import type { HelperState } from "./helper-view.ts";

export function HelperGlyph({ state }: { state: HelperState }) {
  const p = { size: 14 as const, className: "helper-glyph" };
  if (state === "working") return <IconChecking {...p} />;
  if (state === "done") return <IconTick {...p} />;
  if (state === "failed") return <IconBreak {...p} />;
  return <IconStop {...p} />;
}
