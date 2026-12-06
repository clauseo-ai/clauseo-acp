// @vitest-environment happy-dom
// The pages down the side (thumbs.tsx) give their bitmaps back as they go: a closed PDF's thumbnails hold no canvas
// memory until the collector runs.
import type { PDFDocumentProxy } from "pdfjs-dist";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { Thumbs } from "./thumbs.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// every thumbnail is in view at once
class Seen {
  constructor(private readonly call: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.call([{ isIntersecting: true, target } as IntersectionObserverEntry], this as never);
  }
  unobserve() {}
  disconnect() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

test("a thumbnail's canvas is zeroed when the pages go", async () => {
  vi.stubGlobal("IntersectionObserver", Seen);
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
  };
  const pdf = { numPages: 2, getPage: async () => page } as unknown as PDFDocumentProxy;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Thumbs document={pdf} page={1} onGo={() => {}} />));
  const canvases = Array.from(host.querySelectorAll("canvas"));
  expect(canvases).toHaveLength(2);
  for (const c of canvases) expect(c.width).toBeGreaterThan(0);
  await act(async () => root.unmount());
  for (const c of canvases) expect([c.width, c.height]).toEqual([0, 0]);
});
