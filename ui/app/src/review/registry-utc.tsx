// UTC's copy review entries (the step group), apart from registry.tsx to keep that file under the size limit: each
// string in the real room over FakeTransport, the step group folded with the summary that says it, opened (pressed as
// the lawyer would) for a row's words, and live, with the working line, for what the running step is doing.
import type { ToolCallEntry, ToolCallStatus, ToolKind, ViewEntry } from "../transport/protocol.ts";
import { agentText, step, toolCall, userMessage } from "../testing/stream-script.ts";
import type { Entry } from "./entry.ts";
import { threadHost } from "./hosts.ts";
import { UTC_TASKS } from "./registry-utc-tasks.tsx";
import { RoomClicking, RoomOver } from "./states.tsx";
import { stepLiveWords, stepWords, type WordsRef } from "./words.ts";
import type { StepKey } from "@clauseo/components/lib/words-steps.ts";
import type { StepLiveKey } from "@clauseo/components/lib/words-steps-live.ts";

/** A local time today. */
const atLocal = (h: number, m: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
};
const QUESTION: ViewEntry = (() => {
  const asked = userMessage(5, 1, "What does the lease say about notice to the bank?");
  return { user_message: { ...asked.user_message!, ts: atLocal(16, 24) } };
})();
const ANSWER = agentText(90, 1, "Clause nine needs thirty days' written notice to the bank.");
const ENDED = step(91, { ts: atLocal(16, 32) });

/** What a call touches: a paper's path in the matter, the raw input's words, or a title. */
type Touch = { path?: string; raw?: object; title?: string; background?: boolean };
let next = 0;
function call(kind: ToolKind, status: ToolCallStatus = "completed", touch: Touch = {}): ViewEntry {
  next += 1;
  const entry: ToolCallEntry = {
    ...toolCall(10 + next, 300 + next, status).tool_call!,
    kind,
    title: touch.title ?? "",
    locations: touch.path === undefined ? [] : [{ inside: { path: touch.path } }],
    ...(touch.raw === undefined ? {} : { raw_input: { inline: JSON.stringify(touch.raw) } }),
    ...(touch.background === true ? { background: { steer: QUESTION.user_message!.message } } : {}),
  };
  return { tool_call: { ...entry, order: 10 + next } };
}

const LEASE = { path: "papers/2019/Lease deed.pdf" };
const SEARCH = { raw: { pattern: "notice period" } };
const SITE = { raw: { url: "https://indiankanoon.org/doc/1/" } };
const ONLINE = { raw: { query: "Section 138 NI Act" } };
// the matter's papers as the agent names them, by their full paths (the row shows the file's name, its folder on
// hover), and what it searched for: the frames with more than one step read like the prototype's list
const SHARMA = "/Users/x/Matters/Sharma";
const paper = (name: string): Touch => ({ raw: { file_path: `${SHARMA}/${name}` } });
const COMPLAINT = paper("Complaint.pdf");
const FORM = paper("Form DIR-12.pdf");
const MANDATE = paper("Bank mandate.pdf");
const MINUTES = paper("Board minutes, 3 March 2023.pdf");
const REPLY = paper("Reply to the complaint.docx");
const ANNEXURE = paper("Annexure P-3.pdf");
const sought = (pattern: string): Touch => ({ raw: { pattern } });
const LIVELAW = { raw: { url: "https://www.livelaw.in/supreme-court/" } };
const task = (description: string): Touch => ({ raw: { command: "…", description } });
const titled = (title: string): Touch => ({ title });
// a paper with a 75-character name: the working line's sentence wraps, and the pen keeps to its last word
const LONG_NAME = paper(
  "Written statement of respondent no. 2 to the complaint, final copy (12).pdf",
);

/** The host's stamps on a frame's calls, in order: a minute apart from the question's, each taking 40 seconds; none
 * finished while it runs or waits. The opened rows' clock column shows them. */
