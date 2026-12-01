---
name: witness-statement-review
description: "Reviews a draft witness statement for civil proceedings in England and Wales against the documents, chronology and pleadings before signing, service or filing: classifies each paragraph (first-hand fact, hearsay, belief, argument, legal conclusion), ties facts to sources, and flags unsupported assertions, conflicts with documents, argument, speculation, hearsay, exhibit and statement-of-truth problems, and PD 57AC points where they apply. Use when asked to review or check a witness statement. Does not certify the truth of the evidence, rule on admissibility, say it is ready to sign, or rewrite the statement unless asked."
---

# Witness statement review

## When to Use

- A user has a draft witness statement for England and Wales civil proceedings.
- The statement needs checking against documents, chronology, pleadings, or disclosure.
- The user wants issues flagged before signing, service, exchange, or filing.
- The draft may contain argument, speculation, hearsay, unsupported recollection, or inconsistent dates.

This skill is a review workflow. It does not certify truth, settle admissibility, or replace solicitor/counsel sign-off.

## Audience and Work Shape

Audience: England and Wales litigation lawyers, pupils/trainees, and paralegals reviewing witness evidence under supervision before service or filing.

Work shape: pattern-matched review with accretive judgment. The skill classifies paragraph types, flags support/rule issues, and prepares questions for the responsible lawyer/witness; it does not certify the evidence.

## Legal Failure Modes

- Legal support, not legal advice: the review flags drafting, evidential, and procedural issues; it does not certify truth, admissibility, or compliance.
- Privilege/confidentiality: witness drafts, exhibits, and reviewer comments may be privileged or confidential. Use approved environments and keep outputs within the privilege group unless a responsible lawyer approves circulation.
- Accountability: the witness owns the truth of the evidence, and the responsible lawyer owns service, filing, and strategic use.

## Access Modes

This skill works in three modes:

1. **Live source mode** - if web search or a research tool is available, check the current text of rules, protocols, orders and authorities at an official source; otherwise mark the point to verify.
2. **User-supplied source mode** - use the draft statement plus the matter folder's or pasted exhibits, pleadings, correspondence, chronology, disclosure, prior statements, rules, or orders supplied by the user.
3. **No-source mode** - review the statement's internal drafting issues and produce a source-request checklist, but do not mark factual assertions as supported.

If exhibits, documents, rules, or orders cannot be retrieved or supplied, mark the relevant check `source_missing` or `verify_current_rule`. Do not verify facts or procedural compliance from model memory.

## How It Works

### 1. Confirm context

Identify:

- Court or tribunal, claim type, and procedural stage.
- Witness role: party, employee, expert-adjacent fact witness, third party, or litigant in person.
- Purpose: interim application, trial, summary judgment, costs, or pre-action evidence.
- Governing directions, page limits, exhibit rules, or court-specific order.
- Source set: pleadings, chronology, exhibits, correspondence, disclosure, and prior statements.

If the governing order or forum is unknown, flag CPR/PD points as `verify_current_rule`.

If the forum is a tribunal or specialist court not governed by the CPR witness statement regime, identify the applicable procedural rules and mark CPR/PD checks as `not_applicable_or_verify`.

### 2. Build a statement map

For each paragraph, classify:

- `first-hand fact`
- `hearsay or reported fact`
- `belief or inference`
- `argument or submission`
- `legal conclusion`
- `procedural background`
- `exhibit reference`
- `needs_source`

Keep paragraph numbers stable. The output should let a drafter jump straight to the problem paragraph.

### 3. Check source support

For each factual assertion:

- Tie it to a source document, exhibit, correspondence item, chronology entry, or witness knowledge basis.
- Quote or pinpoint the supporting material.
- Mark unsupported assertions as `needs_source`.
- Mark document conflicts as `source_conflict`.
- Preserve uncertainty: a witness can say what they recall, but the review must show where documents differ.

### 4. Check drafting and compliance risks

Flag:

- Argument dressed as evidence.
- Legal submissions or conclusions better left to skeleton argument.
- Speculation about another person's state of mind.
- Hearsay that needs a clear source or notice analysis.
- Collective phrases such as "we knew" without identifying who knew what.
- Dates, amounts, names, and defined terms inconsistent with documents or pleadings.
- Missing or vague exhibit references.
- Overlong narrative, irrelevant background, or duplicated chronology.
- PD 57AC trial witness statement requirements, certificate of compliance, and confirmation of compliance where applicable; otherwise mark `not_applicable_or_verify`.
- Statement of truth, signature, date, interpreter, translation, or exhibit formatting issues where applicable.

