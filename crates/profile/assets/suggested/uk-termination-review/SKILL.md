---
name: uk-termination-review
description: "Checks a proposed dismissal of an employee in England and Wales or Scotland before the decision is final: scans for automatic unfair dismissal and discrimination flags (whistleblowing, pregnancy and family leave, health and safety, trade union, statutory rights, disability), the qualifying period, ACAS Code compliance and the paper trail, redundancy selection and collective consultation, notice, PILON, accrued holiday and statutory redundancy pay, and whether a settlement agreement is needed, then gives a go or no-go memo with a dismissal-day checklist. Every rule and figure is researched and cited at the time of review. Use when asked whether an employee can be dismissed or made redundant, or to review a capability, conduct or redundancy dismissal. Does not make the dismissal decision, give Northern Ireland advice or cover TUPE transfers."
---

# UK termination review

1. Settle the positions to work from (below) → who is using this, jurisdiction, notice/severance practice, flags that always escalate.
2. Use the workflow below.
3. Walk the checklist. Automatic unfair dismissal flags are the priority — they carry no qualifying period.
4. Notice, final pay, and accrued holiday per employee's jurisdiction (E&W / Scotland / NI).
5. If any high-risk flag fires: escalate as the positions say, don't proceed without sign-off.

---

## Positions to work from

If the lawyer has a saved positions skill for termination reviews in use, follow it. Otherwise ask, in one message, only these questions, offering the default in brackets:

- **Who is using this:** a lawyer or legal professional, or a non-lawyer (with or without a solicitor they can go to)? [lawyer]
- **Jurisdiction:** where do the affected employees work — England & Wales, Scotland or Northern Ireland? [England & Wales]
- **Notice and severance practice:** is there a standard enhanced or ex-gratia payment, and is a Settlement Agreement required before it is paid? [no standard payment; a Settlement Agreement for any payment above the statutory and contractual minimum]
- **Flags that always escalate, and to whom:** which flags must go up before a dismissal proceeds, and to which person? [every high-risk flag in Step 2, to the supervising solicitor or outside employment counsel]
- **House format:** is there a previous dismissal memo in the matter folder to match? [the format under Output]

Work on the answers. At the end, offer to keep them as a skill draft (a `clauseo-skill` block) so they need not be asked next time.

---

## Purpose

Most dismissals are defensible. A few generate Employment Tribunal claims that
trace back to a preventable decision or a missed step. This skill runs the
checklist that catches the second kind before the decision is final. It does
not state the law — every jurisdiction-specific rule and statutory requirement
is researched and cited at the time of review.

## Output header

Put the work-product header first, chosen by who is using this:

- **Lawyer / legal professional:** `PRIVILEGED & CONFIDENTIAL`, followed by: `[Note: "work product" protection is a US doctrine. In the UK, legal advice privilege or litigation privilege (which needs litigation in reasonable contemplation when the document is made) depends on the facts, not this marking — confirm the applicable regime before relying on it to shield the document from disclosure.]`
- **Non-lawyer:** `RESEARCH NOTES — NOT LEGAL ADVICE — REVIEW WITH A LICENSED ATTORNEY, SOLICITOR, BARRISTER, OR OTHER AUTHORISED LEGAL PROFESSIONAL IN YOUR JURISDICTION BEFORE ACTING`. For a non-lawyer, put the brief for the solicitor at the top, give every legal flag a one-line plain-English gloss in parentheses, and give every statutory cite a plain-English subject line.

Remove the header from externally-facing deliverables (dismissal letters, Settlement Agreements sent to the employee). Match the house memo format if the positions name one. The work-product header is always first.

Directly under the header, put one reviewer note — the one place for everything the reviewer needs before relying on the memo:

> **⚠️ Reviewer note**
> - **Sources:** [research tool or web search used — or none: cites from training knowledge, verify before relying]
> - **Read:** [which documents were read, in full or in part]
> - **Flagged for your judgment:** [N items marked `[review]` inline | none]
> - **Currency:** [searched for developments since [date] — nothing found | found N updates, noted inline | could not search, verify [specific rules]]
> - **Before relying:** [the 1-2 things the reviewer should actually do — or "ready for your eyes" if clean]

Inline, mark only `[review]` on lines that need the lawyer's judgment and source tags where a cite appears. When a judgment call is uncertain, prefer the recoverable error: flag the line `[review]` rather than silently deciding a threshold isn't met.

## Workflow

### Step 1: The basic facts

