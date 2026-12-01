// The step group's model and words: which rows fold into a group, the folded line's summary for each mix of kinds,
// what failed kept on it, each row's words, and the paper named by its file, its folder kept for the hover.
import { stepLive } from "@clauseo/components/lib/words-steps-live.ts";
import { mt } from "@clauseo/components/lib/words-matters.ts";
import { steps } from "@clauseo/components/lib/words-steps.ts";
import { describe, expect, test } from "vitest";
import { agentText, chosen, header, permission, toolCall } from "../../testing/stream-script.ts";
import type {
  EntryId,
  PermissionEntry,
  ToolCallEntry,
  ToolCallStatus,
  ToolKind,
} from "../../transport/protocol.ts";
import { entryIdOf, type StreamView } from "../../store/view.ts";
import { doingOf, doingPick, internalOf, placeOf, splitPath, titleOf } from "./step-names.ts";
import {
  doneOf,
  doneSoFar,
  hoverOf,
  iconsOf,
  kindsOf,
  lineOf,
  markOf,
  promptsAtTheirCalls,
  restOf,
  segmentsOf,
  segmentsPick,
  summaryOf,
  troubleOf,
  type Part,
  type Segment,
} from "./steps.ts";

let n = 0;
/** A tool call of `kind`, with what the agent gave for it. */
function call(
  kind: ToolKind,
  status: ToolCallStatus = "completed",
  over: Partial<ToolCallEntry> = {},
): ToolCallEntry {
  n += 1;
  return { ...toolCall(10 + n, 300 + n, status).tool_call!, kind, title: "", ...over };
}
const raw = (v: object) => ({ raw_input: { inline: JSON.stringify(v) } });

describe("segmentsOf", () => {
  const parts: Record<string, Part> = {};
  const of = (spec: string) => {
    // t: a tool call, h: a thought, a: an answer's words, p: a permission, q: an elicitation
    const ids = spec.split("").map((c, i) => {
      const id = `${c}${i}`;
      parts[id] = c === "t" ? "tool" : c === "h" ? "thought" : "alone";
      return id;
    });
    return segmentsOf(ids, (id) => parts[id]!).map((s) =>
      s.row !== undefined ? s.row : `[${s.group.join(" ")}]`,
    );
  };

  test("everything between two of the agent's texts folds into one group, thoughts with the tool calls", () => {
    expect(of("aththa")).toEqual(["a0", "[t1 h2 t3 h4]", "a5"]);
    expect(of("tttt")).toEqual(["[t0 t1 t2 t3]"]);
  });

  test("a run of thoughts alone is no group: its thoughts stand as rows", () => {
    expect(of("ahha")).toEqual(["a0", "h1", "h2", "a3"]);
  });

  test("a permission prompt or a question parts the runs either side, and never folds", () => {
    expect(of("ttpttqt")).toEqual(["[t0 t1]", "p2", "[t3 t4]", "q5", "[t6]"]);
  });
});

describe("promptsAtTheirCalls", () => {
  const group = (...ids: string[]): Segment => ({ group: ids as EntryId[] });
  const row = (id: string): Segment => ({ row: id as EntryId });
  const calls: Record<string, string> = { p1: "t1", p2: "t2", p3: "t3" };
  const callOf = (id: EntryId) => (calls[id] ?? null) as EntryId | null;
  const shown = (segments: readonly Segment[]) =>
    promptsAtTheirCalls(segments, callOf).map((s) =>
      s.row !== undefined ? s.row : `[${s.group.join(" ")}]`,
    );

  test("a prompt answered after the next step began stands after its own step, not the next one's", () => {
    // the dry run: two commands, the first one's prompt, a third command (refused unasked), the second one's prompt
    expect(shown([group("t1", "t2"), row("p1"), group("t3"), row("p2")])).toEqual([
      "[t1 t2]",
      "p1",
      "p2",
      "[t3]",
    ]);
  });

  test("a prompt right after its own step, or with no tool call, stays where it is", () => {
    const segments = [group("t1"), row("p1"), row("a5"), group("t3"), row("p3"), row("q9")];
    expect(shown(segments)).toEqual(["[t1]", "p1", "a5", "[t3]", "p3", "q9"]);
  });

  test("a prompt never moves ahead of the agent's words or a notice that came between", () => {
    const segments = [group("t1", "t2"), row("a5"), group("t3"), row("n6"), group("t4"), row("p2")];
    expect(shown(segments)).toEqual(["[t1 t2]", "a5", "[t3]", "n6", "p2", "[t4]"]);
    expect(shown([group("t1", "t2"), row("a5"), group("t3"), row("p2")])).toEqual([
      "[t1 t2]",
      "a5",
      "p2",
      "[t3]",
    ]);
  });
});

