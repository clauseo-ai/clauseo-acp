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
    does: "Builds the list of dates and events for a filing from the documents, with the source of every date.",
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
  synopsis_in: {
    name: "Synopsis",
    does: "Drafts the synopsis that opens an SLP, writ or appeal: who is before the court, what is wrong and what is sought.",
  },
  plaint_in: {
    name: "Plaint",
    does: "Drafts a plaint under Order VII, with jurisdiction, limitation, valuation and court fee worked out and shown.",
  },
  replication_in: {
    name: "Replication",
    does: "Drafts the plaintiff's replication to a written statement, answering each objection and each paragraph.",
  },
  interim_injunction_in: {
    name: "Interim injunction",
    does: "Drafts an application for a temporary injunction or attachment before judgment, on the three-part test.",
  },
  interlocutory_application_in: {
    name: "Application in a suit",
    does: "Drafts an application in a pending suit: rejection of plaint, amendment, impleadment, delay, restoration and others.",
  },
  civil_appeal_in: {
    name: "Civil appeal or revision",
    does: "Chooses between appeal, second appeal, revision and review, then drafts the grounds and a stay application.",
  },
  execution_petition_in: {
    name: "Execution petition",
    does: "Drafts an execution petition for a decree or an award, or a contempt petition, with the time limits checked.",
  },
  quashing_petition_in: {
    name: "Quashing petition",
    does: "Drafts a petition under section 528 of the BNSS to quash an FIR or proceedings, on the settled grounds.",
  },
  criminal_complaint_in: {
    name: "Criminal complaint",
    does: "Drafts a complaint to the police or a private complaint to the Magistrate under the BNSS.",
  },
  bnss_transition_in: {
    name: "Old or new criminal laws",
    does: "Works out, stage by stage, whether the old codes or the BNS, BNSS and BSA apply to a case.",
  },
  writ_petition_in: {
    name: "Writ petition",
    does: "Drafts a writ petition under Article 226 or 32, checking first that a writ lies and is in time.",
  },
  special_leave_petition_in: {
    name: "Special leave petition",
    does: "Drafts a special leave petition to the Supreme Court under Article 136, with the questions of law and grounds.",
  },
  arbitration_notice_in: {
    name: "Notice invoking arbitration",
    does: "Drafts a section 21 notice or a request for institutional arbitration, with the clause and time limits checked.",
  },
  arbitration_interim_relief_in: {
    name: "Interim relief in arbitration",
    does: "Drafts a section 9 petition to the court, or a section 17 application to the tribunal, for interim measures.",
  },
  arbitrator_appointment_in: {
    name: "Appointing an arbitrator",
    does: "Drafts a section 11 petition asking the court to appoint an arbitrator when a party will not.",
  },
  award_challenge_in: {
    name: "Challenging an award",
    does: "Drafts a section 34 challenge to an arbitral award, or a section 37 appeal, inside the strict time limit.",
  },
  msa_sow_in: {
    name: "Services agreement",
    does: "Drafts a master services agreement with its statement of work, service levels and change control.",
  },
  saas_agreement_review_in: {
    name: "SaaS agreement review",
    does: "Reviews a vendor's SaaS or cloud terms from the Indian customer's side, with a fix for each risk.",
  },
  shareholders_agreement_in: {
    name: "Shareholders' agreement",
    does: "Drafts a share subscription, shareholders' or joint venture agreement and the matching changes to the articles.",
  },
  board_resolutions_in: {
    name: "Board meeting papers",
    does: "Drafts the notice, agenda, resolutions and minutes of a board or general meeting under the Companies Act.",
  },
  roc_compliance_in: {
    name: "Company filings check",
    does: "Lists what a company or LLP must file with the Registrar, what is overdue, and the exposure for each gap.",
  },
  due_diligence_in: {
    name: "Due diligence",
    does: "Runs a legal due diligence: the request list, a review of each document, an issue log and a red-flag report.",
  },
  ibc_application_in: {
    name: "Insolvency application",
    does: "Drafts the demand notice and a section 7 or 9 application to the NCLT under the Insolvency Code.",
  },
  sarfaesi_in: {
    name: "SARFAESI action",
    does: "Maps each SARFAESI stage for a lender or a borrower, with the time limits and the options at each.",
  },
  consumer_complaint_in: {
    name: "Consumer complaint",
    does: "Drafts a consumer complaint for the right Commission, with the limitation and the reliefs worked out.",
  },
  lease_licence_in: {
    name: "Lease or leave and licence",
    does: "Drafts or reviews a lease or a leave and licence agreement, with stamp duty and registration checked.",
  },
  title_diligence_in: {
    name: "Title report",
    does: "Traces a property's title back 30 years from the documents, and reports every gap and encumbrance.",
  },
  rera_complaint_in: {
    name: "RERA complaint",
    does: "Drafts a complaint to the RERA Authority against a builder, for a refund, interest or possession.",
  },
  maintenance_petition_in: {
    name: "Maintenance petition",
    does: "Drafts a maintenance claim under the BNSS or a personal law, with the affidavit of assets and a worked amount.",
  },
  mutual_consent_divorce_in: {
    name: "Divorce by mutual consent",
    does: "Drafts a joint petition for divorce by mutual consent, and the settlement terms that go with it.",
  },
  domestic_violence_in: {
    name: "Domestic violence application",
    does: "Drafts an application under the Domestic Violence Act for protection, residence and money relief, safety first.",
  },
  employment_contract_in: {
    name: "Employment contract",
    does: "Drafts an offer letter, an employment agreement or a consultant agreement under the labour codes.",
  },
  labour_codes_compliance_in: {
    name: "Labour codes check",
    does: "Checks a business against the four labour codes and the State rules, site by site, and lists each gap.",
  },
  termination_retrenchment_in: {
    name: "Ending employment",
    does: "Plans a lawful termination, layoff or retrenchment under the labour codes, and drafts the letters.",
  },
  gst_notice_reply_in: {
    name: "GST notice reply",
    does: "Drafts a reply to a GST show cause notice, checking first that it was issued in time and under the right section.",
  },
  income_tax_notice_reply_in: {
    name: "Income-tax notice reply",
    does: "Drafts a reply to an income-tax notice under the 1961 or the 2025 Act, whichever governs the year.",
  },
  trademark_exam_reply_in: {
    name: "Trade mark objection reply",
    does: "Drafts a reply to the Registry's examination report on a trade mark application, objection by objection.",
  },
  ip_infringement_in: {
    name: "IP infringement",
    does: "Assesses an infringement of a trade mark, copyright, patent or design, and the remedies, before any letter goes out.",
  },
  compliance_calendar_in: {
    name: "Compliance calendar",
    does: "Builds a calendar of every filing and renewal a business owes, State by State, each with its due date.",
  },
  research_memo_in: {
    name: "Research memo",
    does: "Writes a legal research memo on a question of Indian law, with every authority marked for checking.",
  },
  legal_opinion_in: {
    name: "Legal opinion",
    does: "Drafts a formal legal opinion for a client, with the assumptions, the reasoning and the limits stated.",
  },
  chronology_any: {
    name: "Chronology",
    does: "Builds a sourced chronology from the documents, with a quote and a confidence for each event, and conflicts kept.",
  },
  particulars_of_claim_review_uk: {
    name: "Particulars of claim review",
    does: "Checks draft particulars of claim against the elements of each claim, and flags missing facts, limitation and remedies.",
  },
  witness_statement_review_uk: {
    name: "Witness statement review",
    does: "Checks a draft witness statement against the documents, paragraph by paragraph, and flags hearsay, argument and gaps.",
  },
  disclosure_list_review_uk: {
    name: "Disclosure list review",
    does: "Checks a disclosure list for missing custodians and documents, weak privilege descriptions and adverse documents.",
  },
  termination_review_uk: {
    name: "Dismissal check",
    does: "Checks a planned dismissal before it happens: the risky grounds, the process, notice and pay, with a go or no-go memo.",
  },
  amendment_history: {
    name: "Contract amendments",
    does: "Shows how a contract changed across its amendments, or traces one clause to its wording today.",
  },
  nda_triage: {
    name: "NDA triage",
    does: "Sorts an incoming NDA into sign, check a point or two, or stop, against positions you set once and can save.",
  },
  saas_contract_review_us: {
    name: "SaaS contract review",
    does: "Reviews a SaaS or subscription contract: renewal, price rises, data exit, service levels and AI training.",
  },
  copyright_takedown_us: {
    name: "Copyright takedown",
    does: "Drafts a DMCA takedown notice, triages one you received, or drafts a counter-notice.",
  },
  dsar_response_eu: {
    name: "Subject access request",
    does: "Takes a subject access or erasure request under the GDPR or UK GDPR through to an acknowledgment and a full response.",
  },
  privacy_impact_assessment_eu: {
    name: "Privacy impact assessment",
    does: "Writes a privacy impact assessment for a new feature or system, with the risks, their owners and the conditions.",
  },
};

