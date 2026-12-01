// Keeping client work out of training (run 4): for each plan, a small copy of the provider's own settings row, its
// switch going from on to off once as it appears (still, already off, under reduced motion and lite), so the lawyer
// knows the switch on sight; beside it, the button that opens that settings page and the lawyer's own tick, kept on
// this computer by the app. First start's Plan step shows the panel under the cards once a plan is connected, a row per
// connected plan; Settings › Privacy shows the same rows. Clauseo can't see the provider's setting, so the tick is the
// lawyer's word, never a reading. The provider's words stay in its English (training-facts.ts).
import { useId, type ReactNode } from "react";
import { IconOpen } from "../../icons/icons.tsx";
import { useFirstLaunchWords } from "../../lib/words-first-launch.ts";
import { Button } from "../../ui/button.tsx";
import { Checkbox } from "../../ui/checkbox.tsx";
import { Say } from "../say.tsx";
import type { Plan } from "./gate.tsx";
import { NAME } from "./plan-names.ts";
import { PlanMark } from "./plan-marks.tsx";
import { TRAINING } from "./training-facts.ts";

/** The provider's settings row as its page draws it: where it is, the label, its line and the switch, going off. */
function Replica({ plan }: { plan: Plan }) {
  const at = TRAINING[plan];
  return (
    <div className="fs-replica" lang="en" aria-hidden="true" data-testid="training-replica">
      <p className="fs-replica-path">
        <PlanMark plan={plan} size={12} />
        {at.path}
      </p>
      <div className="fs-replica-row">
        <div className="fs-replica-words">
          <p className="fs-replica-label">{at.label}</p>
          <p className="fs-replica-line">{at.line}</p>
        </div>
        <span className="fs-replica-switch" />
      </div>
    </div>
  );
}

/** One plan's row: the copy of its settings row, Open {name} settings, and the lawyer's tick. `ticked` names the tick
 * once it is ticked (Settings says "You switched it off"); left out, it is "I've switched it off" either way. */
export function TrainingRow({
  plan,
  off,
  onOff,
  onOpen,
  ticked,
}: {
  plan: Plan;
  /** The lawyer ticked "I've switched it off" on this computer. */
  off: boolean;
  onOff: (off: boolean) => void;
  /** Opens the provider's settings page in the browser. */
  onOpen: () => void;
  ticked?: string;
}) {
  const w = useFirstLaunchWords();
  const name = NAME[plan];
  const tick = off && ticked !== undefined ? ticked : w("I've switched it off");
  return (
    <div
      className="fs-train-row"
      data-plan={plan}
      data-off={off ? "" : undefined}
      data-testid="training-row"
    >
      <Replica plan={plan} />
      <div className="fs-train-acts">
        <Button kind="tone" size="small" onClick={onOpen} data-testid="training-open">
          {w("Open {name} settings", { name })}
          <IconOpen size={14} />
        </Button>
        <div className="fs-train-tick">
          <Checkbox checked={off} onCheckedChange={onOff} label={tick} />
          <span onClick={() => onOff(!off)} data-testid="training-tick" aria-hidden="true">
            <Say>{tick}</Say>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The rows together, on one grid, so each plan's buttons stand under the other's. */
export function TrainingRows({ children }: { children: ReactNode }) {
  return <div className="fs-train-rows">{children}</div>;
}

/** First start's panel under the plans' cards: its heading, the one light line, and a row per connected plan. */
export function TrainingPanel({ rows }: { rows: ReactNode }) {
  const w = useFirstLaunchWords();
  const head = useId();
  return (
    <section className="fs-train" aria-labelledby={head} data-testid="training-panel">
      <h2 id={head} className="fs-train-head">
        <Say>{w("Keep client work out of training")}</Say>
      </h2>
      <p className="fs-train-line">
        <Say>
          {w(
            "You've read more privacy policies than we ever will. Here's the one switch that matters.",
          )}
        </Say>
      </p>
      <TrainingRows>{rows}</TrainingRows>
    </section>
  );
}
