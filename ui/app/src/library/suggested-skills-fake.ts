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
