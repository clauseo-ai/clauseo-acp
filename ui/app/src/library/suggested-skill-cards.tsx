// The suggested skills as cards (UC-1900 on), in the suggested tools' form (suggested-tools.tsx): in groups by
// country, the lawyer's first. Each card: the skill's name, who wrote it, what it does, its kind of work, and Add…,
// which asks first (suggested-skill-add.tsx). Once the lawyer's list holds it the card says Added; a skill added from
// this card while it stands also offers Undo, which removes it at once (it was just added, so nothing is asked). A
// skill added earlier is removed from the list, behind its own question. Settings › Skills, Skills and connectors'
// Add a skill and first start each show them, and each reads its list again after a change (`onChanged`). Where the
// list covers more than one kind of work (not in first start, whose list is short), a Kind of work select above the
// groups shows one kind's cards alone; within a country the cards stand by kind of work. Skills and connectors' list
// (`few`) opens on first start's few, with Show all under them; a kind of work picked shows all of that kind.
import {
  SuggestedSkillCard,
  SuggestedTools,
} from "@clauseo/components/clauseo/suggested-tools.tsx";
import type { Region } from "@clauseo/components/clauseo/suggested-order.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { HeadingLevel } from "@clauseo/components/clauseo/heading.tsx";
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { Select } from "@clauseo/components/ui/select.tsx";
import { useState } from "react";
import type {
  MatterId,
  SkillArea,
  SuggestedSkill,
  SuggestedSkillId,
} from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { regionName } from "../settings/sections/tools-suggested.ts";
import { AddSuggestedSkill } from "./suggested-skill-add.tsx";
import { areasOf, areaWords, FACTS, nameOf, skillGroups } from "./suggested-skills.ts";

export function SuggestedSkillCards({
  transport,
  list,
  added,
  region,
  firstStart = false,
  matter = null,
  level = 4,
  few = false,
  onChanged,
}: {
  transport: HostTransport;
  /** The host's list. */
  list: readonly SuggestedSkill[];
  /** The suggestions the lawyer's list holds, each with its skill's id there. */
  added: ReadonlyMap<SuggestedSkillId, string>;
  /** The lawyer's country, guessed from the time zone: its group leads. */
  region: Region | null;
  /** First start's cards only. */
  firstStart?: boolean;
  /** The matter in view, which a skill may go to alone. */
  matter?: { id: MatterId; name: string } | null;
  /** The level of each country's heading. */
  level?: 3 | 4;
  /** Skills and connectors' list: first start's few until Show all is pressed or a kind of work is picked. */
  few?: boolean;
  /** After an add or an undo: the list read again. */
  onChanged: () => void;
}) {
  const { lang } = useDisplay();
  const [asking, setAsking] = useState<SuggestedSkill | null>(null);
  // the skills added from these cards while they stand: those offer Undo
  const [mine, setMine] = useState<ReadonlySet<SuggestedSkillId>>(new Set());
  const [undoing, setUndoing] = useState<SuggestedSkillId | null>(null);
  const [area, setArea] = useState<SkillArea | "all">("all");
  const areas = firstStart ? [] : areasOf(list);
  // a kind of work the list no longer has (it changed under the select) shows every card
  const picked = area !== "all" && areas.includes(area) ? area : null;
  const [whole, setWhole] = useState(false);
  // the few are first start's and every one the lawyer has added (from here or before), so folding never hides an
  // added skill or its Undo; every card stands when there are no first-start ones or no fewer
  const kept = (s: SuggestedSkill) => s.first_start || added.has(s.id) || mine.has(s.id);
  const fewer = list.filter(kept).length;
  const folds = few && picked === null && list.some((s) => s.first_start) && fewer < list.length;
  const shown = folds && !whole ? list.filter(kept) : list;
  const groups = skillGroups(shown, region, firstStart, picked);
  if (groups.length === 0) return null;
  const undo = (id: SuggestedSkillId, pack: string) => {
    if (undoing !== null) return;
    setUndoing(id);
    transport
      .dispatch({
        command_id: crypto.randomUUID(),
        command: { remove_addon: { kind: "skill", id: pack } },
      })
      .catch(() => {})
      .finally(() => {
        setUndoing(null);
        setMine((s) => new Set([...s].filter((x) => x !== id)));
        onChanged();
      });
  };
  return (
    <>
      {areas.length > 1 && (
        <div className="sg-skill-filter" data-testid="suggested-skill-filter">
          <span aria-hidden="true">
            <Say>{sk(lang, "Kind of work")}</Say>
          </span>
          <Select
            label={sk(lang, "Kind of work")}
            value={picked ?? "all"}
            options={[
              { value: "all", label: sk(lang, "All kinds of work") },
              ...areas.map((a) => ({ value: a, label: areaWords(lang, a) })),
            ]}
            onValueChange={setArea}
          />
        </div>
      )}
      <HeadingLevel level={level}>
        <SuggestedTools
          testId="suggested-skills"
          groups={groups.map((g) => ({
            key: g.region ?? "any",
            title: regionName(lang, g.region),
            cards: g.items.map((skill) => {
              const name = nameOf(lang, skill.id);
              const pack = added.get(skill.id);
              const action =
                pack === undefined ? (
                  <Button
                    kind="tone"
                    size="small"
                    aria-label={`${sk(lang, "Add…")} ${name}`}
                    data-testid="suggested-skill-add-open"
                    onClick={() => setAsking(skill)}
                  >
                    {sk(lang, "Add…")}
                  </Button>
                ) : (
                  <span className="sg-skill-added">
                    <Done testId="suggested-skill-added">
                      <Say>{sg(lang, "Added")}</Say>
                    </Done>
                    {mine.has(skill.id) && (
                      <Button
                        kind="quiet"
                        size="small"
                        aria-label={`${sk(lang, "Undo")} ${name}`}
                        disabled={undoing !== null}
                        data-testid="suggested-skill-undo"
                        onClick={() => undo(skill.id, pack)}
                      >
                        {sk(lang, "Undo")}
                      </Button>
                    )}
                  </span>
                );
              return (
                <SuggestedSkillCard
                  key={skill.id}
                  id={skill.id}
                  name={name}
                  by={sk(lang, "By {author}", { author: skill.author })}
                  does={sk(lang, FACTS[skill.id].does)}
                  area={areaWords(lang, skill.area)}
                  action={action}
                />
              );
            }),
          }))}
        />
      </HeadingLevel>
      {folds && (
        <span className="sg-skill-more">
          <Button
            kind="tone"
            size="small"
            aria-expanded={whole}
            data-testid="suggested-skill-all"
            onClick={() => setWhole(!whole)}
          >
            {whole
              ? sk(lang, "Show fewer")
              : sk(lang, "Show all {count} suggested skills", { count: list.length })}
          </Button>
        </span>
      )}
      {asking !== null && (
        <AddSuggestedSkill
          transport={transport}
          skill={asking}
          matter={matter}
          onClose={() => setAsking(null)}
          onAdded={() => {
            const id = asking.id;
            setMine((s) => new Set([...s, id]));
            onChanged();
          }}
        />
      )}
    </>
  );
}
