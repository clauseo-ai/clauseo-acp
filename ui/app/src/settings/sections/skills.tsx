// Settings › Skills (UC-970 to UC-978, UC-1900 on): the skill packs Claude and ChatGPT may use, as `list_skill_packs`
// lists them. Each row: the pack's name, then where it came from ("Written by you" with Edit for one the lawyer wrote,
// "Suggested by Clauseo" for a suggested one, "Added on this computer" for another one the lawyer added, else its
// source address's host), one line when it can't load as it stands (with Turn on again for one changed since it was turned
// on), Remove for one added here (through the same confirm as Tools' Remove), and its switch. Under the list, Add a
// skill (RC A1, library/add-skill.tsx): a GitHub link, a skills.sh name, a zip or a folder, each previewed and then
// added with `add_skills`, then the list again; one line under it when the host refuses a switch or Remove. Under
// the list, Write a skill (write-skill.tsx, which Edit opens too) with what a skill is, then the suggested skills'
// cards (library/suggested-skill-cards.tsx), the lawyer's country first, then Add a skill. A firm that locks `skills.enabled` holds the switches. Every command goes through skills-commands.ts.
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { mw } from "@clauseo/components/lib/words-mcp-tools.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { say, ui } from "@clauseo/components/lib/words-ui.ts";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogPopup,
} from "@clauseo/components/ui/alert-dialog.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { Switch } from "@clauseo/components/ui/switch.tsx";
import { useState } from "react";
import type { PackStatus } from "../../transport/protocol.ts";
import type { SectionContext } from "../sections.tsx";
import { Group, PlateRow } from "./parts.tsx";
import { useSkills } from "./skills-commands.ts";
import { AddSkillPanel } from "../../library/add-skill.tsx";
import { SuggestedSkillCards } from "../../library/suggested-skill-cards.tsx";
import {
  addedFromPacks,
  nameOf as suggestedName,
  useSuggestedSkills,
} from "../../library/suggested-skills.ts";
import type { SuggestedSkillId } from "../../transport/bindings.ts";
import { WriteSkill, type WriteStart } from "../../library/write-skill.tsx";
import { guessRegion } from "@clauseo/components/clauseo/suggested-order.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { hostOf } from "./tools-model.ts";

/** A pack's name: a suggested skill's own words, else its manifest's name, else its id. */
const nameOf = (
  lang: Lang,
  pack: PackStatus,
  suggested: ReadonlyMap<string, SuggestedSkillId>,
): string => {
  const id = suggested.get(pack.id);
  return id === undefined ? (pack.name ?? pack.id) : suggestedName(lang, id);
};