/** Each kind of work's word, in the order the filter and the cards within a country list them. */
const AREA: Record<SkillArea, SkillsKey> = {
  litigation: "Litigation",
  civil: "Civil",
  criminal: "Criminal",
  writs: "Writs",
  arbitration: "Arbitration",
  contracts: "Contracts",
  corporate: "Company law",
  insolvency: "Insolvency and recovery",
  consumer: "Consumer",
  property: "Property",
  family: "Family",
  employment: "Employment",
  tax: "Tax",
  intellectual_property: "Intellectual property",
  privacy: "Privacy",
  compliance: "Compliance",
  advice: "Research and advice",
};

const AREAS = Object.keys(AREA) as SkillArea[];

/** The kind of work's word, as the card's tag and the filter say it. */
export const areaWords = (lang: Lang, area: SkillArea): string => sk(lang, AREA[area]);

/** The skill's name in the language. */
export const nameOf = (lang: Lang, id: SuggestedSkillId): string => sk(lang, FACTS[id].name);

/** The kinds of work the suggestions cover, in the filter's order. */
export const areasOf = (list: readonly SuggestedSkill[]): SkillArea[] =>
  AREAS.filter((area) => list.some((s) => s.area === area));

/** The suggestions in groups, the lawyer's country first, each group's cards by kind of work (the host's order within
 * one kind); first start's only (`first_start`) when `firstStart`, and one kind of work's only when `area` names one. */
export function skillGroups(
  list: readonly SuggestedSkill[],
  first: Region | null,
  firstStart = false,
  area: SkillArea | null = null,
): RegionGroup<SuggestedSkill>[] {
  const shown = list.filter(
    (s) => (!firstStart || s.first_start) && (area === null || s.area === area),
  );
  const rank = (s: SuggestedSkill) => AREAS.indexOf(s.area);
  return byRegion(shown, (s) => s.region ?? null, first).map((g) => ({
    ...g,
    items: [...g.items].sort((a, b) => rank(a) - rank(b)),
  }));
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
