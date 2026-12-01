// Skills and connectors' suggested skills, in the Skills list under the lawyer's own: a group in the list's form, its
// line on where the skills come from, then the suggested skills' cards (suggested-skill-cards.tsx) in their short form:
// the Kind of work select, first start's few, and Show all. Add… asks first, and a skill the lawyer's list holds says
// Added. The panel's See suggested skills (detail.tsx) brings the group into view and focus on its heading.
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { useId, useState, type Ref } from "react";
import type { MatterId, SuggestedSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { AddonView } from "./addons.ts";
import { SuggestedSkillCards } from "./suggested-skill-cards.tsx";
import { addedFromAddons } from "./suggested-skills.ts";

export function SuggestedSection({
  transport,
  list,
  items,
  matter,
  headRef,
  onChanged,
}: {
  transport: HostTransport;
  /** The host's list. */
  list: readonly SuggestedSkill[];
  /** The lawyer's list, for which suggestions it holds. */
  items: readonly AddonView[];
  /** The matter open last, which a skill may go to alone. */
  matter: { id: MatterId; name: string } | null;
  /** The group's heading, which See suggested skills scrolls to and focuses. */
  headRef: Ref<HTMLHeadingElement>;
  onChanged: () => void;
}) {
  const { lang } = useDisplay();
  const [region] = useState(guessRegion);
  const head = useId();
  return (
    <section
      className="lib-group lib-suggested"
      aria-labelledby={head}
      data-testid="library-suggested"
    >
      <h3 className="lib-group-head" id={head} ref={headRef} tabIndex={-1}>
        <span>{sk(lang, "Suggested skills")}</span>
      </h3>
      <p className="lib-suggested-line">
        <Say>
          {sk(
            lang,
            "Skills Clauseo suggests for your practice, each written by a lawyer or a legal team and shared for anyone to use.",
          )}
        </Say>
      </p>
      <SuggestedSkillCards
        transport={transport}
        list={list}
        added={addedFromAddons(items)}
        region={region}
        matter={matter}
        level={4}
        few
        onChanged={onChanged}
      />
    </section>
  );
}
