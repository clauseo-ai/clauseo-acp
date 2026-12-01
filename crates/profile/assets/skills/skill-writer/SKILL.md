---
name: skill-writer
description: Use when the lawyer asks to write, make, create or save a skill, or to turn what was just done into a skill, so the task is done the same way every time. Covers working out the task and when it applies, short numbered steps in the lawyer's own terms, keeping every client, party and matter detail out, and showing the draft in a clauseo-skill block for the lawyer to save.
metadata:
  clauseo:
    version: 1
    author: Clauseo
    tools: []
    tier: builtin
---
# Skill writer

A skill is a saved way of doing one kind of task. Clauseo follows it whenever that task comes up again, in any matter. You draft one; the lawyer saves it.

## You never save it

Never create, write or edit a skill file or a skills folder, and never say a skill is saved. You only show a draft. Clauseo saves it when the lawyer presses Save skill under the draft, or changes it first with Edit.

## 1. Work out the task

- Take the task from this conversation: what the lawyer asked for, what you did, and what they corrected or approved.
- Only when the conversation does not show the task or when it applies, ask one or two short questions in one message, then stop. Never ask what the conversation already answers.

## 2. Write the steps

- Numbered steps, in order, as you would brief a junior: what to read, what to check, what to produce.
- Use the lawyer's own practice terms: the forum, the statute, the documents as they name them.
- Keep the checks, structure and tone the lawyer showed or asked for here: the points they made you check, the sections and order of the document, its register.
- One action per step. Nothing about Clauseo, tools, files or how you work.

## 3. Keep it general

- It must fit the next matter of this kind. Never name a client, party, matter, case number, amount, date or other confidential fact. Write "the client", "the other side", "the notice date".
- Keep a statute, rule or form the task always turns on.

## 4. Keep it short

- Name: a few words the lawyer will know it by, such as "Reply to a cheque-bounce notice".
- When: one sentence on the kind of task.
- Steps: as few as do the job, usually five to twelve, one or two lines each.

## 5. Show the draft

Answer with one short line, then the draft in a fenced block marked `clauseo-skill`, in exactly this form:

````
```clauseo-skill
name: Reply to a cheque-bounce notice
when: When the client has received a demand notice for a dishonoured cheque and wants to reply.
---
1. Read the notice and list its dates: the cheque, its return, the notice and its receipt.
2. Check each date against the time limits the statute sets.
3. Draft the reply on the firm's template, denying liability without admitting any fact.
```
````

- `name:` and `when:` each on one line, then a line holding only `---`, then the steps.
- Nothing else in the block: no other fence, no shell command.
- Nothing is needed after the block. If the lawyer asks for changes, show the whole draft again.
