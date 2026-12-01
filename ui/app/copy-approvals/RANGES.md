# Copy approval ids: who takes which

Every lawyer-facing string has an id registered in `ui/app/src/review/registry*.tsx` and an entry here. Its status is `approved`, `change` or `provisional`, and Hindi can carry its own `hi_status`. An id has the form `PREFIX-NN`, or `U3-err-<code>` for error codes (`status.ts`). An id in two files fails `copy:check`, and `copy:check` runs on every ui pull request. A `v*` release fails while any entry's English is not `approved` (`.github/scripts/copy-release-gate.mjs`); provisional Hindi only warns, with the count and the first ids. Rohan, 2026-11-15: hindi later; provisional Hindi warns.

## Rules for a new string

- Put a branch's new entries in a file of its own, `UC-<branch>.json` for UC ids, marked `"status": "provisional"` (and `"hi_status": "provisional"` for Hindi not yet read by a Hindi-speaking lawyer). Never append to `UC.json` or another thread's file. That way two branches never edit the same file.
- Take ids only from your thread's block below. Ids already on main keep their numbers, and an id in an open pull request may stay where it is. These blocks apply to new ids.
- Don't reuse a retired id for different words: retire it and take a new one.

## UC blocks (from 2026-11-15)

| Thread        | UC ids                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------- |
| app track     | up to 303 (in use), 400 to 499 (in use; handed out below), and 800 to 899                     |
| host          | 304 to 399; from the app track: 424 to 429, 470 to 472, 491, 492                              |
| Indian Kanoon | from the app track: 450 to 469                                                                |
| stage C       | 700 to 749                                                                                    |
| stage D       | 600 to 699; from the app track: 420 to 423, 473, 484, 486, 487, 499                           |
| stage E       | 500 to 599; from the app track: 475 to 483, 488 to 490, 493 to 498                            |
| stage F       | 260 to 261 (reserved), and 750 to 799                                                         |
| shared        | 900 to 999, the reserve: the app track hands out sub-ranges to a thread that runs out (below) |

The app track's 400 to 499 is used up. Parts went to other threads, as their rows say: host follow-ups, the Indian Kanoon thread, stage D and stage E. The ids not handed out are the app track's own. New app-track ids take 800 to 899.

Kanoon: UC-450..UC-469, Indian Kanoon thread (macmini:ses_b07fd6e7771a40ae90ed): blackline PR 2 uses 450–464, the history tool 465–469. Blackline PR 2's eight part headings, UC-949..956, and its heading for a part of a kind the app doesn't know, UC-968, come from the app track's 947–989 block.

### Shared reserve: UC-900 to UC-999

When a thread runs out of its block, it asks the app track, which hands out a sub-range of 900 to 999. Every hand-out gets a row here.

