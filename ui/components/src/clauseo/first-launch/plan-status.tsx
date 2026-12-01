// A plan's card on first start's Plan step, in every state but the two it waits in for the lawyer (its offer) and
// Connected: its download, its setting up, its sign-in in the browser, and a failure with its ways. The card's own
// language, not the working line's well: what is happening and, while bytes arrive, how far ("88 of 237 MB") on one
// row, a thin bar the card's width under it, then its ways: a failure's one main way as the card's own dark button,
// every other way a quiet one under it (Cancel, Use the system proxy, Details). The bar moves only when the host says
// bytes arrived, easing between its readings; with no bytes to count (setting up, the browser's sign-in) it sweeps,
// slowly. Neither moves under reduced motion or the lite rendering. The words come in the language from the app
// (install.tsx, welcome-foot.tsx), the same words as the working line's; only their drawing is the card's.
import { Progress } from "@base-ui/react/progress";
import type { Lang } from "../../lib/display.ts";
import { IconBreak } from "../../icons/icons.tsx";
import { Button } from "../../ui/button.tsx";
import { CopyForIt } from "../copy-for-it.tsx";
import { Say } from "../say.tsx";

/** One of the card's ways on, its press the line's own. `main`: the card's dark button (a failure's Try again, a
 * cancelled sign-in's Sign in again); else a quiet one under it. */
export type StatusWay = {
  words: string;
  press: () => void;
  testId?: string | undefined;
  main?: boolean;
};

/** What a plan's card shows while its plan is on its way, or stopped. */
export type PlanStatus = {
  /** What is happening, in the language: "Getting Claude ready…", "Finish signing in with your browser.". */
  words: string;
  /** How far, at the row's end ("88 of 237 MB"); null with no bytes to count. */
  amount: string | null;
  /** The bar: the share arrived, 0 to 100; "busy" for a wait with nothing to count; null for none. */
  bar: number | "busy" | null;
  /** What the bar says to assistive technology as its value, where it differs from the words (the download's
   * words with its bytes). */
  barText?: string | undefined;
  /** It stopped: the words in the error's tone, led by the break. */
  failed: boolean;
  /** The error's code, as the line's data-code. */
  code?: string | undefined;
  /** The line's state (downloading, waiting, failed…) and test id, as the working line's actions carry them. */
  state: string;
  lineId?: string | undefined;
  ways: readonly StatusWay[];
  /** A way that copies a note (a blocked download's Copy addresses), after the quiet ways. */
  copy?: { lang: Lang; label: string; text: string; testId?: string | undefined } | undefined;
};

/** A quiet way's button, as low as a line of small text, so the ways sit under the bar as the offer's fine print
 * sits under its button. */
const LINK = "h-auto min-h-0 py-0";

/** The bar: the share arrived, or a slow sweep with nothing to count. Named by the words over it. */
function Bar({
  value,
  words,
  valueText,
}: {
  value: number | "busy";
  words: string;
  valueText: string;
}) {
  return (
    <Progress.Root
      value={value === "busy" ? null : value}
      aria-valuetext={valueText}
      className="fs-bar"
      data-busy={value === "busy" ? "" : undefined}
    >
      <Progress.Label className="sr-only">{words}</Progress.Label>
      <Progress.Track className="fs-bar-track">
        <Progress.Indicator className="fs-bar-fill" />
      </Progress.Track>
    </Progress.Root>
  );
}

/** The card's status: the row, the bar, and the ways. */
export function PlanStatusView({ status }: { status: PlanStatus }) {
  const main = status.ways.filter((way) => way.main === true);
  const quiet = status.ways.filter((way) => way.main !== true);
  return (
    <div
      className="fs-status"
      data-testid={status.lineId}
      data-state={status.state}
      data-code={status.code}
      data-failed={status.failed ? "" : undefined}
    >
      {/* with a bar, the bar says the words as its name, so they're seen here and not read twice */}
      <p className="fs-status-row" aria-hidden={status.bar === null ? undefined : true}>
        {status.failed && <IconBreak size={16} className="fs-status-break" />}
        <span className="fs-status-words">
          <Say>{status.words}</Say>
        </span>
        {status.amount !== null && (
          <span className="fs-status-amount" data-testid="plan-amount">
            <Say>{status.amount}</Say>
          </span>
        )}
      </p>
      {status.bar !== null && (
        <Bar value={status.bar} words={status.words} valueText={status.barText ?? status.words} />
      )}
      {main.map((way) => (
        <Button
          key={way.words}
          kind="primary"
          className="fs-offer-act w-full whitespace-normal h-auto min-h-control py-s2 text-center"
          onClick={way.press}
          data-testid={way.testId}
        >
          {way.words}
        </Button>
      ))}
      {(quiet.length > 0 || status.copy !== undefined) && (
        <div className="fs-status-ways">
          {quiet.map((way) => (
            <Button
              key={way.words}
              kind="quiet"
              size="small"
              className={LINK}
              onClick={way.press}
              data-testid={way.testId}
            >
              {way.words}
            </Button>
          ))}
          {status.copy !== undefined && (
            <CopyForIt
              lang={status.copy.lang}
              label={status.copy.label}
              text={status.copy.text}
              className={LINK}
              {...(status.copy.testId === undefined ? {} : { testId: status.copy.testId })}
            />
          )}
        </div>
      )}
    </div>
  );
}