export function SkillsSection({ ctx }: { ctx: SectionContext }) {
  const { lang } = useDisplay();
  const { packs, failed, busy, remove, turn, read } = useSkills(ctx.transport);
  const [removing, setRemoving] = useState<PackStatus | null>(null);
  const suggested = useSuggestedSkills(ctx.transport);
  const [region] = useState(guessRegion);
  const [writing, setWriting] = useState<WriteStart | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  if (packs === null) return null;
  const added = addedFromPacks(packs, suggested ?? []);
  const byPack = new Map([...added].map(([id, pack]) => [pack, id] as const));
  const nameOfPack = (pack: PackStatus) => nameOf(lang, pack, byPack);
  const locked = ctx.settings.locked.includes("skills.enabled");
  return (
    <div className="set-tools" data-testid="skills-section">
      <Group>
        {packs.length === 0 && (
          <PlateRow>
            <p className={settingNote} data-testid="skills-empty">
              {say(sk(lang, "No skills added yet."))}
            </p>
          </PlateRow>
        )}
        {packs.map((pack) => {
          const name = nameOfPack(pack);
          const host = pack.source_url === undefined ? "" : hostOf(pack.source_url);
          const loads = pack.state === "on" || pack.state === "off";
          return (
            <PlateRow key={pack.id} className="set-tools-row">
              <div className="min-w-0 flex-1" data-testid="skills-row">
                <p className={settingLabel}>
                  <bdi>{name}</bdi>
                </p>
                {pack.added_here === true ? (
                  <p className={settingNote} data-testid="skills-source">
                    {say(
                      sk(
                        lang,
                        pack.added_from === "written"
                          ? "Written by you"
                          : pack.added_from === "suggested"
                            ? "Suggested by Clauseo"
                            : "Added on this computer",
                      ),
                    )}
                  </p>
                ) : (
                  host !== "" && (
                    <p className={settingNote} lang="en" data-testid="skills-source">
                      <bdi>{host}</bdi>
                    </p>
                  )
                )}
                {!loads && (
                  <p className={settingNote} data-testid="skills-state">
                    {say(sk(lang, "Clauseo can't use this skill as it is."))}
                  </p>
                )}
              </div>
              {pack.state === "changed" && (
                <Button
                  kind="quiet"
                  size="small"
                  data-testid="skills-turn-on-again"
                  disabled={busy || locked}
                  onClick={() => turn(pack.id, true)}
                >
                  {sk(lang, "Turn on again")}
                </Button>
              )}
              {pack.added_from === "written" && (
                <Button
                  kind="quiet"
                  size="small"
                  data-testid="skills-edit"
                  aria-label={`${sk(lang, "Edit")} ${name}`}
                  disabled={busy}
                  onClick={() => setWriting({ k: "edit", id: pack.id, name })}
                >
                  {sk(lang, "Edit")}
                </Button>
              )}
              {pack.added_here === true && (
                <Button
                  kind="quiet"
                  size="small"
                  data-testid="skills-remove"
                  aria-label={`${mt(lang, "Remove")} ${name}`}
                  disabled={busy}
                  onClick={() => setRemoving(pack)}
                >
                  {mt(lang, "Remove")}
                </Button>
              )}
              <Switch
                checked={pack.state === "on"}
                disabled={busy || locked || !loads}
                label={name}
                onCheckedChange={(next) => turn(pack.id, next)}
              />
            </PlateRow>
          );
        })}
      </Group>
      <section className="skills-write" data-testid="skills-write-block">
        <p className={settingNote}>
          <Say>
            {sk(
              lang,
              "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
            )}
          </Say>
        </p>
        <span>
          <Button
            kind="tone"
            size="small"
            data-testid="skills-write"
            onClick={() => {
              setSaved(null);
              setWriting({ k: "new" });
            }}
          >
            {sk(lang, "Write a skill")}
          </Button>
        </span>
        {saved !== null && (
          <p className={settingNote} role="status" data-testid="skills-saved">
            <Say>
              {sk(lang, "Saved. Clauseo follows {name} from your next message.", { name: saved })}
            </Say>
          </p>
        )}
      </section>
      {suggested !== null && suggested.length > 0 && (
        <Group
          title={sk(lang, "Suggested skills")}
          note={sk(
            lang,
            "Skills Clauseo suggests for your practice, each written by a lawyer or a legal team and shared for anyone to use.",
          )}
          plate={false}
        >
          <SuggestedSkillCards
            transport={ctx.transport}
            list={suggested}
            added={added}
            region={region}
            onChanged={read}
          />
        </Group>
      )}
      <section data-testid="skills-add-block">
        <h3 className={settingLabel}>{sk(lang, "Add a skill")}</h3>
        <AddSkillPanel transport={ctx.transport} matter={null} scope0="all" onAdded={read} />
      </section>
      {failed !== null && (
        <p className="set-note" role="status" data-testid="skills-failed">
          {say(sk(lang, "Clauseo couldn't make that change. Your skills are as they were."))}
        </p>
      )}
      {writing !== null && (
        <WriteSkill
          transport={ctx.transport}
          start={writing}
          matter={null}
          onClose={() => setWriting(null)}
          onSaved={(name) => {
            setSaved(name);
            read();
          }}
        />
      )}
      <AlertDialog open={removing !== null} onOpenChange={(next) => !next && setRemoving(null)}>
        <AlertDialogPopup
          data-testid="skills-remove-confirm"
          undoable={false}
          title={say(
            mw(lang, "Remove {name}?", { name: removing === null ? "" : nameOfPack(removing) }),
          )}
          actions={
            <>
              <AlertDialogClose render={<Button kind="quiet" data-testid="skills-remove-cancel" />}>
                {ui(lang, "Cancel")}
              </AlertDialogClose>
              <AlertDialogClose
                render={<Button kind="tone" data-testid="skills-remove-ok" />}
                onClick={() => {
                  const pack = removing;
                  setRemoving(null);
                  if (pack !== null) remove(pack.id);
                }}
              >
                {mt(lang, "Remove")}
              </AlertDialogClose>
            </>
          }
        />
      </AlertDialog>
    </div>
  );
}
