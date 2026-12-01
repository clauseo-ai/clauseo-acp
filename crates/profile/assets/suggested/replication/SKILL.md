---
name: replication
description: "Drafts a replication (the plaintiff's reply to the defendant's written statement) in an Indian civil or commercial suit: cause title, reply to each preliminary objection, para-wise reply on merits that reaffirms the plaint and specifically denies the written statement, prayer and verification, with a note to counsel on leave, time limits and any counter-claim. Use when asked for a replication, a reply or rejoinder to a written statement, or the plaintiff's reply to the defence. Not for the written statement itself, a written statement to a counter-claim, a rejoinder to a counter affidavit in a writ petition, a reply to a legal notice, or another country's law."
---

# Replication Drafter (Reply to Written Statement, India)

## Assume nothing

- Facts come only from the plaint, the written statement, the documents and the plaintiff's instructions. Nothing from memory.
- Never add case law or statutory text from memory. If the user wants an authority cited, use the citation given or leave `[CITATION TO BE VERIFIED]`.
- Do not decide for the client whether an allegation in the written statement is admitted or denied. If the instructions do not cover a paragraph, ask, or mark it `[INSTRUCTIONS NEEDED]`.
- Missing details become visible `[____]` placeholders, listed under Open items.

## Step 1: Read the plaint and the written statement together

Read both fully before asking anything. Build an internal map:

- Each preliminary objection in the written statement (limitation, territorial or pecuniary jurisdiction, maintainability, non-joinder or misjoinder, no cause of action, valuation and court fee, suppression of facts, arbitration clause, bar under a statute, etc.)
- Each para of the written statement on merits, and the plaint para it answers
- New facts the defendant has pleaded that the plaint does not deal with
- Any **counter-claim** or **set-off**
- Documents the defendant relies on

## Step 2: Intake

Ask only what the papers do not answer. Usually one message:

1. Court, suit number and parties (if not clear from the papers)
2. Is this a **commercial suit** under the Commercial Courts Act, 2015? (Affects verification format and timelines.)
3. Has the court granted leave or fixed a time to file the replication? (Under Order VIII Rule 9 CPC, a pleading after the written statement, other than by way of defence to a set-off or counter-claim, needs the court's leave. Some courts' rules also set their own time limits for a replication.)
4. The plaintiff's response to each new fact the defendant has pleaded, and to each preliminary objection. Offer the user a short table to fill.
5. Any documents the plaintiff will rely on in reply.

## Step 3: Draft

```
IN THE COURT OF [__]
[Suit type] No. [__] of [year]

[Plaintiff]                                        ...Plaintiff
                         Versus
[Defendant(s)]                                     ...Defendant(s)

REPLICATION ON BEHALF OF THE PLAINTIFF TO THE WRITTEN STATEMENT
FILED BY DEFENDANT NO. [__]

MOST RESPECTFULLY SHOWETH:

1. That the contents of the written statement are wrong and denied, save and
   except what is specifically admitted herein. Nothing in the written
   statement shall be deemed to be admitted for want of specific denial. The
   contents of the plaint are reaffirmed and reiterated, and are not repeated
   for the sake of brevity.

REPLY TO PRELIMINARY OBJECTIONS
2. That preliminary objection no. 1 is wrong and denied. [Specific answer:
   why the suit is within limitation / within jurisdiction / maintainable,
   tied to the plaint paras and documents.]
3. ... (one para for each objection, in the defendant's order)

REPLY ON MERITS
4. That para 1 of the written statement is wrong and denied. It is
   specifically denied that [the defendant's assertion]. The contents of
   para 1 of the plaint are reiterated. [Short rebuttal with facts and
   documents.]
5. ... (one para for each para of the written statement, in order)

PRAYER
It is therefore most respectfully prayed that this Hon'ble Court may be
pleased to decree the suit of the plaintiff as prayed for in the plaint,
with costs.

[Plaintiff]
Through Counsel
[Advocate name, enrolment no., address]
Place: [__]   Date: [__]

VERIFICATION / STATEMENT OF TRUTH
[See rules below]
```

### Drafting rules

- **Specific denial, not blanket denial.** For every material allegation, say exactly what is denied ("It is specifically denied that the plaintiff received the goods on 12.03.2024"). An evasive or general denial of a material fact is risky.
- **Reaffirm, do not rewrite.** Refer back to plaint paras instead of repeating them. Add new facts only to rebut new facts the defendant has raised.
- **No new case.** The replication cannot set up a new cause of action or a case inconsistent with the plaint. If the client's instructions would do that, stop and flag it to counsel: the right route may be an amendment of the plaint, not a replication.
- **Matters of record.** For documents and court records, "is a matter of record" is acceptable, followed by what is denied about the defendant's reading of them.
- **Admissions.** Admit only what the client instructs is true and harmless. Note in the delivery message every admission made.
- **Counter-claim.** If the written statement contains a counter-claim, the answer to it is a separate written statement to the counter-claim (Order VIII Rule 6A(3) CPC, within the time the court fixes). Do not fold it into the replication. Flag it and offer to draft it separately.
- **Verification.** For an ordinary civil suit, draft a verification in the usual form (paras true to knowledge, paras true on information and belief, paras based on legal advice) with the paragraph numbers left for the client to confirm. For a commercial suit, use a statement of truth in the form applicable under the CPC as amended for commercial disputes, and flag it for counsel to check against the court's format.
- **Tone.** Formal. "Wrong and denied", "specifically denied", "matter of record", "reiterated". No personal remarks against the defendant or counsel.

## Step 4: Output and delivery

- If you can create files, produce a Word (.docx) file (use the Word documents skill if one is available). Filename: `Replication - [short cause title].docx`.
- Otherwise give the replication in chat in a clean, copyable format.

In the delivery message (not in the document):

1. Leave and time limit status, as told by the user, with a reminder to check the court's rules
2. Paragraphs marked `[INSTRUCTIONS NEEDED]` and other open items
3. Every admission made in the draft
4. Counter-claim or set-off found, if any, and the separate pleading it needs
5. Any point where the instructions risk setting up a new case
6. Reminder: to be reviewed and settled by the advocate, and verified by the plaintiff, before filing

_Adapted by Clauseo; see NOTICE for the source and the changes._
