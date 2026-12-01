// A skill Clauseo's agent drafted in a conversation (UC-1900 on): when the lawyer asks for a skill, the agent follows
// Clauseo's skill-writer skill and answers with a `clauseo-skill` fenced block (`name: …`, `when: …`, a `---` line,
// then the steps). The thread draws that block as this card, never as code: "A new skill, ready to save", the
// skill's name, when it applies and its steps as written (draftSteps below: each number hung beside its words, only
// Markdown marks left out), in the card itself, no box of its own that scrolls. Past six steps the
// card folds at a step's end, and "Show all N steps" opens the rest in place. Then Save skill, which sends
// `save_skill` for every matter at once, and a quiet Edit…, which opens the form (write-skill.tsx) with the draft in it
// and the conversation's matter to offer. Saved, the row says "Saved as a skill", with a quiet way to the skill in
// Skills and connectors where the room gives one (open-library.ts).
//
// Save skill is ready as soon as the block has finished: it never waits for the steps to be scrolled or unfolded.
// The skill-writer keeps every client, party and matter detail out of a draft, and Rohan decided against gating the
// save on reading (1 Dec: "this isn't a T&C, please don't block off the save skill"). Until the lawyer presses one of
// the two saves, nothing is written; a draft already saved as a skill, same name and text, says so instead of offering
// Save. While the block still streams the card shows what has come, line by line, its buttons held; the fold and the
// row of buttons keep their height through the stream and as Save turns to Saved. A finished block that is no draft
// shows as code.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { langOfText } from "@clauseo/components/lib/script.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import type { MatterId, WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { useOpenLibrary } from "./open-library.ts";
/** The form, its own chunk (it takes the dialog primitives, which the thread's bare chunk can't): loaded on Edit's
 * press (PRELOADED_CHUNKS, vite.config.ts). */
const WriteSkill = lazy(() =>
  late(import("./write-skill.tsx")).then((m) => ({ default: m.WriteSkill })),
);

/** One block of the steps: a numbered step, its number apart (`mark`) so the words hang beside it, with every line
 * after it up to the next step or a gap; or a heading; or a paragraph of its own. (Here, not in skill-text-lines.ts,
 * which the suggested skills' chunk shares: the thread's bare chunk would then import a chunk of its own.) */
type DraftStep = { kind: "step" | "head" | "line"; mark: string; words: string };

/** The steps as the card draws them: every line kept, only its Markdown marks (a heading's `#`, bold's `**`, a
 * fence's line) left out, as skill-text-lines.ts does for a skill's well. */
