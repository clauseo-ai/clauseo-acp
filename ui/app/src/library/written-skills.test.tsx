// @vitest-environment happy-dom
// The skills a lawyer writes (UC-1900 on), over FakeTransport: a `clauseo-skill` block in an answer is a draft (its
// name, when and steps), shown as a card that saves nothing on its own: every step as written, folded past six, Save
// skill ready once the block ends (never waiting on a scroll or the fold), sending `save_skill` once, for every matter;
// saved, a way to the skill in Skills and connectors; a draft already saved says Saved. Its
// Edit… opens the form with the draft in it and the conversation's matter, whose Save skill sends what the lawyer
// edited. A
// blank part, or the shell marker, is refused in the form and sends nothing. Edit reads the skill back and saves over it (`replaces`), never offering a scope.
import { settled } from "@clauseo/components/lib/late.ts";
import { FenceViewContext, MarkdownHostContext } from "@clauseo/components/markdown/host.ts";
import { Markdown } from "@clauseo/components/markdown/markdown.tsx";
import { act, type ReactNode } from "react";
import { OpenLibraryContext, type LibraryStart } from "./open-library.ts";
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

/** The card's steps as shown: each block's number (empty for a heading or a paragraph) and its words. */
const shownSteps = () =>
  [...(byId("skill-draft-steps")?.querySelectorAll("p") ?? [])].map((p) => [
    p.previousElementSibling?.className === "skill-draft-mark"
      ? (p.previousElementSibling.textContent ?? "")
      : "",
    p.textContent ?? "",
  ]);
const enabled = (id: string) => byId<HTMLButtonElement>(id)?.disabled === false;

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
  expect(view("python", "print(1)", true, true)).toBeNull();
  expect(view("clauseo-skill", "no draft here", true, true)).toBeNull();
  expect(view("clauseo-skill", BLOCK, true, true)).not.toBeNull();
  // still streaming: the card holds its place, with what has come
  expect(view("clauseo-skill", "name: Reply\n", false, false)).not.toBeNull();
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
  await show(view("clauseo-skill", BLOCK, true, true));
  const card = byId("skill-draft")?.textContent ?? "";
  expect(card).toContain("A new skill, ready to save");
  expect(card).toContain("Reply to a cheque-bounce notice");
  expect(card).toContain("When the client has received a notice under section 138.");
  expect(shownSteps()).toEqual([
    ["1.", "List the dates."],
    ["2.", "Draft the reply."],
  ]);
  // two steps: nothing folded
  expect(byId("skill-draft-fold")).toBeNull();
  expect(sent).toEqual([]);
  await press("skill-draft-save");
  await press("skill-draft-save");
  expect(sent).toEqual([SAVED_DRAFT]);
  expect(byId("skill-draft-saved")?.textContent).toBe("Saved as a skill");
  expect(document.body.textContent).not.toContain("A new skill, ready to save");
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
  await show(skillDraftView(transport)("clauseo-skill", BLOCK, true, true));
  await press("skill-draft-save");
  expect(sent).toEqual([SAVED_DRAFT]);
  expect(byId("skill-draft-trouble")?.textContent).toBe(
    "Clauseo couldn't save the skill. Your skills are as they were.",
  );
  expect(byId("skill-draft-saved")).toBeNull();
  expect(byId("skill-draft-save")).not.toBeNull();
});

/** Lays the steps' box out as `height` tall in a box `view` tall, scrolled to `top` (happy-dom lays nothing out). */
function layOut(height: number, view: number) {
  const at = { top: 0 };
  const own = (key: "scrollHeight" | "clientHeight" | "scrollTop", value: () => number) =>
    Object.defineProperty(HTMLElement.prototype, key, {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset["testid"] === "skill-draft-steps" ? value() : 0;
      },
    });
  own("scrollHeight", () => height);
  own("clientHeight", () => view);
  own("scrollTop", () => at.top);
  return {
    scrollTo: async (top: number) => {
      at.top = top;
      await act(async () => byId("skill-draft-steps")?.dispatchEvent(new Event("scroll")));
      await settle();
    },
    undo: () => {
      for (const key of ["scrollHeight", "clientHeight", "scrollTop"])
        delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key];
    },
  };
}

test("a streaming draft holds Save skill and Edit…", async () => {
  const { transport, sent } = host();
  const view = skillDraftView(transport);
  await show(view("clauseo-skill", "name: Reply\n", false, false));
  expect(byId<HTMLButtonElement>("skill-draft-save")?.disabled).toBe(true);
  expect(byId<HTMLButtonElement>("skill-draft-edit")?.disabled).toBe(true);
  await press("skill-draft-save");
  expect(sent).toEqual([]);
});

