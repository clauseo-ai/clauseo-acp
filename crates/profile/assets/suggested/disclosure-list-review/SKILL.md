---
name: disclosure-list-review
description: "Quality-checks a draft disclosure list or review export for civil proceedings in England and Wales against the pleadings, chronology, witness statements and disclosure order: flags missing custodians, repositories and date ranges, documents referred to elsewhere but absent, weak privilege descriptions, unexplained redactions and inspection objections, and potentially adverse documents, citing the source for every gap. Use when asked to review or QC a disclosure list, check privilege descriptions or find missing documents. Does not make final privilege calls or certify that disclosure is adequate or compliant."
---

# Disclosure list review

## When to Use

- A user has a draft disclosure list, disclosure review export, or document schedule.
- The team needs to check whether obvious sources, custodians, adverse documents, or inspection objections are missing.
- Privilege, confidentiality, redaction, or inspection wording needs first-pass review.
- The matter is in England and Wales civil litigation.

This skill is a quality-control workflow. It does not make final privilege calls or certify disclosure compliance.

## Audience and Work Shape

Audience: England and Wales litigation associates, paralegals, and disclosure-support teams preparing a disclosure list or QC report for solicitor/partner review.

Work shape: pattern-matched review with accretive judgment elements. The skill maps coverage and flags privilege/adverse-document issues; it does not certify disclosure compliance.

## Legal Failure Modes

- Legal support, not legal advice: the report is a QC aid, not a certification of compliance or privilege.
- Privilege/confidentiality: disclosure review may itself be privileged work product. Keep outputs inside the privilege group unless a responsible lawyer approves circulation.
- Accountability: the responsible solicitor decides privilege, inspection, adverse-document significance, and whether the list is adequate.

## Access Modes

This skill works in three modes:

1. **Live source mode** - if web search or a research tool is available, check the current text of rules, protocols, orders and authorities at an official source; otherwise mark the point to verify.
2. **User-supplied source mode** - use the matter folder's or pasted disclosure lists, pleadings, chronologies, witness statements, search records, document schedules, rules, or orders supplied by the user.
3. **No-source mode** - prepare a disclosure QC checklist and source-request list, but do not state that coverage, privilege, inspection, or adverse-document issues exist.

If the disclosure list, source documents, search record, or governing order cannot be retrieved or supplied, mark the relevant issue `source_missing` or `verify_current_rule`. Do not infer disclosure defects from model memory.

## How It Works

### 1. Confirm disclosure context

Identify:

- Court, track, procedural stage, and applicable disclosure regime or order.
- Issues for disclosure or pleaded issues.
- Custodians, repositories, date ranges, and search terms used.
- Whether the list is standard disclosure under CPR Part 31, Extended Disclosure under a PD 57AD model (Business and Property Courts), issue-based disclosure, specific disclosure, pre-action disclosure, or another ordered exercise.
- Whether privileged material is listed, withheld, redacted, or omitted under the relevant approach.

If the governing order or rule is unavailable, mark rule conclusions `verify_current_rule`.

### 2. Inventory the list

For each entry or category, capture:

- Document id or range.
- Date.
- Document type.
- Author, sender, recipient, or custodian where available.
- Description.
- Issue tag.
- Inspection status.
- Privilege or confidentiality claim.
- Redaction status.

Preserve original identifiers. Do not renumber in a way that breaks the user's list.

For every gap, concern, or label, cite the source that supports it: list row/document id, pleading paragraph, witness statement reference, chronology entry, correspondence thread, search record, or order term. If the source is not available, mark `source_missing`.

### 3. Check coverage

Compare the list against:

- Pleaded issues.
- Chronology.
- Key correspondence threads.
- Known custodians and repositories.
- Expected document classes, such as contracts, notices, board minutes, invoices, complaints, expert material, or meeting notes.

Flag:

- Missing time periods.
- Missing custodians.
- Missing repositories.
- One-sided productions where adverse documents would be expected.
- Documents referenced in pleadings or witness statements but absent from the list.
- Duplicates, superseded drafts, or unclear families.

### 4. Check inspection and privilege flags

For withheld, redacted, or non-inspectable documents, flag:

