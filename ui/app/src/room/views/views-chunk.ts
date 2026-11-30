// The interactive views' chunk: what the room loads the first time an answer holds a view, or a view is put beside
// (beside.ts's loadViews), with its own sheet, so the room's first load and an answer without a view carry none of the
// frame, the bridge, the pane or their words. It imports only what the first load holds (vite.config.ts's
// BARE_CHUNKS, vite-config.test.ts).
import sheet from "./views.css?url";

export { ViewRow } from "./view-row.tsx";
export { ViewPane } from "./view-pane.tsx";
export { forgetPages } from "./read-page.ts";

let loading: Promise<void> | null = null;

/** The views' sheet as a stylesheet link from the app's own origin (the CSP's style-src 'self'); resolves once it has
 * loaded, or failed, so a view never draws unstyled for a frame. A sheet that failed is asked for again at the next
 * call. Tests load none, as the tracked changes' don't (word/changes-chunk.ts). */
export function loadSheet(): Promise<void> {
  if (import.meta.env.MODE === "test") return Promise.resolve();
  if (loading !== null) return loading;
  loading = new Promise<void>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = sheet;
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener(
      "error",
      () => {
        console.warn("the interactive views' stylesheet did not load");
        link.remove();
        loading = null;
        resolve();
      },
      { once: true },
    );
    document.head.append(link);
  });
  return loading;
}
