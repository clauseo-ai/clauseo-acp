// The Word preview's chunk: what the room loads the first time a .docx opens in a tab, with its own sheet, so the
// room's first load carries none of the preview, its reader or its words. The reader itself runs in its own worker
// (@clauseo/components/docx/worker.ts), which this chunk starts per file.
import sheet from "./word-view.css?url";

export { WordView, type WordViewProps, type WordReviewProps } from "./word-view.tsx";

let loading: Promise<void> | null = null;

/** The preview's sheet as a stylesheet link from the app's own origin (the CSP's style-src 'self'); resolves once it
 * has loaded, or failed, so the preview never draws unstyled for a frame. A sheet that failed is asked for again at the
 * next call. Tests load none, as the tracked changes' panel's don't (room/word/changes-chunk.ts). */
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
        console.warn("the Word preview's stylesheet did not load");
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
