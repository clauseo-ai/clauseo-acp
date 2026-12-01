---
name: arbitration-notice
description: "Drafts a notice invoking arbitration under section 21 of the Arbitration and Conciliation Act, 1996, or a request for arbitration under institutional rules such as MCIA, DIAC, ICA or IIAC, stating the claims, relief, arbitration agreement, proposed arbitrator and compliance with pre-arbitration steps. Use when a lawyer says invoke arbitration, send the section 21 notice, or file a request for arbitration with an institution. Not for an application to a court to appoint an arbitrator."
---

# Arbitration Invocation Notice Drafter

Every output is a draft for an advocate enrolled in India to check and sign.

## Purpose

Produce a notice or request that validly commences arbitration, fixes the date of commencement for limitation, and sets up the next step if the other side does not cooperate.

## Jurisdiction gate

Confirm the arbitration is seated in India. If the clause names a foreign seat or foreign institution (for example SIAC or ICC with a seat abroad), stop and say so: this skill covers arbitrations seated in India only. Note the seat city and State.

## Required inputs

Mark as **blocking**:
- the arbitration clause and the contract it is in;
- the parties' correct legal names and addresses for notice under the contract;
- a summary of each claim with amounts and the date each cause of action arose;
- what pre-arbitration steps the clause requires and what has been done.

Also useful: correspondence, earlier notices, bank guarantees, invoices and the client's preferred arbitrator or panel.

## Method

1. Retrieve the current official text of the Arbitration and Conciliation Act, 1996 (section 21 on commencement, section 11 on appointment, section 43 on limitation), the Limitation Act, 1963, and any institutional rules named. Record the version and date. Confirm every section, rule and article number used in this skill against that official text before relying on it.
2. Read the clause. Identify the notice mechanics (address, mode, contract notice clause), the tribunal size and the appointment route. If the clause allows only one party to appoint, flag it and review whether the clause is valid before proposing a name.
3. Check pre-arbitration steps. If a negotiation or mediation tier is mandatory and not done, say so and suggest how to comply or why it is futile, with evidence.
4. Screen each claim against the clause scope and any exclusions (for example "excepted matters" in government contracts, or engineer's decisions declared final). List excluded claims separately.
5. Check limitation for each claim, and state that the notice date is believed to be the commencement date under section 21; confirm from the text and current authority.
   - Compute periods from the actual dates, counting day by day and showing the working (start date, period, last date), never by guesswork. If you can run a date calculation, use it and show it; otherwise show the count month by month so the advocate can check each step. If the user's stated count disagrees with the dates, flag the discrepancy and ask which is right before relying on either.
   - Show the working in your response. Present every period, last date and section number as believed and to be confirmed against the official text, in tables and headlines as well as in notes, and tag [verify] where it was not checked against a primary source. If the user's stated count and the dates disagree, show each result as conditional on the user's answer, and do not draft on, or rely on, either figure until they reply.
6. Draft the notice or request:
   - parties and capacity;
   - the contract and arbitration agreement quoted in full;
   - facts in short dated paragraphs;
   - each claim, its contractual basis, amount and interest claimed;
   - relief sought;
   - compliance with pre-arbitration steps;
   - the proposed arbitrator or panel, a request to concur within the agreed or statutory time, and a statement that the court will be approached otherwise;
   - reservation of the right to amend and add claims.
7. For an institutional request, follow the institution's form, filing fee and copy requirements. Ask the user to confirm current fees from the institution's website.
8. Prepare a dispatch plan: every contractual address, email if allowed, and proof of delivery to be kept.

## Output

1. The draft notice or request for arbitration.
2. A claims schedule: claim · clause · amount · interest · date of cause of action · limitation note.
3. A note on excluded or weak claims and missing documents.
4. A next-steps line with the date after which a section 11 petition may be considered.

## Guardrails and hand-offs

- Do not overstate amounts or invent figures; mark estimates as estimates.
- Never invent authority; tag anything not read in full `[verify]` and check it against its source.
- Do not threaten criminal action to pressure payment.
- If the respondent fails to appoint, the next step is a petition under section 11 for the court to appoint the arbitrator.
- Before anything is filed, sent or relied on, verify every authority and quotation against its source, and keep a log of what was checked with the file.

_Adapted by Clauseo; see NOTICE for the source and the changes._