describe("segmentsPick", () => {
  test("only an answered prompt moves back to its step; a pending one stays put", () => {
    const of = (state: PermissionEntry["state"]) => {
      // two steps, a third begun, then the second one's prompt
      const entries = [toolCall(1, 61, "completed"), toolCall(2, 62, "completed")]
        .concat(agentText(3, 63, "Then the third."), toolCall(4, 64, "pending"))
        .concat(permission(5, 65, state, 62));
      const paged = new Map(entries.map((e) => [entryIdOf(e), e] as const));
      const ids = entries.map(entryIdOf);
      const name = (id: EntryId) => `${ids.indexOf(id)}`;
      return segmentsPick(
        ids,
        paged,
      )(undefined).map((s) =>
        s.row !== undefined ? name(s.row) : `[${s.group.map(name).join(" ")}]`,
      );
    };
    expect(of("pending")).toEqual(["[0 1]", "2", "[3]", "4"]);
    expect(of(chosen("allow_once"))).toEqual(["[0 1]", "2", "4", "[3]"]);
  });
});

describe("the folded line", () => {
  test("one sentence naming each part, the most done first, ties in the order they came; one and many counted apart", () => {
    const calls = [
      call("search"),
      call("read"),
      call("read"),
      call("read"),
      call("search"),
      call("execute"),
    ];
    expect(summaryOf("en", calls)).toBe("Read 3 documents, searched the documents, ran 1 command.");
    // the parts' Hindi is still to come (hi: later): read as English, a capital and a full stop
    expect(summaryOf("hi", calls)).toBe("Read 3 documents, searched the documents, ran 1 command.");
    expect(summaryOf("en", [call("read")])).toBe("Read 1 document.");
    expect(summaryOf("en", [call("search")])).toBe("Searched the documents.");
  });

  test("papers read counts each paper once, never a guide or a listing; their rows stay as they were", () => {
    const lease = () => call("read", "completed", raw({ path: "papers/Lease deed.pdf" }));
    // one paper read three times is one paper
    expect(summaryOf("en", [lease(), lease(), lease()])).toBe("Read 1 document.");
    const guide = call("read", "completed", raw({ path: "/x/skills/legal-drafting/SKILL.md" }));
    const listing = call("read", "completed", { tool_name: "LS", ...raw({ path: "papers/" }) });
    const ls = call("read", "completed", { title: "ls papers" });
    const notice = call("read", "completed", raw({ path: "papers/2019/Notice.pdf" }));
    const calls = [lease(), guide, notice, listing, lease(), ls];
    // the guide read is a skill used, named in its own part
    expect(summaryOf("en", calls)).toBe("Read 2 documents, used the legal drafting skill.");
    expect(doneOf("en", guide)).toBe("Used the legal drafting skill.");
    expect(kindsOf(calls)).toEqual([{ kind: "read", n: 6 }]);
    // a read that names no paper counts once, as before
    expect(summaryOf("en", [lease(), call("read"), call("read")])).toBe("Read 3 documents.");
  });

  test("a change only outside the matter (the agent's own scratch file) is no paper changed", () => {
    const outside = (display: string) => ({ locations: [{ outside: { display } }] });
    const inside = (path: string) => ({ locations: [{ inside: { path } }] });
    const scratch = call(
      "edit",
      "completed",
      outside("/Users/x/Library/Application Support/Clauseo/agent-state/t1/work/conv.py"),
    );
    const notice = call("edit", "completed", inside("papers/Draft notice.docx"));
    const commands = Array.from({ length: 6 }, () => call("execute"));
    const reads = [call("read", "completed", raw({ path: "papers/a.pdf" }))];
    reads.push(call("read", "completed", raw({ path: "papers/b.pdf" })));
    // the health matter's stopped answer: six commands, two papers read, and conv.py written in the work folder
    expect(summaryOf("en", [...commands, ...reads, scratch])).toBe(
      "Ran 6 commands, read 2 documents.",
    );
    // a paper changed still counts, beside the scratch file that doesn't
    expect(summaryOf("en", [scratch, notice])).toBe("Changed 1 document.");
    // a change naming no place counts as before; the scratch file alone is a tool used, never a paper
    expect(summaryOf("en", [call("edit")])).toBe("Changed 1 document.");
    expect(summaryOf("en", [scratch])).toBe("Used a tool.");
  });

  test("every kind has its words", () => {
    const kinds: ToolKind[] = ["edit", "delete", "move", "fetch", "think", "other"];
    expect(kinds.map((k) => summaryOf("en", [call(k), call(k)]))).toEqual([
      "Changed 2 documents.",
      "Deleted 2 documents.",
      "Moved 2 documents.",
      "Looked online.",
      "Planned the work.",
      "Used a tool.",
    ]);
    // a kind from a newer agent, or switch_mode, with nothing to name it, is a tool used, never "other things"
    expect(summaryOf("en", [call("switch_mode"), call("unknown")])).toBe("Used a tool.");
    // a tool with a name is named by it, made readable
    expect(summaryOf("en", [call("other", "completed", { tool_name: "FetchCauseList" })])).toBe(
      "Used fetch cause list.",
    );
    // one of Claude's own tools by what it does, never its name
    expect(summaryOf("en", [call("other", "completed", { tool_name: "TodoWrite" })])).toBe(
      "Planned the work.",
    );
  });

  test("every part is named, however many: nothing is left to a count of more", () => {
    const calls = [
      call("read"),
      call("read"),
      call("search"),
      call("edit"),
      call("fetch"),
      call("move"),
    ];
    expect(summaryOf("en", calls)).toBe(
      "Read 2 documents, searched the documents, changed 1 document, looked online, moved 1 document.",
    );
    expect(kindsOf(calls).map((k) => k.kind)).toEqual(["read", "search", "edit", "fetch", "move"]);
    // switch_mode is counted as other but draws its own glyph, unless another kind shares other's count
    expect(iconsOf([call("read"), call("switch_mode")])).toEqual(["read", "switch_mode"]);
    expect(iconsOf([call("switch_mode"), call("unknown")])).toEqual(["other"]);
    expect(lineOf("en", [{ tool_call: call("switch_mode") }], false).kinds).toEqual([
      "switch_mode",
    ]);
  });

  test("at rest the line's words and icons count only finished steps: a step still waiting, failed or stopped is never told as done", () => {
    const lease = raw({ path: "a/Lease deed.pdf" });
    // UTC-17: one read done, one change still waiting on the lawyer: the words and the icons count the read alone
    expect(restOf("en", [call("read"), call("edit", "pending", lease)])).toEqual({
      kinds: ["read"],
      line: "Read 1 document.",
      trouble: "",
    });
    expect(
      restOf("en", [call("read"), call("fetch", "failed"), call("search", "cancelled")]),
    ).toEqual({
      kinds: ["read"],
      line: "Read 1 document.",
      trouble: "1 failed. 1 stopped.",
    });
    // none done: the step still to finish says what it is doing, with its own icon
    expect(restOf("en", [call("read", "failed", lease), call("edit", "pending", lease)])).toEqual({
      kinds: ["edit"],
      line: "Changing Lease deed.pdf.",
      trouble: "1 failed.",
    });
    const line = (calls: ToolCallEntry[]) =>
      lineOf(
        "en",
        calls.map((c) => ({ tool_call: c })),
        false,
      );
    expect(line([call("read"), call("edit", "pending", lease)]).kinds).toEqual(["read"]);
  });

  test("every step over and none finished: what was tried is the trouble, said once, never followed by It failed.", () => {
    const lease = raw({ path: "a/Lease deed.pdf" });
    // no kind icon: the break leads alone, so the one step isn't marked twice
    expect(restOf("en", [call("read", "failed", lease)])).toEqual({
      kinds: [],
      line: "",
      trouble: "Tried to read Lease deed.pdf.",
    });
    expect(restOf("hi", [call("read", "failed", lease)]).trouble).toBe(
      "Lease deed.pdf पढ़ने की कोशिश की गई।",
    );
    expect(
      restOf("en", [
        call("read", "failed", lease),
        ...Array.from({ length: 4 }, () => call("edit", "cancelled")),
      ]).trouble,
    ).toBe("Tried to read Lease deed.pdf. Tried to change a document. And 3 more.");
    for (const lang of ["en", "hi"] as const) {
      const one = restOf(lang, [call("fetch", "failed")]);
      expect(one.trouble).not.toContain(troubleOf(lang, [call("fetch", "failed")]));
    }
  });

  test("the same tried words are said once, the repeat counted in the more (D-077)", () => {
    const task = () => call("execute", "failed");
    expect(restOf("en", [task(), task()]).trouble).toBe("Tried to run a command. And 1 more.");
    expect(restOf("hi", [task(), task()]).trouble.split("Tried to run a command.")).toHaveLength(2);
  });

  test("a failure stays on the line, one of many; a stop too", () => {
    expect(troubleOf("en", [call("read"), call("fetch", "failed")])).toBe("1 failed.");
    expect(
      troubleOf("en", [call("read", "failed"), call("fetch", "failed"), call("read", "cancelled")]),
    ).toBe("2 failed. 1 stopped.");
    expect(troubleOf("hi", [call("read"), call("fetch", "failed")])).toBe("1 विफल रहा।");
    expect(troubleOf("en", [call("read"), ...[1, 2].map(() => call("read", "cancelled"))])).toBe(
      "2 stopped.",
    );
  });

  test("live, a step waiting on the lawyer is told as waiting for them, never as underway", () => {
    const edit = {
      tool_call: call("edit", "pending", { title: "/Users/x/Notice to the bank.docx" }),
    };
    const done = { tool_call: call("read") };
    const asked = lineOf("en", [done, edit], true, "permission");
    expect(asked.line).toBe("Needs your permission.");
    expect(asked.more).toBe("1 done so far.");
    // led by the wait's own icon, never the edit's
    expect(asked.kinds).toEqual([]);
    expect(asked.asks).toBe("permission");
    expect(lineOf("en", [done, edit], true, "question").asks).toBe("question");
    expect(lineOf("en", [done, edit], true).asks).toBeUndefined();
    expect(lineOf("en", [done, edit], true, "question").line).toBe("A question for you.");
    expect(lineOf("hi", [done, edit], true, "permission").line).not.toMatch(/बदल/);
    // with nothing asked it says what the step is doing
    expect(lineOf("en", [done, edit], true).line).toMatch(/^Changing /);
  });

  test("the failed are counted on their own, never as 'of them' of a count that holds only what finished (UTC-40)", () => {
    const calls = [call("read"), call("fetch", "failed"), call("fetch", "failed")];
    const sentence = (lang: "en" | "hi") => {
      const r = restOf(lang, calls);
      return `${r.line} ${r.trouble}`;
    };
    expect(sentence("en")).toBe("Read 1 document. 2 failed.");
    // the summary part's English changed ("1 paper read." to "read 1 paper"), so its Hindi is still to come; the
    // trouble's English did not, and its approved Hindi still shows
    expect(sentence("hi")).toBe("Read 1 document. 2 विफल रहे।");
    expect(sentence("en")).not.toContain("of them");
    expect(sentence("hi")).not.toContain("उनमें से");
    expect(troubleOf("en", [call("read")])).toBe("");
  });

  test("live, the count done so far", () => {
    expect(doneSoFar("en", [call("read", "in_progress")])).toBe("");
    expect(doneSoFar("en", [call("read"), call("read", "in_progress")])).toBe("1 done so far.");
    expect(doneSoFar("hi", [call("read"), call("read"), call("read", "in_progress")])).toBe(
      "अब तक 2 पूरे हुए।",
    );
  });
});

