// A skill Clauseo's agent drafted in a conversation (UC-1900 on): when the lawyer asks for a skill, the agent follows
// Clauseo's skill-writer skill and answers with a `clauseo-skill` fenced block (`name: …`, `when: …`, a `---` line,
// then the steps). The thread draws that block as this card, never as code: "A new skill, ready to save", the
// skill's name, when it applies and its steps (folded past a few lines), then Save skill, which sends `save_skill`
// for every matter at once, and a quiet Edit…, which opens the form (write-skill.tsx) with the draft in it. Until the
// lawyer presses one of the two saves, nothing is written. While the block still streams the card shows what has
// come, its buttons held; a finished block that is no draft shows as code.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { langOfText } from "@clauseo/components/lib/script.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense, useId, useRef, useState } from "react";
import type { WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
/** The form, its own chunk (it takes the dialog primitives, which the thread's bare chunk can't): loaded on Edit's
 * press (PRELOADED_CHUNKS, vite.config.ts). */
const WriteSkill = lazy(() =>
  late(import("./write-skill.tsx")).then((m) => ({ default: m.WriteSkill })),
);

/** Steps past this many lines start folded, with Show all. */
const FOLD_LINES = 8;

/** The steps' lines as the card draws them, plainly: blank lines and fence marks left out, a heading's `#`s and bold's
 * `**` taken off. Kept here, not shared with skill-text-lines.ts, so the thread's bare chunk takes no shared chunk. */
const stepLines = (steps: string): string[] =>
  steps
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim() !== "" && !/^\s*(```|~~~)/.test(line))
    .map((line) => line.replace(/^\s{0,3}#{1,6}\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1"));

export function SkillDraft({
  transport,
  draft,
  name,
}: {
  transport: HostTransport;
  /** The whole draft once its block has closed; null while it streams. */
  draft: WrittenSkill | null;
  name: string | null;
}) {
  const { lang } = useDisplay();
  const stepsId = useId();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  // two presses in one moment send one save: the ref holds before React renders the state
  const sending = useRef(false);
  const lines = draft === null ? [] : stepLines(draft.steps);
  const folds = lines.length > FOLD_LINES;
  const shown = folds && !unfolded ? lines.slice(0, FOLD_LINES) : lines;
  const save = () => {
    if (draft === null || sending.current || saved !== null) return;
    sending.current = true;
    setBusy(true);
    setFailed(false);
    transport
      .dispatch({
        command_id: crypto.randomUUID(),
        command: { save_skill: { skill: draft, scope: "all" } },
      })
      .then(
        () => setSaved(draft.name),
        () => setFailed(true),
      )
      .finally(() => {
        sending.current = false;
        setBusy(false);
      });
  };
  return (
    <div
      className="skill-draft"
      data-testid="skill-draft"
      aria-busy={draft === null ? true : undefined}
    >
      <p className="skill-draft-head">
        <Say>{th(lang, "A new skill, ready to save")}</Say>
      </p>
      {name !== null && (
        <p className="skill-draft-name">
          <Say>{name}</Say>
        </p>
      )}
      {draft !== null && (
        <p className="skill-draft-when">
          <Say>{draft.when}</Say>
        </p>
      )}
      {draft !== null && (
        <div
          id={stepsId}
          className="skill-draft-steps"
          data-testid="skill-draft-steps"
          dir="auto"
          lang={langOfText(draft.steps)}
        >
          {shown.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}
      {folds && (
        <button
          type="button"
          className="asked-fold skill-draft-fold"
          aria-expanded={unfolded}
          aria-controls={stepsId}
          data-testid="skill-draft-fold"
          onClick={() => setUnfolded(!unfolded)}
        >
          <Say>{th(lang, unfolded ? "Show less" : "Show all")}</Say>
        </button>
      )}
      {failed && saved === null && (
        <p className="skill-draft-line" role="status" data-testid="skill-draft-trouble">
          <Say>{sk(lang, "Clauseo couldn't save the skill. Your skills are as they were.")}</Say>
        </p>
      )}
      <div className="skill-draft-acts">
        {saved !== null ? (
          <Done testId="skill-draft-saved">
            <Say>{th(lang, "Saved as a skill")}</Say>
          </Done>
        ) : (
          <>
            <Button
              kind="primary"
              size="small"
              disabled={draft === null}
              aria-busy={busy ? true : undefined}
              onClick={save}
              data-testid="skill-draft-save"
            >
              {sk(lang, "Save skill")}
            </Button>
            <Button
              kind="quiet"
              size="small"
              disabled={draft === null || busy}
              onClick={() => setEditing(true)}
              data-testid="skill-draft-edit"
            >
              {th(lang, "Edit…")}
            </Button>
          </>
        )}
      </div>
      {editing && draft !== null && (
        <Suspense fallback={null}>
          <WriteSkill
            transport={transport}
            start={{ k: "draft", draft }}
            matter={null}
            onClose={() => setEditing(false)}
            onSaved={setSaved}
          />
        </Suspense>
      )}
    </div>
  );
}
