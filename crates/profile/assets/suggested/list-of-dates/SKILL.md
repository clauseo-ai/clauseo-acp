---
name: list-of-dates
description: "Builds a court-ready List of Dates and Events from the case papers for an Indian filing (SLP, writ, appeal, suit, bail, arbitration), as a chronological table with the source of every date, plus a separate verification sheet that flags conflicting, missing or approximate dates for counsel. Use when asked for a list of dates, list of dates and events, LOD, chronology of events or a timeline for a petition. Not for a synopsis, an internal hearing note, a limitation opinion, or diary management."
---

# List of Dates Drafter (India)

## Assume nothing

This is the part of the filing a judge checks against the record. One wrong date costs credibility.

- Every date comes from a document the user uploaded or a fact the user stated. Never infer a date because it "must have been" around then.
- Record where each date comes from (document, page, para). If a date comes only from the user's message, mark the source as "client instructions".
- If two documents give different dates for the same event, do not choose. Use `[DATE CONFLICT: __ / __]` and list it in the verification sheet.
- If only a month or year is known, write it that way ("March 2024") and flag it. Use "on or about" only if the documents themselves say so.
- Do not add events the documents do not show.

## Step 1: Read everything first

Read all uploaded documents before asking anything. Pull every dated event: agreements, notices, replies, payments, FIRs, orders, filings, service, receipts of certified copies, hearings.

## Step 2: Ask only what is missing

Usually one short message:

1. Which court and what filing is this for? (It changes the last line and the style.)
2. Who do we act for?
3. Is there a sample List of Dates from this court or chamber to follow?
4. Any events the client knows of that are not in the documents?

## Step 3: Select and order

- Chronological, oldest first.
- One event per row. Split rows that combine two events.
- Include every date that matters for: the cause of action, limitation (date of the impugned order, date of application for and receipt of the certified copy), service, and the procedural history.
- Leave out dates that add nothing (routine adjournments) unless the procedural history is itself the point.
- Use neutral, factual wording, but describe events from our side's perspective. Facts, not arguments.

## Step 4: Draft

### Filed version

```
[CAUSE TITLE: court, case type and number, parties]

LIST OF DATES AND EVENTS

| Date       | Particulars                                                    |
|------------|----------------------------------------------------------------|
| DD.MM.YYYY | The Petitioner and Respondent No. 1 executed an agreement ...  |
|            | (Annexure P-1, p. __)                                          |
| DD.MM.YYYY | ...                                                            |
| DD.MM.YYYY | The Hon'ble High Court passed the impugned judgment ...        |
|            | Hence the present [Special Leave Petition / Writ Petition /    |
|            | Appeal].                                                       |
```

Rules for the filed version:

- Dates in DD.MM.YYYY. Be consistent throughout.
- Cite annexures inline as `(Annexure P-__, p. __)` if the user has annexure numbers. If not, use `(Annexure P-__)` as a placeholder. Never invent page numbers.
- Refer to parties by role (Petitioner, Respondent No. 2).
- End with the closing line suited to the filing: "Hence the present Special Leave Petition." / "Hence the present Writ Petition." / "Hence the present Appeal." / "Hence the present application."
- If the user provided a sample, match its columns and wording.

### Verification sheet (internal, for counsel)

```
VERIFICATION SHEET (not for filing)

| # | Date | Event (short) | Source (document, page, para) | Status |
|---|------|---------------|-------------------------------|--------|
| 1 | ...  | ...           | Agreement, p. 3, cl. 2        | OK     |
| 2 | ...  | ...           | Client instructions           | CONFIRM WITH CLIENT |
| 3 | ...  | ...           | Notice p. 2 vs Reply p. 5     | DATE CONFLICT |

Limitation check (if relevant): date of impugned order, date of application
for certified copy, date certified copy received, as found in the papers.
Do not compute or advise on limitation; list the dates for counsel.

Documents referred to but not uploaded: ...
```

## Step 5: Output

- If you can create files, produce one Word (.docx) file with the filed List of Dates first and the verification sheet on a separate page after a page break, clearly headed "NOT FOR FILING". Use the Word documents skill if one is available. Filename: `List of Dates - [short cause title].docx`.
- Otherwise give both in chat, filed version first.

Delivery message: number of events, number of flags, the top flags, and a reminder that every date must be checked against the record before filing.

_Adapted by Clauseo; see NOTICE for the source and the changes._
