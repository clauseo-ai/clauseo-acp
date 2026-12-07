// The review bar at the foot of the page: the yellow dot (these changes wait for the lawyer's hand), "Change 2 of 5",
// previous and next, Reject, Accept and Accept all; after a decision, what it did and Undo. Accept and Reject go
// through the tracked changes' own path (room/word/revisions.ts), bound by whoever shows the view.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { dw } from "@clauseo/components/lib/words-docx.ts";
import { rdt } from "@clauseo/components/lib/words-reader.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useState } from "react";
import { single } from "./keys.ts";

/** What the bar says after a decision: what it did and how many are left (under a filter, the person's); `kept` once
 * the file it changed has come back, so the next change on disk (someone else's) drops it. `changed`: the write was
 * refused because the file changed after it was drawn, and the page now shows it as it is. `unlike`: the host found
 * what the page showed not to be what the file holds (decision record 0068): nothing was written, and the page draws
 * the file again. `tied`: nothing was sent, as nothing of the change in hand is on the page. `lost`: a reload left
 * nothing in hand. */
export type Said =
  | { decision: "accept" | "reject"; left: number; kept?: boolean }
  | { changed: true; kept?: boolean; on?: string | null }
  | { unlike: true; kept?: boolean; on?: string | null }
  | { tied: true; kept?: boolean }
  | { lost: true; kept?: boolean }
  | null;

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
  filter = null,
  onEveryone,
  allHere = true,
  canDecide = true,
  tied = false,
  reading = false,
  drawn = null,
  unshown = 0,
  theirsUnshown = 0,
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
  /** Filtered to one person: whose, and how many of everyone else's changes are left, so the bar never says the
   * file has none while others' remain; with none of theirs left, `onEveryone` shows everyone's again. */
  filter?: { name: string; others: number } | null;
  onEveryone?: () => void;
  /** Every change of Accept all's set is shown here: the host refuses it otherwise, so it is off. */
  allHere?: boolean;
  /** The change in hand may be decided now (use-decide.ts): Accept and Reject are off where not. */
  canDecide?: boolean;
  /** The change in hand may never be decided here (an id it would send is a change not seen here): the bar says why,
   * with the way to Word. */
  tied?: boolean;
  /** A newer version is known and its page is not whole: no change is in hand, every key is off, and the words stay
   * as they were, so nothing moves. */
  reading?: boolean;
  /** The version whose page is whole: the bar says the page shows the file as it is only once a newer one is. */
  drawn?: string | null;
  /** How many changes are in parts the view doesn't draw (never steps here), and the way to see them. */
  unshown?: number;
  /** Filtered: how many of the person's own changes are not shown here, so the bar never says none of theirs is left
   * while one is. */
  theirsUnshown?: number;
  onOpenInWord?: () => void;
  onUndo: () => void;
}) {
  const { lang } = useDisplay();
  let line: string;
  // with no change left and nothing said yet, the latest decision speaks, so Undo stands beside its words
  const spoken = said ?? (total === 0 && decided !== null ? { decision: decided, left: 0 } : null);
  // filtered, with none of the person's left but others': whose are gone, and how many others' remain
  const othersLeft = filter !== null && filter.others > 0;
  const by = filter === null ? null : { name: filter.name, n: filter.others };
  if (refused != null) line = refused.sentence;
  // refused because the file changed: nothing was written, and the page now shows the file as it is; never "Try
  // again", which would be refused the same way
  // the page shows the file as it is only once the file read after the refusal is drawn
  else if (spoken !== null && "changed" in spoken)
    line =
      spoken.on !== undefined && spoken.on === drawn
        ? dw(lang, "This file changed after it was shown, so nothing was written.")
        : dw(
            lang,
            "This file changed after it was shown, so nothing was written. The page now shows it as it is.",
          );
  else if (spoken !== null && "unlike" in spoken)
    line =
      spoken.on !== undefined && spoken.on === drawn
        ? dw(lang, "What this page showed isn't what the file holds now, so nothing was written.")
        : dw(
            lang,
            "What this page showed isn't what the file holds now, so nothing was written. The page now shows the file as it is.",
          );
  else if (
    (spoken !== null && "tied" in spoken) ||
    (tied && (spoken === null || "decision" in spoken))
  )
    line = dw(
      lang,
      "This change is tied to changes not shown here. Open the file in Word to decide it.",
    );
  else if (spoken !== null && "lost" in spoken)
    line = dw(lang, "This file changed, so no change is in hand.");
  else if (spoken !== null) {
    const n = { n: spoken.left };
    const accept = spoken.decision === "accept";
    if (by !== null && spoken.left > 0)
      line = accept
        ? dw(lang, "Accepted. {n} left from {name}", { n: spoken.left, name: by.name })
        : dw(lang, "Rejected. {n} left from {name}", { n: spoken.left, name: by.name });
    // filtered, none of theirs left here while one of theirs is in a part the page doesn't draw: never "No changes
    // left from" them (the others' are counted beside, under Changes not shown here or on the page)
    else if (by !== null && theirsUnshown > 0)
      line = accept
        ? dw(lang, "Accepted. No changes left here from {name}", by)
        : dw(lang, "Rejected. No changes left here from {name}", by);
    else if (by !== null && othersLeft)
      line = accept
        ? dw(lang, "Accepted. No changes left from {name}. {n} from others.", by)
        : dw(lang, "Rejected. No changes left from {name}. {n} from others.", by);
    // filtered, none of theirs left and no one else's on the page: theirs only, never "No changes left"
    else if (by !== null)
      line = accept
        ? dw(lang, "Accepted. No changes left from {name}", by)
        : dw(lang, "Rejected. No changes left from {name}", by);
    // none left here while the file holds changes this view doesn't show: never "No changes left"
    else if (spoken.left === 0 && unshown > 0)
      line = accept
        ? dw(lang, "Accepted. No changes left here")
        : dw(lang, "Rejected. No changes left here");
    // none, one, or more: each its own sentence, never "1 changes"
    else if (accept)
      line =
        spoken.left === 0
          ? dw(lang, "Accepted. No changes left")
          : spoken.left === 1
            ? dw(lang, "Accepted. 1 change left")
            : dw(lang, "Accepted. {n} changes left", n);
    else
      line =
        spoken.left === 0
          ? dw(lang, "Rejected. No changes left")
          : spoken.left === 1
            ? dw(lang, "Rejected. 1 change left")
            : dw(lang, "Rejected. {n} changes left", n);
  } else if (by !== null && total === 0 && theirsUnshown > 0)
    line = dw(lang, "No changes left here from {name}", by);
  else if (by !== null && total === 0 && othersLeft)
    line = dw(lang, "No changes left from {name}. {n} from others.", by);
  else if (by !== null && total === 0) line = dw(lang, "No changes left from {name}", by);
  // nothing to step through (every change in a part the page doesn't draw): never "Change 1 of 0"
  else if (total === 0) line = dw(lang, "No changes here");
  else line = dw(lang, "Change {n} of {total}", { n: Math.max(index, 0) + 1, total });
  // while a newer version is drawn, the words it said before stay: nothing moves, and nothing can be pressed
  const [before, setBefore] = useState({ line, unshown });
  if (!reading && (before.line !== line || before.unshown !== unshown))
    setBefore({ line, unshown });
  if (reading) ({ line, unshown } = before);
  const none = reading || total === 0 || index < 0;
  // filtered, with none of the person's left: nothing to step through or decide, only the way back
  const idle = othersLeft && total === 0;
  /** A key with nothing to do here: kept in its place, unseen and out of reach, so the keys never move. */
  const away = (gone: boolean, testId: string) =>
    gone
      ? { "data-away": "", "aria-hidden": true as const, tabIndex: -1, disabled: true }
      : { "data-testid": testId };
  return (
    <div
      className="wv-review"
      role="toolbar"
      aria-label={rdt(lang, "Tracked changes")}
      data-testid="wv-review"
    >
      {/* what the bar says, and the way on from it: at the start, growing away from the keys */}
      <span className="wv-review-words">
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
                tabIndex={0}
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
        {tied && !reading && refused == null && onOpenInWord !== undefined && (
          <Button kind="tone" size="small" onClick={onOpenInWord} data-testid="wv-tied-word">
            {rdt(lang, "Open in Word")}
          </Button>
        )}
        {othersLeft && total === 0 && onEveryone !== undefined && (
          <Button kind="tone" size="small" onClick={onEveryone} data-testid="wv-everyone">
            {dw(lang, "Show everyone's changes")}
          </Button>
        )}
        {refused?.way !== undefined && (
          <Button
            kind="tone"
            size="small"
            onClick={refused.way.onPress}
            data-testid="wv-refused-way"
          >
            {refused.way.label}
          </Button>
        )}
      </span>
      {/* the keys stand in one place whatever the bar says or shows: Undo's place is kept when there is none, and a
          key with nothing to do stays where it is, unseen, so nothing else comes under the pointer */}
      <span className="wv-review-keys">
        <Button
          kind="quiet"
          size="small"
          disabled={busy}
          onClick={single(onUndo)}
          {...away(!(refused == null && canUndo), "wv-undo")}
        >
          {dw(lang, "Undo")}
        </Button>
        <Button
          kind="quiet"
          size="small"
          shape="icon"
          aria-label={dw(lang, "Previous change")}
          disabled={none || index === 0}
          onClick={() => onStep(-1)}
          {...away(idle, "wv-prev")}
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
          {...away(idle, "wv-next")}
        >
          <span aria-hidden="true">›</span>
        </Button>
        <Button
          kind="tone"
          size="small"
          disabled={none || busy || !canDecide}
          onClick={single(onReject)}
          {...away(idle, "wv-reject")}
        >
          {rdt(lang, "Reject")}
        </Button>
        <Button
          kind="primary"
          size="small"
          disabled={none || busy || !canDecide}
          onClick={single(onAccept)}
          {...away(idle, "wv-accept")}
        >
          {rdt(lang, "Accept")}
        </Button>
      </span>
      {/* Accept all at the bar's edge: its words grow away from the keys */}
      <span className="wv-review-all">
        <Button
          kind="quiet"
          size="small"
          disabled={reading || total === 0 || busy || !allHere}
          onClick={single(onAcceptAll)}
          {...away(idle, "wv-accept-all")}
        >
          {from !== null && from.n === 1
            ? dw(lang, "Accept the one from {name}", { name: from.name })
            : from !== null && from.n > 1
              ? dw(lang, "Accept all {n} from {name}", { n: from.n, name: from.name })
              : rdt(lang, "Accept all")}
        </Button>
      </span>
    </div>
  );
}
