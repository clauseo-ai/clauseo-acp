// @vitest-environment happy-dom
// The step group in the room over FakeTransport: every run of tool calls and thoughts between two of the agent's texts
// folded into one line with its summary and icons, opened in place by a real button to its rows (each a paper by its
// file name, its folder on hover), a failure kept on the folded line, permission prompts and questions never folded,
// the running group and the working line saying what is being done now, and axe clean in every state, theme and
// language.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import axe from "axe-core";
import { ToolKindIcon } from "@clauseo/components/clauseo/tool-kind-icons.tsx";
import { IconBreak, IconNeedsPermission } from "@clauseo/components/icons/icons.tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { frame } from "@clauseo/components/lib/words-frame.ts";
import { afterEach, beforeAll, expect, test } from "vitest";
import {
  agentText,
  header,
  permission,
  reset,
  step,
  toolCall,
  upsert,
  userMessage,
  uuid,
} from "../../testing/stream-script.ts";
import type {
  ToolCallEntry,
  ToolCallStatus,
  ToolKind,
  ViewEntry,
} from "../../transport/protocol.ts";
import { mountRoom, type Harness } from "./harness.ts";

let h: Harness | null = null;
beforeAll(() => {
  const html = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../../../index.html"),
    "utf8",
  );
  document.title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
});
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

/** A tool call `n` at `order`, of `kind`, touching `path` inside the matter. */
const call = (
  order: number,
  n: number,
  kind: ToolKind,
  status: ToolCallStatus = "completed",
  over: Partial<ToolCallEntry> = {},
): ViewEntry => ({
  tool_call: { ...toolCall(order, n, status).tool_call!, kind, title: `Tool ${n}`, ...over },
});
const read = (order: number, n: number, path: string, status: ToolCallStatus = "completed") =>
  call(order, n, kind("read"), status, { locations: [{ inside: { path } }] });
const kind = (k: ToolKind) => k;
const search = (order: number, n: number, q: string, status: ToolCallStatus = "completed") =>
  call(order, n, "search", status, { raw_input: { inline: JSON.stringify({ pattern: q }) } });
const elicitation = (order: number): ViewEntry => ({
  elicitation: {
    order,
    elicitation: uuid(1, 9),
    request: { url: { message: "Sign in to Westlaw", url: "https://example.com/login" } },
    state: "pending",
  },
});

const ASKED = userMessage(5, 1, "What does the lease say about notice?");
const groups = () => h!.all("step-group");
const lineOf = (g: HTMLElement | undefined) => g?.querySelector<HTMLButtonElement>("button");

test("everything between two of the agent's texts folds into one group: one line, its summary and icons, no rows", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      agentText(6, 1, "Reading the lease first."),
      read(7, 201, "papers/Lease deed.pdf"),
      agentText(8, 2, "Weighing clause nine.", "thought"),
      read(9, 202, "papers/2019/Notice.pdf"),
      search(10, 203, "notice period"),
      agentText(11, 3, "Clause nine needs 30 days' notice."),
      read(12, 204, "papers/Reply.docx"),
    ]),
  ]);
  const [first, second] = groups();
  expect(groups()).toHaveLength(2);
  // the thought folded with the tool calls; the answer's words stand outside
  expect(first?.textContent).toBe("Read 2 documents, searched the documents.");
  expect(second?.textContent).toBe("Read 1 document.");
  expect(h.all("message-agent")).toHaveLength(2);
  expect(h.all("tool-call")).toHaveLength(0);
  expect(h.all("thought")).toHaveLength(0);
  // its icons: what was done most, first
  expect(first?.querySelectorAll(".step-group-icons svg")).toHaveLength(2);
  const line = lineOf(first)!;
  expect(line.getAttribute("type")).toBe("button");
  expect(line.getAttribute("aria-expanded")).toBe("false");
});

