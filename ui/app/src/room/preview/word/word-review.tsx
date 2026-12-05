// The review bar at the foot of the page: the yellow dot (these changes wait for the lawyer's hand), "Change 2 of 5",
// previous and next, Reject, Accept and Accept all; after a decision, what it did and Undo. Accept and Reject go
// through the tracked changes' own path (room/word/revisions.ts), bound by whoever shows the view.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";

/** What the bar says after a decision: what it did and how many are left; `kept` once the file it changed has come
 * back, so the next change on disk (someone else's) drops it. */
export type Said = { decision: "accept" | "reject"; left: number; kept?: boolean } | null;

export function WordReview({
  index,
  total,
  said,
  busy,
  held,
  canUndo,
  decided,
  refused,
  onStep,
  onAccept,
  onReject,
  onAcceptAll,
  from = null,
  unshown = 0,
  onOpenInWord,
  onUndo,
}: {
  index: number;
  total: number;
  said: Said;
  busy: boolean;
  held: boolean;
  canUndo: boolean;
  /** The latest decision Undo can take back, for the bar's words when no change is left to count. */
  decided: "accept" | "reject" | null;
  /** The host refused the latest decision: its sentence and the way on, shown in place of what it would have said. */
  refused: { sentence: string; way?: { label: string; onPress: () => void } } | null;
  onStep: (by: 1 | -1) => void;
  onAccept: () => void;
  onReject: () => void;
  onAcceptAll: () => void;
  /** Filtered to one person: Accept all names how many of theirs it decides, and whose. */
  from?: { n: number; name: string } | null;
  /** How many changes are in parts the view doesn't draw (never steps here), and the way to see them. */
  unshown?: number;
  onOpenInWord?: () => void;
  onUndo: () => void;
}) {
  const { lang } = useDisplay();
  let line: string;
  // with no change left and nothing said yet, the latest decision speaks, so Undo stands beside its words
  const spoken = said ?? (total === 0 && decided !== null ? { decision: decided, left: 0 } : null);
  if (refused != null) line = refused.sentence;
  else if (spoken !== null) {
    const n = { n: spoken.left };
    if (spoken.decision === "accept")
      line =
        spoken.left === 0
          ? dw(lang, "Accepted. No changes left")
          : dw(lang, "Accepted. {n} changes left", n);
    else
      line =
        spoken.left === 0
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
      <span
        className="wv-review-said"
        aria-live="polite"
        data-testid="wv-review-said"
        {...(refused != null && { "data-refused": "" })}
      >
        <span className="wv-dot" aria-hidden="true" />
        {line}
        {held && refused == null && <> · {dw(lang, "Word has this file open")}</>}
        {unshown > 0 && refused == null && (
          <>
            {" · "}
            <button
              type="button"
              className="wv-unshown"
              title={rdt(lang, "Open in Word")}
              onClick={onOpenInWord}
              data-testid="wv-unshown"
            >
              {dw(lang, "Changes not shown here: {n}", { n: unshown })}
            </button>
          </>
        )}
      </span>
      {refused?.way !== undefined && (
        <Button kind="tone" size="small" onClick={refused.way.onPress} data-testid="wv-refused-way">
          {refused.way.label}
        </Button>
      )}
      {refused == null && canUndo ? (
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
        {from === null
          ? rdt(lang, "Accept all")
          : dw(lang, "Accept all {n} from {name}", { n: from.n, name: from.name })}
      </Button>
    </div>
  );
}
