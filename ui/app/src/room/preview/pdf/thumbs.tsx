// The pages down the side of a PDF over the whole window (pdf-view.tsx): each page small, at its own shape, drawn as it
// scrolls into the list and kept drawn; the page in view is marked and kept in sight, and a press goes to that page.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useRef } from "react";

/** A thumbnail's width in CSS px. */
const WIDTH = 112;

function Thumb({
  document,
  n,
  current,
  onGo,
  watch,
}: {
  document: PDFDocumentProxy;
  n: number;
  current: boolean;
  onGo: (n: number) => void;
  watch: (el: Element, draw: () => void) => () => void;
}) {
  const { lang } = useDisplay();
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = button.current;
    const paint = canvas.current;
    if (el === null || paint === null) return;
    let drawn = false;
    // gone (collapsed, the file closed): a page that arrives late draws nothing
    let gone = false;
    let cancel: (() => void) | null = null;
    const draw = () => {
      if (drawn) return;
      drawn = true;
      void document.getPage(n).then(
        (page) => {
          if (gone) return;
          const base = page.getViewport({ scale: 1 });
          const ratio = globalThis.devicePixelRatio || 1;
          const viewport = page.getViewport({ scale: (WIDTH / base.width) * ratio });
          paint.width = Math.round(viewport.width);
          paint.height = Math.round(viewport.height);
          paint.style.setProperty("--ratio", `${base.width / base.height}`);
          const task = page.render({ canvas: paint, viewport });
          cancel = () => task.cancel();
          task.promise.catch(() => {});
        },
        // a page that can't be read (the file closed under it) leaves its box blank
        () => {},
      );
    };
    const unwatch = watch(el, draw);
    return () => {
      gone = true;
      unwatch();
      cancel?.();
      // its bitmap given back now, not when the collector next runs
      paint.width = 0;
      paint.height = 0;
    };
  }, [document, n, watch]);
  useEffect(() => {
    if (current) button.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <li>
      <button
        ref={button}
        type="button"
        className="pv-thumb"
        aria-current={current ? "page" : undefined}
        aria-label={pw(lang, "Page {n}", { n })}
        onClick={() => onGo(n)}
      >
        <canvas ref={canvas} className="pv-thumb-page" aria-hidden="true" />
        <span className="pv-thumb-n" aria-hidden="true">
          {n}
        </span>
      </button>
    </li>
  );
}

export function Thumbs({
  document,
  page,
  onGo,
}: {
  document: PDFDocumentProxy;
  page: number;
  onGo: (n: number) => void;
}) {
  const { lang } = useDisplay();
  const list = useRef<HTMLElement>(null);
  // one observer for every thumbnail: each draws once it comes within a screen of the list's view
  const draws = useRef(new Map<Element, () => void>());
  const observer = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) draws.current.get(entry.target)?.();
      },
      { root: list.current, rootMargin: "100% 0px" },
    );
    observer.current = seen;
    for (const el of draws.current.keys()) seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const watch = useCallback((el: Element, draw: () => void) => {
    draws.current.set(el, draw);
    observer.current?.observe(el);
    return () => {
      draws.current.delete(el);
      observer.current?.unobserve(el);
    };
  }, []);
  return (
    <nav ref={list} className="pv-thumbs" aria-label={pw(lang, "Pages")} data-testid="pdf-thumbs">
      <ol>
        {Array.from({ length: document.numPages }, (_, i) => (
          <Thumb
            key={i + 1}
            document={document}
            n={i + 1}
            current={page === i + 1}
            onGo={onGo}
            watch={watch}
          />
        ))}
      </ol>
    </nav>
  );
}
