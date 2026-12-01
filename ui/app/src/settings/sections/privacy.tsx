// Settings, Privacy: what leaves this computer, and who sees it (design/03-system/src/pages/settings/sections-c.tsx,
// Privacy), holding only what is true now, icons first (DESIGN.md §Icons). The group's note says the calm truth first:
// the documents stay here, and only what an answer needs goes out, only to the rows below. Each row is one place: its
// mark, who, and one line naming exactly what goes there. One per plan the window knows (the question and the parts of
// the documents it reads, under the plan's own terms); the web (search words and page visits, and the rule in
// tools.txt that keeps client names out of searches, and while the browser is on what is typed into a site) unless
// the host's switches have both web tools off; and Clauseo's case-law server while that connector is on and added in
// any state but signed out (docs/firm-it.md, data.clauseo.chat). Under the rows, one line on what Clauseo fetches by
// itself, at start and from time to time (D-064): each plan's limits. Then Model training:
// each plan's training switch as first start draws it (training.tsx), its Open button and the lawyer's tick. Then the
// anonymous counts' switch (D-052), in the first run's words (UD1's "Send anonymous counts" and what they hold), the
// same `privacy.counts` the first run writes: SettingsView.privacy, a flip one SetPrivacySettings patch,
// settings_changed to both windows. A firm's lock shows it off and disabled, with "Managed by firm" under its line.
// After the first run's line, one sentence of Settings' own: crash reports go with counts (0060). The counts get no
// row above, since their switch says what they hold; there is no crash report switch.
//
// First of all, where the desktop lists one, the Permissions group: the first-start step's rows (permissions.tsx).
// The web tools' switches, interactive views and the unsafe sites let through are Web and views' (web.tsx, run 3).
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import type { ReactNode } from "react";
import { IconSearch, IconWebsite } from "@clauseo/components/icons/icons.tsx";
import { PlanMark } from "@clauseo/components/clauseo/first-launch/plan-marks.tsx";
import { sg } from "@clauseo/components/lib/words-suggested-tools.ts";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { TrainingRow, TrainingRows } from "@clauseo/components/clauseo/first-launch/training.tsx";
import {
  keepTrainingOff,
  openTraining,
  useTrainingOff,
} from "../../room/first-run/training-off.ts";
import { SettingRow } from "@clauseo/components/ui/settings-row.tsx";
import { PLAN_NAME } from "../../room/limits/plan-model.ts";
import type { AgentKind } from "../../transport/protocol.ts";
import type { SectionContext } from "../sections.tsx";
import { CASE_LAW } from "../../store/connectors.ts";
import { agentNames, kindOf } from "./connectors-model.ts";
import { PermissionsGroup } from "./permissions.tsx";
import { Group, PlateRow } from "./parts.tsx";
import { KINDS } from "./usage-note.ts";

/** The plans this window knows of, in the design's order: those in the limits view, or both while it has none. */
function plansOf(ctx: SectionContext): readonly AgentKind[] {
  const known = KINDS.filter((kind) => ctx.limits[kind] !== undefined);
  return known.length > 0 ? known : KINDS;
}

/** One place what leaves goes: its mark, who it goes to, and in one line exactly what goes there. */
function Dest({ id, icon, to, what }: { id: string; icon: ReactNode; to: string; what: string }) {
  const w = useSettingsWords();
  return (
    <PlateRow>
      <div className="flex items-start gap-s3" data-testid={`dest-${id}`}>
        <span
          className="flex flex-none items-center self-start h-ui-line text-muted"
          data-part="icon"
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className={settingLabel}>{w.say(to)}</p>
          <p className={settingNote}>{w.say(what)}</p>
        </div>
      </div>
    </PlateRow>
  );
}

/** A plan's row: the question and what it reads go to it, under the plan's own terms. */
function PlanDest({ kind }: { kind: AgentKind }) {
  const w = useSettingsWords();
  const name = PLAN_NAME[kind];
  return (
    <Dest
      id={kind}
      icon={<PlanMark plan={kind === "codex" ? "chatgpt" : "claude"} size={16} />}
      to={w.s("{name}, on your own plan", { name })}
      what={w.s(
        "Your question, and the parts of your documents {name} reads to answer it, which can be a whole document. Your {name} plan's terms cover them, as when you use {name} yourself.",
        { name },
      )}
    />
  );
}

