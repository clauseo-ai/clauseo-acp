// The preview's bar: the three views, Find, Open in Word and Expand; expanded, also who's changes show and the zoom.
// Find opens a field in the bar itself, so the page never moves when it opens.
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { IconExpand, IconOpen, IconSearch } from "@clauseo/components/icons/icons.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import type { View } from "./render/page.ts";

export type FindState = { open: boolean; query: string; hits: number; now: number };

export function WordBar({
  view,
  onView,
  expanded,
  onExpand,
  onCollapse,
  onOpenInWord,
  find,
  onFind,
  onFindStep,
  onFindClose,
  authors,
  only,
  onOnly,
  zoom,
  onZoom,
  findField,
}: {
  view: View;
  onView: (v: View) => void;
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onOpenInWord: () => void;
  find: FindState;
  onFind: (query: string | null) => void;
  onFindStep: (by: 1 | -1) => void;
  onFindClose: () => void;
  authors: readonly string[];
  only: string | null;
  onOnly: (author: string | null) => void;
  /** The page's zoom, and null where it fits the width. */
  zoom: { now: number; fit: boolean };
  onZoom: (to: number | "fit") => void;
  findField: React.RefObject<HTMLInputElement | null>;
}) {
  const { lang } = useDisplay();
  const select = useRef<HTMLSelectElement>(null);
  const views: [View, string][] = [
    ["changes", rdt(lang, "Changes")],
    ["final", dw(lang, "Final")],
    ["original", dw(lang, "Original")],
  ];
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onFindStep(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onFindClose();
    }
  };
  let findBox: ReactNode = (
    <Button kind="quiet" size="small" onClick={() => onFind("")} data-testid="wv-find">
      <IconSearch size={16} />
      {dw(lang, "Find")}
    </Button>
  );
  if (find.open)
    findBox = (
      <div className="wv-findbox" role="search">
        <IconSearch size={14} />
        <input
          ref={findField}
          type="search"
          value={find.query}
          aria-label={dw(lang, "Find in this document")}
          placeholder={dw(lang, "Find in this document")}
          spellCheck={false}
          onChange={(e) => onFind(e.target.value)}
          onKeyDown={onKey}
          data-testid="wv-find-field"
        />
        {find.query.trim() !== "" && (
          <span className="wv-count" aria-live="polite" data-testid="wv-find-count">
            {find.hits === 0
              ? dw(lang, "Not found")
              : dw(lang, "{n} of {total}", { n: find.now + 1, total: find.hits })}
          </span>
        )}
        <Button
          kind="quiet"
          size="small"
          shape="icon"
          aria-label={dw(lang, "Previous match")}
          disabled={find.hits === 0}
          onClick={() => onFindStep(-1)}
        >
          <span aria-hidden="true">‹</span>
        </Button>
        <Button
          kind="quiet"
          size="small"
          shape="icon"
          aria-label={dw(lang, "Next match")}
          disabled={find.hits === 0}
          onClick={() => onFindStep(1)}
        >
          <span aria-hidden="true">›</span>
        </Button>
        <Button
          kind="quiet"
          size="small"
          shape="icon"
          aria-label={dw(lang, "Close Find")}
          onClick={onFindClose}
        >
          <span aria-hidden="true">×</span>
        </Button>
      </div>
    );
  return (
    <div className="wv-bar" data-testid="wv-bar">
      {expanded && (
        <Button kind="quiet" size="small" onClick={onCollapse} data-testid="wv-collapse">
          <span aria-hidden="true">‹</span> {dw(lang, "Conversation")}
        </Button>
      )}
      <div className="wv-seg" role="group" aria-label={dw(lang, "How the document reads")}>
        {views.map(([v, said]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => onView(v)}
            data-testid={`wv-view-${v}`}
          >
            {said}
          </button>
        ))}
      </div>
      {expanded && authors.length > 1 && view === "changes" && (
        <select
          ref={select}
          className="wv-who"
          aria-label={dw(lang, "Changes by")}
          value={only ?? ""}
          onChange={(e) => onOnly(e.target.value === "" ? null : e.target.value)}
          data-testid="wv-only"
        >
          <option value="">{dw(lang, "Everyone")}</option>
          {authors.map((a) => (
            <option key={a} value={a}>
              {a === "" ? dw(lang, "Unknown author") : a}
            </option>
          ))}
        </select>
      )}
      <span className="wv-grow" />
      {findBox}
      {expanded && (
        <>
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            aria-label={dw(lang, "Zoom out")}
            onClick={() => onZoom(Math.max(0.3, Math.round((zoom.now - 0.1) * 10) / 10))}
          >
            <span aria-hidden="true">−</span>
          </Button>
          <button
            type="button"
            className="wv-zoom"
            aria-label={dw(lang, "Fit the width")}
            aria-pressed={zoom.fit}
            onClick={() => onZoom("fit")}
          >
            {Math.round(zoom.now * 100)}%
          </button>
          <Button
            kind="quiet"
            size="small"
            shape="icon"
            aria-label={dw(lang, "Zoom in")}
            onClick={() => onZoom(Math.min(3, Math.round((zoom.now + 0.1) * 10) / 10))}
          >
            <span aria-hidden="true">+</span>
          </Button>
        </>
      )}
      <Button kind="quiet" size="small" onClick={onOpenInWord} data-testid="wv-open-word">
        <IconOpen size={16} />
        {rdt(lang, "Open in Word")}
      </Button>
      {!expanded && (
        <Button kind="quiet" size="small" onClick={onExpand} data-testid="wv-expand">
          <IconExpand size={16} />
          {dw(lang, "Expand")}
        </Button>
      )}
    </div>
  );
}