test("a mode switch on the folded line draws its own glyph, not other's, though its words count it with the rest", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      call(7, 201, "switch_mode"),
      agentText(8, 1, "Planning first."),
      read(9, 202, "papers/Lease deed.pdf"),
      call(10, 203, "switch_mode"),
    ]),
  ]);
  const glyph = (k: string) =>
    renderToStaticMarkup(<ToolKindIcon kind={k} size={14} className="step-icon" />);
  expect(glyph("switch_mode")).not.toBe(glyph("other"));
  const [alone, mixed] = groups();
  expect(lineOf(alone)?.textContent).toBe("Used a tool.");
  expect([...alone!.querySelectorAll(".step-group-icons svg")].map((e) => e.outerHTML)).toEqual([
    glyph("switch_mode"),
  ]);
  expect([...mixed!.querySelectorAll(".step-group-icons svg")].map((e) => e.outerHTML)).toEqual([
    glyph("read"),
    glyph("switch_mode"),
  ]);
});

test("opened in place: its rows, each with its icon, the paper by its file name and its folder on hover", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      read(7, 201, "papers/2019/Lease deed.pdf"),
      agentText(8, 2, "Weighing clause nine.", "thought"),
      search(9, 202, "notice period"),
      // no title: nothing names the task (tool-rows.test.tsx has the titled ones)
      call(10, 203, "execute", "failed", { title: "" }),
      agentText(11, 3, "Clause nine needs notice."),
    ]),
  ]);
  const line = lineOf(groups()[0])!;
  await h.click(line);
  expect(line.getAttribute("aria-expanded")).toBe("true");
  const rows = h.all("tool-call");
  expect(line.getAttribute("aria-controls")).toBe(h.one("step-group-rows")?.id);
  // the words, apart from the clock time at each row's end (step-times.test.tsx)
  expect(rows.map((r) => r.querySelector(".step-row-text")?.textContent)).toEqual([
    "Read Lease deed.pdf.",
    "Searched for 'notice period'.",
    "Tried to run a command. · Failed",
  ]);
  expect(rows.map((r) => r.dataset["kind"])).toEqual(["read", "search", "execute"]);
  expect(rows[0]?.dataset["toolCallId"]).toBe(uuid(201, 7));
  expect(rows[0]?.querySelector("[title]")?.getAttribute("title")).toBe("papers/2019");
  for (const r of rows) expect(r.querySelectorAll("svg")).toHaveLength(1);
  // the thought, in its place among them
  expect(h.one("thought")?.textContent).toBe("Weighing clause nine.");
  // and folded again
  await h.click(line);
  expect(h.all("tool-call")).toHaveLength(0);
  expect(line.getAttribute("aria-expanded")).toBe("false");
});

test("a failed row's state follows a dot, Failed, with the break icon (DESIGN, the step group, Open), in either language; a stopped row keeps its kind's icon", async () => {
  const glyph = (k: string) =>
    renderToStaticMarkup(<ToolKindIcon kind={k} size={14} className="step-icon" />);
  for (const [language, failed, stopped] of [
    ["en", "Failed", "Stopped"],
    ["hi", "विफल", "रोका गया"],
  ] as const) {
    h = await mountRoom({ display: { language } });
    h.deliver([
      reset([
        ASKED,
        read(7, 201, "papers/2019/Lease deed.pdf"),
        call(8, 202, "execute", "failed"),
        call(9, 203, "execute", "cancelled"),
        agentText(10, 2, "Clause nine needs notice."),
      ]),
    ]);
    await h.click(lineOf(groups()[0])!);
    const [, bad, halted] = h.all("tool-call");
    expect(bad?.dataset["status"]).toBe("failed");
    expect(bad?.querySelector(".step-row-mark")?.textContent).toBe(failed);
    expect(bad?.querySelector(".step-row-text")?.textContent?.endsWith(" · " + failed)).toBe(true);
    // the break in the kind's place, its row's only glyph
    const glyphs = bad!.querySelectorAll("svg");
    expect(glyphs).toHaveLength(1);
    expect(glyphs[0]!.outerHTML).toBe(
      renderToStaticMarkup(<IconBreak size={14} className="step-icon" />),
    );
    expect(halted?.querySelector(".step-row-mark")?.textContent).toBe(stopped);
    expect(halted?.querySelector("svg")?.outerHTML).toBe(glyph("execute"));
    await h.unmount();
    h = null;
    document.body.replaceChildren();
  }
});

