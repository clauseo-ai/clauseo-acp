// A skill Clauseo's agent drafted in a conversation (UC-1900 on): when the lawyer asks to turn work into a skill, the
// agent answers with a `clauseo-skill` fenced block (Clauseo's instructions, legal.md, "When the lawyer wants a
// skill"): `name: …`, `when: …`, a `---` line, then the steps. The thread draws that block as this card, never as
// code: "Skill draft, not saved yet", its name and when it applies, and Review and save…, which opens the form
// (write-skill.tsx) with the draft in it to edit and save. Until the lawyer saves, nothing is written. While the block
// still streams the card shows what has come, its button held; a finished block that is no draft shows as code.
import { useDisplay } from "@clauseo/components/lib/display.ts";
import { th } from "@clauseo/components/lib/words-thread.ts";
import { Done } from "@clauseo/components/clauseo/first-launch/parts.tsx";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { late } from "@clauseo/components/lib/late.ts";
import { lazy, Suspense, useState } from "react";
import type { WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
/** The form, its own chunk (it takes the dialog primitives, which the thread's bare chunk can't): loaded on Review and
 * save's press (PRELOADED_CHUNKS, vite.config.ts). */
const WriteSkill = lazy(() =>
  late(import("./write-skill.tsx")).then((m) => ({ default: m.WriteSkill })),
);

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
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div
      className="skill-draft"
      data-testid="skill-draft"
      aria-busy={draft === null ? true : undefined}
    >
      <p className="skill-draft-head">
        <Say>{th(lang, "Skill draft, not saved yet")}</Say>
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
      <div className="skill-draft-acts">
        {saved !== null ? (
          <Done testId="skill-draft-saved">
            <Say>{th(lang, "Saved as a skill")}</Say>
          </Done>
        ) : (
          <Button
            kind="primary"
            size="small"
            disabled={draft === null}
            onClick={() => setOpen(true)}
            data-testid="skill-draft-review"
          >
            {th(lang, "Review and save…")}
          </Button>
        )}
      </div>
      {open && draft !== null && (
        <Suspense fallback={null}>
          <WriteSkill
            transport={transport}
            start={{ k: "draft", draft }}
            matter={null}
            onClose={() => setOpen(false)}
            onSaved={setSaved}
          />
        </Suspense>
      )}
    </div>
  );
}
