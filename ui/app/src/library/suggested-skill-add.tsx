// Adding a suggested skill (UC-1900 on): Add… opens this question, which reads the skill from Clauseo's own copy
// (`preview_skill {"suggested": id}`; nothing is downloaded) and says, before anything is added, what the skill does,
// who wrote it, under what licence, that Clauseo read all of it and that it runs no programs, with the whole text to
// read (Read the whole skill) and where it is on; when adding it replaces a skill added here before (never one the
// lawyer wrote), it says so. Add skill sends `add_skills` with the preview's token; the screen
// that opened it then reads its list again, where the card says Added with Undo. Cancel adds nothing.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { lb } from "@clauseo/components/lib/words-library.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { ui } from "@clauseo/components/lib/words-ui.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { AddonScope, MatterId, SkillPreview, SuggestedSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { releaseDateWords } from "../settings/sections/release-date.ts";
import { FACTS, nameOf } from "./suggested-skills.ts";
import { ScopePick, SkillDialog } from "./skill-dialog.tsx";
import { SkillText } from "./skill-text.tsx";

type Phase =
  | { k: "loading" }
  | { k: "ready"; preview: SkillPreview }
  | { k: "failed" }
  | { k: "adding"; preview: SkillPreview }
  | { k: "add_failed"; preview: SkillPreview; unsure: boolean };

const codeOf = (error: unknown): string =>
  typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "internal";

/** Whether a failure is the way there, not the host's refusal: Add may have gone through. */
const unsure = (code: string) => code === "internal" || code.startsWith("transport.");

export function AddSuggestedSkill({
  transport,
  skill,
  matter,
  onClose,
  onAdded,
}: {
  transport: HostTransport;
  /** The skill asked about; the question is open while it is given. */
  skill: SuggestedSkill;
  /** The matter in view, which the skill may go to alone; null offers every matter only. */
  matter: { id: MatterId; name: string } | null;
  onClose: () => void;
  /** After Add: the list read again. */
  onAdded: () => void;
}) {
  const { lang } = useDisplay();
  const [phase, setPhase] = useState<Phase>({ k: "loading" });
  const [reading, setReading] = useState(false);
  const textId = useId();
  // every matter unless the lawyer narrows it: a way of working is the lawyer's, not one matter's
  const [scope, setScope] = useState<AddonScope>("all");
  const asked = useRef(0);
  const fetchPreview = useCallback(() => {
    const n = (asked.current += 1);
    transport.query({ preview_skill: { from: { suggested: skill.id } } }).then(
      (answer) => {
        if (n !== asked.current) return;
        const preview = answer.skill_preview;
        setPhase(
          preview === undefined || preview.skills.length !== 1
            ? { k: "failed" }
            : { k: "ready", preview },
        );
      },
      () => n === asked.current && setPhase({ k: "failed" }),
    );
  }, [transport, skill.id]);
  useEffect(() => {
    fetchPreview();
    return () => {
      asked.current += 1;
    };
  }, [fetchPreview]);
  // Try again, after a preview that failed
  const look = () => {
    setPhase({ k: "loading" });
    fetchPreview();
  };
  const name = nameOf(lang, skill.id);
  const preview =
    phase.k === "ready" || phase.k === "adding" || phase.k === "add_failed" ? phase.preview : null;
  const body = preview?.skills[0]?.body;
  const add = () => {
    if (preview === null || phase.k === "adding") return;
    const pick = preview.skills.map((s) => s.name);
    setPhase({ k: "adding", preview });
    transport
      .dispatch({
        command_id: crypto.randomUUID(),
        command: { add_skills: { token: preview.token, pick, scope } },
      })
      .then(
        () => {
          onAdded();
          onClose();
        },
        (error: unknown) => {
          // a failure on the way may still have added it: the list is read again either way
          setPhase({ k: "add_failed", preview, unsure: unsure(codeOf(error)) });
          onAdded();
        },
      );
  };
  const date = releaseDateWords(skill.checked, lang) ?? skill.checked;
  return (
    <SkillDialog
      open
      onClose={onClose}
      testId="suggested-skill-add"
      title={<Say>{sk(lang, "Add {name}?", { name })}</Say>}
      actions={
        <>
          <p className="skill-foot-note">
            <Say>{sk(lang, "You can turn it off or remove it at any time.")}</Say>
          </p>
          <Button kind="quiet" onClick={onClose} data-testid="suggested-skill-cancel">
            {ui(lang, "Cancel")}
          </Button>
          <Button
            kind="primary"
            disabled={preview === null || phase.k === "adding"}
            aria-busy={phase.k === "adding" ? true : undefined}
            onClick={add}
            data-testid="suggested-skill-confirm"
          >
            {sk(lang, "Add skill")}
          </Button>
        </>
      }
    >
      <div className="skill-part">
        <p className="skill-part-head">{sk(lang, "What it does")}</p>
        <p className="skill-part-words">
          <Say>{`${sk(lang, FACTS[skill.id].does)} ${sk(lang, "Clauseo follows it whenever you ask for this kind of work.")}`}</Say>
        </p>
      </div>
      <div className="skill-part">
        <p className="skill-part-head">{sk(lang, "Where it comes from")}</p>
        <p className="skill-part-words" data-testid="suggested-skill-source">
          <Say>
            {sk(
              lang,
              "{author} wrote it and shared it under the {licence} licence. Clauseo read all of it on {date}, and changed only what it needs to work here. It runs no programs.",
              { author: skill.author, licence: skill.licence, date },
            )}
          </Say>
        </p>
        <span>
          <Button
            kind="link"
            size="small"
            data-testid="suggested-skill-page"
            onClick={() => void transport.openExternal(skill.source_url).catch(() => {})}
          >
            {sk(lang, "See where it was published")}
          </Button>
        </span>
      </div>
      {preview?.skills[0]?.already_added === true && (
        <p className="skill-line" data-testid="suggested-skill-replaces">
          <Say>{lb(lang, "You have this one. Adding it again replaces yours.")}</Say>
        </p>
      )}
      <ScopePick matter={matter} scope={scope} onScope={setScope} disabled={phase.k === "adding"} />
      {phase.k === "loading" && (
        <p className="skill-line" role="status">
          <Say>{sk(lang, "Getting the skill ready…")}</Say>
        </p>
      )}
      {phase.k === "failed" && (
        <p className="skill-line" role="status" data-testid="suggested-skill-failed">
          <Say>{sk(lang, "Clauseo couldn't get this skill ready.")}</Say>{" "}
          <Button kind="link" size="small" onClick={look}>
            {lb(lang, "Try again")}
          </Button>
        </p>
      )}
      {body !== undefined && body !== "" && (
        <div className="skill-part">
          <span>
            <Button
              kind="link"
              size="small"
              aria-expanded={reading}
              aria-controls={textId}
              data-testid="suggested-skill-read"
              onClick={() => setReading(!reading)}
            >
              {sk(lang, "Read the whole skill")}
            </Button>
          </span>
          <div id={textId} hidden={!reading}>
            {reading && <SkillText text={body} />}
          </div>
        </div>
      )}
      {phase.k === "add_failed" && (
        <p className="skill-line" role="status" data-testid="suggested-skill-add-failed">
          <Say>
            {phase.unsure
              ? lb(
                  lang,
                  "Clauseo couldn't tell whether that skill was added. Look for it in the list before you add it again.",
                )
              : sk(lang, "Clauseo couldn't add this skill. Your skills are as they were.")}
          </Say>
        </p>
      )}
    </SkillDialog>
  );
}