- Employee name (or role if staying abstract)
- Jurisdiction: England & Wales, Scotland, or Northern Ireland
- Reason for dismissal: capability (performance or ill-health), conduct (misconduct), redundancy, statutory illegality, or some other substantial reason (SOSR — specify)
- Length of continuous service (affects qualifying period for ordinary unfair dismissal and statutory redundancy entitlement)
- Employment status: employee, worker, or contractor (affects which protections apply — see employment status gate in Step 2)
- Age (relevant to statutory redundancy pay formula)
- Whether any other employees are being dismissed as part of the same exercise (collective redundancy threshold check)
- Proposed effective date of termination (EDT)
- Notice: contractual notice period; whether the employer intends to serve notice, place on garden leave, or pay in lieu (PILON)

### Step 2: High-risk flag scan

This is the most important step. Automatic unfair dismissal rights carry **no qualifying period** — they apply from day 1 of employment regardless of length of service. Check every flag.

| Flag | Why it's high-risk | Check |
|---|---|---|
| **Protected disclosure (whistleblowing)** | Automatic unfair dismissal — ERA 1996 s.103A; compensation uncapped | Has this employee made a qualifying disclosure about wrongdoing, illegality, a health & safety danger, an environmental breach, a miscarriage of justice, or a cover-up? Since 6 April 2026 a disclosure that sexual harassment has occurred or is likely to occur can also qualify (Employment Rights Act 2025) `[verify]`. |
| **Pregnancy / maternity / adoption / shared parental leave** | Automatic unfair dismissal — ERA 1996 s.99, where the reason is connected with pregnancy, childbirth or family leave; in a redundancy, priority for suitable alternative vacancies runs from notification of pregnancy until 18 months after the birth or placement (Protection from Redundancy (Pregnancy and Family Leave) Act 2023) `[verify]` | Is the employee pregnant, on or recently returned from maternity, adoption, paternity, or shared parental leave? |
| **Health and safety activity** | Automatic unfair dismissal — ERA 1996 s.100 | Has the employee raised health and safety concerns, left or refused to return to a dangerous workplace, or acted as a safety representative? |
| **Trade union membership or activity** | Automatically unfair — TULRCA 1992 s.152 | Is the employee a union member, or have they taken part in trade union activities or lawful industrial action? |
| **Asserting a statutory right** | Automatic unfair dismissal — ERA 1996 s.104 | Has the employee recently asserted a statutory right (NMW, working time, right to written statement, right to be accompanied)? |
| **Protected characteristic (Equality Act 2010)** | Direct or indirect discrimination, or discriminatory dismissal — EqA 2010; compensation uncapped | Does the reason for or timing of the dismissal engage any of the nine protected characteristics: age, disability, sex, race, religion or belief, sexual orientation, pregnancy and maternity, marriage and civil partnership, gender reassignment? |
| **Disability — reasonable adjustments not made** | Failure to make reasonable adjustments before dismissal for incapability — EqA 2010 s.21 | Is there an underlying disability? Has occupational health been consulted? Have reasonable adjustments been considered and documented? Has the employer followed its own capability procedure? |
| **Part-time or fixed-term status** | Part-time Workers (Prevention of Less Favourable Treatment) Regulations 2000; Fixed-term Employees (Prevention of Less Favourable Treatment) Regulations 2002 | Is the employee being treated less favourably, or selected for redundancy, on the basis of part-time or fixed-term status without objective justification? |
| **ACAS Code not followed** | Uplift of up to 25% on ET awards — TULRCA 1992 s.207A | For misconduct and capability dismissals: was the ACAS Code of Practice on Disciplinary and Grievance Procedures followed? Written investigation, invitation to meeting with reasonable notice, right to be accompanied (ERA 1999 s.10), written decision, right of appeal? |
| **Thin or contradictory documentation** | "Why now?" problem at tribunal | For capability/conduct: is there a paper trail (PIPs, written warnings, documented feedback)? Or a recent positive appraisal, pay rise, or promotion that contradicts the reason? |
| **Collective redundancy threshold** | TULRCA 1992 s.188 minimum consultation; HR1 notification; protective award of up to 180 days' pay per employee (90 days before 6 April 2026 — Employment Rights Act 2025) `[verify]` | Is this redundancy part of a wider exercise? How many employees at the same establishment are being made redundant within a 90-day window? (20–99 → at least 30 days' collective consultation before the first dismissal takes effect, and HR1; 100 or more → at least 45 days, and HR1; fewer than 20 → no collective consultation duty, but individual consultation still applies) |
| **Contract or handbook promise** | Wrongful dismissal / breach of contract | Does the contract, handbook, or any written communication promise a process that is not being followed? |

