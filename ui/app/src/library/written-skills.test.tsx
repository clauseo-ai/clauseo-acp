// @vitest-environment happy-dom
// The skills a lawyer writes (UC-1900 on), over FakeTransport: a `clauseo-skill` block in an answer is a draft (its
// name, when and steps), shown as a card that saves nothing on its own; its Save skill sends `save_skill` once, for
// every matter, and its Edit… opens the form with the draft in it, whose Save skill sends what the lawyer edited. A
// blank part, or the shell marker, is refused in the form and sends nothing. Edit reads the skill back and saves over it (`replaces`), never offering a scope.
import { settled } from "@clauseo/components/lib/late.ts";
import { MarkdownHostContext } from "@clauseo/components/markdown/host.ts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import type { CommandOutcome, HostCommand, HostQuery } from "../transport/bindings.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import { parseDraft, skillDraftView } from "./skill-draft-view.ts";
import { skillLines } from "./skill-text-lines.ts";
import { WRITTEN } from "./suggested-skills-fake.ts";
import { WriteSkill } from "./write-skill.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  el?.remove();
  root = null;
  el = null;
});

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(async () => settled());
};

function host() {
  const sent: HostCommand[] = [];
  const asked: HostQuery[] = [];
  const transport = new FakeTransport({
    query: async (query) => {
      asked.push(query);
      if (typeof query === "object" && "written_skill" in query) return { written_skill: WRITTEN };
      throw new Error("not scripted");
    },
    dispatch: async (envelope): Promise<CommandOutcome> => {
      sent.push(envelope.command);
      return "done";
    },
  });
  return { transport, sent, asked };
}

async function show(node: ReactNode) {
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () =>
    root?.render(
      <MarkdownHostContext value={{ openExternal() {}, openReference() {}, openPath() {} }}>
        {node}
      </MarkdownHostContext>,
    ),
  );
  await settle();
}