test("Save is enabled without scrolling: steps that run past the screen show in the card, and Save sends them all", async () => {
  const { transport, sent } = host();
  const steps = Array.from({ length: 30 }, (_, i) => `${i + 1}. Step ${i + 1}.`).join("\n");
  // laid out taller than the screen: the old card held Save until its box was scrolled to its end
  const box = layOut(900, 300);
  try {
    await show(
      skillDraftView(transport)(
        "clauseo-skill",
        `name: Long\nwhen: Always.\n---\n${steps}`,
        true,
        true,
      ),
    );
    expect(enabled("skill-draft-save")).toBe(true);
    expect(byId("skill-draft-unread")).toBeNull();
    await press("skill-draft-save");
    expect(sent).toEqual([
      { save_skill: { skill: { name: "Long", when: "Always.", steps }, scope: "all" } },
    ]);
  } finally {
    box.undo();
  }
});

const TEN = [
  "## Before you start",
  ...Array.from({ length: 8 }, (_, i) => `${i + 1}. Step **${i + 1}**.`),
  "9. Serve the notice.",
  "   Keep the postal receipt.",
  "10. Hand over the draft.",
].join("\n");

test("past six steps the card folds at a step's end; Show all opens the rest in place, Show fewer folds it", async () => {
  const { transport } = host();
  await show(
    skillDraftView(transport)("clauseo-skill", `name: N\nwhen: W\n---\n${TEN}`, true, true),
  );
  const marks = () => shownSteps().map(([mark]) => mark);
  expect(marks()).toEqual(["", "1.", "2.", "3.", "4.", "5.", "6."]);
  expect(shownSteps()[0]).toEqual(["", "Before you start"]);
  expect(byId("skill-draft-fold")?.textContent).toBe("Show all 10 steps");
  expect(byId("skill-draft-fold")?.getAttribute("aria-expanded")).toBe("false");
  await press("skill-draft-fold");
  expect(marks()).toEqual(["", "1.", "2.", "3.", "4.", "5.", "6.", "7.", "8.", "9.", "10."]);
  expect(shownSteps()[9]).toEqual(["9.", "Serve the notice.\nKeep the postal receipt."]);
  expect(byId("skill-draft-fold")?.textContent).toBe("Show fewer");
  await press("skill-draft-fold");
  expect(marks()).toHaveLength(7);
});

test("the fold never blocks Save: folded, Save is enabled and sends every step, the folded ones too", async () => {
  const { transport, sent } = host();
  await show(
    skillDraftView(transport)("clauseo-skill", `name: N\nwhen: W\n---\n${TEN}`, true, true),
  );
  expect(byId("skill-draft-fold")?.getAttribute("aria-expanded")).toBe("false");
  expect(enabled("skill-draft-save")).toBe(true);
  await press("skill-draft-save");
  expect(sent).toEqual([
    { save_skill: { skill: { name: "N", when: "W", steps: TEN }, scope: "all" } },
  ]);
  expect(byId("skill-draft-saved")?.textContent).toBe("Saved as a skill");
});

test("saved, the card's See it in Skills and connectors opens the place on the skill; outside the room there is none", async () => {
  const opened: (LibraryStart | undefined)[] = [];
  let kept = false;
  const transport = new FakeTransport({
    query: async (query) => {
      if (typeof query === "object" && "list_addons" in query)
        return {
          addons: {
            items: kept
              ? [
                  {
                    kind: "skill",
                    id: "reply-to-a-cheque-bounce",
                    name: "Reply to a cheque-bounce notice",
                    description: "",
                    source: "added",
                    from: { kind: "written", text: "" },
                    scope: "all",
                    on: true,
                    status: "ready",
                    can_remove: true,
                    locked: false,
                  },
                ]
              : [],
          },
        };
      throw new Error("not scripted");
    },
    dispatch: async (): Promise<CommandOutcome> => {
      kept = true;
      return "done";
    },
  });
  const card = skillDraftView(transport)("clauseo-skill", BLOCK, true, true);
  await show(<OpenLibraryContext value={(start) => opened.push(start)}>{card}</OpenLibraryContext>);
  expect(byId("skill-draft-see")).toBeNull();
  await press("skill-draft-save");
  expect(byId("skill-draft-see")?.textContent).toBe("See it in Skills and connectors");
  await press("skill-draft-see");
  expect(opened).toEqual([{ part: "skills", selected: "reply-to-a-cheque-bounce" }]);
  await act(async () => root?.unmount());
  el?.remove();
  kept = false;
  await show(skillDraftView(transport)("clauseo-skill", BLOCK, true, true));
  await press("skill-draft-save");
  expect(byId("skill-draft-saved")).not.toBeNull();
  expect(byId("skill-draft-see")).toBeNull();
});

test("a streaming draft shows its whole lines so far, its buttons held", async () => {
  const { transport } = host();
  await show(
    skillDraftView(transport)(
      "clauseo-skill",
      "name: Long\nwhen: Always.\n---\n1. One.\n2. Tw",
      false,
      false,
    ),
  );
  expect(byId("skill-draft")?.textContent).toContain("Always.");
  expect(shownSteps()).toEqual([["1.", "One."]]);
  expect(enabled("skill-draft-save")).toBe(false);
});