| Thread                                                                      | UC ids           | Handed out |
| --------------------------------------------------------------------------- | ---------------- | ---------- |
| app track (helper step: UC-906, UC-907; others given out as their PRs land) | UC-900 to UC-919 | 2026-11-17 |
| online words (UC-online-only-read.json, within the app track's 900 to 919)  | UC-913 to UC-915 | 2026-11-17 |
| app track (blackline PR 2 uses UC-949 to UC-956 and UC-968)                 | UC-947 to UC-989 | 2026-11-17 |
| Settings › Skills, Add a skill (UC-skills.json)                             | UC-970 to UC-978 | 2026-11-17 |
| stage B automode (UC-codex-auto.json, within the app track's 947 to 989)    | UC-979 to UC-982 | 2026-11-17 |

### App track, round of 24 Nov: UC-1000 to UC-1299

The app track's block for Rohan's 15 issues of 24 Nov and the Windows tester's findings, one sub-range per writer.

| Part                                                                  | UC ids                                          | Handed out |
| --------------------------------------------------------------------- | ----------------------------------------------- | ---------- |
| composer: model and effort (issues 1, 2, 11, the model menus)         | UC-1000 to UC-1019                              | 2026-11-24 |
| sign-in line (issue 14)                                               | UC-1020 to UC-1024                              | 2026-11-24 |
| sidebar buttons (issue 10)                                            | UC-1025 to UC-1029                              | 2026-11-24 |
| New matter (issue 9)                                                  | UC-1030 to UC-1049                              | 2026-11-24 |
| Skills and connectors (issues 6, 7, 8)                                | UC-1050 to UC-1089                              | 2026-11-24 |
| home card for Clauseo Case Law (issue 8)                              | UC-1090 to UC-1095                              | 2026-11-24 |
| step lines (issues 12, 13; pages that couldn't open)                  | UC-1100 to UC-1114                              | 2026-11-24 |
| helpers and code mode (issues 12, 13)                                 | UC-1115 to UC-1129                              | 2026-11-24 |
| switching agent: dividers and refusals (issue 4)                      | UC-1130 to UC-1144                              | 2026-11-24 |
| answers at the same time (issue 15)                                   | UC-1145 to UC-1149                              | 2026-11-24 |
| first-start permissions (issue 5)                                     | UC-1150 to UC-1169                              | 2026-11-24 |
| plan running low                                                      | UC-1170 to UC-1179                              | 2026-11-24 |
| conversation row label, paper tile names                              | UC-1180 to UC-1184                              | 2026-11-24 |
| step lines, second block (pages that couldn't open, the safety check) | UC-1185 to UC-1199                              | 2026-11-24 |
| agents' instructions (UC-claude-files.json)                           | UC-1200 to UC-1201                              | 2026-11-24 |
| step lines' wait (Yield)                                              | UC-1202 to UC-1204                              | 2026-11-24 |
| open each paper in its own program                                    | UC-1205 to UC-1214                              | 2026-11-24 |
| Skills and connectors, second block (L1 to L5)                        | UC-1215 to UC-1259                              | 2026-11-24 |
| permissions heading and rows (issue 5)                                | UC-1260, UC-1275 to UC-1279, UC-1287 to UC-1290 | 2026-11-24 |
| step lines, third block                                               | UC-1261, UC-1265 to UC-1274, UC-1281 to UC-1286 | 2026-11-24 |
| answers at the same time, second block                                | UC-1262 to UC-1264, UC-1280                     | 2026-11-24 |
| credits at zero                                                       | UC-1291 to UC-1292                              | 2026-11-24 |
| composer, second block                                                | UC-1293 to UC-1295                              | 2026-11-24 |
| unsent messages: why                                                  | UC-1296 to UC-1299                              | 2026-11-24 |

### App track, round of 24 Nov, second block: UC-1300 to UC-1599

Granted by the orchestrator on 24 Nov, when the first block ran out; one sub-range per writer.

| Part                                            | UC ids             | Handed out |
| ----------------------------------------------- | ------------------ | ---------- |
| Skills and connectors, L2 to L5                 | UC-1300 to UC-1339 | 2026-11-24 |
| helpers, H2 to H4                               | UC-1340 to UC-1369 | 2026-11-24 |
| composer, third block                           | UC-1370 to UC-1399 | 2026-11-24 |
| switching agent: dividers, second block         | UC-1400 to UC-1419 | 2026-11-24 |
| answers at the same time and unsent messages    | UC-1420 to UC-1439 | 2026-11-24 |
| permissions                                     | UC-1440 to UC-1449 | 2026-11-24 |
| New matter, second block                        | UC-1450 to UC-1459 | 2026-11-24 |
| case law and credits                            | UC-1460 to UC-1479 | 2026-11-24 |
| step lines, fourth block                        | UC-1480 to UC-1499 | 2026-11-24 |
| not yet handed out                              | UC-1500 to UC-1599 | 2026-11-25 |
| Tools help (UC-tools-help-for-lawyers.json)     | UC-1581 to UC-1598 | 2026-11-29 |
| frontend fixes (UC-frontend-fixes-29nov.json)   | UC-1551 to UC-1569 | 2026-11-29 |
| Suggested tools (UC-suggested-legal-tools.json) | UC-1600 to UC-1669 | 2026-11-29 |

### Interactive views: UC-1670 to UC-1699

The 1500 block was taken in use past what its row says, and suggested tools (the combined onboarding PR) hold
UC-1600 to UC-1669, so interactive views (UC-interactive-views.json) take the next block, UC-1670 to UC-1699, handed
out 2026-11-29 and moved there 2026-11-30.

| Part                                                                            | UC ids             | Handed out |
| ------------------------------------------------------------------------------- | ------------------ | ---------- |
| interactive views: the thread's line, beside, expanded, kit, Settings, the step | UC-1670 to UC-1699 | 2026-11-29 |

### Run 2 fixes: UC-1700 to UC-1729

The fixes after Rohan's second test run (UC-run-2-fixes.json) take the next block, handed out 2026-11-30.

| Part                                                                              | UC ids             | Handed out |
| --------------------------------------------------------------------------------- | ------------------ | ---------- |
| run 2 fixes: Rename on the rail, the composer's model line, Home, the Browser row | UC-1700 to UC-1729 | 2026-11-30 |

### Suggested skills and skills a lawyer writes: UC-1900 to UC-1979

The suggested skills thread (UC-skills-suggested-and-written.json) takes UC-1900 to UC-1979, handed out 2026-12-01,
leaving UC-1788 to UC-1899 for the threads working beside it.

| Part                                                                                 | UC ids             | Handed out |
| ------------------------------------------------------------------------------------ | ------------------ | ---------- |
| suggested skills, their question, writing a skill, a drafted skill, Skills and tools | UC-1900 to UC-1979 | 2026-12-01 |

Run 4's skill writer (UC-skill-writer.json) takes UC-1974 to UC-1979 from this block (the draft card's one-press
save, and the skill-writer built-in's name, line and guide), and retires UC-1962, UC-1963, UC-1965 and UC-1966.

### More suggested skills: UC-2000 to UC-2199

The more suggested skills thread (UC-more-suggested-skills.json) takes UC-2000 to UC-2199, handed out 2026-12-01:
each new suggested skill's name and line, the new kinds of work, and the Kind of work select.

| Part                                                                | UC ids             | Handed out |
| ------------------------------------------------------------------- | ------------------ | ---------- |
| more suggested skills, their kinds of work, the Kind of work select | UC-2000 to UC-2199 | 2026-12-01 |

### Skills and connectors' suggested skills: UC-2250 to UC-2269

The skills place thread (UC-library-suggested.json) takes UC-2250 to UC-2269, handed out 2026-12-01, leaving
UC-2200 to UC-2249 for the threads working beside it.

| Part                                                                    | UC ids             | Handed out |
| ----------------------------------------------------------------------- | ------------------ | ---------- |
| Skills and connectors' suggested skills: Show all, See suggested skills | UC-2250 to UC-2269 | 2026-12-01 |

### Skills and connectors' suggested tools: UC-2280 to UC-2289

The connectors place thread (UC-library-tools.json) takes UC-2280 to UC-2289, handed out 2026-12-01.

| Part                                                              | UC ids             | Handed out |
| ----------------------------------------------------------------- | ------------------ | ---------- |
| Skills and connectors' suggested tools: Add in Settings, Show all | UC-2280 to UC-2289 | 2026-12-01 |

### The drafted skill's card: UC-1890 to UC-1894

The skill card thread (UC-skill-card-polish.json) takes UC-1890 to UC-1894 from the UC-1788 to UC-1899 left beside
the suggested skills, handed out 2026-12-01.

| Part                                                            | UC ids             | Handed out |
| --------------------------------------------------------------- | ------------------ | ---------- |
| a drafted skill's card: Show all its steps, the way to it saved | UC-1890 to UC-1894 | 2026-12-01 |

### Settings › Privacy, what leaves this computer: UC-2400 to UC-2419

The privacy explainer thread (UC-privacy-explainer.json) takes UC-2400 to UC-2419, handed out 2026-12-01; it uses
UC-2400 to UC-2410 and retires UEP-04, UEP-14, UEP-15, UEP-22, UEP-23 and UEP-27; UC-2400, UC-2405 and UC-2406 are retired
in turn, for UC-2407, UC-2408 and UC-2410.

| Part                                                      | UC ids             | Handed out |
| --------------------------------------------------------- | ------------------ | ---------- |
| Settings › Privacy: what leaves this computer, row by row | UC-2400 to UC-2419 | 2026-12-01 |

## Other prefixes: closed to new ids

**Every new lawyer-facing string takes a UC id from its thread's block, whatever screen it's on.**

- The other prefixes (`U1` to `U17`, `U4B`, `U6F`, `U8`, `UBL`, `UD1`, `UD2`, `UEP`, `UET`, `UTC`, `AR`, `C117`, `FC`, `FR`, `H11`, `IT`, `ME`, `MN`, `ND`, `NM`, `PK`, `PL`, `R23`, `RO`, `SAC`, `TF`, `TN`, `WA`, `WEB`, …) are closed to new ids. They stay only for strings already on main, or already in an open pull request on 2026-11-15.
- If an unmerged branch picked a new id under one of those prefixes and another open pull request uses the same id, the later branch moves its string into its own UC block.
- `U3-err-<code>` is the one exception: it's made from the error code's name, one per `ErrorCode` (`registry.tsx`), so there's nothing to hand out. A new error code gets its entry under that id, in the branch's own file. A new code whose line names the agent puts its other plans' lines under the same id with a suffix, `U3-err-<code>.chatgpt`, `.named` and `.nameless` (`agent.home_failed`, `registry-home-failed.tsx`).
- No new prefixes.