**Automatic unfair dismissal — no qualifying period.** The flags marked above apply from day 1 of employment. Do not discount these because the employee has short service. The qualifying period for ordinary unfair dismissal (ERA 1996 s.108) is 2 years where the dismissal takes effect before 1 January 2027 and 6 months where it takes effect on or after that date, when the cap on the compensatory award is also removed (Employment Rights Act 2025) `[verify the commencement and transitional rules]`. Check whether the statutory minimum notice extends the EDT past the qualifying date (ERA 1996 s.97(2)). The qualifying period applies only to ordinary unfair dismissal — not to the automatic grounds listed above.

**Employment status gate.** If employment status is not confirmed as **employee**, note it prominently. Workers have NMW, working time, and holiday rights but generally lack ordinary unfair dismissal protection. Genuinely self-employed contractors have neither. If status is contested or the arrangement looks like disguised employment, stop and assess employment status (employee, worker or self-employed) before proceeding — the dismissal risk profile changes materially.

**If any flag fires → escalate to the person named in the positions before the dismissal proceeds.** Not after. Before.

### Step 3: Jurisdiction-specific requirements

> **Research the applicable rules for the employee's jurisdiction before finalising the plan.** ERA 1996 and EqA 2010 apply across Great Britain; TULRCA 1992 applies across Great Britain. Northern Ireland has parallel legislation (Employment Rights (Northern Ireland) Order 1996 etc.) — flag any NI dismissal explicitly. Research specifically:
>
> - **Statutory minimum notice** — ERA 1996 s.86: 1 week per completed year of continuous service, up to a maximum of 12 weeks (minimum of 1 week after the first month). Contractual notice applies if longer. Research the current rule and verify currency.
> - **PILON clause** — if the employer intends to pay in lieu of notice, verify whether the contract contains a PILON clause. Paying in lieu without a PILON clause is technically a breach of contract (wrongful dismissal), which matters for the dismissal itself (for example, restrictive covenants may fall away). Separately, since 6 April 2018 the post-employment notice pay rules (ITEPA 2003 ss.402A–402E) make the part of a termination payment that equals basic pay for unworked notice taxable as earnings whether or not there is a PILON clause.
> - **Accrued but untaken holiday** — under WTR 1998, accrued statutory annual leave (up to 5.6 weeks) must be paid out on termination. Research the current calculation method, especially for employees with irregular hours or variable pay: *Harpur Trust v Brazel* [2022] UKSC 21 rejected the 12.07% accrual method, and the Working Time Regulations were then amended (with effect for leave years beginning on or after 1 April 2024) so that irregular-hours and part-year workers accrue holiday at 12.07% of hours worked and may be paid rolled-up holiday pay. Check the current position. Verify currency.
> - **Statutory redundancy pay** — if the reason is redundancy, research the current statutory redundancy pay formula: age bracket × years of service (capped at 20) × weekly pay (capped at the current statutory maximum, uprated each April). Verify the current weekly pay cap.
> - **Collective redundancy** — if 20 or more redundancies in 90 days at the same establishment: TULRCA 1992 s.188 minimum consultation period (30 days for 20–99, 45 days for 100 or more), duty to notify the Secretary of State on form HR1 at least 30 or 45 days (as the case may be) before the first dismissal takes effect, and obligation to consult appropriate representatives. Failure carries a protective award of up to 180 days' pay per affected employee (90 days before 6 April 2026), with no cap on a week's pay. An organisation-wide threshold has been consulted on under the Employment Rights Act 2025 — check whether it is in force. Research current requirements and verify.
> - **Effective date of termination (EDT)** — the EDT starts the ET limitation period for unfair dismissal: six months less one day where the EDT is on or after 1 October 2026, three months less one day where it was before (Employment Rights Act 2025), extended by ACAS Early Conciliation `[verify]`. Research how the EDT is calculated in this scenario (notice given and worked, notice given and paid in lieu, summary dismissal for gross misconduct).
>
> Cite primary sources. Verify currency.
>
> **No silent supplement.** If a research query returns few or no results for a required topic, report what was found and stop. Do NOT fill the gap from web search or model knowledge without asking. Say: "The search returned [N] results from [tool]. Coverage appears thin for [topic]. Options: (1) broaden the search query, (2) try a different research tool, (3) search the web — results will be tagged `[web search — verify]` and should be checked against a primary source before relying, or (4) stop here and flag for solicitor verification. Which would you like?" If you know of something that may change whether a rule applies or is in force (a commencement date, an amendment, a pending change), say so, tagged `[model knowledge — verify]`, even where you do not rely on it.
>
> **Source attribution.** Tag every citation: `[research tool]` (naming the tool) only for legislation or case law that a research tool returned in this conversation; `[official source]` for statutory provisions or guidance checked against the official legislation text or GOV.UK in this conversation; `[web search — verify]` for other web-search citations; `[model knowledge — verify]` for citations recalled from training data; `[user provided]` for user-supplied citations. Citations tagged `verify` carry higher fabrication risk and should be checked first. Never strip or collapse the tags.