test("a web fetch the site refused is a page that couldn't open, never Failed, row and folded line alike", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      call(7, 201, "fetch", "completed", {
        title: "Fetch https://www.sci.gov.in/",
        tool_name: "WebFetch",
        raw_input: { inline: JSON.stringify({ url: "https://www.sci.gov.in/" }) },
        content: [
          {
            text: {
              text: {
                inline:
                  "The server returned HTTP 403 Forbidden.\n\nThe response body was not retrieved.",
              },
            },
          },
        ],
      }),
      agentText(8, 2, "The site refused the fetch."),
    ]),
  ]);
  await h.click(lineOf(groups()[0])!);
  const [row] = h.all("tool-call");
  // a page that couldn't open, not a failure (step-misses.ts): its reason in its words, no mark, no break
  expect(row?.querySelector(".step-row-text")?.textContent).toBe(
    "Couldn't open sci.gov.in: the site refused.",
  );
  expect(row?.querySelector(".step-row-mark")).toBeNull();
  expect(row?.dataset["failed"]).toBeUndefined();
  expect(h.one("step-group-trouble")).toBeNull();
  expect(lineOf(groups()[0])?.textContent).toContain("Couldn't open 1 page.");
});

test("a failure stays visible on the folded line", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      read(7, 201, "a/Lease.pdf"),
      call(8, 202, "fetch", "failed"),
      agentText(9, 3, "Done."),
    ]),
  ]);
  const g = groups()[0]!;
  expect(g.dataset["trouble"]).toBe("true");
  expect(h.one("step-group-trouble")?.textContent).toBe("1 failed.");
  expect(lineOf(g)?.textContent).toBe("Read 1 document. 1 failed.");
});

test("two failed tasks with nothing to tell them apart say Tried to run a command. once (D-077)", async () => {
  h = await mountRoom();
  h.deliver([
    reset([
      ASKED,
      call(7, 201, "execute", "failed", { title: "" }),
      call(8, 202, "execute", "failed", { title: "" }),
      agentText(9, 3, "Done."),
    ]),
  ]);
  const said = h.one("step-group-trouble")?.textContent ?? "";
  expect(said).toBe("Tried to run a command. And 1 more.");
  expect(said.split("Tried to run a command.")).toHaveLength(2);
});

test("a step in a state this version can't read shows neither failed nor done: the folded line and its row agree", async () => {
  h = await mountRoom();
  h.deliver([reset([ASKED, read(7, 201, "a/Lease.pdf", "unknown"), agentText(9, 3, "Done.")])]);
  const g = groups()[0]!;
  expect(g.dataset["trouble"]).toBeUndefined();
  expect(h.one("step-group-trouble")).toBeNull();
  expect(lineOf(g)?.textContent).toBe("State not known.");
  await h.click(lineOf(g));
  const row = h.all("tool-call")[0]!;
  expect(row.querySelector(".step-row-text")?.textContent).toBe("Lease.pdf. · State not known");
  // its own kind's icon on both, never the break
  const icon = (el: Element) => el.querySelector("svg")?.outerHTML;
  expect(icon(row)).toBe(icon(lineOf(g)!.querySelector(".step-group-icons")!));
});

test("a permission prompt and a question for the lawyer never fold: each stands between the groups", async () => {
  h = await mountRoom();
  h.deliver([
    reset(
      [
        ASKED,
        read(7, 201, "a/Lease.pdf"),
        call(8, 202, "edit", "pending", { locations: [{ inside: { path: "a/Reply.docx" } }] }),
        permission(9, 202),
        read(10, 203, "a/Notice.pdf"),
        elicitation(11),
        read(12, 204, "a/Deed.pdf"),
      ],
      header("needs_you"),
    ),
  ]);
  expect(groups()).toHaveLength(3);
  const prompt = h.one("permission");
  const question = h.one("elicitation");
  expect(prompt).not.toBeNull();
  expect(question).not.toBeNull();
  for (const g of groups()) {
    expect(g.contains(prompt)).toBe(false);
    expect(g.contains(question)).toBe(false);
  }
  // in order: a group, the prompt, a group, the question, a group
  const order = [
    ...h.host.querySelectorAll(
      '[data-testid="step-group"], [data-testid="permission"], [data-testid="elicitation"]',
    ),
  ].map((e) => e.getAttribute("data-testid"));
  expect(order).toEqual(["step-group", "permission", "step-group", "elicitation", "step-group"]);
});

