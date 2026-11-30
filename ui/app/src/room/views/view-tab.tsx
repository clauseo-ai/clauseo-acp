// The view beside, in its tab of the right-hand pane ("View: <title>", room-pane.tsx): its versions and the chosen one in
// its sealed frame (view-pane.tsx). Its code comes with the views' chunk; until it is in, the tab waits empty.
import { lazy, Suspense } from "react";
import { loadViews, type Beside } from "./beside.ts";

const ViewPane = lazy(() => loadViews().then((m) => ({ default: m.ViewPane })));

export function ViewTab({ beside }: { beside: Beside }) {
  return (
    <Suspense fallback={null}>
      <ViewPane key={beside.entry.view} beside={beside} />
    </Suspense>
  );
}
