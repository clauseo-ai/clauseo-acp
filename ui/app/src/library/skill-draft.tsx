// A skill Clauseo's agent drafted in a conversation (UC-1900 on): when the lawyer asks for a skill, the agent follows
// Clauseo's skill-writer skill and answers with a `clauseo-skill` fenced block (`name: …`, `when: …`, a `---` line,
// then the steps). The thread draws that block as this card, never as code: "A new skill, ready to save", the
// skill's name, when it applies and every step exactly as written (plain text, nothing taken out), in a box that
// scrolls when long, then Save skill, which sends `save_skill` for every matter at once, and a quiet Edit…, which opens
// the form (write-skill.tsx) with the draft in it and the conversation's matter to offer. Save skill waits until the
// box has been scrolled to its end, so what it saves has all been on screen. Until the lawyer presses one of the two
// saves, nothing is written; a draft already saved as a skill, same name and text, says so instead of offering Save.
// While the block still streams the card shows what has come, its buttons held; a finished block that is no draft
// shows as code.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { langOfText } from "@clauseo/components/lib/script.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MatterId, WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
/** The form, its own chunk (it takes the dialog primitives, which the thread's bare chunk can't): loaded on Edit's
 * press (PRELOADED_CHUNKS, vite.config.ts). */
const WriteSkill = lazy(() =>
  late(import("./write-skill.tsx")).then((m) => ({ default: m.WriteSkill })),
);

/** Whether the box's last line is in view: scrolled to its end, or nothing to scroll. */
const atEnd = (box: HTMLElement) => box.scrollTop + box.clientHeight >= box.scrollHeight - 2;

/** Whether a skill the lawyer wrote already holds this draft: the same name, when and steps. */
async function savedBefore(transport: HostTransport, draft: WrittenSkill): Promise<boolean> {
  const answer = await transport.query({ list_addons: {} });
  for (const row of answer.addons?.items ?? []) {
    if (row.kind !== "skill" || row.from?.kind !== "written" || row.name !== draft.name) continue;
    const kept = (await transport.query({ written_skill: { id: row.id } })).written_skill;
    if (kept?.when.trim() === draft.when.trim() && kept.steps.trim() === draft.steps.trim())
      return true;
  }
  return false;
}

export function SkillDraft({
  transport,
  draft,
  name,
  matter = null,
}: {
  transport: HostTransport;
  /** The whole draft once its block has closed; null while it streams. */
  draft: WrittenSkill | null;
  name: string | null;
  /** The conversation's matter, which Edit…'s form offers the skill to alone; null offers every matter only. */
  matter?: { id: MatterId; name: string } | null;
}) {
  const { lang } = useDisplay();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // every step has been in view: the box fits, or was scrolled to its end
  const [read, setRead] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // two presses in one moment send one save: the ref holds before React renders the state
  const sending = useRef(false);
  const finished = draft !== null;
  const look = useCallback(() => {
    if (box.current !== null && atEnd(box.current)) setRead(true);
  }, []);
  useLayoutEffect(() => {
    if (finished) look();
  }, [finished, look]);
  // a reopened card whose skill was saved before shows Saved, not a second Save
  const [dName, dWhen, dSteps] = draft === null ? [] : [draft.name, draft.when, draft.steps];
  useEffect(() => {
    if (dName === undefined || dWhen === undefined || dSteps === undefined) return;
    let live = true;
    savedBefore(transport, { name: dName, when: dWhen, steps: dSteps }).then(
      (yes) => live && yes && setSaved((was) => was ?? dName),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [transport, dName, dWhen, dSteps]);
  const save = () => {
    if (draft === null || !read || sending.current || saved !== null) return;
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
        // every line as the agent wrote it; a box that scrolls takes the keyboard too
        <div
          ref={box}
          className="skill-draft-steps"
          data-testid="skill-draft-steps"
          dir="auto"
          lang={langOfText(draft.steps)}
          tabIndex={0}
          onScroll={look}
        >
          {draft.steps}
        </div>
      )}
      {draft !== null && !read && saved === null && (
        <p className="skill-draft-line" data-testid="skill-draft-unread">
          <Say>{sk(lang, "Read the whole skill")}</Say>
        </p>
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
              disabled={draft === null || !read}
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
            matter={matter}
            onClose={() => setEditing(false)}
            onSaved={setSaved}
          />
        </Suspense>
      )}
    </div>
  );
}