/** Whether Clauseo's case-law connector is on and added in any state but signed out, so its searches go to Clauseo's
 * server: out of credit or after an error, a search still reaches data.clauseo.chat. */
function caseLawOn(ctx: SectionContext): boolean {
  if (!ctx.connectors.available) return false;
  const c = ctx.connectors.connectors.find((one) => one.id === CASE_LAW);
  if (c === undefined) return false;
  const kind = kindOf(c.status);
  return kind !== "not_added" && kind !== "signed_out";
}

/** The anonymous counts' switch, as the first run's: on unless the lawyer or the firm turned it off. */
function CountsRow({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const locked = ctx.countsLocked();
  const on = !locked && ctx.settings.privacy?.counts === true;
  return (
    <Group>
      <PlateRow disabled={locked}>
        <SettingRow
          className="py-0"
          control="switch"
          label={fl(w.lang, "Send anonymous counts")}
          note={`${fl(
            w.lang,
            "How many questions, which features, how long answers take. Never your documents, your questions or the answers.",
          )} ${w.s("If Clauseo crashes, a short crash report goes with them, never anything from your documents.")}`}
          managed={locked ? w.s("Managed by firm") : undefined}
          checked={on}
          disabled={locked}
          onCheckedChange={(next) => ctx.chooseCounts(next)}
        />
      </PlateRow>
    </Group>
  );
}

/** Model training: each plan's training switch as first start drew it (training.tsx), with its Open button and the
 * lawyer's tick, "You switched it off" once ticked, so a lawyer who passed it by can come back to it. */
function TrainingGroup({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const off = useTrainingOff();
  return (
    <Group title={fl(w.lang, "Model training")}>
      <PlateRow>
        <TrainingRows>
          {plansOf(ctx).map((kind) => {
            const plan = kind === "codex" ? "chatgpt" : "claude";
            return (
              <TrainingRow
                key={kind}
                plan={plan}
                off={off[plan]}
                onOff={(next) => keepTrainingOff(plan, next)}
                onOpen={() => openTraining(ctx.transport, plan)}
                ticked={fl(w.lang, "You switched it off")}
              />
            );
          })}
        </TrainingRows>
      </PlateRow>
    </Group>
  );
}

export function Privacy({ ctx }: { ctx: SectionContext }) {
  const w = useSettingsWords();
  const { tools } = ctx.settings;
  const browserOn = tools?.browser === true;
  const webOff = tools !== undefined && !tools.web_search && !browserOn;
  const names = agentNames(w.lang, ctx.limits);
  return (
    <>
      {/* what macOS or Windows needs answered (issue 5, #1303): first, since it asks for an act; only with a row */}
      <PermissionsGroup ctx={ctx} />
      {/* the calm truth first, then one row per place: the plans the window knows, the web while either tool is on,
          Clauseo's case-law server while that connector is added and not signed out */}
      <Group
        title={w.s("What leaves this computer")}
        note={w.s(
          "Your files stay on this computer. To answer you, only what it needs is sent, and only to the places below and to any tools you add in Skills and connectors.",
        )}
        foot={w.s(
          "At start and from time to time, Clauseo asks your plan how much of it is left. No documents or questions go with it.",
        )}
      >
        {plansOf(ctx).map((kind) => (
          <PlanDest key={kind} kind={kind} />
        ))}
        {!webOff && (
          <Dest
            id="websites"
            icon={<IconWebsite size={16} />}
            to={w.s("Web search and websites")}
            what={[
              w.s(
                "Search words, and a visit to each page read for you. Clauseo tells {names} never to put client names or confidential details in a search.",
                { names },
              ),
              // only while the browser is on: it can type into a site for the lawyer
              ...(browserOn
                ? [w.s("With the browser on, also what is typed into a website for you.")]
                : []),
            ].join(" ")}
          />
        )}
        {caseLawOn(ctx) && (
          <Dest
            id="case-law"
            icon={<IconSearch size={16} />}
            to={sg(w.lang, "Indian case law, by Clauseo")}
            what={w.s(
              "The words of each case-law search go to Clauseo's server, which looks them up in Indian Kanoon. Clauseo doesn't attach your documents, and tells {names} to keep client names and confidential facts out of these searches.",
              { names },
            )}
          />
        )}
      </Group>
      <TrainingGroup ctx={ctx} />
      {ctx.settings.privacy !== undefined && <CountsRow ctx={ctx} />}
    </>
  );
}
