// The frame both skill dialogs stand in (suggested-skill-add.tsx, write-skill.tsx): the components' wide dialog
// (wide-dialog.tsx), and the one question both ask, where the skill is on.
import { WideDialog } from "@clauseo/components/clauseo/wide-dialog.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { RadioGroup, RadioItem } from "@clauseo/components/ui/radio-group.tsx";
import { useId } from "react";
import type { AddonScope, MatterId } from "../transport/bindings.ts";

/** A skill dialog: the wide dialog. */
export const SkillDialog = WideDialog;

/** Where a skill is on, as Add a skill asks it: with a matter in view, that matter alone or every matter; with none,
 * every matter, said. */
export function ScopePick({
  matter,
  scope,
  onScope,
  disabled,
}: {
  matter: { id: MatterId; name: string } | null;
  scope: AddonScope;
  onScope: (scope: AddonScope) => void;
  disabled: boolean;
}) {
  const { lang } = useDisplay();
  const id = useId();
  return (
    <div className="skill-part">
      <p className="skill-part-head" id={`${id}-where`}>
        {sk(lang, "Use it in")}
      </p>
      {matter === null ? (
        <p className="skill-part-words">{lb(lang, "Every matter")}</p>
      ) : (
        <RadioGroup
          value={scope === "all" ? "all" : "matter"}
          aria-labelledby={`${id}-where`}
          disabled={disabled}
          className="add-skill-choices"
          onValueChange={(v) => onScope(v === "all" ? "all" : { matter: matter.id })}
        >
          {(
            [
              ["matter", lb(lang, "Only {matters}", { matters: matter.name })],
              ["all", lb(lang, "Every matter")],
            ] as const
          ).map(([value, name]) => (
            <span key={value} className="add-skill-choice">
              <RadioItem value={value} aria-labelledby={`${id}-${value}`} />
              <bdi id={`${id}-${value}`}>{name}</bdi>
            </span>
          ))}
        </RadioGroup>
      )}
    </div>
  );
}
