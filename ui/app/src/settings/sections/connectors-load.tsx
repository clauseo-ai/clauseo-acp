// Connectors' body (U15) in a chunk of its own, loaded when Tools opens its Clauseo connectors panel
// (mcp-tools-clauseo.tsx): a bare dynamic import (vite.config.ts's SETTINGS_BARE_CHUNKS) from Tools' own chunk, so
// neither the settings window's first load nor Tools' list carries it.
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense } from "react";
import type { SectionContext } from "../sections.tsx";

const Body = lazy(() => late(import("./connectors.tsx")).then((m) => ({ default: m.Connectors })));

/** The section's body, once its chunk is in; nothing before. */
export function ConnectorsSection({ ctx }: { ctx: SectionContext }) {
  return (
    <Suspense fallback={null}>
      <Body ctx={ctx} />
    </Suspense>
  );
}