test("while the agent works, the live group and the working line say what is being done now", async () => {
  h = await mountRoom();
  h.deliver([
    reset(
      [ASKED, read(7, 201, "a/Lease.pdf"), read(8, 202, "papers/Notice.pdf", "in_progress")],
      header("running"),
    ),
  ]);
  const g = () => groups()[0]!;
  expect(g().dataset["live"]).toBe("true");
  expect(lineOf(g())?.textContent).toBe("Reading Notice.pdf. 1 done so far.");
  expect(h.one("working")?.textContent).toContain("Reading Notice.pdf.");
  // the pen writes in the wait icon's place while the turn runs; one read is a wait in its own words, never a check
  const pen = () => h!.one("working")?.querySelector(".working-pen") ?? null;
  expect(pen()).not.toBeNull();
  expect(h.one("working")?.textContent).not.toContain("Checking");
  // the next step comes in: the line moves to it
  h.deliver([
    upsert(read(8, 202, "papers/Notice.pdf")),
    upsert(search(9, 203, "notice", "in_progress")),
  ]);
  expect(lineOf(g())?.textContent).toBe("Searching for 'notice'. 2 done so far.");
  expect(h.one("working")?.textContent).toContain("Searching for 'notice'.");
  // the answer starts after it: the group settles to its summary, the working line to "Answering."
  h.deliver([upsert(search(9, 203, "notice")), upsert(agentText(10, 3, "Clause nine"))]);
  expect(g().dataset["live"]).toBeUndefined();
  expect(lineOf(g())?.textContent).toBe("Read 2 documents, searched the documents.");
  expect(h.one("working")?.textContent).toContain(frame("en", "Answering."));
  expect(pen()).not.toBeNull();
  // the turn ends: the working line goes, and the pen with it
  h.deliver([upsert(step(11)), upsert(header("idle"))]);
  await h.settle();
  expect(h.one("working")).toBeNull();
  expect(h.host.querySelector(".working-pen")).toBeNull();
});

test("while a permission prompt or a question waits on the lawyer, the working line and the live group's line say so, the permission led by its shield, the question by the question mark, and the pen stops", async () => {
  h = await mountRoom();
  const reply = { locations: [{ inside: { path: "a/Reply.docx" } }] };
  h.deliver([
    reset(
      [ASKED, read(7, 201, "a/Lease.pdf"), call(8, 202, "edit", "in_progress", reply)],
      header("running"),
    ),
  ]);
  const working = () => h!.one("working")!;
  const lead = () =>
    working().querySelector<HTMLElement>(".working")?.dataset["lead"] ?? working().dataset["lead"];
  expect(working().querySelector(".working-pen")).not.toBeNull();
  expect(working().textContent).toContain("Changing Reply.docx.");
  // the agent asks to change the paper: the turn waits on the lawyer
  h.deliver([
    upsert(call(8, 202, "edit", "pending", reply)),
    upsert(permission(9, 202)),
    upsert(header("needs_you")),
  ]);
  await h.settle();
  expect(working().querySelector(".working-pen")).toBeNull();
  expect(lead()).toBe("permission");
  expect(working().textContent).toContain(`${frame("en", "Needs your permission")}.`);
  expect(working().textContent).not.toContain("Changing");
  // the live group's line tells the step as waiting for the lawyer too, never as underway
  const groupLine = () => lineOf(groups()[0])?.textContent ?? "";
  expect(groupLine()).toContain(`${frame("en", "Needs your permission")}.`);
  expect(groupLine()).not.toContain("Changing");
  // and leads with the permission's shield, as the working line does, not the edit's icon
  const icons = lineOf(groups()[0])!.querySelectorAll(".step-group-icons svg");
  expect(icons).toHaveLength(1);
  expect(icons[0]!.outerHTML).toBe(
    renderToStaticMarkup(<IconNeedsPermission size={14} className="step-icon" />),
  );
  expect(groups()[0]!.dataset["live"]).toBe("true");
  // answered, the turn runs again and the pen with it
  h.deliver([upsert(call(8, 202, "edit", "in_progress", reply)), upsert(header("running"))]);
  await h.settle();
  expect(working().querySelector(".working-pen")).not.toBeNull();
  expect(groupLine()).toContain("Changing Reply.docx.");
  // a question for the lawyer, with no permission pending
  h.deliver([reset([ASKED, read(7, 201, "a/Lease.pdf"), elicitation(8)], header("needs_you"))]);
  await h.settle();
  expect(working().querySelector(".working-pen")).toBeNull();
  expect(lead()).toBe("question");
  expect(working().textContent).toContain(`${frame("en", "A question for you")}.`);
  // no step is in hand here, so the group says what finished
  expect(groupLine()).toBe("Read 1 document.");
});

