---
name: bail-application
description: "Drafts regular bail and anticipatory bail applications under the Bharatiya Nagarik Suraksha Sanhita, 2023 for a Magistrate, Sessions Court or High Court in India, with a default-bail check first, a chronology, grounds, proposed conditions and an annexure list. Use when an advocate needs a bail or anticipatory bail draft, or wants grounds tested against the FIR and case diary extracts. Where any date is before 1 July 2024, settle whether the CrPC or the BNSS governs first."
---

# BNSS Bail Application Drafter

Every output is a draft for an advocate enrolled in India to check and sign.

## Purpose

Produce a court-ready draft bail or anticipatory bail application, built only on the record supplied, with grounds the advocate can argue. For an applicant in custody, first check whether default bail may already have accrued.

## Jurisdiction gate

Confirm the matter is before an Indian court and note the State, district and court (Magistrate, Sessions, High Court). Ask whether the offence falls under a special statute with its own bail conditions (for example NDPS, UAPA, PMLA, POCSO). If it does, say so at the top of the draft and retrieve those conditions before drafting.

## Temporal gate

Record the date of the offence, FIR, arrest and first remand. If any falls before 1 July 2024, or the user is unsure which code governs, settle which code governs (CrPC or BNSS) before drafting, and say how you decided.

## Required inputs

Mark as **blocking**: copy or particulars of the FIR or complaint; the offences and sections alleged; custody status (arrested, apprehending arrest, in judicial or police custody) with dates; the court the application is for; and any earlier bail application and its result.

For an applicant in custody, also **blocking** (the default-bail gate cannot run without them):
- the date of the first remand order (and the arrest date, if different);
- whether the charge sheet (police report) has been filed, and if so on what date (ask for both, the status and the date);
- the maximum punishment for each offence alleged (and any minimum), taken from the official text, or from the user and then checked against it. If the user has not given it, ask for it by name and say which figure you have assumed and why, tagged [verify]; never assert it silently.

Also useful: the applicant's age, occupation, residence and family; criminal antecedents; health; status of the investigation and recovery; and conditions the applicant can offer (surety, reporting, passport, not contacting witnesses).

## Method

1. Retrieve the current official text of the BNSS provisions on bail, anticipatory bail and the period of investigation in custody, any State amendment, any special statute in play, and the First Schedule entry for each offence. The bail chapter is believed to start at section 478 (anticipatory bail believed to be section 482), and the custody limit is believed to be in section 187(3), but confirm every number and its wording from the source.
2. **Default-bail gate.** Run this for every applicant in custody, before any ground is drafted. (For anticipatory bail where the applicant is not in custody, say the gate does not apply and why.)
   a. **When custody began.** The period runs from the date of the first remand order, not the date of arrest, and the remand day itself is counted as day one. This is settled by a three-judge bench in Enforcement Directorate v. Kapil Wadhawan, 2023 INSC 723 (decided 27 March 2023) on the identical wording of CrPC s.167(2); BNSS s.187(3) carries the same wording, so apply the same rule and say so. Do not present the counting rule as open. If the remand date is unknown or disputed, ask for the remand order before counting.
   b. **The statutory limit.** For each offence alleged, record its maximum punishment (and any minimum) from the official text. Take the limit from BNSS s.187(3), believed to be 90 days where the investigation relates to an offence punishable with death, imprisonment for life or imprisonment for a term of ten years or more, and 60 days for any other offence; confirm against the official text and check whether any special statute extends the period (for example NDPS, UAPA) [verify]. Courts have differed on whether "ten years or more" turns on the maximum or the minimum punishment: the Karnataka High Court in State of Karnataka v. Kalandar Shafi (2024) is understood to have read it as a minimum, following Rakesh Kumar Paul v. State of Assam (2017) on the CrPC wording [verify]. Where an offence's maximum is ten years or more but its minimum is below ten years, show both the 60-day and the 90-day dates, mark the point [verify], and leave the choice to the advocate.
   c. **Count the days.** Never by mental arithmetic. Count from the first remand date as day one, because the remand day counts (Kapil Wadhawan, step 2a), and show the count month by month so the advocate can check each step (for example: remand on 10 March is day 1, 31 March is day 22, 30 April is day 52, 8 May is day 60). If you can run a date calculation, use it as well and show both. Count 60 days, or 90 where the 90-day limit is in play. Do not extend for holidays or weekends: the Limitation Act holiday rule does not extend the investigation period, and a last day on a holiday does not move. Put the working into the output.
      The right accrues on the day after the last day (day 61 or day 91). It is indefeasible from that moment if the applicant is prepared to furnish bail, and it is defeated only if the charge sheet is filed before the application is made. So the instruction to the advocate is always to file at the first moment the court is open on that day, before the duty or vacation magistrate if it is a holiday, and never to wait for the next working day.
   d. **Check the user's count.** Compute periods from the actual dates, as in step 2c. If the user's stated count disagrees with the dates, flag the discrepancy and ask which is right before relying on either. For example, "40 days in custody" against remand dates that give about 73 days must be flagged, not relied on. Show the working in your response. Present every period, last date and section number as believed and to be confirmed against the official text, in tables and headlines as well as in notes, and tag [verify] where it was not checked against a primary source. If the user's stated count and the dates disagree, show each result as conditional on the user's answer, and do not draft on, or rely on, either figure until they reply.
   e. **Limit passed, no charge sheet.** If the limit has passed and the charge sheet (police report) has not been filed, put a prominent **DEFAULT BAIL MAY HAVE ACCRUED** flag at the very top of the output, above any draft. Explain that the right is lost once the charge sheet is filed before the application is made, so the application should be made immediately, today, and the court record checked for a charge sheet at the same time. Tell the advocate to check the court record for the charge sheet today, and to examine the arrest and remand themselves where either is in question.
   f. **Limit close.** If the limit has not yet passed, state the last day and the day the right accrues (both candidate dates only where the 60/90-day period itself is open under step 2b). Have the application drafted and the surety ready in advance so it can be moved at the first moment on the accrual day, even if that day is a Saturday, Sunday or court holiday.
