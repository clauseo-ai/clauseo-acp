// The thread's fence view for a skill the agent drafted (skill-draft.tsx): which fenced blocks are drafts, and a draft
// read from its block. Pure, but for the card it hands back.
import { createElement } from "react";
import type { FenceView } from "@clauseo/components/markdown/host.ts";
import type { MatterId, WrittenSkill } from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import { SkillDraft } from "./skill-draft.tsx";

/** The fence's language the agent marks a draft with. */
export const DRAFT_LANG = "clauseo-skill";

/** A draft as far as it has come: its head (`name:`, `when:`, any case, before the first `---` line) and its steps
 * after that line. Null when the block has no `---` line, or any part is empty: that is no draft. */
export function parseDraft(text: string): WrittenSkill | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const rule = lines.findIndex((line) => line.trim() === "---");
  if (rule === -1) return null;
  const field = (key: string) =>
    lines
      .slice(0, rule)
      .map((line) => /^\s*(\w+)\s*:\s*(.*)$/.exec(line))
      .find((m) => m?.[1]?.toLowerCase() === key)?.[2]
      ?.trim() ?? "";
  const draft = {
    name: field("name"),
    when: field("when"),
    steps: lines
      .slice(rule + 1)
      .join("\n")
      .trim(),
  };
  return draft.name === "" || draft.when === "" || draft.steps === "" ? null : draft;
}

/** The head of a draft still streaming: its name, once that line is whole. */
const nameSoFar = (text: string): string | null => {
  const m = /^\s*name\s*:\s*(.+)\n/im.exec(text);
  return m?.[1]?.trim() ?? null;
};

/** The rest of a draft still streaming, as far as its whole lines go, so no step shows half a line: when it applies,
 * once that line is whole, and the steps after the `---` line. */
export function draftSoFar(text: string): { when: string | null; steps: string } {
  const all = text.replace(/\r\n/g, "\n");
  const lines = all.slice(0, all.lastIndexOf("\n") + 1).split("\n");
  const rule = lines.findIndex((line) => line.trim() === "---");
  const when = (rule === -1 ? lines : lines.slice(0, rule))
    .map((line) => /^\s*when\s*:\s*(.+)$/i.exec(line)?.[1]?.trim())
    .find((w) => w !== undefined && w !== "");
  return {
    when: when ?? null,
    steps:
      rule === -1
        ? ""
        : lines
            .slice(rule + 1)
            .join("\n")
            .trim(),
  };
}

/** The thread's fence view: a `clauseo-skill` block as a draft's card; every other block as code. A finished block
 * whose closing fence never arrived (the turn was stopped mid-draft) is code too: a cut draft is never savable.
 * `matter` is the conversation's, which the card's Edit… offers the skill to alone. */
export function skillDraftView(
  transport: HostTransport,
  matter: { id: MatterId; name: string } | null = null,
): FenceView {
  return (lang, text, finished, closed) => {
    if (lang !== DRAFT_LANG) return null;
    const draft = parseDraft(text);
    if (finished && (draft === null || !closed)) return null;
    return createElement(SkillDraft, {
      transport,
      draft: finished ? draft : null,
      name: draft?.name ?? nameSoFar(text),
      soFar: finished ? null : draftSoFar(text),
      matter,
    });
  };
}