const byId = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.querySelector<E>(`[data-testid="${id}"]`);
const press = async (id: string) => {
  await act(async () => byId(id)?.click());
  await settle();
};
const type = async (name: string, value: string) => {
  const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
  if (field === null) throw new Error(`no field ${name}`);
  await act(async () => {
    const proto = Object.getPrototypeOf(field) as object;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const BLOCK = `name: Reply to a cheque-bounce notice
when: When the client has received a notice under section 138.
---
1. List the dates.
2. Draft the reply.
`;

test("a clauseo-skill block is a draft: its name, when and steps; a block with no rule or a blank part is none", () => {
  expect(parseDraft(BLOCK)).toEqual({
    name: "Reply to a cheque-bounce notice",
    when: "When the client has received a notice under section 138.",
    steps: "1. List the dates.\n2. Draft the reply.",
  });
  expect(parseDraft("Name: N\r\nWHEN: W\r\n---\r\nS")).toEqual({
    name: "N",
    when: "W",
    steps: "S",
  });
  expect(parseDraft("name: N\nwhen: W\nsteps without a rule")).toBeNull();
  expect(parseDraft("name: N\n---\nS")).toBeNull();
  expect(parseDraft("name: N\nwhen: W\n---\n")).toBeNull();
});

test("the fence view draws a draft as a card and any other block as code; a broken finished draft stays code", () => {
  const { transport } = host();
  const view = skillDraftView(transport);
  expect(view("python", "print(1)", true)).toBeNull();
  expect(view("clauseo-skill", "no draft here", true)).toBeNull();
  expect(view("clauseo-skill", BLOCK, true)).not.toBeNull();
  // still streaming: the card holds its place, with what has come
  expect(view("clauseo-skill", "name: Reply\n", false)).not.toBeNull();
});

const SAVED_DRAFT = {
  save_skill: {
    skill: {
      name: "Reply to a cheque-bounce notice",
      when: "When the client has received a notice under section 138.",
      steps: "1. List the dates.\n2. Draft the reply.",
    },
    scope: "all",
  },
};

test("the draft's card shows the skill and saves nothing until Save skill, which sends save_skill once", async () => {
  const { transport, sent } = host();
  const view = skillDraftView(transport);
  await show(view("clauseo-skill", BLOCK, true));
  const card = byId("skill-draft")?.textContent ?? "";
  expect(card).toContain("A new skill, ready to save");
  expect(card).toContain("Reply to a cheque-bounce notice");
  expect(card).toContain("When the client has received a notice under section 138.");
  expect(byId("skill-draft-steps")?.textContent).toBe("1. List the dates.2. Draft the reply.");
  // short steps: no fold
  expect(byId("skill-draft-fold")).toBeNull();
  expect(sent).toEqual([]);
  await press("skill-draft-save");
  await press("skill-draft-save");
  expect(sent).toEqual([SAVED_DRAFT]);
  expect(byId("skill-draft-saved")?.textContent).toBe("Saved as a skill");
  expect(byId("skill-draft-save")).toBeNull();
  expect(byId("skill-draft-edit")).toBeNull();
});

test("a refused save says so on the card and keeps Save skill", async () => {
  const sent: HostCommand[] = [];
  const transport = new FakeTransport({
    dispatch: async (envelope): Promise<CommandOutcome> => {
      sent.push(envelope.command);
      throw { code: "addon.invalid", message: "refused", retryable: false };
    },
  });
  await show(skillDraftView(transport)("clauseo-skill", BLOCK, true));
  await press("skill-draft-save");
  expect(sent).toEqual([SAVED_DRAFT]);
  expect(byId("skill-draft-trouble")?.textContent).toBe(
    "Clauseo couldn't save the skill. Your skills are as they were.",
  );
  expect(byId("skill-draft-saved")).toBeNull();
  expect(byId("skill-draft-save")).not.toBeNull();
});

test("a streaming draft holds Save skill and Edit…; long steps fold behind Show all", async () => {
  const { transport, sent } = host();
  const view = skillDraftView(transport);
  await show(view("clauseo-skill", "name: Reply\n", false));
  expect(byId<HTMLButtonElement>("skill-draft-save")?.disabled).toBe(true);
  expect(byId<HTMLButtonElement>("skill-draft-edit")?.disabled).toBe(true);
  await press("skill-draft-save");
  expect(sent).toEqual([]);
  await act(async () => root?.unmount());
  el?.remove();
  const steps = Array.from({ length: 12 }, (_, i) => `${i + 1}. Step ${i + 1}.`).join("\n");
  await show(view("clauseo-skill", `name: Long\nwhen: Always.\n---\n${steps}`, true));
  expect(byId("skill-draft-steps")?.querySelectorAll("p")).toHaveLength(8);
  expect(byId("skill-draft-fold")?.textContent).toBe("Show all");
  await press("skill-draft-fold");
  expect(byId("skill-draft-steps")?.querySelectorAll("p")).toHaveLength(12);
  expect(byId("skill-draft-fold")?.textContent).toBe("Show less");
});

test("Edit… opens the form with the draft in it, and only its Save skill sends save_skill as edited", async () => {
  const { transport, sent } = host();
  const view = skillDraftView(transport);
  await show(view("clauseo-skill", BLOCK, true));
  expect(sent).toEqual([]);
  await press("skill-draft-edit");
  expect(byId("write-skill")?.textContent).toContain("Save as a skill");
  expect(document.querySelector<HTMLInputElement>('[name="skill-name"]')?.value).toBe(
    "Reply to a cheque-bounce notice",
  );
  await type("skill-steps", "1. List the dates.\n2. Draft the reply on the firm's template.");
  expect(sent).toEqual([]);
  await press("write-skill-save");
  expect(sent).toEqual([
    {
      save_skill: {
        skill: {
          name: "Reply to a cheque-bounce notice",
          when: "When the client has received a notice under section 138.",
          steps: "1. List the dates.\n2. Draft the reply on the firm's template.",
        },
        scope: "all",
      },
    },
  ]);
  expect(byId("skill-draft-saved")?.textContent).toBe("Saved as a skill");
});

test("a blank part or the shell marker is refused in the form, and nothing is sent", async () => {
  const { transport, sent } = host();
  await show(
    <WriteSkill
      transport={transport}
      start={{ k: "new" }}
      matter={null}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
  await press("write-skill-save");
  expect(byId("write-skill-trouble")?.textContent).toBe(
    "Fill in all three parts to save the skill.",
  );
  await type("skill-name", "Notice");
  await type("skill-when", "When a notice comes.");
  await type("skill-steps", "Run !`date` first.");
  await press("write-skill-save");
  expect(byId("write-skill-trouble")?.textContent).toBe(
    "Clauseo can't save a skill that holds !` . Take it out and save again.",
  );
  expect(sent).toEqual([]);
});

test("Edit reads the skill back and saves over it, keeping where it is used", async () => {
  const { transport, sent, asked } = host();
  await show(
    <WriteSkill
      transport={transport}
      start={{ k: "edit", id: "reply-to-a-cheque-bounce", name: WRITTEN.name }}
      matter={{ id: "11111111-1111-4111-8111-111111111111", name: "Sharma" }}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
  expect(asked).toEqual([{ written_skill: { id: "reply-to-a-cheque-bounce" } }]);
  expect(document.querySelector<HTMLTextAreaElement>('[name="skill-steps"]')?.value).toBe(
    WRITTEN.steps,
  );
  // no scope to pick: an edit keeps the skill's own
  expect(byId("write-skill")?.textContent).not.toContain("Use it in");
  await press("write-skill-save");
  expect(sent).toEqual([
    { save_skill: { skill: WRITTEN, scope: "all", replaces: "reply-to-a-cheque-bounce" } },
  ]);
});

test("a skill's text draws its headings and lines plainly, its fence marks left out", () => {
  expect(skillLines("# Title\n\n- one **two**\n```\ncode\n```")).toEqual([
    { kind: "head", words: "Title" },
    { kind: "gap", words: "" },
    { kind: "line", words: "- one two" },
    { kind: "line", words: "code" },
  ]);
});