const timed = (calls: ViewEntry[]): ViewEntry[] =>
  calls.map((e, i) => {
    const c = e.tool_call!;
    const started_at = atLocal(16, 24) + i * 60_000;
    const ends = c.status !== "pending" && c.status !== "in_progress";
    return {
      tool_call: { ...c, started_at, ...(ends ? { finished_at: started_at + 40_000 } : {}) },
    };
  });

/** The settled thread with these calls before the answer; `open` presses the group's line. */
function settled(calls: ViewEntry[], open: boolean) {
  const host = () => threadHost({ entries: [QUESTION, ...timed(calls), ANSWER, ENDED] });
  return open
    ? () => <RoomClicking host={host} clicks={['[data-testid="step-group"] button']} />
    : () => <RoomOver host={host} />;
}

/** The running thread, its newest call in hand: the live group's line and the working line say it. */
const running = (calls: ViewEntry[]) => () => (
  <RoomOver host={() => threadHost({ entries: [QUESTION, ...timed(calls)], status: "running" })} />
);

const folded = (id: string, key: StepKey, calls: ViewEntry[]): Entry => ({
  id,
  words: stepWords(key),
  screen: "room/thread",
  render: settled(calls, false),
});
const opened = (id: string, key: StepKey, calls: ViewEntry[]): Entry => ({
  id,
  words: stepWords(key),
  screen: "room/thread",
  render: settled(calls, true),
});
const live = (id: string, words: WordsRef, calls: ViewEntry[]): Entry => ({
  id,
  words,
  screen: "room/thread",
  render: running(calls),
});
const now = (id: string, key: StepLiveKey, calls: ViewEntry[]) =>
  live(id, stepLiveWords(key), calls);

