# 0064: Suggested skills, and skills the lawyer writes

## Context

Decision record 0040 lets a lawyer add a skill from a folder, a zip, a GitHub link or a skills.sh
name. A lawyer with no AI background knows none of those, and has no way to keep a way of working
they like. Rohan asked (1 Dec 2026) for two linked features before the firm demo of 2 Dec:

- a short, curated list of suggested skills, added in a click or two, shown in first start and at
  any time later;
- help writing one's own skill ("a saved way of doing a task, which Clauseo follows every time"),
  by hand or drafted by Clauseo from a conversation, saved only after the lawyer approves it.

Two constraints shape it. A skill is instructions the agent obeys, so Clauseo must read every file
of a suggested skill and show the lawyer where it came from. And the agent's jail write-denies
`.claude`, `.agents` and the other names in `crates/sandbox/src/policy.rs` `PROTECTED_NAMES`, and
hides the data folder, so the agent can never write a skill itself: the host must.

## Decision

### Suggested skills

- **One home:** `crates/profile/src/packs/suggested.rs` lists each skill (`SuggestedSkillId`, a
  closed enum in `protocol`), its country (`McpSuggestionRegion`), its kind of work (`SkillArea`),
  author, SPDX licence, its page at the commit copied, the day Clauseo read it, and whether first
  start offers it. Its files (`SKILL.md`, `LICENSE`, `NOTICE`) are compiled in from
  `crates/profile/assets/suggested/<skill>/`, and `assets/suggested/suggested.lock` pins each
  version's SHA-256 (0031's file hash); a test fails when the files change without a new line.
- **Only licences that let Clauseo share them:** MIT or Apache-2.0, the copyright notice and
  licence kept (`LICENSE`), and a `NOTICE` saying where the skill came from and what Clauseo
  changed. Clauseo changes a skill only where it named a script (Clauseo runs no skill's scripts)
  or another skill not bundled with it; where it read or wrote outside the matter (a practice
  profile kept under `~/.claude` becomes a few questions in the conversation, with an offer to
  keep the answers as a skill draft the lawyer saves); where a reference file it read is folded
  into its `SKILL.md`; and where the law it stated was wrong or out of date. Each change is in its
  `NOTICE`. The curation, with what was read and rejected, is kept in the private repository's
  research notes.
- **Adding one is the add-from-a-link path** (0040, "Adding from a link"): `PreviewSkill` takes
  `{"suggested": <id>}` and stages Clauseo's own copy (`source::Tree::Files`); nothing is
  downloaded. `AddSkills` installs it as a pack added here, `added_from: suggested`, with the
  skill's page as `source_url`, by which the list knows it again (`AddonFrom` kind `suggested`,
  text its id). It loads, scopes and removes as any skill added here does: Undo and Remove are
  `RemoveAddon`.
- **A preview carries the skill's text** (`PreviewedSkill::body`, at most 64 KiB), for every
  source, so the lawyer can read a skill before adding it.
- **`SuggestedSkills`** answers the list from the compiled-in table; it reads no file. The app
  words each skill by id (its name, what it does), in the lawyer's language.

### Skills the lawyer writes

- **`SaveSkill { skill: {name, when, steps}, scope, replaces? }`** writes a pack added here,
  `added_from: written`: `SKILL.md` is the usual frontmatter (`name` the name's words slugged,
  cut at a whole word; `description` the lawyer's "when" on one line), then `# <name>` and the
  steps as written. A new skill takes a fresh id and never lands on another folder; Edit
  (`replaces`) reaches only a skill written here (`addon.unknown` otherwise) and keeps its scope
  and every matter's switch. The pack's checks run as for any pack, so the shell marker is
  refused (`skill.invalid`). **`WrittenSkill { id }`** reads one back for Edit.
- **The agent drafts; the lawyer saves.** When the lawyer asks for a skill, the legal part of
  Clauseo's instructions ("When the lawyer wants a skill") sends the agent to the built-in
  `skill-writer` skill (run 4, 1 Dec), which teaches it to draft a short, general skill from the
  conversation and answer with it in a `clauseo-skill` fenced block (`name:`, `when:`, `---`, the
  steps), never writing a skill file. The thread draws that block as a card (`FenceViewContext`)
  with the skill's name, when it applies and its steps: its Save skill sends `SaveSkill` for every
  matter in one press, and its Edit… opens the form with the draft in it. Nothing else sends
  `SaveSkill`. A host test runs a fake agent whose answer holds a draft and finds nothing written
  until `SaveSkill`.
- **Both windows send `SaveSkill`.** From the main window it grants no more than `AddSkills`,
  which that window may already send for any link it previews; the agent cannot send it.

### Where the lawyer sees them

- First start gains a step between Plan and Matter, **Skills and tools**: the suggested skills and
  the suggested tools marked for first start, the lawyer's country first, both optional, and a
  line saying where to add more, write one's own or remove them later (Rohan, 1 Dec). Clauseo's
  own case-law card stays in Settings › Tools: in this step its words would split the thread's
  bare chunk (`vite-config.test.ts`).
- Within a country the suggested skills stand by kind of work (`SkillArea`), and where the list
  covers more than one kind (Settings and Skills and connectors; first start's list is short), a
  **Kind of work** select above the cards shows one kind alone (1 Dec, as the list grew past 50).
- Skills and connectors' Add a skill offers three ways: suggested skills, Write a skill, and a link
  or a file. Settings › Skills shows Write a skill and the suggested skills above Add a skill. A
  written skill's row says "Written by you" with Edit; a suggested one's, "Suggested by Clauseo".
- No answer offers to become a skill: the lawyer asks for one in words (run 4 removed the Save as
  a skill under the latest answer).

## Consequences

- A new suggested skill is a folder, a catalogue entry, an enum variant, the app's words for it,
  and a lock line; the tests name each place that is missing.
- A suggested skill updated upstream does not reach a lawyer who added it until Clauseo ships a new
  copy and they add it again; nothing updates silently.
- The legal part's word cap rises by the paragraph's 90 words (1550; shared 2050, Claude 2600,
  Codex 2350).
- Suggested skills from Dharmabot Legal Skills are its alpha release, not yet reviewed by an
  enrolled advocate; each skill says every output is a draft for an advocate to check.

## Status

proposed

## Date

2026-12-01
