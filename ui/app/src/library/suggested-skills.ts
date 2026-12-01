// The skills Clauseo suggests (decision record 0040, "Suggested skills"), as every screen that shows them reads them:
// Settings › Skills, Skills and connectors' Add a skill, and first start. The host's built-in list
// (`suggested_skills`) gives each one's id, country, kind of work, author, licence and page; the words here give its
// name and what it does, by id, so a new id does not compile until it has them. Grouped as the suggested tools are
// (suggested-order.ts): the lawyer's country first. Which are added comes from the lawyer's list: a skills list row
// (`list_addons`) whose `from` is `{"kind": "suggested", "text": <id>}`, or a Settings › Skills pack whose
// `added_from` is `suggested` and whose page is the suggestion's.
import {
  byRegion,
  type Region,
  type RegionGroup,
} from "@clauseo/components/clauseo/suggested-order.ts";
import type { Lang } from "@clauseo/components/lib/display.ts";
import { sk, type SkillsKey } from "@clauseo/components/lib/words-skills.ts";
import { useEffect, useState } from "react";
import type {
  PackStatus,
  SkillArea,
  SuggestedSkill,
  SuggestedSkillId,
} from "../transport/bindings.ts";
import type { HostTransport } from "../transport/host-transport.ts";
import type { AddonView } from "./addons.ts";

/** A suggested skill's name and its one line on what it does. */
export type Facts = { name: SkillsKey; does: SkillsKey };

/** Each suggested skill's words, by the host's id. */
export const FACTS: Record<SuggestedSkillId, Facts> = {
  legal_notice_in: {
    name: "Legal notice",
    does: "Drafts a legal notice, or a reply to one, with the facts, the demand and what not to admit.",
  },
  cheque_bounce_in: {
    name: "Cheque bounce case",
    does: "Takes a bounced cheque from the demand notice to the section 138 complaint, with every deadline.",
  },
  bail_application_in: {
    name: "Bail application",
    does: "Drafts a bail or anticipatory bail application under the BNSS, checking first whether default bail is due.",
  },
  written_statement_in: {
    name: "Written statement",
    does: "Drafts a written statement that answers each paragraph of the plaint, and flags the time to file.",
  },
  list_of_dates_in: {
    name: "List of dates",
    does: "Builds the list of dates and events for a filing from the papers, with the source of every date.",
  },
  pre_filing_check_in: {
    name: "Check before filing",
    does: "Checks every case, section and quotation in a draft against its source, and lists what is still unchecked.",
  },
  nda_review_in: {
    name: "NDA review",
    does: "Rates an incoming NDA as sign, negotiate or escalate under Indian law, with a fix for each problem.",
  },
  contract_review: {
    name: "Contract review",
    does: "Reviews a contract clause by clause against your standard positions, with redlines and fallbacks.",
  },
  settlement_agreement_uk: {
    name: "Settlement agreement review",
    does: "Reviews an employment settlement agreement, and flags the conditions that make it binding.",
  },
};

const AREA: Record<SkillArea, SkillsKey> = {
  litigation: "Litigation",
  civil: "Civil",
  criminal: "Criminal",
  contracts: "Contracts",
  employment: "Employment",
};

/** The kind of work's word, as the card's tag says it. */
export const areaWords = (lang: Lang, area: SkillArea): string => sk(lang, AREA[area]);

/** The skill's name in the language. */
export const nameOf = (lang: Lang, id: SuggestedSkillId): string => sk(lang, FACTS[id].name);

/** The suggestions in groups, the lawyer's country first; first start's only (`first_start`) when `firstStart`. */
export function skillGroups(
  list: readonly SuggestedSkill[],
  first: Region | null,
  firstStart = false,
): RegionGroup<SuggestedSkill>[] {
  const shown = firstStart ? list.filter((s) => s.first_start) : list;
  return byRegion(shown, (s) => s.region ?? null, first);
}

/** Which suggestions the skills list holds, each with its row's id. */
export function addedFromAddons(items: readonly AddonView[] | null): Map<SuggestedSkillId, string> {
  const added = new Map<SuggestedSkillId, string>();
  for (const a of items ?? []) {
    if (a.kind !== "skill" || a.from?.kind !== "suggested") continue;
    if (a.from.text in FACTS) added.set(a.from.text as SuggestedSkillId, a.id);
  }
  return added;
}

/** Which suggestions Settings › Skills' packs hold, each with its pack's id: added here as a suggestion, from its page. */
export function addedFromPacks(
  packs: readonly PackStatus[] | null,
  list: readonly SuggestedSkill[],
): Map<SuggestedSkillId, string> {
  const added = new Map<SuggestedSkillId, string>();
  for (const pack of packs ?? []) {
    if (pack.added_from !== "suggested") continue;
    const skill = list.find((s) => s.source_url === pack.source_url);
    if (skill !== undefined) added.set(skill.id, pack.id);
  }
  return added;
}

/** The suggestion a skills list row is, if it is one. */
export const suggestionOf = (a: AddonView): SuggestedSkillId | null =>
  a.from?.kind === "suggested" && a.from.text in FACTS ? (a.from.text as SuggestedSkillId) : null;

/** The host's list, read once; null until it is in, and empty when it can't be read (the screens then show none). */
export function useSuggestedSkills(transport: HostTransport): readonly SuggestedSkill[] | null {
  const [list, setList] = useState<readonly SuggestedSkill[] | null>(null);
  useEffect(() => {
    let live = true;
    transport
      .query("suggested_skills")
      .then((answer) => live && setList(answer.suggested_skills ?? []))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [transport]);
  return list;
}
