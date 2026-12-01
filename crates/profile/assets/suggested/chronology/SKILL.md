---
name: chronology
description: "Builds a sourced working chronology from the matter's documents, correspondence, pleadings, disclosure and witness evidence: every event carries its date and date certainty, actor, source reference, quoted words and a confidence level, with duplicates grouped, conflicts between sources flagged rather than resolved, and gaps listed. Can then turn the chronology into a cited statement of facts. Use when asked to build a chronology or timeline, or what happened when. Works in any jurisdiction. Does not fill gaps from memory, decide which account is true, assess merits or calculate court deadlines."
---

# Chronology

## When to Use

- A lawyer needs a timeline from a bundle, disclosure set, correspondence folder, witness statement set, or case file.
- The user asks "what happened when" or needs chronology support for pleadings, advice, witness prep, mediation, or trial.
- The output must cite each event back to a source document.

Do not use this skill to fill gaps from memory. A chronology is only as reliable as its sources.

## Audience and Work Shape

Audience: litigators, trainees, paralegals, and litigation-support teams building first-pass chronologies for lawyer review.

Work shape: bounded extraction with accretive judgment. The skill extracts dated events from sources, then applies judgment to de-duplicate, flag conflicts, and surface gaps. It does not decide what happened.

## Legal Failure Modes

- Legal support, not legal advice: a chronology is a working evidence map, not merits advice, submissions, or a final statement of facts.
- Privilege/confidentiality: if source material appears privileged or work-product-sensitive, flag it as `privilege_review` and do not include it in an externally shareable chronology without lawyer approval.
- Accountability: the responsible lawyer decides whether a disputed or low-confidence event can be used in pleadings, evidence, settlement material, or submissions.

## Access Modes

This skill works in three modes:

1. **Live source mode** - if web search or a research tool is available, retrieve public filings, orders or judgments from an official source and identify them as such; otherwise list them as source requests.
2. **User-supplied source mode** - use the matter folder's or pasted documents, correspondence, pleadings, disclosure exports, witness materials, PDFs, images, or OCR text supplied by the user.
3. **No-source mode** - design the chronology schema and source-request list, but do not create factual chronology entries.

If documents cannot be retrieved or supplied, do not infer events from model memory. Mark missing periods, missing sources, and source requests explicitly.

## How It Works

### 1. Define scope

Confirm:

- Matter or project name.
- Date range.
- Document sources.
- Jurisdiction or forum, if legal deadlines or procedural events will be interpreted.
- Intended output: working chronology, witness-specific chronology, statement-of-facts draft, or issue chronology.

If source coverage is thin, say so before drawing conclusions.

### 2. Extract dated events

For each source, extract only events with a reliable date or date range:

- Email sent or received.
- Letter, notice, pleading, order, filing, or hearing.
- Meeting, call, inspection, delivery, payment, breach, termination, complaint, or admission.
- Document creation date only if it is itself relevant, not merely metadata noise.

Each event should include:

- `date`
- `actor`
- `event`
- `source`
- `source_identifier`, such as Bates number, file name, email metadata, exhibit number, bundle tab, or path
- `quote`
- `confidence`
- `issue_tags`
- `notes`

Use ISO dates where possible. If only month or year is known, preserve that uncertainty.

Distinguish `event_date` from `document_date` and `date_extracted_from`. Do not use file metadata as the event date unless the metadata itself is the fact being recorded.

Use these confidence values:

- `high` - contemporaneous source directly states the event and date.
- `medium` - source supports the event, but date, actor, or context needs checking.
- `low` - event is inferred from incomplete material.
- `date_uncertain` - event happened, but exact date is unclear.
- `source_conflict` - sources disagree materially.

## Confidence Bands

Use the event `confidence` and `date_certainty` together. High confidence requires a contemporaneous source and clear event date. Medium confidence means the event is sourced but date, actor, or context needs checking. Low confidence means the entry is inferred, pleaded-only, or source-limited. `source_conflict` always requires lawyer review before advocacy use.

### 3. De-duplicate and reconcile

When multiple documents describe the same event:

- Group descriptions of the same event under one chronology entry where helpful.
- Keep each material source separately identified.
- Do not decide which account is true. Note why a contemporaneous source may carry more evidential weight, but preserve later inconsistent recollections or pleaded accounts.
- Note conflicts in date, actor, or description.

When sources conflict, classify the entry as `source_conflict` or `needs_lawyer_review`.

### 4. Identify gaps

After extraction, list:

