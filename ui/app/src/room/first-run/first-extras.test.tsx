// @vitest-environment happy-dom
// First start's Skills and tools step (first-extras.tsx, UC-1900 on) in the real room over the fake host: the
// suggested skills marked for first start, each with who wrote it and its kind of work, and the foot that says where
// to add more later; with no tools view, no tools column. Add… asks first and adds nothing until Add skill: the
// question says what the skill does, who wrote it, its licence and the day Clauseo read it, with its whole text to
// read; Cancel sends nothing. Add skill sends `add_skills` with the preview's token; the card then says Added, with
// Undo, which removes it at once.
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Addon, SuggestedSkill } from "../../transport/bindings.ts";
import type { HostQuery, QueryResult } from "../../transport/protocol.ts";
import { FIRST_STEP_KEY } from "./first-start-step.ts";
import { allById, byId, mountFirstRun, press, sent, settle, text } from "./rig.tsx";

const forget = () => localStorage.removeItem(FIRST_STEP_KEY);
beforeEach(forget);
afterEach(forget);

const SKILL = (id: SuggestedSkill["id"], first_start: boolean): SuggestedSkill => ({
  id,
  ...(id === "contract_review" ? {} : { region: "india" as const }),
  area: id === "contract_review" ? "contracts" : "criminal",
  author: id === "contract_review" ? "Anthropic" : "Dharmabot AI",
  licence: id === "contract_review" ? "Apache-2.0" : "MIT",
  source_url: `https://github.com/example/${id}`,
  checked: "2026-12-01",
  first_start,
});

const LIST = [
  SKILL("bail_application_in", true),
  SKILL("cheque_bounce_in", false),
  SKILL("contract_review", true),
];

/** The lawyer's skills list: the bail skill once added; `replaces` when adding it replaces one added before. */
function host(replaces = false) {
  let added = false;
  const queries: HostQuery[] = [];
  const answer = (query: HostQuery): QueryResult | undefined => {
    queries.push(query);
    if (query === "suggested_skills") return { suggested_skills: LIST };
    if (typeof query === "object" && "list_addons" in query) {
      const row: Addon = {
        kind: "skill",
        id: "bail-application",
        name: "bail-application",
        description: "",
        source: "added",
        from: { kind: "suggested", text: "bail_application_in" },
        scope: "all",
        on: true,
        status: "ready",
        can_remove: true,
        locked: false,
      };
      return { addons: { items: added ? [row] : [] } };
    }
    if (typeof query === "object" && "preview_skill" in query)
      return {
        skill_preview: {
          token: "t1",
          from: { kind: "suggested", text: "bail_application_in" },
          skills: [
            {
              name: "bail-application",
              description: "Drafts bail applications.",
              has_scripts: false,
              already_added: replaces,
              body: "# BNSS Bail Application Drafter\n\nEvery output is a draft.",
            },
          ],
        },
      };
    return undefined;
  };
  return { answer, queries, add: () => (added = true), remove: () => (added = false) };
}

test("Skills and tools offers the first start skills with who wrote each, and says where to add more later", async () => {
  const h = host();
  await mountFirstRun({ step: "extras", matters: [], skills: h.answer });
  await settle();
  expect(byId("first-extras")).not.toBeNull();
  const cards = allById("suggested-skill-card").map((c) => c.getAttribute("data-suggested-skill"));
  // first start's own, India's first: the cheque-bounce skill waits for Settings and Skills and connectors
  expect(cards).toEqual(["bail_application_in", "contract_review"]);
  expect(text()).toContain("Bail application");
  expect(text()).toContain("By Dharmabot AI");
  expect(text()).toContain("Criminal");
  expect(text()).toContain(
    "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.",
  );
  // no tools view in this window: no tools column, and the skills stand alone
  expect(byId("first-extras-tools")).toBeNull();
  expect(byId("first-extras-later")?.textContent).toBe(
    "You can add more, write your own, or remove these at any time in Skills and connectors, at the foot of the list on the left.",
  );
});

test("Add… asks first; Cancel adds nothing; Add skill adds it, and Undo takes it out at once", async () => {
  const h = host();
  const t = await mountFirstRun({ step: "extras", matters: [], skills: h.answer });
  await settle();
  const bail = () =>
    document.querySelector('[data-suggested-skill="bail_application_in"]') as HTMLElement | null;
  await press(bail()?.querySelector('[data-testid="suggested-skill-add-open"]') as HTMLElement);
  await settle();
  const ask = byId("suggested-skill-add");
  expect(ask?.textContent).toContain("Add Bail application?");
  expect(byId("suggested-skill-source")?.textContent).toBe(
    "Dharmabot AI wrote it and shared it under the MIT licence. Clauseo read all of it on 1 December 2026, and changed only what it needs to work here. It runs no programs.",
  );
  expect(h.queries).toContainEqual({
    preview_skill: { from: { suggested: "bail_application_in" } },
  });
  // it replaces nothing, so it says nothing about replacing
  expect(byId("suggested-skill-replaces")).toBeNull();
  await press(byId("suggested-skill-cancel"));
  expect(byId("suggested-skill-add")).toBeNull();
  expect(sent(t, "add_skills")).toEqual([]);

  await press(bail()?.querySelector('[data-testid="suggested-skill-add-open"]') as HTMLElement);
  await settle();
  h.add();
  await press(byId("suggested-skill-confirm"));
  await settle();
  expect(sent(t, "add_skills")).toEqual([
    { token: "t1", pick: ["bail-application"], scope: "all" },
  ]);
  expect(byId("suggested-skill-add")).toBeNull();
  expect(bail()?.querySelector('[data-testid="suggested-skill-added"]')?.textContent).toBe("Added");

  h.remove();
  await press(bail()?.querySelector('[data-testid="suggested-skill-undo"]') as HTMLElement);
  await settle();
  expect(sent(t, "remove_addon")).toEqual([{ kind: "skill", id: "bail-application" }]);
  expect(bail()?.querySelector('[data-testid="suggested-skill-add-open"]')).not.toBeNull();
});

test("Add… says so when adding the skill replaces one added before", async () => {
  const h = host(true);
  await mountFirstRun({ step: "extras", matters: [], skills: h.answer });
  await settle();
  const bail = document.querySelector('[data-suggested-skill="bail_application_in"]');
  await press(bail?.querySelector('[data-testid="suggested-skill-add-open"]') as HTMLElement);
  await settle();
  expect(byId("suggested-skill-replaces")?.textContent).toBe(
    "You have this one. Adding it again replaces yours.",
  );
});
