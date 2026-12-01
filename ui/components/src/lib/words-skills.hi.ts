// The Hindi of words-skills.ts, keyed by its English: none yet (hi: later), so a Hindi display shows the English.
// Loaded only for a Hindi display: words-hi.ts gathers every words file's Hindi into one lazy chunk, and
// words-skills.ts imports this file's type alone.

export const HI = {
  // UC-970, UC-971: the section's name, and the line under its head
  Skills: null,
  "Skills teach Clauseo to do a task your way. Add one by its skills.sh name or a GitHub link, or from a zip file or the folder that holds its SKILL.md file.":
    "स्किल Clauseo को कोई काम आपके तरीक़े से करना सिखाते हैं। किसी को उसके skills.sh नाम या GitHub लिंक से जोड़ें, या किसी zip फ़ाइल या उस फ़ोल्डर से जिसमें उसकी SKILL.md फ़ाइल है।",
  // UC-972 to UC-974: the button, an added skill's source line, and the empty list
  "Add a skill": null,
  "Added on this computer": null,
  "No skills added yet.": null,
  // UC-976: under Add a skill, a refused switch or Remove (UC-975, a folder with no SKILL.md, retired: Add a skill's
  // panel says it, library/add-skill.tsx)
  "Clauseo couldn't make that change. Your skills are as they were.": null,
  // UC-977, UC-978: a skill that can't load as it stands, and the button beside a changed one
  "Clauseo can't use this skill as it is.": null,
  "Turn on again": null,
  // UC-1900 to UC-1959: suggested skills and the skills a lawyer writes (Settings › Skills, Skills and connectors,
  // first start, the conversation). Hindi later.
  "Suggested skills": null,
  "Skills Clauseo suggests for your practice, each written by a lawyer or a legal team and shared for anyone to use.":
    null,
  "A skill is a saved way of doing a task. Clauseo follows it every time that task comes up.": null,
  "By {author}": null,
  // the suggested skills, each its name and one line on what it does
  "Legal notice": null,
  "Drafts a legal notice, or a reply to one, with the facts, the demand and what not to admit.":
    null,
  "Bail application": null,
  "Drafts a bail or anticipatory bail application under the BNSS, checking first whether default bail is due.":
    null,
  "List of dates": null,
  "Builds the list of dates and events for a filing from the papers, with the source of every date.":
    null,
  "Cheque bounce case": null,
  "Takes a bounced cheque from the demand notice to the section 138 complaint, with every deadline.":
    null,
  "Written statement": null,
  "Drafts a written statement that answers each paragraph of the plaint, and flags the time to file.":
    null,
  "NDA review": null,
  "Rates an incoming NDA as sign, negotiate or escalate under Indian law, with a fix for each problem.":
    null,
  "Check before filing": null,
  "Checks every case, section and quotation in a draft against its source, and lists what is still unchecked.":
    null,
  "Contract review": null,
  "Reviews a contract clause by clause against your standard positions, with redlines and fallbacks.":
    null,
  "Settlement agreement review": null,
  "Reviews an employment settlement agreement, and flags the conditions that make it binding.":
    null,
  // the kinds of work
  Litigation: null,
  Civil: null,
  Criminal: null,
  Contracts: null,
  Employment: null,
  // a suggested skill's card once added, and its undo
  Undo: null,
  "Add…": null,
  // the question before a suggested skill is added
  "Add {name}?": null,
  "What it does": null,
  "Clauseo follows it whenever you ask for this kind of work.": null,
  "Where it comes from": null,
  "{author} wrote it and shared it under the {licence} licence. Clauseo read all of it on {date}, and changed only what it needs to work here. It runs no programs.":
    null,
  "Use it in": null,
  "Read the whole skill": null,
  "See where it was published": null,
  "You can turn it off or remove it at any time.": null,
  "Add skill": null,
  "Getting the skill ready…": null,
  "Clauseo couldn't get this skill ready.": null,
  "Clauseo couldn't add this skill. Your skills are as they were.": null,
  // a skill's source line in the lists
  "Suggested by Clauseo": null,
  "Written by you": null,
  Edit: null,
  // writing a skill
  "Write a skill": null,
  "From a link or a file": null,
  "Save as a skill": null,
  "Edit {name}": null,
  Name: null,
  "A name you'll know it by, such as Reply to a cheque-bounce notice.": null,
  "When should Clauseo use it?": null,
  "The kind of task it is for, so Clauseo knows when it applies.": null,
  "What should Clauseo do?": null,
  "The steps, in order, as you would brief a junior: what to read, what to check, what to produce.":
    null,
  "Nothing is saved until you press Save skill.": null,
  "Save skill": null,
  "Fill in all three parts to save the skill.": null,
  "Clauseo can't save a skill that holds !` . Take it out and save again.": null,
  "Clauseo couldn't save the skill. Your skills are as they were.": null,
  "Saved. Clauseo follows {name} from your next message.": null,
  "Or ask Clauseo in a conversation: turn what we just did into a skill.": null,
  // first start's step
  "Add skills and tools for your work": null,
  "Both are optional. Add any now, or later.": null,
  Tools: null,
  "A tool lets Clauseo look things up for you, such as case law.": null,
  "You can add more, write your own, or remove these at any time in Skills and connectors, at the foot of the list on the left.":
    null,
} as const;