export const UTC: Entry[] = [
  // a row, its step done, once the group is opened
  opened("UTC-01", "Read {name}.", [call("read", "completed", LEASE)]),
  opened("UTC-02", "Read the documents.", [call("read")]),
  opened("UTC-03", "Changed {name}.", [call("edit", "completed", LEASE)]),
  opened("UTC-04", "Changed a document.", [call("edit")]),
  opened("UTC-05", "Deleted {name}.", [call("delete", "completed", LEASE)]),
  opened("UTC-06", "Deleted a document.", [call("delete")]),
  opened("UTC-07", "Moved {name}.", [call("move", "completed", LEASE)]),
  opened("UTC-08", "Moved a document.", [call("move")]),
  opened("UTC-09", "Searched for '{query}'.", [call("search", "completed", SEARCH)]),
  opened("UTC-10", "Searched the documents.", [call("search")]),
  opened("UTC-11", "Searched online for '{query}'.", [call("fetch", "completed", ONLINE)]),
  opened("UTC-12", "Read {name} online.", [call("fetch", "completed", SITE)]),
  opened("UTC-13", "Looked online.", [call("fetch")]),
  opened("UTC-14", "Ran a command.", [call("execute")]),
  opened("UTC-15", "Thought it through.", [call("think")]),
  opened("UTC-16", "Used a tool.", [call("other")]),
  // a row's state
  opened("UTC-17", "Waiting", [
    call("read", "completed", COMPLAINT),
    call("edit", "pending", REPLY),
  ]),
  // a row that failed or was stopped: what it set out to do, in the past
  opened("UTC-65", "Tried to read {name}.", [call("read", "failed", LEASE)]),
  opened("UTC-66", "Tried to read the documents.", [call("read", "failed")]),
  opened("UTC-67", "Tried to change {name}.", [call("edit", "failed", LEASE)]),
  opened("UTC-68", "Tried to change a document.", [call("edit", "cancelled")]),
  opened("UTC-69", "Tried to delete {name}.", [call("delete", "failed", LEASE)]),
  opened("UTC-70", "Tried to delete a document.", [call("delete", "failed")]),
  opened("UTC-71", "Tried to move {name}.", [call("move", "failed", LEASE)]),
  opened("UTC-72", "Tried to move a document.", [call("move", "failed")]),
  opened("UTC-73", "Tried to search for '{query}'.", [call("search", "failed", SEARCH)]),
  opened("UTC-74", "Tried to search the documents.", [call("search", "failed")]),
  opened("UTC-75", "Tried to search online for '{query}'.", [call("fetch", "failed", ONLINE)]),
  opened("UTC-76", "Tried to read {name} online.", [call("fetch", "failed", SITE)]),
  opened("UTC-77", "Tried to look online.", [call("fetch", "failed")]),
  opened("UTC-78", "Tried to run a command.", [call("execute", "failed")]),
  opened("UTC-79", "Tried to think it through.", [call("think", "cancelled")]),
  opened("UTC-80", "Tried to use a tool.", [call("other", "failed")]),
  opened("UTC-81", "Tried: {title}.", [
    call("other", "cancelled", titled("Check the share register")),
  ]),
  // a row whose state this version can't read
  opened("UTC-82", "State not known", [call("read", "unknown", COMPLAINT)]),
  folded("UTC-83", "State not known.", [call("read", "unknown", COMPLAINT)]),
  // UTC-18 was the row's "In the background": that word is U7-26's, one id for it
  // the folded line's parts, one and many for each kind, joined into one sentence
  folded("UTC-19", "read 1 document", [call("read", "completed", LEASE)]),
  folded(
    "UTC-20",
    "read {n} documents",
    [COMPLAINT, FORM, MANDATE, MINUTES].map((p) => call("read", "completed", p)),
  ),
  folded("UTC-21", "changed 1 document", [call("edit", "completed", REPLY)]),
  folded("UTC-22", "changed {n} documents", [
    call("edit", "completed", REPLY),
    call("edit", "completed", paper("List of dates.docx")),
  ]),
  folded("UTC-23", "deleted 1 document", [call("delete", "completed", paper("Draft notes.docx"))]),
  folded("UTC-24", "deleted {n} documents", [
    call("delete", "completed", paper("Draft notes.docx")),
    call("delete", "completed", paper("Old reply.docx")),
  ]),
  folded("UTC-25", "moved 1 document", [call("move", "completed", ANNEXURE)]),
  folded("UTC-26", "moved {n} documents", [
    call("move", "completed", ANNEXURE),
    call("move", "completed", paper("Annexure P-4.pdf")),
  ]),
  folded("UTC-27", "searched the documents", [call("search", "completed", SEARCH)]),
  // UTC-28 was "Searched {n} times.": the papers searched are said once, "searched the papers"
  folded("UTC-29", "looked online", [call("fetch")]),
  folded("UTC-30", "looked at {sites} online", [
    call("fetch", "completed", SITE),
    call("fetch", "completed", LIVELAW),
  ]),
  folded("UTC-31", "ran 1 command", [call("execute", "completed", task("Count the pages"))]),
  folded("UTC-32", "ran {n} commands", [
    call("execute", "completed", task("Count the pages")),
    call("execute", "completed", task("Number the paper book")),
  ]),
  folded("UTC-33", "Planned the work.", [call("think")]),
  folded("UTC-34", "used {names}", [
    call("other", "completed", titled("mcp__indian-kanoon__search_judgments")),
  ]),
  folded("UTC-35", "used {n} skills", [
    call("other", "completed", {
      title: "Load skill: clauseo:legal-drafting",
      raw: { skill: "clauseo:legal-drafting" },
    }),
    call("other", "completed", {
      title: "Load skill: clauseo:legal-research",
      raw: { skill: "clauseo:legal-research" },
    }),
  ]),
  // past three steps tried in a group where none finished (the summary itself names every part)
  folded("UTC-36", "And 1 more.", [
    call("read", "failed", COMPLAINT),
    call("read", "failed", FORM),
    call("search", "failed", sought("S.M.S. Pharmaceuticals")),
    call("edit", "failed", REPLY),
  ]),
  folded("UTC-37", "And {n} more.", [
    call("read", "failed", COMPLAINT),
    call("read", "failed", FORM),
    call("search", "failed", sought("S.M.S. Pharmaceuticals")),
    call("edit", "failed", REPLY),
    call("move", "failed", ANNEXURE),
  ]),
  // what failed or was stopped, kept on the folded line
  // UTC-38 and UTC-41 ("It failed.", "It was stopped.") are gone: a group of one that failed says what it tried, once.
  // UTC-39, -40, -42 and -43 ("1 of them failed." …) are gone too: the summary counts only what finished, so "of
  // them" pointed at nothing it named; the failed and stopped are counted on their own, UTC-84..87
  folded("UTC-84", "1 failed.", [
    call("read", "completed", COMPLAINT),
    call("fetch", "failed", SITE),
  ]),
  folded("UTC-85", "{n} failed.", [
    call("read", "completed", COMPLAINT),
    call("fetch", "failed", SITE),
    call("fetch", "failed", LIVELAW),
  ]),
  folded("UTC-86", "1 stopped.", [
    call("read", "completed", COMPLAINT),
    call("read", "cancelled", FORM),
  ]),
  folded("UTC-87", "{n} stopped.", [
    call("read", "completed", COMPLAINT),
    call("read", "cancelled", FORM),
    call("read", "cancelled", MANDATE),
  ]),
  // the live line's count
  live("UTC-44", stepWords("1 done so far."), [
    call("read", "completed", COMPLAINT),
    call("search", "in_progress", SEARCH),
  ]),
  live("UTC-45", stepWords("{n} done so far."), [
    ...[COMPLAINT, FORM, MANDATE].map((p) => call("read", "completed", p)),
    call("search", "in_progress", SEARCH),
  ]),
  // what the running step is doing: the live group's line and the working line
  now("UTC-46", "Reading {name}.", [call("read", "in_progress", LEASE)]),
  // the same words over a long name, where the sentence wraps and the pen goes with its last word
  now("UTC-88", "Reading {name}.", [call("read", "in_progress", LONG_NAME)]),
  now("UTC-47", "Reading the documents.", [call("read", "in_progress")]),
  now("UTC-48", "Changing {name}.", [call("edit", "in_progress", LEASE)]),
  now("UTC-49", "Changing a document.", [call("edit", "in_progress")]),
  now("UTC-50", "Deleting {name}.", [call("delete", "in_progress", LEASE)]),
  now("UTC-51", "Deleting a document.", [call("delete", "in_progress")]),
  now("UTC-52", "Moving {name}.", [call("move", "in_progress", LEASE)]),
  now("UTC-53", "Moving a document.", [call("move", "in_progress")]),
  now("UTC-54", "Searching for '{query}'.", [call("search", "in_progress", SEARCH)]),
  now("UTC-55", "Searching the documents.", [call("search", "in_progress")]),
  now("UTC-56", "Searching online for '{query}'.", [call("fetch", "in_progress", ONLINE)]),
  now("UTC-57", "Reading {name} online.", [call("fetch", "in_progress", SITE)]),
  now("UTC-58", "Looking online.", [call("fetch", "in_progress")]),
  now("UTC-59", "Running a task.", [call("execute", "in_progress")]),
  now("UTC-60", "Thinking it through.", [call("think", "in_progress")]),
  now("UTC-61", "Working on it.", [call("other", "in_progress")]),
  // a step a steer moved to the background, told on the folded line (its row's word is U7-26)
  folded("UTC-62", "It went on in the background.", [
    call("read", "completed", { ...LEASE, background: true }),
  ]),
  folded("UTC-63", "1 of them went on in the background.", [
    call("search", "completed", SEARCH),
    call("read", "completed", { ...COMPLAINT, background: true }),
  ]),
  folded("UTC-64", "{n} of them went on in the background.", [
    call("search", "completed", SEARCH),
    call("read", "completed", { ...COMPLAINT, background: true }),
    call("read", "completed", { ...FORM, background: true }),
  ]),
  ...UTC_TASKS,
];