test("in Hindi, the line and the rows in Hindi, the paper's name as filed", async () => {
  h = await mountRoom({ display: { language: "hi" } });
  h.deliver([
    reset([
      ASKED,
      read(7, 201, "papers/Lease deed.pdf"),
      read(8, 202, "papers/Notice.pdf"),
      agentText(9, 3, "ठीक।"),
    ]),
  ]);
  // the summary's parts have no Hindi yet (hi: later): read as English, a capital and a full stop
  expect(lineOf(groups()[0])?.textContent).toBe("Read 2 documents.");
  await h.click(lineOf(groups()[0]));
  expect(h.all("tool-call")[0]?.querySelector(".step-row-text")?.textContent).toBe(
    "Lease deed.pdf पढ़ा गया।",
  );
  expect(h.all("tool-call")[0]?.querySelector('[lang="en"]')?.textContent).toBe("Lease deed.pdf");
});

/** Each state a screenshot names: folded, open, live, failed, and a permission among steps. */
const STATES: Record<
  string,
  { entries: ViewEntry[]; status?: "running" | "needs_you"; open?: boolean }
> = {
  folded: {
    entries: [
      ASKED,
      read(7, 201, "a/Lease.pdf"),
      search(8, 202, "notice"),
      agentText(9, 3, "Done."),
    ],
  },
  open: {
    entries: [
      ASKED,
      read(7, 201, "a/Lease.pdf"),
      agentText(8, 2, "Weighing.", "thought"),
      agentText(9, 3, "Done."),
    ],
    open: true,
  },
  live: {
    entries: [ASKED, read(7, 201, "a/Lease.pdf"), read(8, 202, "a/Notice.pdf", "in_progress")],
    status: "running",
  },
  failed: {
    entries: [
      ASKED,
      read(7, 201, "a/Lease.pdf"),
      call(8, 202, "fetch", "failed"),
      agentText(9, 3, "Done."),
    ],
    open: true,
  },
  "a permission among steps": {
    entries: [
      ASKED,
      read(7, 201, "a/Lease.pdf"),
      call(8, 202, "edit", "pending"),
      permission(9, 202),
      read(10, 203, "a/B.pdf"),
    ],
    status: "needs_you",
  },
};

for (const theme of ["light", "dark"] as const) {
  for (const language of ["en", "hi"] as const) {
    test(`axe finds no violation in the step group's states: ${theme}, ${language}`, async () => {
      for (const [name, state] of Object.entries(STATES)) {
        h = await mountRoom({ display: { theme, language } });
        h.deliver([reset(state.entries, header(state.status ?? "idle"))]);
        await h.settle();
        if (state.open === true) await h.click(lineOf(groups()[0]));
        expect(groups().length, name).toBeGreaterThan(0);
        const results = await axe.run(document, { resultTypes: ["violations"] });
        const found = results.violations.map(
          (v) => `${name}: ${v.id} at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        );
        expect(found).toEqual([]);
        await h.unmount();
        h = null;
      }
    }, 20_000);
  }
}
