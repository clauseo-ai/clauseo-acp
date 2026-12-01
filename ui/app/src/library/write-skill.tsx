// Writing a skill (UC-1900 on): the one form for Write a skill (empty), Save as a skill (a draft Clauseo's agent showed
// in a conversation, skill-draft.tsx) and Edit (a skill the lawyer wrote, read back with `written_skill`). It says what
// a skill is, then asks three things in the lawyer's words: its name, when Clauseo should use it, and what Clauseo
// should do; then where it is on. Nothing is saved until Save skill sends `save_skill`; the agent never saves one. A
// refusal says its line in the form, which keeps what was typed.
import { useDisplay, type Lang } from "@clauseo/components/lib/display.ts";
import { sk } from "@clauseo/components/lib/words-skills.ts";
import { ui } from "@clauseo/components/lib/words-ui.ts";
import { Say } from "@clauseo/components/clauseo/say.tsx";
import { Button } from "@clauseo/components/ui/button.tsx";
import { TextField } from "@clauseo/components/ui/text-field.tsx";
import { useEffect, useState } from "react";
import type { AddonScope, MatterId, WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { ScopePick, SkillDialog } from "./skill-dialog.tsx";

/** What the form starts from: empty, an agent's draft, or a skill written here, by its id. */
export type WriteStart =
  | { k: "new" }
  | { k: "draft"; draft: WrittenSkill }
  | { k: "edit"; id: string; name: string };

const EMPTY: WrittenSkill = { name: "", when: "", steps: "" };

/** The shell marker a skill may not hold: Claude Code runs what follows it when it loads a skill. */
const MARKER = "!`";

type Trouble = "blank" | "marker" | "failed" | "unread" | null;

const troubleLine = (lang: Lang, trouble: Exclude<Trouble, null>): string => {
  switch (trouble) {
    case "blank":
      return sk(lang, "Fill in all three parts to save the skill.");
    case "marker":
      return sk(lang, "Clauseo can't save a skill that holds !` . Take it out and save again.");
    case "failed":
    case "unread":
      return sk(lang, "Clauseo couldn't save the skill. Your skills are as they were.");
  }
};

export function WriteSkill({
  transport,
  start,
  matter,
  onClose,
  onSaved,
}: {
  transport: HostTransport;
  start: WriteStart;
  /** The matter in view, which the skill may go to alone; null offers every matter only. */
  matter: { id: MatterId; name: string } | null;
  onClose: () => void;
  /** After Save: the skill's name, for the screen's own line, and its list read again. */
  onSaved: (name: string) => void;
}) {
  const { lang } = useDisplay();
  const [skill, setSkill] = useState<WrittenSkill>(start.k === "draft" ? start.draft : EMPTY);
  const [loaded, setLoaded] = useState(start.k !== "edit");
  // every matter unless the lawyer narrows it; an edit keeps the skill's own scope (the host ignores this one then)
  const [scope, setScope] = useState<AddonScope>("all");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const editId = start.k === "edit" ? start.id : null;
  useEffect(() => {
    if (editId === null) return;
    let live = true;
    transport.query({ written_skill: { id: editId } }).then(
      (answer) => {
        if (!live) return;
        if (answer.written_skill === undefined) setTrouble("unread");
        else setSkill(answer.written_skill);
        setLoaded(true);
      },
      () => {
        if (!live) return;
        setTrouble("unread");
        setLoaded(true);
      },
    );
    return () => {
      live = false;
    };
  }, [transport, editId]);
  const set = (part: keyof WrittenSkill) => (value: string) => {
    setSkill((s) => ({ ...s, [part]: value }));
    if (trouble === "blank" || trouble === "marker") setTrouble(null);
  };
  const save = () => {
    if (busy || !loaded) return;
    const trimmed = { name: skill.name.trim(), when: skill.when.trim(), steps: skill.steps.trim() };
    if (trimmed.name === "" || trimmed.when === "" || trimmed.steps === "") {
      setTrouble("blank");
      return;
    }
    if (Object.values(trimmed).some((part) => part.includes(MARKER))) {
      setTrouble("marker");
      return;
    }
    setBusy(true);
    setTrouble(null);
    transport
      .dispatch({
        command_id: crypto.randomUUID(),
        command: {
          save_skill: {
            skill: trimmed,
            scope,
            ...(editId === null ? {} : { replaces: editId }),
          },
        },
      })
      .then(
        () => {
          setBusy(false);
          onSaved(trimmed.name);
          onClose();
        },
        () => {
          setBusy(false);
          setTrouble("failed");
        },
      );
  };
  const title =
    start.k === "edit"
      ? sk(lang, "Edit {name}", { name: start.name })
      : start.k === "draft"
        ? sk(lang, "Save as a skill")
        : sk(lang, "Write a skill");
  return (
    <SkillDialog
      open
      form
      onClose={onClose}
      testId="write-skill"
      title={<Say>{title}</Say>}
      actions={
        <>
          <p className="skill-foot-note">
            <Say>{sk(lang, "Nothing is saved until you press Save skill.")}</Say>
          </p>
          <Button kind="quiet" onClick={onClose} data-testid="write-skill-cancel">
            {ui(lang, "Cancel")}
          </Button>
          <Button
            kind="primary"
            disabled={busy || !loaded}
            aria-busy={busy ? true : undefined}
            onClick={save}
            data-testid="write-skill-save"
          >
            {sk(lang, "Save skill")}
          </Button>
        </>
      }
    >
      <p className="skill-part-words">
        <Say>
          {sk(
            lang,
            "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
          )}
        </Say>
      </p>
      <TextField
        label={sk(lang, "Name")}
        note={sk(lang, "A name you'll know it by, such as Reply to a cheque-bounce notice.")}
        value={skill.name}
        onValueChange={set("name")}
        disabled={busy || !loaded}
        name="skill-name"
      />
      <TextField
        label={sk(lang, "When should Clauseo use it?")}
        note={sk(lang, "The kind of task it is for, so Clauseo knows when it applies.")}
        value={skill.when}
        onValueChange={set("when")}
        disabled={busy || !loaded}
        multiline
        name="skill-when"
      />
      <TextField
        label={sk(lang, "What should Clauseo do?")}
        note={sk(
          lang,
          "The steps, in order, as you would brief a junior: what to read, what to check, what to produce.",
        )}
        value={skill.steps}
        onValueChange={set("steps")}
        disabled={busy || !loaded}
        multiline
        className="skill-steps"
        name="skill-steps"
      />
      {start.k !== "edit" && (
        <ScopePick matter={matter} scope={scope} onScope={setScope} disabled={busy} />
      )}
      {start.k === "new" && (
        <p className="skill-foot-note">
          <Say>
            {sk(lang, "Or ask Clauseo in a conversation: turn what we just did into a skill.")}
          </Say>
        </p>
      )}
      {trouble !== null && (
        <p className="skill-line" role="status" data-testid="write-skill-trouble">
          <Say>{troubleLine(lang, trouble)}</Say>
        </p>
      )}
    </SkillDialog>
  );
}
