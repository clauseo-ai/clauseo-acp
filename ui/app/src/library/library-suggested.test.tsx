// @vitest-environment happy-dom
// Skills and connectors' suggested skills in the real room over FakeTransport: pressing the rail's Skills and
// connectors lists them under the lawyer's own skills, first start's few with Show all, and the panel's See suggested
// skills brings them into focus; the Kind of work select shows one kind alone; Add… asks first and adds nothing until
// Add skill, and a suggestion the lawyer's list holds says Added.
import { act } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { HostCommand, QueryResult, SuggestedSkillId } from "../transport/bindings.ts";
import { mountRoom, type Harness } from "../room/thread/harness.ts";
import type { AddonView } from "./addons.ts";
import { SEEN_KEY } from "./seen.ts";
import { SUGGESTED, suggestedAnswer } from "./suggested-skills-fake.ts";

let h: Harness | null = null;
beforeEach(() => localStorage.removeItem(SEEN_KEY));
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

const item = (id: string, from?: SuggestedSkillId): AddonView => ({
  kind: "skill",
  id,
  name: id,
  description: "A line.",
  source: from === undefined ? "built_in" : "added",
  ...(from === undefined ? {} : { from: { kind: "suggested" as const, text: from } }),
  scope: "all",
  on: true,
  status: "ready",
  can_remove: from !== undefined,
  locked: false,
  switched: [],
});

/** The room with the place open on Skills; the lawyer's list holds `held` suggestions, and an add_skills adds Bail
 * application to it. */
async function open(held: readonly SuggestedSkillId[] = []) {
  const sent: HostCommand[] = [];
  const holds = new Set(held);
  h = await mountRoom({
    next: { parts: ["app"], query: () => ({ threads: [] }) },
    query: async (query) => {
      if (typeof query === "object" && "list_addons" in query) {
        const items = [
          item("legal-drafting"),
          ...[...holds].map((id) => item(id.replaceAll("_", "-"), id)),
        ];
        return { addons: { items } } as QueryResult;
      }
      const answer = suggestedAnswer(query);
      if (answer === null) throw new Error(`not scripted: ${JSON.stringify(query)}`);
      return answer;
    },
    dispatch: async (command) => {
      sent.push(command);
      if (command.add_skills !== undefined) holds.add("bail_application_in");
      return "done" as const;
    },
  });
  await h.settle();
  await h.click(h.one("library-entry"));
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  await h.settle();
  return { sent };
}

const cards = () =>
  [...h!.one("library-suggested")!.querySelectorAll('[data-testid="suggested-skill-card"]')].map(
    (c) => c.getAttribute("data-suggested-skill"),
  );
const card = (id: SuggestedSkillId) =>
  h!.one("library-suggested")!.querySelector(`[data-suggested-skill="${id}"]`)!;
/** In the document: the question is a dialog over the room. */
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const FEW = SUGGESTED.filter((s) => s.first_start).map((s) => s.id);

test("Skills and connectors lists the suggested skills under the lawyer's own: first start's few, then Show all", async () => {
  await open();
  const section = h!.one("library-suggested");
  expect(section).not.toBeNull();
  // after "Added by you", in the list beside the panel
  expect(section!.closest(".lib-list")).not.toBeNull();
  expect(section!.querySelector("h3")?.textContent).toBe("Suggested skills");
  expect(cards()).toHaveLength(FEW.length);
  expect(new Set(cards())).toEqual(new Set(FEW));
  const all = h!.one("suggested-skill-all")!;
  expect(all.textContent).toBe(`Show all ${SUGGESTED.length} suggested skills`);
  await h!.click(all);
  expect(cards()).toHaveLength(SUGGESTED.length);
  expect(h!.one("suggested-skill-all")!.textContent).toBe("Show fewer");
  await h!.click(h!.one("suggested-skill-all"));
  expect(cards()).toHaveLength(FEW.length);
});

test("the panel's See suggested skills, on the place's first view, brings the suggested skills into focus", async () => {
  await open();
  const see = h!.one("library-explainer")!.querySelector('[data-testid="library-see-suggested"]');
  expect(see?.textContent).toBe("See suggested skills");
  await h!.click(see);
  expect(document.activeElement).toBe(h!.one("library-suggested")!.querySelector("h3"));
});

test("a kind of work picked shows that kind's suggested skills alone, and no Show all", async () => {
  await open();
  const filter = h!
    .one("library-suggested")!
    .querySelector('[data-testid="suggested-skill-filter"]');
  await h!.click(filter!.querySelector('[role="combobox"], button'));
  const criminal = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent === "Criminal",
  );
  await h!.click(criminal);
  const want = SUGGESTED.filter((s) => s.area === "criminal").map((s) => s.id);
  expect(want.length).toBeGreaterThan(1);
  expect(cards()).toHaveLength(want.length);
  expect(new Set(cards())).toEqual(new Set(want));
  expect(h!.one("suggested-skill-all")).toBeNull();
});

test("Add… asks first and adds nothing until Add skill; the card then says Added", async () => {
  const { sent } = await open();
  await h!.click(
    card("bail_application_in").querySelector('[data-testid="suggested-skill-add-open"]'),
  );
  expect(byId("suggested-skill-add")?.textContent).toContain("Add Bail application?");
  expect(byId("suggested-skill-source")?.textContent).toContain("Dharmabot AI wrote it");
  expect(sent.some((c) => c.add_skills !== undefined)).toBe(false);
  await h!.click(byId("suggested-skill-confirm"));
  expect(sent.filter((c) => c.add_skills !== undefined)).toHaveLength(1);
  expect(
    card("bail_application_in").querySelector('[data-testid="suggested-skill-added"]')?.textContent,
  ).toBe("Added");
});

test("a suggestion the lawyer added earlier says Added, and the rest offer Add…", async () => {
  await open(["contract_review", "legal_notice_in"]);
  for (const id of ["contract_review", "legal_notice_in"] as const)
    expect(card(id).querySelector('[data-testid="suggested-skill-added"]')).not.toBeNull();
  expect(
    card("bail_application_in").querySelector('[data-testid="suggested-skill-added"]'),
  ).toBeNull();
});

test("folded, a suggestion added earlier that first start doesn't offer still shows, as Added", async () => {
  await open(["writ_petition_in"]);
  expect(
    card("writ_petition_in").querySelector('[data-testid="suggested-skill-added"]'),
  ).not.toBeNull();
});
