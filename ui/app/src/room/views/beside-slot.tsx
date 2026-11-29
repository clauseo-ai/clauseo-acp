// The wall's place: the papers, or the interactive view the lawyer put beside (beside.ts), with its versions, until
// Back. The pane's code comes with the views' chunk; while it loads the papers stay.
import { lazy, Suspense, useSyncExternalStore, type ReactNode } from "react";
import { loadViews, type RoomViews } from "./beside.ts";

const ViewPane = lazy(() => loadViews().then((m) => ({ default: m.ViewPane })));

export function BesideOr({ views, children }: { views: RoomViews; children: ReactNode }) {
  const beside = useSyncExternalStore(views.subscribe, views.beside, views.beside);
  if (beside === null) return children;
  return (
    <Suspense fallback={children}>
      <ViewPane key={beside.entry.view} views={views} beside={beside} />
    </Suspense>
  );
}
