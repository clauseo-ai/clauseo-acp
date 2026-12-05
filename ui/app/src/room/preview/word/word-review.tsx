// The review bar at the foot of the page: the yellow dot (these changes wait for the lawyer's hand), "Change 2 of 5",
// previous and next, Reject, Accept and Accept all; after a decision, what it did and Undo. Accept and Reject go
// through the tracked changes' own path (room/word/revisions.ts), bound by whoever shows the view.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";

export type Said = { decision: "accept" | "reject"; left: number } | null;

export function WordReview({
  index,
  total,
  said,
  busy,
  held,
  canUndo,
  onStep,
  onAccept,
  onReject,
  onAcceptAll,
  onUndo,
}: {
  index: number;
  total: number;
  said: Said;
  busy: boolean;
  held: boolean;
  canUndo: boolean;
  onStep: (by: 1 | -1) => void;
  onAccept: () => void;
  onReject: () => void;
  onAcceptAll: () => void;
  onUndo: () => void;
}) {
  const { lang } = useDisplay();
  let line: string;
  if (said !== null) {
    const n = { n: said.left };
    if (said.decision === "accept")
      line =
        said.left === 0
          ? dw(lang, "Accepted. No changes left")
          : dw(lang, "Accepted. {n} changes left", n);
    else
      line =
        said.left === 0
          ? dw(lang, "Rejected. No changes left")
          : dw(lang, "Rejected. {n} changes left", n);
  } else line = dw(lang, "Change {n} of {total}", { n: Math.max(index, 0) + 1, total });
  const none = total === 0 || index < 0;
  return (
    <div
      className="wv-review"
      role="toolbar"
      aria-label={rdt(lang, "Tracked changes")}
      data-testid="wv-review"
    >
      <span className="wv-dot" aria-hidden="true" />
      <span className="wv-review-said" aria-live="polite" data-testid="wv-review-said">
        {line}
        {held && <> · {dw(lang, "Word has this file open")}</>}
      </span>
      {said !== null && canUndo ? (
        <Button kind="quiet" size="small" disabled={busy} onClick={onUndo} data-testid="wv-undo">
          {dw(lang, "Undo")}
        </Button>
      ) : null}
      <Button
        kind="quiet"
        size="small"
        shape="icon"
        aria-label={dw(lang, "Previous change")}
        disabled={none || index === 0}
        onClick={() => onStep(-1)}
        data-testid="wv-prev"
      >
        <span aria-hidden="true">‹</span>
      </Button>
      <Button
        kind="quiet"
        size="small"
        shape="icon"
        aria-label={dw(lang, "Next change")}
        disabled={none || index >= total - 1}
        onClick={() => onStep(1)}
        data-testid="wv-next"
      >
        <span aria-hidden="true">›</span>
      </Button>
      <Button
        kind="tone"
        size="small"
        disabled={none || busy}
        onClick={onReject}
        data-testid="wv-reject"
      >
        {rdt(lang, "Reject")}
      </Button>
      <Button
        kind="primary"
        size="small"
        disabled={none || busy}
        onClick={onAccept}
        data-testid="wv-accept"
      >
        {rdt(lang, "Accept")}
      </Button>
      <Button
        kind="quiet"
        size="small"
        disabled={total === 0 || busy}
        onClick={onAcceptAll}
        data-testid="wv-accept-all"
      >
        {rdt(lang, "Accept all")}
      </Button>
    </div>
  );
}