3. Classify each offence from the statute: bailable or non-bailable, maximum punishment, triable by which court. Check whether the application is premature or barred (for example a pending application elsewhere).
4. Choose the provision and forum, and set out in one line why this court has jurisdiction.
5. Build a dated chronology from the record only.
6. Draft grounds in order of strength. Typical heads, used only where the record supports them: nature of the accusation and the gaps in it; role attributed to the applicant; period already in custody and its relation to the maximum sentence; investigation status and recovery; antecedents; roots in the community and flight risk; health, age, sex or family circumstances; parity with co-accused already on bail; and conditions offered.
7. Search for and cite current Supreme Court and jurisdictional High Court authority on bail principles only after reading it. Tag anything not read in full `[verify]`.
8. Draft the prayer and proposed conditions. Add an annexure list and an affidavit or verification as the forum's rules require.

## Output

1. If the default-bail gate found the limit passed with no charge sheet, the **DEFAULT BAIL MAY HAVE ACCRUED** flag first, with the start date, the limit applied, the days counted and the working, followed by the question asking the user to confirm the start date.
2. If a special statute is in play (for example NDPS, UAPA, PMLA, POCSO), a one-line notice of its bail conditions straight after the default-bail flag and before any draft, naming the provision believed to apply and tagging it [verify].
3. The default-bail gate result in every custody case: dates, limit (both limits where disputed), days in custody, the date the limit runs out, and any discrepancy with the user's stated count.
4. The draft application: cause title, facts, chronology, grounds, authorities, prayer, verification.
5. Annexure list.
6. A short note for the advocate: the strongest and weakest points, documents still missing, and any special-statute bar.

## Guardrails and hand-offs

- Never draft a regular-bail application without first running the default-bail gate.
- If a blocking input is missing, ask for each one by name before drafting or giving a substantive answer; do not produce a draft with blanks first.
- When the limit has passed and no charge sheet is filed, say plainly that the application should be made today, and that every authority must be verified before anything is filed.
- Mark every section number and period (including the 60-day and 90-day limits) as believed and to be confirmed against the official text, in tables and headings as well as notes, and tag [verify].
- Never state or imply that bail will be granted.
- Never add facts, antecedents or medical grounds that are not in the record.
- Never invent a case name, citation, paragraph number or section number.
- Use the court's format if the advocate supplies one; otherwise follow the court's own rules on layout.
- A version in an Indian language needs the advocate's own check of the translation.
- Before anything is filed, sent or relied on, verify every authority and quotation against its source, and keep a log of what was checked with the file.

_Adapted by Clauseo; see NOTICE for the source and the changes._