Do not invent procedural requirements from memory. If current CPR/PD wording matters, retrieve it or mark `verify_current_rule`.

## Confidence Bands

- High: issue is directly supported by the statement text and supplied exhibit/source.
- Medium: issue is visible on the draft but depends on current rule, order, or witness confirmation.
- Low: source is missing, forum/rule status is unclear, or the point turns on admissibility/weight.

## Escalation

Stop and route to the responsible lawyer when evidence is hearsay-critical, a source conflict affects a material fact, PD 57AC or a court order is unclear, the statement contains argument or legal conclusions that drive the case, or the user asks whether the statement is ready to sign/file.

### 5. Produce a review report

Recommended output:

| Paragraph | Issue | Severity | Source / Pinpoint | Rule / Source Checked | Suggested Fix |
|---|---|---|---|---|

Severity values:

- `critical` - likely service/signing/accuracy problem.
- `major` - material evidential or drafting risk.
- `minor` - clarity, formatting, or housekeeping issue.
- `verify` - rule or source needs checking.

Then include:

- Key inconsistencies with documents.
- Unsupported factual assertions.
- Argument/legal-conclusion paragraphs.
- Exhibit and statement-of-truth checklist.
- Questions for the witness or solicitor.

## Example

```text
Review this draft witness statement against the documents and chronology. Flag unsupported paragraphs, argument, hearsay, date conflicts, and CPR/PD compliance issues. Do not rewrite the statement unless I ask.
```

For paragraph classifications and witness-evidence review axes, see the section 'Reference: Witness statement review playbook' below.

## Limitations

- The witness, not the agent, owns the truth of the evidence.
- Current CPR, Practice Direction, court order, and tribunal rules must be checked where compliance matters.
- Privileged comments and drafts require an approved processing environment.
- This skill flags evidential risk; it does not make final admissibility rulings.

## Reference: Witness statement review playbook

Use this reference for England and Wales civil witness statement review.

### Classification First

Classify each paragraph before criticising it:

- `first_hand_fact` - witness says what they saw, did, heard, or received.
- `document_sourced_fact` - witness refers to a document.
- `hearsay_or_reported_fact` - witness reports what someone else said or did.
- `belief_or_inference` - witness draws a conclusion.
- `argument_or_submission` - advocacy, criticism, or legal submission.
- `legal_conclusion` - legal characterisation without factual basis.
- `procedural_background` - history of steps in the case.
- `exhibit_reference` - identifies exhibit/document.
- `source_missing` - factual statement without source/basis.

### Review Axes

Check:

- witness knowledge basis,
- consistency with contemporaneous documents,
- dates, names, amounts, and defined terms,
- exhibit references and exhibit sequence,
- hearsay source and reason direct evidence is unavailable,
- argumentative passages,
- speculation about another person's state of mind,
- legal conclusions,
- statement of truth/signature/date,
- translation/interpreter issues,
- applicable court order or practice direction.

### PD 57AC Discipline

Do not assume PD 57AC applies. Mark:

- `applicable` - trial witness statement in Business and Property Courts context where confirmed.
- `not_applicable` - confirmed outside scope.
- `not_applicable_or_verify` - forum/order unclear.
- `verify_current_rule` - current rule/order needed.

Where applicable, check certificate/confirmation requirements and whether the statement strays into argument, commentary, or document recital.

### Hearsay and Source Quality

Where evidence is hearsay or reported:

- identify the original source,
- state whether direct evidence is available,
- flag missing explanation for absence,
- note whether the source chain is multiple hearsay,
- ask whether procedural notice or evidence-rule compliance is needed.

Use public authority only as a guide to issues; do not state final admissibility.

### Reviewer Markup

If the input is a marked-up DOCX, treat reviewer comments and track changes as reviewer evidence separate from the witness's own evidence. Do not accept/reject revisions inside this skill. Produce issues and questions for the responsible lawyer/witness.

### Output Sections

1. Paragraph issue table.
2. Unsupported assertions.
3. Source conflicts.
4. Hearsay/reported fact flags.
5. Argument/legal conclusion flags.
6. Exhibit and statement-of-truth checklist.
7. Rule/order verification points.
8. Questions for witness or lawyer.

_Adapted by Clauseo; see NOTICE for the source and the changes._
