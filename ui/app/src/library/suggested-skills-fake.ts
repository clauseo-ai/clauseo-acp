// The suggested skills as the host lists them (crates/profile/src/packs/suggested.rs, read 1 Dec 2026), and a fake
// host's answers to their queries, for the copy review and tests: `suggested_skills`, a suggested skill's
// `preview_skill` (its text, cut), and a written skill's `written_skill`.
import type {
  HostQuery,
  QueryResult,
  SuggestedSkill,
  SuggestedSkillId,
  WrittenSkill,
} from "../transport/bindings.ts";

const DHARMABOT =
  "https://github.com/AdvRahulAR/dharmabot-legal-skills-v1/tree/41b4d2d/plugins/dharmabot-legal-skills/skills/";

const india = (
  id: SuggestedSkillId,
  area: SuggestedSkill["area"],
  page: string,
  first_start: boolean,
): SuggestedSkill => ({
  id,
  region: "india",
  area,
  author: "Dharmabot AI",
  licence: "MIT",
  source_url: `${DHARMABOT}${page}`,
  checked: "2026-12-01",
  first_start,
});

/** One AI with Ananya Legal Skills skill (India). */
const ananya = (
  id: SuggestedSkillId,
  area: SuggestedSkill["area"],
  page: string,
  first_start: boolean,
): SuggestedSkill => ({
  id,
  region: "india",
  area,
  author: "AI with Ananya",
  licence: "MIT",
  source_url: `https://github.com/aiwithananya/ai-with-ananya-legal-skills/tree/23422ab/${page}`,
  checked: "2026-12-01",
  first_start,
});

