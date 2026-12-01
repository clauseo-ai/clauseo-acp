// Settings, Privacy: what leaves this computer, and who sees it (design/03-system/src/pages/settings/sections-c.tsx,
// Privacy), holding only what is true now, icons first and in the fewest words (DESIGN.md §Icons). The group's note
// says once what goes to a plan; then one row per plan the window knows, naming where. Then a row for the websites
// Clauseo visits, its explanation behind an info icon, unless the host's switches have both web tools off. Under the
// rows, one line on what Clauseo fetches by itself when it starts (D-064): each plan's limits. Then Model training:
// each plan's training switch as first start draws it (training.tsx), its Open button and the lawyer's tick. Then the
// anonymous
// counts' switch (D-052), in the first run's words (UD1's "Send anonymous counts" and what they hold), the same
// `privacy.counts` the first run writes: SettingsView.privacy, a flip one SetPrivacySettings patch, settings_changed to
// both windows. A firm's lock shows it off and disabled, with "Managed by firm" under its line. After the first run's
// line, one sentence of Settings' own: crash reports go with counts (0060). Left out until something stands behind
// them: a case-law source's row, the row for Clauseo's anonymous counts, and the crash report switch.
//
// First of all, where the desktop lists one, the Permissions group: the first-start step's rows (permissions.tsx).
// The web tools' switches, interactive views and the unsafe sites let through are Web and views' (web.tsx, run 3).
import { fl } from "@clauseo/components/lib/words-first-launch.ts";
import { useSettingsWords } from "@clauseo/components/lib/words-settings.ts";
import { InfoTip } from "@clauseo/components/ui/info-tip.tsx";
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
import { PermissionsGroup } from "./permissions.tsx";
import { Group, PlateRow } from "./parts.tsx";
import { KINDS } from "./usage-note.ts";

/** The plans this window knows of, in the design's order: those in the limits view, or both while it has none. */
function plansOf(ctx: SectionContext): readonly AgentKind[] {
  const known = KINDS.filter((kind) => ctx.limits[kind] !== undefined);
  return known.length > 0 ? known : KINDS;
}

function Dest({ kind }: { kind: AgentKind }) {
  const w = useSettingsWords();
  const name = PLAN_NAME[kind];
  return (
    <div className="set-dest set-dest-alone" data-testid={`dest-${kind}`}>
      <p className="set-dest-to">
        <span>{w.say(w.s("To {name}, on your plan", { name }))}</span>
      </p>
    </div>
  );
}

/** The websites Clauseo visits: the pages it reads, and those its browser opens, go to them from this computer. */
function WebsitesDest() {
  const w = useSettingsWords();
  return (
    <div className="set-dest set-dest-alone" data-testid="dest-websites">
      <p className="set-dest-to">
        <span>{w.say(w.s("To the websites Clauseo visits"))}</span>
        <InfoTip label={w.s("About websites")}>
          {w.say(w.s("Websites see Clauseo's visits, as they see any browser's."))}
        </InfoTip>
      </p>
    </div>
  );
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
  return (
    <>
      {/* what macOS or Windows needs answered (issue 5, #1303): first, since it asks for an act; only with a row */}
      <PermissionsGroup ctx={ctx} />
      {/* what goes to a plan, said once for every plan, as the group's note */}
      <Group
        title={w.s("What leaves this computer")}
        note={w.s("Questions, the documents' parts they need, web searches.")}
        foot={w.s(
          "When it starts, Clauseo asks Claude or ChatGPT how much of your plan is left. No documents or questions go with it.",
        )}
      >
        {plansOf(ctx).map((kind) => (
          <Dest key={kind} kind={kind} />
        ))}
        {!webOff && <WebsitesDest />}
      </Group>
      <TrainingGroup ctx={ctx} />
      {ctx.settings.privacy !== undefined && <CountsRow ctx={ctx} />}
    </>
  );
}
