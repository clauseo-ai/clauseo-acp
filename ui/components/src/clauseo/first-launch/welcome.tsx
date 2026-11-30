// The anonymous counts' line on first start's Welcome (first-steps.tsx; UD1's switch, D-052): on by default, said
// plainly before anything is sent, with the system's switch and a link to what's sent. The first screen's old one-page
// welcome that held it until run 3 gave way to the steps.
import { useFirstLaunchWords } from "../../lib/words-first-launch.ts";
import { useDisplay } from "../../lib/display.ts";
import { st } from "../../lib/words-settings.ts";
import { Switch } from "../../ui/switch.tsx";
import { Say } from "../say.tsx";

/** The counts switch: on by default; `locked` when the firm's policy keeps counts off: shown off, with no control. */
export type CountsSwitch = { on: boolean; locked: boolean; onChange: (on: boolean) => void };

/** Anonymous counts of how Clauseo is used, on by default and said plainly: one more line of the fine print at the
 * foot, with the system's switch where the others have their glyph. Under the firm's lock the switch stands off and
 * can't be pressed or focused (assistive technology still hears it, off), with Settings' own words for a locked row. */
export function Counts({
  on,
  locked,
  onChange,
  onWhatsSent,
  testId,
}: CountsSwitch & { onWhatsSent?: (() => void) | undefined; testId?: string | undefined }) {
  const w = useFirstLaunchWords();
  const { lang } = useDisplay();
  const shown = on && !locked;
  return (
    <div className="room-line fl-foot-line fl-counts">
      <span className="fl-counts-switch" data-testid={testId} data-state={shown ? "on" : "off"}>
        <Switch
          checked={shown}
          onCheckedChange={onChange}
          disabled={locked}
          label={w("Send anonymous counts")}
        />
      </span>
      <span>
        <span className="text-primary">
          <Say>{w("Send anonymous counts.")}</Say>
        </span>{" "}
        <span className="text-muted">
          <Say>
            {w(
              "How many questions, which features, how long answers take, and a short report if Clauseo crashes. Never your papers, your questions or the answers.",
            )}
          </Say>
        </span>
        {locked && (
          <>
            {" "}
            <span className="text-primary">
              <Say>{st(lang, "Managed by firm")}</Say>
            </span>
          </>
        )}
        {onWhatsSent !== undefined && (
          <>
            {" "}
            <button type="button" className="fl-inline-link" onClick={onWhatsSent}>
              {w("What's sent")}
            </button>
          </>
        )}
      </span>
    </div>
  );
}