- Missing periods.
- Missing custodians or counterparties.
- Events referenced but not sourced.
- Documents likely to exist but absent, such as notice letters, orders, board minutes, or payment records.

Gaps are part of the work product. Do not hide them.

### 5. Produce the chronology

Recommended table:

| Date | Date Certainty | Actor | Event | Source Identifier | Source Date | Quote | Confidence | Tags | Notes |
|---|---|---|---|---|---|---|---|---|---|

Then add:

- Key events.
- Disputed events.
- Source gaps.
- Verification checklist.
- Optional issue-specific or witness-specific extracts.

### 6. Statement-of-facts variant

Only produce a narrative statement of facts after the working chronology is complete. The narrative must:

- Preserve citations.
- Avoid unsourced legal conclusions.
- Exclude or flag disputed entries depending on the user's requested posture.
- Keep verification notes separate from advocacy prose.
- Never convert a disputed chronology entry into advocacy prose unless it is explicitly labelled as disputed or deliberately excluded.

## Out of Scope

- Merits assessment.
- Limitation-period interpretation without supplied rules and facts.
- Court deadline calculation without current rules, orders, and service facts.
- Advice on what facts to plead or omit.
- Public-record supplementation unless the user requests it and source tags are preserved.

## Escalation

Stop and route to the responsible lawyer when there is suspected privilege, irreconcilable source conflict on a key event, an unfamiliar jurisdiction or procedural regime, OCR/source quality too poor to support extraction, or a user asks for merits inference rather than chronology mapping.

## Example

```text
Build a working chronology from this folder of correspondence and pleadings. Cite every event to a source, quote the key words, and list gaps separately.
```

For event/date discipline, significance tags, and gap handling, see the section 'Reference: Chronology model' below.

## Limitations

- Scanned PDFs and images may need OCR.
- Metadata dates can be misleading.
- Privileged material requires care before export or sharing.
- The skill does not calculate court deadlines unless the controlling rules are supplied or researched separately.

## Reference: Chronology model

Use this reference when building or reviewing a legal chronology.

### Purpose

A chronology is a working evidence map. It is not a statement of facts, submissions, or a merits conclusion. It lets the lawyer see sequence, sources, conflicts, and gaps.

### Core Fields

| Field | Meaning |
|---|---|
| `event_date` | date the event happened |
| `document_date` | date of the source document |
| `date_extracted_from` | where the date came from |
| `date_certainty` | `exact`, `approximate`, `date_uncertain`, `source_conflict` |
| `actor` | person/entity acting or speaking |
| `event` | short neutral event description |
| `source_identifier` | Bates, exhibit, file path, email id, bundle tab, URL, paragraph |
| `quote` | exact words supporting the event |
| `confidence` | `high`, `medium`, `low` |
| `significance` | `key`, `supporting`, `background`, `unknown` |
| `issue_tags` | legal or operational tags |
| `notes` | conflicts, assumptions, or follow-up |

### Event Date Discipline

Never collapse event date and document date.

Examples:

- Email sent on 12 March saying delivery failed on 10 March: `event_date = 2024-03-10`, `document_date = 2024-03-12`.
- Pleading dated 1 April alleging a 15 March promise: `event_date = 2024-03-15`, `document_date = 2024-04-01`, `confidence = low` unless source exists.
- File metadata date: not an event date unless metadata itself matters.

### Significance and Tags

Use significance sparingly:

- `key` - likely central to claim, defence, limitation, causation, quantum, or remedy.
- `supporting` - helps prove or contextualise a key point.
- `background` - sequence/context only.
- `unknown` - cannot assess without case theory.

Useful issue tags:

- `breach`
- `notice`
- `limitation`
- `causation`
- `quantum`
- `disclosure_target`
- `privilege_review`
- `pleading_source`
- `witness_follow_up`
- `expert_issue`
- `procedural_deadline`

### Source Conflicts

Do not decide which account is true. Group competing accounts under the same event where helpful and mark:

- `source_conflict` - sources materially differ.
- `later_recollection` - later witness account conflicts with contemporaneous record.
- `pleaded_only` - appears in pleading but no underlying document found.
- `document_gap` - event referred to but source document absent.

### Gaps

The gaps section is part of the deliverable. Include:

- missing custodians,
- missing date ranges,
- missing correspondence threads,
- documents referenced elsewhere but not supplied,
- likely disclosure targets,
- events that require primary-source confirmation.

### Narrative Conversion

Do not convert a working chronology into advocacy prose unless asked. If asked, preserve citations and filter/flag disputed or low-confidence entries.

_Adapted by Clauseo; see NOTICE for the source and the changes._