/** The host's list, in its order. */
export const SUGGESTED: readonly SuggestedSkill[] = [
  india("legal_notice_in", "civil", "legal-notice-drafter", true),
  india("bail_application_in", "criminal", "bnss-bail-application-drafter", true),
  {
    id: "list_of_dates_in",
    region: "india",
    area: "litigation",
    author: "AI with Ananya",
    licence: "MIT",
    source_url:
      "https://github.com/aiwithananya/ai-with-ananya-legal-skills/tree/23422ab/list-of-dates-drafter",
    checked: "2026-12-01",
    first_start: true,
  },
  india("cheque_bounce_in", "criminal", "cheque-dishonour-case-drafter", false),
  india("written_statement_in", "civil", "written-statement-drafter", false),
  india("nda_review_in", "contracts", "nda-triage-reviewer", false),
  india("pre_filing_check_in", "litigation", "pre-filing-verification-checker", false),
  {
    id: "settlement_agreement_uk",
    region: "united_kingdom",
    area: "employment",
    author: "Andrew Bird",
    licence: "Apache-2.0",
    source_url: "https://github.com/b1rdmania/settlement-agreement-review/tree/434bff5",
    checked: "2026-12-01",
    first_start: true,
  },
  {
    id: "contract_review",
    area: "contracts",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/knowledge-work-plugins/tree/0f94653/legal/skills/review-contract",
    checked: "2026-12-01",
    first_start: true,
  },
  ananya("synopsis_in", "litigation", "synopsis-drafter", false),
  india("plaint_in", "civil", "plaint-drafter", false),
  ananya("replication_in", "civil", "replication-drafter", false),
  india("interim_injunction_in", "civil", "interim-injunction-application-drafter", false),
  india("interlocutory_application_in", "civil", "civil-interlocutory-application-drafter", false),
  india("civil_appeal_in", "civil", "civil-appeal-revision-drafter", false),
  india("execution_petition_in", "civil", "execution-contempt-petition-drafter", false),
  india("quashing_petition_in", "criminal", "fir-quashing-petition-drafter", false),
  india("criminal_complaint_in", "criminal", "criminal-complaint-drafter", false),
  india("bnss_transition_in", "criminal", "crpc-bnss-transition-analyst", false),
  india("writ_petition_in", "writs", "writ-petition-drafter", false),
  india("special_leave_petition_in", "writs", "special-leave-petition-drafter", false),
  india("arbitration_notice_in", "arbitration", "arbitration-invocation-notice-drafter", false),
  india("arbitration_interim_relief_in", "arbitration", "section-9-interim-relief-drafter", false),
  india(
    "arbitrator_appointment_in",
    "arbitration",
    "section-11-appointment-petition-drafter",
    false,
  ),
  india("award_challenge_in", "arbitration", "section-34-37-award-challenge-drafter", false),
  india("msa_sow_in", "contracts", "msa-sow-drafter", false),
  india("saas_agreement_review_in", "contracts", "vendor-saas-agreement-reviewer", false),
  india("shareholders_agreement_in", "corporate", "shareholders-agreement-drafter", false),
  india("board_resolutions_in", "corporate", "board-meeting-documents-drafter", false),
  india("roc_compliance_in", "corporate", "roc-secretarial-compliance-checker", false),
  india("due_diligence_in", "corporate", "ma-due-diligence-analyst", false),
  india("ibc_application_in", "insolvency", "ibc-application-drafter", false),
  india("sarfaesi_in", "insolvency", "sarfaesi-enforcement-planner", false),
  india("consumer_complaint_in", "consumer", "consumer-complaint-drafter", false),
  india("lease_licence_in", "property", "lease-licence-agreement-drafter", false),
  india("title_diligence_in", "property", "property-title-diligence-analyst", false),
  india("rera_complaint_in", "property", "rera-complaint-drafter", false),
  india("maintenance_petition_in", "family", "maintenance-petition-drafter", false),
  india("mutual_consent_divorce_in", "family", "mutual-consent-divorce-drafter", false),
  india("domestic_violence_in", "family", "domestic-violence-application-drafter", false),
  india("employment_contract_in", "employment", "employment-contract-drafter", false),
  india("labour_codes_compliance_in", "employment", "labour-codes-compliance-checker", false),
  india("termination_retrenchment_in", "employment", "termination-retrenchment-analyst", false),
  india("gst_notice_reply_in", "tax", "gst-notice-reply-drafter", false),
  india("income_tax_notice_reply_in", "tax", "income-tax-notice-reply-drafter", false),
  india(
    "trademark_exam_reply_in",
    "intellectual_property",
    "trademark-examination-reply-drafter",
    false,
  ),
  india("ip_infringement_in", "intellectual_property", "ip-infringement-analyst", false),
  india("compliance_calendar_in", "compliance", "compliance-calendar-builder", false),
  india("research_memo_in", "advice", "research-memo-drafter", false),
  india("legal_opinion_in", "advice", "legal-opinion-drafter", false),
  {
    id: "chronology_any",
    area: "litigation",
    author: "AnonLQ",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/LegalQuants/lq-skills/tree/884cf402949981ca2a4afb8ff88f19337005eecf/skills/building-chronologies",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "particulars_of_claim_review_uk",
    region: "united_kingdom",
    area: "litigation",
    author: "AnonLQ",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/LegalQuants/lq-skills/tree/884cf402949981ca2a4afb8ff88f19337005eecf/skills/uk-particulars-of-claim-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "witness_statement_review_uk",
    region: "united_kingdom",
    area: "litigation",
    author: "AnonLQ",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/LegalQuants/lq-skills/tree/884cf402949981ca2a4afb8ff88f19337005eecf/skills/uk-witness-statement-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "disclosure_list_review_uk",
    region: "united_kingdom",
    area: "litigation",
    author: "AnonLQ",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/LegalQuants/lq-skills/tree/884cf402949981ca2a4afb8ff88f19337005eecf/skills/uk-disclosure-list-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "termination_review_uk",
    region: "united_kingdom",
    area: "employment",
    author: "uk-agents",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/uk-agents/uk-legal-plugins/tree/57ad8cb3a75f41618c05bf7c0ab52b563f930270/employment-legal-uk/skills/termination-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "amendment_history",
    area: "contracts",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/commercial-legal/skills/amendment-history",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "nda_triage",
    area: "contracts",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/commercial-legal/skills/nda-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "saas_contract_review_us",
    region: "united_states",
    area: "contracts",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/commercial-legal/skills/saas-msa-review",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "copyright_takedown_us",
    region: "united_states",
    area: "intellectual_property",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/ip-legal/skills/takedown",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "dsar_response_eu",
    region: "european_union",
    area: "privacy",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/privacy-legal/skills/dsar-response",
    checked: "2026-12-01",
    first_start: false,
  },
  {
    id: "privacy_impact_assessment_eu",
    region: "european_union",
    area: "privacy",
    author: "Anthropic",
    licence: "Apache-2.0",
    source_url:
      "https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b/privacy-legal/skills/pia-generation",
    checked: "2026-12-01",
    first_start: false,
  },
];

/** The bail skill's text, its start. */
const BAIL_TEXT = `# BNSS Bail Application Drafter

Every output is a draft for an advocate enrolled in India to check and sign.

## Purpose

Produce a court-ready draft bail or anticipatory bail application, built only on the record supplied, with grounds the advocate can argue. For an applicant in custody, first check whether default bail may already have accrued.`;

/** A skill the lawyer wrote, as Edit reads it back. */
export const WRITTEN: WrittenSkill = {
  name: "Reply to a cheque-bounce notice",
  when: "When the client has received a notice under section 138 of the Negotiable Instruments Act.",
  steps:
    "1. List the dates: cheque, return memo, notice, receipt.\n2. Draft the reply on the firm's template.",
};

/** The fake host's answer to a skills query; null for any other. */
export function suggestedAnswer(query: HostQuery): QueryResult | null {
  if (query === "suggested_skills") return { suggested_skills: [...SUGGESTED] };
  if (typeof query !== "object") return null;
  if ("written_skill" in query) return { written_skill: WRITTEN };
  if ("preview_skill" in query && "suggested" in query.preview_skill.from) {
    const id = query.preview_skill.from.suggested;
    return {
      skill_preview: {
        token: "suggested-preview",
        from: { kind: "suggested", text: id },
        skills: [
          {
            name: id.replace(/_in$|_uk$/, "").replace(/_/g, "-"),
            description: "Drafts bail and anticipatory bail applications under the BNSS.",
            has_scripts: false,
            already_added: false,
            body: BAIL_TEXT,
          },
        ],
      },
    };
  }
  return null;
}
