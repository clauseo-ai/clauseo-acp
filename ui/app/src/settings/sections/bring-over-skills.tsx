// Bring over from other apps: Skills. Claude Code's and Codex's, on this computer: how many, and Look at them, which
// previews every one (`preview_skill {app}`: the host copies them into its own staging folder as read) in Add a skill's
// own preview (library/add-skill.tsx), with where they were found; Add adds the ticked ones, as Add a skill does.
// Claude's skills (Claude Cowork's included) are kept in the lawyer's Claude account: the steps to download one, then
// Choose the skill's zip, which previews the zip the same way.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { bo } from "@clauseo/components/lib/words-bring-over.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { say } from "@clauseo/components/lib/words-ui.ts";
import { Button } from "@clauseo/components/ui/button.tsx";
import { settingLabel, settingNote } from "@clauseo/components/ui/recipes-controls.ts";
import { Fragment, useState } from "react";
import type { OtherAppsFound } from "../../transport/bindings.ts";
import type { HostTransport } from "../../transport/host-transport.ts";
import { SkillPreviewPanel } from "../../library/add-skill.tsx";
import { shownPreview, troubleOf, useAddSkill } from "../../library/add-skill-model.ts";
import { Group, PlateRow } from "./parts.tsx";
import { count } from "./bring-over-lines.ts";

type Row = "claude_code" | "codex" | "claude";

export function BringSkills({
  transport,
  found,
  reload,
}: {
  transport: HostTransport;
  found: OtherAppsFound;
  reload: () => void;
}) {
  const { lang } = useDisplay();
  const [active, setActive] = useState<Row | null>(null);
  const [steps, setSteps] = useState(false);
  const flow = useAddSkill(transport, "all", reload);
  const busy = flow.phase.k === "previewing" || flow.phase.k === "adding";
  const preview = shownPreview(flow.phase);
  const trouble =
    flow.phase.k === "failed" ? troubleOf(lang, flow.phase.code, flow.phase.adding === true) : null;
  const panel = (row: Row) =>
    active === row &&
    (busy || preview !== null || trouble !== null) && (
      <PlateRow className="bo-panel-row">
        <div className="bo-panel add-skill" data-testid="bo-skills-panel">
          {flow.phase.k === "previewing" && (
            <p className="bo-reading" role="status">
              {bo(lang, "Reading the skills…")}
            </p>
          )}
          {preview !== null &&
            preview.from.kind === "folder" &&
            preview.from.text.startsWith("~") && (
              <p className="bo-aside" data-testid="bo-skills-from">
                <bdi>{bo(lang, "Found in {folder}", { folder: preview.from.text })}</bdi>
              </p>
            )}
          {trouble !== null && (
            <div className="add-skill-trouble" role="alert">
              <p>{trouble.line}</p>
              {trouble.mend !== null && (
                <Button kind="tone" size="small" onClick={flow.again}>
                  {trouble.mend === "again" ? lb(lang, "Try again") : lb(lang, "Look again")}
                </Button>
              )}
            </div>
          )}
          {preview !== null && (
            <SkillPreviewPanel
              flow={flow}
              preview={preview}
              p={{ transport, matter: null, scope0: "all", onAdded: reload }}
            />
          )}
        </div>
      </PlateRow>
    );
  return (
    <Group
      title={sk(lang, "Skills")}
      note={bo(lang, "Skills from Claude Code and Codex are copied here once you've seen them.")}
    >
      {(["claude_code", "codex"] as const).map((app) => {
        const n = app === "codex" ? found.codex_skills : found.claude_code_skills;
        return (
          <Fragment key={app}>
            <PlateRow className="bo-row">
              <div className="bo-row-words" data-testid={`bo-skills-${app}`}>
                <p className={settingLabel}>{app === "codex" ? "Codex" : "Claude Code"}</p>
                <p className={settingNote}>
                  {n === 0
                    ? bo(lang, "None on this computer")
                    : count(lang, n, "1 skill on this computer", "{n} skills on this computer")}
                </p>
              </div>
              {n > 0 && (
                <Button
                  kind="tone"
                  size="small"
                  disabled={busy}
                  data-testid={`bo-skills-look-${app}`}
                  onClick={() => {
                    setActive(app);
                    flow.look({ app });
                  }}
                >
                  {bo(lang, "Look at them")}
                </Button>
              )}
            </PlateRow>
            {panel(app)}
          </Fragment>
        );
      })}
      <PlateRow className="bo-row">
        <div className="bo-row-words" data-testid="bo-skills-claude">
          <p className={settingLabel}>Claude</p>
          <p className={settingNote}>
            {say(
              bo(
                lang,
                "Skills you added in Claude, Claude Cowork included, are kept in your Claude account.",
              ),
            )}
          </p>
        </div>
        <Button kind="quiet" size="small" aria-expanded={steps} onClick={() => setSteps(!steps)}>
          {steps ? bo(lang, "Hide the steps") : bo(lang, "How to get it")}
        </Button>
        {transport.pickSkill !== undefined && (
          <Button
            kind="tone"
            size="small"
            disabled={busy}
            onClick={() => {
              setActive("claude");
              flow.choose(true);
            }}
          >
            {bo(lang, "Choose the skill's zip")}
          </Button>
        )}
      </PlateRow>
      {steps && (
        <PlateRow className="bo-panel-row">
          <ClaudeSkillSteps />
        </PlateRow>
      )}
      {panel("claude")}
    </Group>
  );
}

/** The steps to download a skill from Claude, as its help page gives them. */
export function ClaudeSkillSteps() {
  const { lang } = useDisplay();
  return (
    <ol className="bo-steps" data-testid="bo-skill-steps">
      <li className="bo-step">{say(bo(lang, "In Claude, open Customize, then Skills."))}</li>
      <li className="bo-step">
        {say(bo(lang, "Choose a skill, press ··· beside its switch, then Download."))}
      </li>
      <li className="bo-step">
        {say(bo(lang, "Press Choose the skill's zip and pick the file you downloaded."))}
      </li>
    </ol>
  );
}