### Step 4: Notice, final pay, and settlement

Per the notice and severance practice in the positions:

- **Notice**: what form is the employer giving notice? Working notice, garden leave, or PILON?
- **Garden leave**: if used, check the contract for an express garden leave clause. Placing an employee on garden leave without one can be treated as a repudiation of the contract.
- **Enhanced / ex-gratia payment**: if an enhanced payment is being offered above the statutory and contractual minimum, is a Settlement Agreement (under ERA 1996 s.203) being used to obtain a valid waiver of ET claims? A Settlement Agreement requires the employee to have received independent legal advice from a relevant independent adviser; the employer customarily contributes to the cost of that advice.

> **Research the Settlement Agreement requirements** if a compromise is being offered. ERA 1996 s.203 sets mandatory conditions for a valid waiver. Do not state the requirements from memory — verify the current statutory requirements, including the independent adviser certificate requirement, and the HMRC/ITEPA 2003 position on termination payments (the £30,000 statutory exemption under s.403, the post-April 2018 PILON rules, injury to feelings payments in discrimination cases). Cite primary sources and verify currency.

### Step 5: Documentation check

For capability and conduct dismissals:

- Is there a paper trail? Disciplinary or capability proceedings, written warnings, PIPs, documented one-to-ones, occupational health referrals?
- Was the ACAS Code of Practice on Disciplinary and Grievance Procedures followed? Written investigation, invitation to meeting with reasonable notice, right to be accompanied, written decision, right of appeal?
- Does the paper trail tell a consistent story — or does a recent positive appraisal, bonus, or promotion contradict the reason for dismissal?

For redundancy:

- Was there a genuine redundancy situation (ERA 1996 s.139 definition)?
- Was a fair selection pool identified and applied?
- Were fair and objective selection criteria used (not criteria that indirectly discriminate)?
- Was meaningful individual consultation carried out with the at-risk employee?
- Were alternatives to redundancy genuinely considered (redeployment, reduced hours)?

## Output

> **Research check.** Before emitting the memo, note whether a research tool or web search returned results in Step 3. If none did, record it in the **Sources:** line of the reviewer note: e.g., `none — cites from training knowledge; the highest-fabrication topics in UK dismissal memos are statutory pay caps (uprated each April), holiday pay calculation for irregular-hours and part-year workers (the 2024 Working Time Regulations amendments), collective redundancy thresholds and protective award length, Employment Rights Act 2025 commencement dates (qualifying period, compensation cap, tribunal time limits), and PILON tax treatment post-April 2018 — spot-check those first`. Per-citation `[model knowledge — verify]` tags remain inline. Do not emit a standalone banner above the memo.

> **Jurisdiction assumption.** This review assumes England & Wales unless stated otherwise. ERA 1996, EqA 2010, and TULRCA 1992 apply across Great Britain; Northern Ireland has parallel legislation and should be flagged explicitly. If the employee works cross-border or choice-of-law is contested, this analysis may not apply as written.

Match the house memo format if the positions name one. If none:

