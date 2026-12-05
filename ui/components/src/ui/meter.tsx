import { Meter as BaseMeter } from "@base-ui/react/meter";
import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/** How much of the plan is left: plenty, close to the limit, or the limit reached until the reset. Concrete in every
 * state, never red, which means the other side: the meter and the words say it. */
export type PlanState = "plenty" | "close" | "reached";

/** The fill's colour once the plan runs short: amber from 75% used, red from 95% (the room's plan-model.ts decides),
 * on the court's yellow line and red. None: the fill as its state draws it. */
export type PlanLevel = "amber" | "red";

/** The plan meter: the plan's name in primary with a 44 by 4 px meter, a rounded fill on the inset tone, and what's left
 * beneath it in the muted tone. With plenty left the fill is muted, as Settings' Plan and usage and the plan's card
 * draw it; from close to the limit the fill and the line turn to primary, the line at the chip's weight, so it's
 * noticed by its words and weight; from 75% used the fill turns amber and from 95% red (level), the 24 Nov ruling
 * after one question took a plan from 27% to 73%; reached, the meter stands empty as well. The meter tells
 * assistive technology the same in words. dragRegion makes the meter's four elements part of a title bar: a press on
 * them drags the window, as the toolbar's empty space does. */
export function PlanMeter({
  name,
  value,
  valueText,
  status,
  state = "plenty",
  level,
  track = true,
  inButton = false,
  dragRegion = false,
  muted = false,
  className,
}: {
  /** "Claude plan" */
  name: ReactNode;
  /** The share of the plan left, 0 to 100. */
  value: number;
  /** The value in words: "62 percent of the plan left". */
  valueText: string;
  /** "Plenty left until the 9:40 pm reset"; "" or null for no line, as while the first read runs. */
  status: ReactNode;
  state?: PlanState;
  /** Optional: amber or red, the fill's colour as the plan runs short; left out, as its state draws it. */
  level?: PlanLevel | undefined;
  /** Optional: false where there's no share to draw, an account billed by use or a plan whose figures
   * didn't come, so an empty track never reads as nothing left. */
  track?: boolean;
  /** Optional: the meter stands inside a button, as the toolbar's plan does when it opens its card. The
   * button is named by its words, so the meter drops its role, whose value text would take the plan's name's place in
   * the button's name, and the hidden "x" Base UI adds for VoiceOver. The host says the share in words itself. */
  inButton?: boolean;
  /** Optional: the meter's four elements carry data-tauri-drag-region, so a press on them drags the window. Only a
   * title bar passes it; the control itself knows nothing of the host. */
  dragRegion?: boolean;
  /** Optional: the figures are out of date, so the fill takes the muted numeral's tone (flat-num) in place of primary.
   * The track and the fill carry data-muted, whatever role the meter has. */
  muted?: boolean;
  className?: string;
}) {
  const drag = dragRegion ? true : undefined;
  return (
    <div
      className={cn("grid text-small text-muted", className)}
      data-state={state}
      data-level={level}
      data-tauri-drag-region={drag}
    >
      <BaseMeter.Root
        value={value}
        aria-valuetext={valueText}
        className="flex items-center gap-s2"
        data-tauri-drag-region={drag}
        {...(inButton ? { render: withoutHiddenX, role: "none", "aria-valuetext": undefined } : {})}
      >
        <BaseMeter.Label className="plan-meter-name text-primary" data-tauri-drag-region={drag}>
          {name}
        </BaseMeter.Label>
        {track && (
          <BaseMeter.Track
            className="relative block w-meter h-meter-h overflow-hidden rounded-meter bg-inset shadow-set-in-lights"
            data-muted={muted ? "" : undefined}
          >
            <BaseMeter.Indicator
              className={cn(
                "absolute inset-y-0 left-0 rounded-meter",
                muted
                  ? "bg-flat-num"
                  : level === "red"
                    ? "bg-red"
                    : level === "amber"
                      ? "bg-yellow-line"
                      : state === "plenty"
                        ? "bg-muted"
                        : "bg-primary",
              )}
              data-muted={muted ? "" : undefined}
            />
          </BaseMeter.Track>
        )}
      </BaseMeter.Root>
      {/* a space between the name and the line, as a reader sees them: the grid draws none, and a button named by its
          words then has its visible text, words apart, inside its name (axe's label-content-name-mismatch) */}
      {status !== "" && status !== null && " "}
      {status !== "" && status !== null && (
        <p
          className={cn(state !== "plenty" && "text-primary font-chip")}
          data-tauri-drag-region={drag}
        >
          {status}
        </p>
      )}
    </div>
  );
}

/** Base UI's meter root with its own children only: the hidden "x" it appends, its last child, left out; and without the
 * value attributes Base UI sets whatever the role, which role="none" may not carry (axe's aria-allowed-attr). */
function withoutHiddenX({
  "aria-valuenow": _now,
  "aria-valuemin": _min,
  "aria-valuemax": _max,
  ...props
}: ComponentProps<"div">) {
  const all = props.children;
  const kids = isValidElement<{ children?: ReactNode }>(all)
    ? Children.toArray(all.props.children).slice(0, -1)
    : all;
  return <div {...props}>{kids}</div>;
}