describe("friendly names", () => {
  test("a paper inside the matter by its file name, its folder for the hover", () => {
    const c = call("read", "completed", {
      title: "Read /Users/asha/Matters/Acme/papers/Lease deed.pdf",
      locations: [{ inside: { path: "papers/2019/Lease deed.pdf", line: 4 } }],
    });
    expect(placeOf(c)).toMatchObject({
      name: "Lease deed.pdf",
      where: "papers/2019",
      outside: false,
    });
    expect(doneOf("en", c)).toBe("Read Lease deed.pdf.");
    expect(doingOf("en", c)).toBe("Reading Lease deed.pdf.");
    expect(doneOf("hi", c)).toBe("Lease deed.pdf पढ़ा गया।");
  });

  test("with no locations, the raw input's path; outside the matter, flagged", () => {
    const c = call("edit", "completed", raw({ file_path: "/Users/asha/Matters/Acme/Reply.docx" }));
    expect(placeOf(c)).toMatchObject({ name: "Reply.docx", where: "/Users/asha/Matters/Acme" });
    expect(doneOf("en", c)).toBe("Changed Reply.docx.");
    const out = call("read", "completed", { locations: [{ outside: { display: "/etc/hosts" } }] });
    expect(placeOf(out)).toMatchObject({ name: "hosts", where: "/etc", outside: true });
  });

  test("a search by its words, a fetch by its site, a task by its description", () => {
    expect(doneOf("en", call("search", "completed", raw({ pattern: "notice period" })))).toBe(
      "Searched for 'notice period'.",
    );
    expect(
      doneOf("en", call("fetch", "completed", raw({ url: "https://www.indiankanoon.org/doc/1/" }))),
    ).toBe("Read indiankanoon.org online.");
    expect(doingOf("en", call("fetch", "in_progress", raw({ query: "Section 138 NI Act" })))).toBe(
      "Searching online for 'Section 138 NI Act'.",
    );
    expect(
      doneOf(
        "en",
        call("execute", "completed", raw({ command: "ls", description: "List the documents" })),
      ),
    ).toBe("Ran: list the documents.");
    expect(doneOf("en", call("execute"))).toBe("Ran a command.");
    expect(doneOf("en", call("read"))).toBe("Read the documents.");
  });

  test("nothing else to go on: the title, its absolute paths cut to their file names", () => {
    expect(titleOf("Ask the service about /Users/asha/Matters/Acme/notes.txt")).toBe(
      "Ask the service about notes.txt",
    );
    expect(titleOf("Open C:\\Users\\asha\\Lease.pdf now")).toBe("Open Lease.pdf now");
    expect(doneOf("en", call("other", "completed", { title: "Ask the document service" }))).toBe(
      "Ask the document service.",
    );
    expect(doneOf("en", call("other"))).toBe("Used a tool.");
    expect(splitPath("papers/")).toEqual({ name: "papers", folder: "" });
  });

  test("no path or words but the title: the row reads the title, its path cut to the file name and its folder on hover, never the generic sentence again", () => {
    const titled = (kind: ToolKind, title: string) => call(kind, "completed", { title });
    const reads = [
      titled("read", "Read /Users/x/Matters/Sharma/Complaint.pdf"),
      titled("read", "Read /Users/x/Matters/Sharma/Form DIR-12.pdf"),
    ];
    expect(reads.map((c) => doneOf("en", c))).toEqual([
      "Read Complaint.pdf.",
      "Read Form DIR-12.pdf.",
    ]);
    expect(reads.map(hoverOf)).toEqual(["/Users/x/Matters/Sharma", "/Users/x/Matters/Sharma"]);
    // a paper's step takes the paper its title names, so it reads in the room's own words
    expect(doneOf("en", titled("edit", "Edit C:\\Matters\\Sharma\\Reply.docx"))).toBe(
      "Changed Reply.docx.",
    );
    expect(hoverOf(titled("search", "grep notice period"))).toBeNull();
  });

  test("a step tried and not done never reads as done, even when only its title or a task's description names it", () => {
    const lease = { title: "Read /Users/x/Matters/Lease.pdf" };
    expect(doneOf("en", call("read", "failed", lease))).toBe("Tried to read Lease.pdf.");
    expect(doneOf("hi", call("read", "failed", lease))).toBe("Lease.pdf पढ़ने की कोशिश की गई।");
    expect(restOf("en", [call("read", "failed", lease)]).trouble).toBe("Tried to read Lease.pdf.");
    expect(doneOf("en", call("other", "cancelled", { title: "Check the share register" }))).toBe(
      "Tried: Check the share register.",
    );
    expect(doneOf("hi", call("other", "cancelled", { title: "Check the share register." }))).toBe(
      "कोशिश की गई: Check the share register।",
    );
    const count = raw({ command: "x", description: "Count the pages" });
    expect(doneOf("en", call("execute", "failed", count))).toBe("Tried to run: count the pages.");
    // done, the agent's own words after "Ran:"
    expect(doneOf("en", call("execute", "completed", count))).toBe("Ran: count the pages.");
    expect(doneOf("en", call("other", "completed", { title: "Check the share register" }))).toBe(
      "Check the share register.",
    );
  });

  test("a step in a state this version can't read is neither done nor failed nor running: no tense, no break, out of the counts, the line and the row agree", () => {
    const lease = {
      locations: [{ inside: { path: "papers/Lease.pdf" } }],
    } as Partial<ToolCallEntry>;
    const unknown = call("read", "unknown", lease);
    const words = [
      doneOf("en", unknown),
      doneOf("en", call("other", "unknown", { title: "Check the share register" })),
      doneOf("en", call("search", "unknown", raw({ pattern: "notice period" }))),
      doneOf("en", call("execute", "unknown")),
      restOf("en", [unknown]).line,
    ];
    expect(words).toEqual([
      "Lease.pdf.",
      "Check the share register.",
      "'notice period'.",
      "State not known.",
      "State not known.",
    ]);
    // never the running words nor the done or tried ones
    for (const w of words)
      expect(w).not.toMatch(/\b\w+ing\b|^(Read|Changed|Searched|Ran|Did|Tried)\b/);
    expect(restOf("en", [unknown])).toEqual({
      kinds: ["read"],
      line: "State not known.",
      trouble: "",
    });
    expect(restOf("hi", [unknown]).line).toBe("स्थिति ज्ञात नहीं।");
    expect(markOf("en", unknown)).toBe("State not known");
    expect(markOf("hi", unknown)).toBe("स्थिति ज्ञात नहीं");
    // a row nothing names says it once, with no mark after
    expect(markOf("en", call("execute", "unknown"))).toBeNull();
    // beside one done and one failed: counted in neither
    const mixed = [call("read", "completed", lease), unknown, call("fetch", "failed")];
    expect(restOf("en", mixed)).toEqual({
      kinds: ["read"],
      line: "Read 1 document.",
      trouble: "1 failed.",
    });
    // beside one failed and none done: the failure alone is what was tried
    expect(restOf("en", [unknown, call("read", "failed", lease)]).trouble).toBe(
      "Tried to read Lease.pdf.",
    );
  });

  test("a web address in a title is no path: it stays whole in the words and on hover", () => {
    expect(titleOf("Fetch https://example.com/a/b")).toBe("Fetch https://example.com/a/b");
    expect(titleOf("Open file:///Users/x/a.pdf")).toBe("Open file:///Users/x/a.pdf");
    const open = call("other", "in_progress", { title: "Open https://indiankanoon.org/doc/123/" });
    expect(doingOf("en", open)).toBe("Open https://indiankanoon.org/doc/123/.");
    expect(doingOf("en", open)).not.toContain("https:123");
    expect(hoverOf(open)).toBe("https://indiankanoon.org/doc/123/");
    // a path after a word's slash or a colon is no path either; a real one beside an address is still cut
    expect(titleOf("Compare https://x.org/a/b with /Users/x/Lease.pdf")).toBe(
      "Compare https://x.org/a/b with Lease.pdf",
    );
    // with no title either, the generic sentence
    expect(doneOf("en", call("read"))).toBe("Read the documents.");
    expect(hoverOf(call("read"))).toBeNull();
  });

  test("a row's state where it didn't simply finish", () => {
    expect(markOf("en", call("read", "failed"))).toBe("Failed");
    expect(markOf("en", call("read", "cancelled"))).toBe("Stopped");
    expect(markOf("en", call("read", "pending"))).toBe(steps("en", "Waiting"));
    // the row's word is U7's, one string for it
    expect(markOf("en", call("read", "in_progress", { background: { steer: "m" } }))).toBe(
      mt("en", "In the background"),
    );
    expect(markOf("en", call("read"))).toBeNull();
    // a row that failed or was stopped says, in the past, what it set out to do; never as if it were still going
    expect(doneOf("en", call("read", "failed", raw({ path: "a/Lease.pdf" })))).toBe(
      "Tried to read Lease.pdf.",
    );
    expect(
      doneOf("en", call("fetch", "failed", raw({ url: "https://indiankanoon.org/doc/1/" }))),
    ).toBe("Tried to read indiankanoon.org online.");
    expect(doneOf("en", call("edit", "cancelled"))).toBe("Tried to change a document.");
    expect(doneOf("en", call("other", "failed"))).toBe("Tried to use a tool.");
    expect(doneOf("hi", call("read", "failed", raw({ path: "a/Lease.pdf" })))).toBe(
      "Lease.pdf पढ़ने की कोशिश की गई।",
    );
    // a step that waits or runs still says what it is doing
    expect(doneOf("en", call("read", "pending", raw({ path: "a/Lease.pdf" })))).toBe(
      "Reading Lease.pdf.",
    );
  });
});

