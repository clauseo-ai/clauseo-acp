// @vitest-environment happy-dom
// The suggested skills' grouping (suggested-skills.ts) and the Kind of work select above their cards
// (suggested-skill-cards.tsx): within a country the cards stand by kind of work, one kind picked shows that kind alone,
// first start shows no select, and the fake host lists every id the app has words for.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import type { SuggestedSkill } from "../transport/bindings.ts";
import { FakeTransport } from "../transport/fake-transport.ts";
import { SuggestedSkillCards } from "./suggested-skill-cards.tsx";
import { areasOf, FACTS, skillGroups } from "./suggested-skills.ts";
import { SUGGESTED } from "./suggested-skills-fake.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  el?.remove();
  root = null;
  el = null;
});

const skill = (id: SuggestedSkill["id"], area: SuggestedSkill["area"], first_start = false) =>
  ({ ...SUGGESTED.find((s) => s.id === id)!, area, first_start }) satisfies SuggestedSkill;

test("the fake host lists every suggested skill the app has words for, once", () => {
  const ids = SUGGESTED.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect([...ids].sort()).toEqual(Object.keys(FACTS).sort());
});

test("within a country the cards stand by kind of work, the host's order kept within one kind", () => {
  const list = [
    skill("legal_notice_in", "civil"),
    skill("bail_application_in", "criminal"),
    skill("list_of_dates_in", "litigation"),
    skill("plaint_in", "civil"),
  ];
  const [india] = skillGroups(list, "india");
  expect(india?.items.map((s) => s.id)).toEqual([
    "list_of_dates_in",
    "legal_notice_in",
    "plaint_in",
    "bail_application_in",
  ]);
});

test("one kind of work picked shows that kind alone, and a country with none of it drops out", () => {
  const list = [
    skill("legal_notice_in", "civil"),
    skill("bail_application_in", "criminal"),
    skill("contract_review", "contracts"),
  ];
  const groups = skillGroups(list, "india", false, "criminal");
  expect(groups.map((g) => g.items.map((s) => s.id))).toEqual([["bail_application_in"]]);
  expect(skillGroups(list, "india", false, null).flatMap((g) => g.items)).toHaveLength(3);
  expect(areasOf(list)).toEqual(["civil", "criminal", "contracts"]);
});

async function draw(firstStart: boolean): Promise<HTMLElement> {
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  const transport = new FakeTransport({});
  await act(async () =>
    root?.render(
      <SuggestedSkillCards
        transport={transport}
        list={SUGGESTED}
        added={new Map()}
        region="india"
        firstStart={firstStart}
        onChanged={() => {}}
      />,
    ),
  );
  return el;
}

test("Settings and Add a skill show the Kind of work select over every card", async () => {
  const at = await draw(false);
  expect(at.querySelector('[data-testid="suggested-skill-filter"]')).not.toBeNull();
  expect(at.querySelectorAll('[data-testid="suggested-skill-card"]')).toHaveLength(
    SUGGESTED.length,
  );
});

test("first start shows its own short list and no select", async () => {
  const at = await draw(true);
  expect(at.querySelector('[data-testid="suggested-skill-filter"]')).toBeNull();
  expect(at.querySelectorAll('[data-testid="suggested-skill-card"]')).toHaveLength(
    SUGGESTED.filter((s) => s.first_start).length,
  );
});