- No basis stated.
- Privilege description too vague.
- Business document labelled privileged because a lawyer is copied.
- Attachment treated the same as covering email without separate review.
- Confidentiality used where a confidentiality ring or redaction may be the issue.
- Redactions with no reason or scope.

Keep close privilege calls as `needs_lawyer_review`. Under-calling privilege can waive rights; over-flagging can be corrected.

### 5. Identify adverse and helpful documents

Mark documents as:

- `potentially_adverse`
- `potentially_supportive`
- `neutral`
- `unclear`

This is a triage label, not a legal conclusion. Cite the description, issue tag, or source text that caused the label.

### 6. Produce the QC report

Recommended sections:

1. Coverage summary.
2. Missing sources and custodians.
3. Documents referenced elsewhere but absent.
4. Inspection, privilege, and redaction issues.
5. Potentially adverse document flags.
6. Rule/order points needing verification.
7. Questions for the responsible lawyer or legal reviewer.

## Confidence Bands

- High: issue is directly supported by a list row, order term, pleading paragraph, or supplied document.
- Medium: issue is inferred from a pleaded issue, chronology entry, or witness reference and needs source confirmation.
- Low: source is missing, search record absent, privilege basis unclear, or inspection requires document-level review.

## Escalation

Stop and route to the responsible solicitor when the disclosure order conflicts with the list, foreign-law privilege is implicated, a custodian is also a key witness, an inspection challenge is imminent, privilege basis is uncertain on material documents, or the source/search record is too incomplete to assess coverage.

## Example

```text
Review this draft disclosure list against the pleadings and chronology. Flag missing custodians, documents referenced elsewhere but absent, weak privilege descriptions, inspection objections, and potentially adverse documents.
```

For coverage mapping, privilege/inspection flags, and adverse-document triage, see the section 'Reference: Disclosure review playbook' below.

## Limitations

- Current CPR, Practice Direction (including PD 57AD, which replaced the Business and Property Courts disclosure pilot), disclosure order terms, and court directions must be verified.
- The skill cannot know what searches were actually run unless the user provides that record.
- Privilege decisions require lawyer review.
- Adverse-document labels are investigative leads, not admissions.

## Reference: Disclosure review playbook

Use this reference for England and Wales disclosure-list QC.

### Review Mindset

Disclosure review is a coverage and risk exercise. It does not certify compliance. The output should identify gaps, weak inspection/privilege positions, and questions for the responsible lawyer.

### Coverage Map

Map each pleaded or ordered issue to:

- listed documents,
- likely sources/custodians,
- date ranges,
- search record if supplied,
- absent sources,
- documents referenced elsewhere but missing,
- status: `covered`, `partial`, `source_missing`, `not_assessable`.

Do not infer missing documents merely because they would be convenient. Tie every gap to a pleading, witness statement, chronology entry, document reference, search record, or order term.

### Custodian and Repository Gaps

Flag:

- named people in pleadings/statements absent from custodians,
- key repositories absent from search record,
- date ranges that stop before/after pleaded events,
- document classes expected from supplied sources,
- families/attachments not separately reviewed,
- duplicate or superseded drafts not explained.

### Privilege and Inspection

For withheld, redacted, or non-inspectable documents, record:

- document id/range,
- privilege or objection basis,
- author/recipient/copy list where available,
- date,
- description,
- whether attachment separately assessed,
- reason the basis is weak/unclear,
- next lawyer-review step.

Dominant purpose matters for litigation privilege. A document connected with litigation is not automatically privileged if its dominant purpose is business management or another non-litigation purpose.

### Adverse Document Triage

Use labels carefully:

- `potentially_adverse`
- `potentially_supportive`
- `neutral`
- `unclear`
- `not_assessable`

These are investigative leads, not admissions or merits findings.

### Output Sections

1. Materials reviewed and missing.
2. Pleaded-issue coverage table.
3. Custodian/source/date-range gaps.
4. Documents referenced elsewhere but absent.
5. Privilege, redaction, and inspection flags.
6. Potentially adverse/supportive document leads.
7. Rule/order points needing verification.
8. Questions for responsible lawyer.

_Adapted by Clauseo; see NOTICE for the source and the changes._
