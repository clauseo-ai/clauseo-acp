// First start's Skills and tools sheet (first-extras.css) as a stylesheet link from the app's own origin (the CSP's
// style-src 'self'), asked for beside the step's chunk (first-screen.tsx), so the cards never draw unstyled for a frame
// and the sheet isn't in the room's first load: only this module and the sheet's address are. As Versions' sheet
// (versions-chunk.ts): a sheet that failed is asked for again at the next call, and tests load none unless they ask.
import sheet from "./first-extras.css?url";

let loading: Promise<void> | null = null;

/** Resolves once the sheet has loaded, or failed (the step then draws unstyled this once). */
export function loadExtrasSheet(always = false): Promise<void> {
  if (import.meta.env.MODE === "test" && !always) return Promise.resolve();
  if (loading !== null) return loading;
  loading = new Promise<void>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = sheet;
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener(
      "error",
      () => {
        console.warn("The skills and tools stylesheet did not load");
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

/** Forgets the sheet asked for, for a test: the next call asks again. */
export function forgetExtrasSheet(): void {
  loading = null;
}