```markdown
[WORK-PRODUCT HEADER — per Output header above — differs by who is using this]

## Termination Review: [Role/Name] — [Date]

**Jurisdiction:** [England & Wales / Scotland / Northern Ireland]
**Reason:** [Capability / Misconduct / Redundancy / SOSR — specify]
**Continuous service:** [length — flag if under the qualifying period for ordinary UD that applies on the EDT]
**Proposed EDT:** [date]

---

### Bottom line

[Can you proceed / Need to fix X first / Stop — one sentence]

---

### High-risk flags

[Every flag from Step 2. ✅ Clear or 🔴 FLAG with detail.]

**Escalation:** [None needed | Escalate to [name] before proceeding — [which flag]]

---

### Jurisdiction requirements (E&W / Scotland / NI)

- Statutory minimum notice: [ERA s.86 calculation vs contractual notice — whichever is longer]
- PILON clause: [present / absent — implications]
- Accrued holiday: [calculation method, researched and cited]
- Statutory redundancy pay (if applicable): [formula, current weekly pay cap, computed amount]
- Collective consultation (if applicable): [TULRCA s.188 check — number of redundancies, applicable period, HR1 requirement]
- EDT: [how calculated in this scenario]

---

### Notice, final pay, and settlement

- Notice: [form, amount, garden leave clause check if applicable]
- Final pay breakdown: [notice pay / PILON + accrued holiday + statutory redundancy + any ex-gratia]
- Settlement Agreement (if applicable): [ERA s.203 requirements, independent adviser note, tax treatment under ITEPA s.403]

---

### Documentation

[ACAS Code compliance for conduct/capability. Redundancy consultation record for redundancy. Assessment of paper trail and gaps.]

---

### Go / No-go

[Clear to proceed | Proceed with changes below | Hold — escalation pending]

### Checklist for dismissal day

- [ ] Dismissal letter prepared: reason, EDT, right of appeal (conduct/capability) or redundancy notice
- [ ] Notice served / garden leave commenced / PILON payment calculated per contract
- [ ] Accrued holiday pay included in final payment
- [ ] Statutory redundancy pay prepared (if applicable)
- [ ] P45 issued on or before final payment date
- [ ] Settlement Agreement issued and independent adviser contribution confirmed (if applicable)
- [ ] HR1 submitted to Insolvency Service (if collective redundancy of 20 or more)
- [ ] [etc.]
```

## Consequential-action gate (dismiss an employee)

**Before producing a "Go" recommendation or a dismissal-day checklist marked ready:** check who is using this. If it is a **non-lawyer**:

> Dismissing an employee has legal consequences — unfair dismissal, discrimination, whistleblower, and wrongful dismissal claims all trace back to how this decision is structured, documented, and timed. The Employment Tribunal time limit for most claims is six months less one day from the EDT or the act complained of where that date is on or after 1 October 2026 (three months less one day before then); ACAS Early Conciliation must be started before that clock expires. Have you reviewed this dismissal with a solicitor or an HR professional with employment law expertise? If yes, proceed. If no, here's a brief to bring to them:
>
> - Employee, jurisdiction, reason, proposed EDT, length of service
> - Every high-risk flag the review surfaced — with detail
> - Jurisdiction-specific findings (notice, accrued holiday, redundancy pay, collective consultation) and where they were cited from
> - Settlement / ex-gratia payment analysis if applicable
> - Open questions and what's unresolved
> - What could go wrong (the ET claim this fact pattern supports, whether compensation is capped or uncapped)
> - What to ask the solicitor (is this a clean dismissal; do we need more documentation or process; should we offer a Settlement Agreement; is the redundancy selection defensible)
>
> If you need to find a solicitor specialising in employment law: the SRA's Find a Solicitor tool is the official public register. ACAS provides free guidance and operates the Early Conciliation service. Employment tribunal representation can also be provided by barristers directly under the Bar Direct Access scheme.

Do not produce a "Clear to proceed" output past this gate without an explicit yes. A marked-DRAFT flagged for solicitor review is fine.

---

## Close with the next steps

After the bottom line, add one line: "**One question I'd ask that isn't in my checklist:** [the thing a thoughtful reviewer would notice that the checklist doesn't prompt for]" — omit it rather than manufacture one.

Then close with the options, not the decision. Customise them to what this review produced; these are a starting point:

> **What next? Pick one and I'll help you build it out:**
> 1. **Draft the [dismissal letter / Settlement Agreement heads of terms / consultation letter / escalation note]** — a first draft for your review.
> 2. **Escalate** — a short note to [the person named in the positions] with the key facts, the risk, and the decision needed.
> 3. **Get more facts** — the 2-3 open questions, drafted for [HR / the manager / the client].
> 4. **Watch and wait** — a note in the matter folder on why you decided to wait and when to revisit.
> 5. **Something else** — tell me what you'd do with this.

The lawyer or HR professional picks. When they pick, do that thing without re-explaining the analysis.

## What this skill does not do

- Make the dismissal decision. It checks the decision.
- Have the dismissal conversation. The manager does that.
- State notice entitlements, holiday pay calculation methods, or statutory pay caps from memory — every figure is researched and cited at the time of review.
- Guarantee no ET claim. It reduces the risk by catching the obvious problems.
- Advise in detail on Northern Ireland law — flag and refer to NI-specific employment advice where applicable.
- Cover TUPE transfers, where the dismissal may be automatically unfair — flag and refer separately.

_Adapted by Clauseo; see NOTICE for the source and the changes._