function draftSteps(text: string): DraftStep[] {
  const out: DraftStep[] = [];
  let gap = false;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd().replace(/\*\*(.+?)\*\*/g, "$1");
    if (line.trim() === "" || /^\s*(```|~~~)/.test(line)) {
      gap = true;
      continue;
    }
    const step = /^\s{0,3}(\d{1,3}[.)])\s+(.*)$/.exec(line);
    const head = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
    const last = out.at(-1);
    if (step !== null) out.push({ kind: "step", mark: step[1] ?? "", words: step[2] ?? "" });
    else if (head !== null)
      out.push({ kind: "head", mark: "", words: (head[1] ?? "").replace(/\s+#+\s*$/, "") });
    // a line straight after a step's or a paragraph's, or indented under a step, goes on with it
    else if (last !== undefined && last.kind !== "head" && (!gap || /^\s/.test(raw)))
      last.words += `\n${line.trim()}`;
    else out.push({ kind: "line", mark: "", words: line.trim() });
    gap = false;
  }
  return out;
}

/** How many steps the card shows before its fold. */
const FOLD_AFTER = 6;

/** Where the card folds: how many steps there are (the numbered blocks, or every block but a heading where none is
 * numbered), and the index of the first block past the sixth step, or null when every block shows. The fold falls at
 * a block's start, so no step is ever cut. */
function foldOf(blocks: DraftStep[]): { count: number; at: number | null } {
  const numbered = blocks.some((b) => b.kind === "step");
  const counted = blocks.flatMap((b, i) =>
    (numbered ? b.kind === "step" : b.kind !== "head") ? [i] : [],
  );
  return { count: counted.length, at: counted[FOLD_AFTER] ?? null };
}

/** The ids of the skills the lawyer wrote that are named `name`. */
async function writtenIds(transport: HostTransport, name: string): Promise<string[]> {
  const answer = await transport.query({ list_addons: {} });
  return (answer.addons?.items ?? [])
    .filter((row) => row.kind === "skill" && row.from?.kind === "written" && row.name === name)
    .map((row) => row.id);
}

/** Whether a skill the lawyer wrote already holds this draft: the same name, when and steps. */
async function savedBefore(transport: HostTransport, draft: WrittenSkill): Promise<boolean> {
  for (const id of await writtenIds(transport, draft.name)) {
    const kept = (await transport.query({ written_skill: { id } })).written_skill;
    if (kept?.when.trim() === draft.when.trim() && kept.steps.trim() === draft.steps.trim())
      return true;
  }
  return false;
}

/** One block of the steps: a step's number in its own column, a heading or a paragraph across both. */
function Block({ block }: { block: DraftStep }) {
  if (block.kind === "step")
    return (
      <>
        <span className="skill-draft-mark">{block.mark}</span>
        <p className="skill-draft-step">{block.words}</p>
      </>
    );
  return (
    <p className={block.kind === "head" ? "skill-draft-subhead" : "skill-draft-para"}>
      {block.words}
    </p>
  );
}

export function SkillDraft({
  transport,
  draft,
  name,
  soFar = null,
  matter = null,
}: {
  transport: HostTransport;
  /** The whole draft once its block has closed; null while it streams. */
  draft: WrittenSkill | null;
  name: string | null;
  /** While it streams: when it applies, once that line is whole, and the steps' whole lines so far. */
  soFar?: { when: string | null; steps: string } | null;
  /** The conversation's matter, which Edit…'s form offers the skill to alone; null offers every matter only. */
  matter?: { id: MatterId; name: string } | null;
}) {
  const { lang } = useDisplay();
  const openLibrary = useOpenLibrary();
  const stepsId = useId();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  // two presses in one moment send one save: the ref holds before React renders the state
  const sending = useRef(false);
  const when = draft?.when ?? soFar?.when ?? null;
  const steps = draft?.steps ?? soFar?.steps ?? "";
  const blocks = draftSteps(steps);
  const fold = foldOf(blocks);
  const shown = unfolded || fold.at === null ? blocks : blocks.slice(0, fold.at);
  // a reopened card whose skill was saved before shows Saved, not a second Save; Save holds until that check settles
  const [dName, dWhen, dSteps] = draft === null ? [] : [draft.name, draft.when, draft.steps];
  const checkKey = draft === null ? null : `${dName}\u0000${dWhen}\u0000${dSteps}`;
  const [checked, setChecked] = useState<string | null>(null);
  const checking = checkKey !== null && checked !== checkKey;
  useEffect(() => {
    if (dName === undefined || dWhen === undefined || dSteps === undefined) return;
    let live = true;
    const key = `${dName}\u0000${dWhen}\u0000${dSteps}`;
    savedBefore(transport, { name: dName, when: dWhen, steps: dSteps }).then(
      (yes) => {
        if (!live) return;
        if (yes) setSaved((was) => was ?? dName);
        setChecked(key);
      },
      () => live && setChecked(key),
    );
    return () => {
      live = false;
    };
  }, [transport, dName, dWhen, dSteps]);
  const save = () => {
    if (draft === null || checking || sending.current || saved !== null) return;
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
  // Skills and connectors, on the saved skill where the list holds it by that name
  const see = () => {
    if (openLibrary === null || saved === null) return;
    writtenIds(transport, saved).then(
      (ids) => openLibrary({ part: "skills", selected: ids[0] ?? null }),
      () => openLibrary({ part: "skills" }),
    );
  };
  return (
    <div
      className="skill-draft"
      data-testid="skill-draft"
      aria-busy={draft === null ? true : undefined}
    >
      {/* once saved, the card's foot says so; "ready to save" over a saved skill would contradict it */}
      {saved === null && (
        <p className="skill-draft-head">
          <Say>{th(lang, "A new skill, ready to save")}</Say>
        </p>
      )}
      {name !== null && (
        <p className="skill-draft-name">
          <Say>{name}</Say>
        </p>
      )}
      {when !== null && (
        <p className="skill-draft-when">
          <Say>{when}</Say>
        </p>
      )}
      {blocks.length > 0 && (
        <div
          id={stepsId}
          className="skill-draft-steps"
          // a two-digit number widens the numbers' column from the first step, so unfolding never moves the words
          data-wide={blocks.some((b) => b.mark.length > 2) ? true : undefined}
          data-testid="skill-draft-steps"
          dir="auto"
          lang={langOfText(steps)}
        >
          {shown.map((block, i) => (
            <Block key={i} block={block} />
          ))}
        </div>
      )}
      {fold.at !== null && (
        <Button
          kind="link"
          className="skill-draft-fold"
          aria-expanded={unfolded}
          aria-controls={stepsId}
          onClick={() => setUnfolded((was) => !was)}
          data-testid="skill-draft-fold"
        >
          {unfolded
            ? sk(lang, "Show fewer")
            : sk(lang, "Show all {count} steps", { count: fold.count })}
        </Button>
      )}
      {failed && saved === null && (
        <p className="skill-draft-line" role="status" data-testid="skill-draft-trouble">
          <Say>{sk(lang, "Clauseo couldn't save the skill. Your skills are as they were.")}</Say>
        </p>
      )}
      <div className="skill-draft-acts">
        {saved !== null ? (
          <>
            <Done className="items-center text-small text-primary" testId="skill-draft-saved">
              <Say>{th(lang, "Saved as a skill")}</Say>
            </Done>
            {openLibrary !== null && (
              <Button kind="quiet" size="small" onClick={see} data-testid="skill-draft-see">
                {sk(lang, "See it in Skills and connectors")}
              </Button>
            )}
          </>
        ) : (
          <>
            <Button
              kind="primary"
              size="small"
              disabled={draft === null || checking}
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
