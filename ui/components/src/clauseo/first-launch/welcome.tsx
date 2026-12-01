// The anonymous counts' block on first start's Welcome (first-steps.tsx; UD1's switch, D-052): on by default, said
// plainly before anything is sent: why a small team asks for them, what they never hold, the system's switch with a
// link to what's sent, and where to turn them off (run 4, proposal A). The first screen's old one-page welcome that
// held the counts until run 3 gave way to the steps.
import { useId } from "react";
import { useFirstLaunchWords } from "../../lib/words-first-launch.ts";
import { useDisplay } from "../../lib/display.ts";
import { st } from "../../lib/words-settings.ts";
import { Switch } from "../../ui/switch.tsx";
import { Say } from "../say.tsx";

/** The counts switch: on by default; `locked` when the firm's policy keeps counts off: shown off, with no control. */
export type CountsSwitch = { on: boolean; locked: boolean; onChange: (on: boolean) => void };

/** Anonymous counts of how Clauseo is used, on by default and said plainly: a quiet heading, why they help and what
 * they never hold, the system's switch with its name beside it, and where to turn them off. Under the firm's lock the
 * switch stands off and can't be pressed or focused (assistive technology still hears it, off), with Settings' own
 * words for a locked row and no word of turning off what the firm already keeps off. */
export function Counts({
  on,
  locked,
  onChange,
  onWhatsSent,
  testId,
}: CountsSwitch & { onWhatsSent?: (() => void) | undefined; testId?: string | undefined }) {
  const w = useFirstLaunchWords();
  const { lang } = useDisplay();
  const head = useId();
  const shown = on && !locked;
  return (
    <div className="fl-counts" role="group" aria-labelledby={head}>
      <h2 id={head} className="fl-counts-head">
        <Say>{w("Help a small team make Clauseo better")}</Say>
      </h2>
      <p>
        <Say>
          {w(
            "Clauseo is new. Anonymous counts tell us which features lawyers use, how long answers take and when Clauseo crashes, so we fix what matters first.",
          )}
        </Say>
      </p>
      <p>
        <Say>
          {w(
            "They never include your papers, your questions, the answers, or the names of your clients, matters or files, so nothing can touch client confidentiality.",
          )}
        </Say>
      </p>
      <div className="fl-counts-row">
        <span className="fl-counts-switch" data-testid={testId} data-state={shown ? "on" : "off"}>
          <Switch
            checked={shown}
            onCheckedChange={onChange}
            disabled={locked}
            label={w("Send anonymous counts")}
          />
        </span>
        {/* the switch's own name, seen; assistive technology hears it once, on the switch */}
        <span className="text-primary" aria-hidden="true">
          {w("Send anonymous counts")}
        </span>
        {locked && (
          <span className="text-primary">
            <Say>{st(lang, "Managed by firm")}</Say>
          </span>
        )}
        {onWhatsSent !== undefined && (
          <button type="button" className="fl-inline-link" onClick={onWhatsSent}>
            {w("What's sent")}
          </button>
        )}
      </div>
      {!locked && (
        <p>
          <Say>{w("You can turn this off any time in Settings › Privacy.")}</Say>
        </p>
      )}
    </div>
  );
}