test("a draft already saved as a skill, same name and text, says Saved; one with other text offers Save", async () => {
  const rows = (steps: string) => {
    const asked: HostQuery[] = [];
    const transport = new FakeTransport({
      query: async (query) => {
        asked.push(query);
        if (typeof query === "object" && "list_addons" in query)
          return {
            addons: {
              items: [
                {
                  kind: "skill",
                  id: "reply-to-a-cheque-bounce",
                  name: "Reply to a cheque-bounce notice",
                  description: "",
                  source: "added",
                  from: { kind: "written", text: "" },
                  scope: "all",
                  on: true,
                  status: "ready",
                  can_remove: true,
                  locked: false,
                },
              ],
            },
          };
        if (typeof query === "object" && "written_skill" in query)
          return {
            written_skill: {
              name: "Reply to a cheque-bounce notice",
              when: "When the client has received a notice under section 138.",
              steps,
            },
          };
        throw new Error("not scripted");
      },
    });
    return { transport, asked };
  };
  const same = rows("1. List the dates.\n2. Draft the reply.");
  await show(skillDraftView(same.transport)("clauseo-skill", BLOCK, true, true));
  expect(same.asked).toContainEqual({ written_skill: { id: "reply-to-a-cheque-bounce" } });
  expect(byId("skill-draft-saved")?.textContent).toBe("Saved as a skill");
  expect(byId("skill-draft-save")).toBeNull();
  await act(async () => root?.unmount());
  el?.remove();
  const other = rows("1. Something else.");
  await show(skillDraftView(other.transport)("clauseo-skill", BLOCK, true, true));
  expect(byId("skill-draft-saved")).toBeNull();
  expect(byId("skill-draft-save")).not.toBeNull();
});

test("a reopened card holds Save until the saved-before check settles", async () => {
  let release: () => void = () => {};
  const listed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const transport = new FakeTransport({
    query: async (query) => {
      if (typeof query === "object" && "list_addons" in query) {
        await listed;
        return { addons: { items: [] } };
      }
      throw new Error("not scripted");
    },
  });
  await show(skillDraftView(transport)("clauseo-skill", BLOCK, true, true));
  expect(enabled("skill-draft-save")).toBe(false);
  await act(async () => release());
  await settle();
  expect(enabled("skill-draft-save")).toBe(true);
});

test("a stopped turn's unclosed draft block shows as code, never a card with Save live", async () => {
  const { transport } = host();
  const answer = (text: string, streaming: boolean) =>
    show(
      <FenceViewContext value={skillDraftView(transport)}>
        <Markdown text={text} streaming={streaming} />
      </FenceViewContext>,
    );
  const cut = `Here it is:\n\n\`\`\`clauseo-skill\n${BLOCK}`;
  // the fence never closed, and the turn ended (the lawyer stopped it): code, no card
  await answer(cut, false);
  expect(byId("skill-draft")).toBeNull();
  expect(byId("skill-draft-save")).toBeNull();
  expect(el?.querySelector("pre")?.textContent).toContain("2. Draft the reply.");
  await act(async () => root?.unmount());
  el?.remove();
  // the same block with its closing fence is a draft that can be saved
  await answer(`${cut}\`\`\`\n`, false);
  expect(enabled("skill-draft-save")).toBe(true);
  // and the fenced view never takes a finished-but-unclosed block as a draft
  expect(skillDraftView(transport)("clauseo-skill", BLOCK, true, false)).toBeNull();
});

test("Edit… offers the conversation's matter in the form", async () => {
  const { transport, sent } = host();
  const matter = { id: "11111111-1111-4111-8111-111111111111", name: "Sharma" };
  await show(skillDraftView(transport, matter)("clauseo-skill", BLOCK, true, true));
  await press("skill-draft-edit");
  expect(byId("write-skill")?.textContent).toContain("Only Sharma");
  expect(sent).toEqual([]);
});

test("Edit… opens the form with the draft in it, and only its Save skill sends save_skill as edited", async () => {
  const { transport, sent } = host();
  const view = skillDraftView(transport);
  await show(view("clauseo-skill", BLOCK, true, true));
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

test("a draft's steps: each number apart, a line after a step or indented under it goes on with it", async () => {
  const { transport } = host();
  const steps = "# Steps\n1. Read **all**.\nthen list.\n\n   Indented.\n\nA note.\n```\n10) Ten.";
  await show(
    skillDraftView(transport)("clauseo-skill", `name: N\nwhen: W\n---\n${steps}`, true, true),
  );
  expect(shownSteps()).toEqual([
    ["", "Steps"],
    ["1.", "Read all.\nthen list.\nIndented."],
    ["", "A note."],
    ["10)", "Ten."],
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