describe("doingPick: the working line's words", () => {
  const view = (status: "running" | "idle", entries: { id: EntryId; e: object }[]): StreamView =>
    ({
      header: header(status),
      ids: entries.map((x) => x.id),
      entries: new Map(entries.map((x) => [x.id, x.e])),
    }) as unknown as StreamView;
  const pick = doingPick("en");

  test("what the newest step is doing while it runs; a thought; nothing while the answer is written", () => {
    const reading = call("read", "in_progress", raw({ path: "papers/Lease.pdf" }));
    expect(pick(view("running", [{ id: "tool_call:a", e: { tool_call: reading } }]))).toBe(
      "Reading Lease.pdf.",
    );
    expect(pick(view("running", [{ id: "agent_text:t", e: agentText(1, 1, "", "thought") }]))).toBe(
      stepLive("en", "Thinking it through."),
    );
    expect(pick(view("running", [{ id: "agent_text:a", e: agentText(1, 1, "So") }]))).toBeNull();
    expect(
      pick(view("running", [{ id: "tool_call:a", e: { tool_call: call("read") } }])),
    ).toBeNull();
    expect(pick(view("idle", [{ id: "tool_call:a", e: { tool_call: reading } }]))).toBeNull();
  });
});

describe("the agent's own notes (D-044)", () => {
  const brief = "/Users/x/Library/Application Support/Clauseo/agent-state/m1/notes/matter-brief.md";
  const notes = "C:\\Users\\x\\AppData\\Roaming\\Clauseo\\agent-state\\m1\\notes\\matter-brief.md";
  const outside = (display: string) =>
    ({ locations: [{ outside: { display } }] }) as Partial<ToolCallEntry>;

  test("a step that touches only the notes, by location, input or title, is internal; a paper's step is not", () => {
    expect(internalOf(call("edit", "completed", outside(brief)))).toBe(true);
    expect(internalOf(call("read", "failed", raw({ file_path: brief })))).toBe(true);
    expect(internalOf(call("execute", "completed", { title: `Get-Content ${notes}` }))).toBe(true);
    expect(
      internalOf(call("read", "completed", raw({ file_path: "/Users/x/Matters/Lease.pdf" }))),
    ).toBe(false);
    expect(
      internalOf(call("read", "completed", { title: `diff ${brief} /Users/x/Matters/Lease.pdf` })),
    ).toBe(false);
    expect(internalOf(call("search"))).toBe(false);
  });

  test("the folded line neither counts the brief as a paper changed nor its failed read as failed", () => {
    const rows = [
      call("read", "failed", raw({ file_path: brief })),
      call("edit", "completed", outside(brief)),
      call("read", "completed", raw({ file_path: "/Users/x/Matters/Lease.pdf" })),
    ].map((c) => ({ tool_call: c }));
    const line = lineOf("en", rows, false);
    expect(line.line).toBe("Read 1 document.");
    expect(line.trouble).toBe("");
    const running = { tool_call: call("search", "in_progress") };
    const live = lineOf("en", [...rows, running], true);
    expect(live.more).toBe(steps("en", "1 done so far."));
    expect(live.trouble).toBe("");
  });

  test("a group of nothing but the notes says the work was planned, with no count and no break", () => {
    const rows = [
      call("read", "failed", raw({ file_path: brief })),
      call("edit", "completed", outside(brief)),
    ].map((c) => ({ tool_call: c }));
    expect(lineOf("en", rows, false)).toEqual({
      kinds: ["think"],
      line: steps("en", "Planned the work."),
      trouble: "",
      more: "",
    });
  });
});
