// Words chosen in the PDF (pdf-view.tsx): a small control under the end of the selection, "Ask about this | Copy". Ask
// about this hands the words, and the page they start on, to the tab's callback; the view shows it only when the tab
// gives one. Copy copies them as the system's own copy does. The control follows the selection as the pages scroll,
// and goes when the selection does.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import { useEffect, useState, type RefObject } from "react";
import type { Quote } from "../view.ts";

type Chosen = { quote: Quote; x: number; y: number };

/** The selection inside `desk`'s pages, with where its end stands in the desk; null for none. */
function chosenIn(desk: HTMLElement): Chosen | null {
  const selection = document.getSelection();
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = range.startContainer.parentElement;
  if (start === null || !desk.contains(start) || start.closest(".textLayer") === null) return null;
  const text = selection.toString().replace(/\s+/g, " ").trim();
  if (text === "") return null;
  const rects = range.getClientRects();
  const last = rects[rects.length - 1];
  if (last === undefined) return null;
  const box = desk.getBoundingClientRect();
  const page = Number(start.closest<HTMLElement>(".page")?.dataset["pageNumber"]);
  return {
    quote: Number.isInteger(page) && page > 0 ? { text, page } : { text },
    x: Math.min(Math.max(last.right - box.left, 80), box.width - 80),
    y: last.bottom - box.top + 6,
  };
}

/** The selection in `desk`, followed as it changes and as `scroller` scrolls. */
function useChosen(
  desk: RefObject<HTMLElement | null>,
  scroller: HTMLElement | null,
): Chosen | null {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = desk.current;
        setChosen(el === null ? null : chosenIn(el));
      });
    };
    const off = new AbortController();
    document.addEventListener("selectionchange", read, { signal: off.signal });
    scroller?.addEventListener("scroll", read, { passive: true, signal: off.signal });
    return () => {
      off.abort();
      cancelAnimationFrame(frame);
    };
  }, [desk, scroller]);
  return chosen;
}

export function ChosenWords({
  desk,
  scroller,
  onAsk,
}: {
  desk: RefObject<HTMLElement | null>;
  scroller: HTMLElement | null;
  onAsk: ((quote: Quote) => void) | undefined;
}) {
  const { lang } = useDisplay();
  const chosen = useChosen(desk, scroller);
  if (chosen === null) return null;
  const { quote, x, y } = chosen;
  return (
    <div
      className="pv-chosen"
      role="toolbar"
      aria-orientation="horizontal"
      data-testid="pdf-chosen"
      // placed by its own custom properties, read in preview.css (no style attribute: the CSP)
      ref={(el) => {
        el?.style.setProperty("--x", `${x}px`);
        el?.style.setProperty("--y", `${y}px`);
      }}
      // a press here keeps the selection
      onPointerDown={(e) => e.preventDefault()}
    >
      {onAsk !== undefined && (
        <>
          <button
            type="button"
            className="pv-chosen-act"
            data-testid="pdf-ask"
            onClick={() => onAsk(quote)}
          >
            {pw(lang, "Ask about this")}
          </button>
          <span className="pv-chosen-rule" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="pv-chosen-act"
        data-testid="pdf-copy"
        onClick={() => {
          document.execCommand("copy");
          document.getSelection()?.removeAllRanges();
        }}
      >
        {pw(lang, "Copy")}
      </button>
    </div>
  );
}
