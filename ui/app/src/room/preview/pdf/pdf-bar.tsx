// The PDF view's bar (pdf-view.tsx): "Page 6 of 18" with previous and next, the zoom (minus, its percent, which fits
// the width again, plus), then Find, Open and Expand, each its icon and its word as the Word view's bar draws them; over the whole window, the way back to the conversation and the
// file's name first. One row at every width: as the bar narrows, the acts' words give way to their icons (each named
// by its tooltip), then the page count and the zoom take their short forms ("6 / 18", "100%"). Under it, while open, the find's row: the words, "3 of 12" or why nothing is found, previous and
// next, and its close.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bw } from "@clauseo/components/lib/words-browser.ts";
import { pw } from "@clauseo/components/lib/words-preview.ts";
import {
  IconCross,
  IconExpand,
  IconOpen,
  IconPageBack,
  IconPageForward,
  IconSearch,
} from "@clauseo/components/icons/icons.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Tooltip } from "@clauseo/components/ui/tooltip.tsx";
import type { ReactElement, ReactNode, RefObject } from "react";
import type { Found } from "./stage.ts";

function Act({
  label,
  onPress,
  disabled = false,
  children,
  testId,
  pressed,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  children: ReactNode;
  testId?: string;
  pressed?: boolean;
}) {
  return (
    <Tooltip content={label} side="bottom">
      <Button
        kind="quiet"
        size="small"
        shape="icon"
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        data-testid={testId}
        onClick={onPress}
      >
        {children}
      </Button>
    </Tooltip>
  );
}

/** An act whose word gives way to its icon in a narrow bar (pdf.css): its word as its tooltip, so the icon alone is
 * still named on hover; the word stays its accessible name. */
function Labelled({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip content={label} side="bottom">
      {children}
    </Tooltip>
  );
}

export type BarState = {
  readonly page: number;
  readonly pages: number;
  readonly percent: number;
  readonly fit: boolean;
  /** The document stands: the page and zoom controls work. */
  readonly ready: boolean;
};

export function PdfBar({
  name,
  state,
  expanded,
  finding,
  onPage,
  onZoom,
  onFind,
  onOpenOutside,
  onExpand,
  onCollapse,
}: {
  name: string;
  state: BarState;
  expanded: boolean;
  finding: boolean;
  onPage: (page: number) => void;
  onZoom: (to: "in" | "out" | "fit") => void;
  onFind: () => void;
  onOpenOutside: () => void;
  onExpand: () => void;
  onCollapse: () => void;
}) {
  const { lang } = useDisplay();
  const { page, pages, percent, fit, ready } = state;
  return (
    <header className="pv-bar">
      {expanded && (
        <>
          <Button
            kind="quiet"
            size="small"
            className="pv-back"
            data-testid="preview-collapse"
            onClick={onCollapse}
          >
            <span aria-hidden="true">‹</span> {bw(lang, "Conversation")}
          </Button>
          <h2 className="pv-name">
            <bdi>{name}</bdi>
          </h2>
        </>
      )}
      <div className="pv-group" data-testid="pdf-pages">
        <Act
          label={pw(lang, "Previous page")}
          disabled={!ready || page <= 1}
          onPress={() => onPage(page - 1)}
        >
          <IconPageBack size={16} />
        </Act>
        <span className="pv-count" aria-live="polite">
          {ready && (
            <>
              <span className="pv-long">
                {pw(lang, "Page {n} of {count}", { n: page, count: pages })}
              </span>
              <span className="pv-short" aria-hidden="true">{`${page} / ${pages}`}</span>
            </>
          )}
        </span>
        <Act
          label={pw(lang, "Next page")}
          disabled={!ready || page >= pages}
          onPress={() => onPage(page + 1)}
        >
          <IconPageForward size={16} />
        </Act>
      </div>
      <div className="pv-group">
        <Act label={pw(lang, "Zoom out")} disabled={!ready} onPress={() => onZoom("out")}>
          <span aria-hidden="true" className="pv-sign">
            −
          </span>
        </Act>
        <Tooltip content={pw(lang, "Fit width")} side="bottom">
          <Button
            kind="quiet"
            size="small"
            className="pv-zoom"
            aria-pressed={fit}
            disabled={!ready}
            data-testid="pdf-fit"
            onClick={() => onZoom("fit")}
          >
            {fit ? (
              <>
                <span className="pv-long">{pw(lang, "Fit width")}</span>
                <span className="pv-short" aria-hidden="true">{`${percent}%`}</span>
              </>
            ) : (
              `${percent}%`
            )}
          </Button>
        </Tooltip>
        <Act label={pw(lang, "Zoom in")} disabled={!ready} onPress={() => onZoom("in")}>
          <span aria-hidden="true" className="pv-sign">
            +
          </span>
        </Act>
      </div>
      <div className="pv-acts">
        <Labelled label={pw(lang, "Find")}>
          <Button
            kind="quiet"
            size="small"
            disabled={!ready}
            aria-pressed={finding}
            onClick={onFind}
            data-testid="pdf-find"
          >
            <IconSearch size={16} />
            <span className="pv-word">{pw(lang, "Find")}</span>
          </Button>
        </Labelled>
        <Labelled label={pw(lang, "Open")}>
          <Button
            kind="quiet"
            size="small"
            onClick={onOpenOutside}
            data-testid="preview-open-outside"
          >
            <IconOpen size={16} />
            <span className="pv-word">{pw(lang, "Open")}</span>
          </Button>
        </Labelled>
        {!expanded && (
          <Labelled label={bw(lang, "Expand")}>
            <Button kind="quiet" size="small" onClick={onExpand} data-testid="preview-expand">
              <IconExpand size={16} />
              <span className="pv-word">{bw(lang, "Expand")}</span>
            </Button>
          </Labelled>
        )}
      </div>
    </header>
  );
}

export function FindRow({
  query,
  found,
  scan,
  field,
  onQuery,
  onStep,
  onClose,
}: {
  query: string;
  found: Found | null;
  /** The file holds no words a find can reach. */
  scan: boolean;
  field: RefObject<HTMLInputElement | null>;
  onQuery: (query: string) => void;
  onStep: (previous: boolean) => void;
  onClose: () => void;
}) {
  const { lang } = useDisplay();
  const label = pw(lang, "Find in this document");
  const said =
    query === "" || found === null || found.state === "pending"
      ? ""
      : scan
        ? pw(lang, "A scan: its words can't be searched.")
        : found.total === 0
          ? pw(lang, "No matches")
          : pw(lang, "{n} of {count}", { n: found.current, count: found.total });
  return (
    <div className="pv-find" role="search" data-testid="pdf-find-row">
      <IconSearch size={16} className="pv-find-icon" />
      <input
        ref={field}
        className="pv-find-field"
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        spellCheck={false}
        onChange={(e) => onQuery(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onStep(e.shiftKey);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <span className="pv-find-said" aria-live="polite" data-testid="pdf-find-said">
        {said}
      </span>
      <Act
        label={pw(lang, "Previous match")}
        disabled={found === null || found.total === 0}
        onPress={() => onStep(true)}
      >
        <IconPageBack size={16} />
      </Act>
      <Act
        label={pw(lang, "Next match")}
        disabled={found === null || found.total === 0}
        onPress={() => onStep(false)}
      >
        <IconPageForward size={16} />
      </Act>
      <Act label={pw(lang, "Close find")} onPress={onClose}>
        <IconCross size={16} />
      </Act>
    </div>
  );
}
