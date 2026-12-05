// @vitest-environment happy-dom
// The agent condensing the conversation in the room (condense.ts, condense-row.tsx, condense-exchange.tsx; the host's
// one compaction marker): the lawyer's /compact shows as the divider alone, with no "You" and no empty answer, while
// the working line says it is condensing; once condensed, "Earlier conversation condensed", whose "What was kept"
// opens the summary; a failed or stopped one is a quiet line; the agent's own condensing mid-answer sits in that answer;
// one that runs between turns puts its line on the composer; a /compact that answered in words draws as any exchange;
// and the `/` menu says /compact in plain words.
import { afterEach, expect, test } from "vitest";
import { agentText, header, reset, step, userMessage, uuid } from "../../testing/stream-script.ts";
import type { CompactionStatus, ViewEntry } from "../../transport/protocol.ts";
import { mountRoom, type Harness } from "./harness.ts";
import { condenseCommand, onlyCondensing, plainCommands } from "./condense.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  document.body.replaceChildren();
});

const FIRST_TURN = uuid(1, 4);
const SECOND_TURN = uuid(2, 4);

/** The first exchange: a question and its answer. */
const first: ViewEntry[] = [
  {
    user_message: {
      ...userMessage(10, 1, "What does clause 4 say?").user_message!,
      turn: FIRST_TURN,
    },
  },
  {
    agent_text: {
      ...agentText(11, 1, "Clause 4 caps the liability.").agent_text!,
      turn: FIRST_TURN,
    },
  },
  step(19, { turn: FIRST_TURN }),
];

const compaction = (order: number, status: CompactionStatus, summary?: string): ViewEntry => ({
  marker: {
    order,
    event: uuid(order, 9),
    ts: order * 1000,
    kind: {
      compaction: { status, ...(summary === undefined ? {} : { summary: { inline: summary } }) },
    },
  },
});

/** The lawyer's /compact (`text`) as the second turn, then `rest`. */
const compactTurn = (rest: ViewEntry[], text = "/compact"): ViewEntry[] => [
  ...first,
  { user_message: { ...userMessage(20, 2, text).user_message!, turn: SECOND_TURN } },
  ...rest,
];

async function shown(entries: ViewEntry[], status: "idle" | "running" = "idle") {
  h = await mountRoom();
  h.deliver([reset(entries, header(status))]);
  await h.settle();
  return h;
}

test("a /compact running: its divider alone says so, the working line too, and no You or empty answer shows", async () => {
  const room = await shown(compactTurn([compaction(21, "started")]), "running");
  const divider = room.one("condense-divider");
  expect(divider?.dataset["state"]).toBe("started");
  expect(divider?.textContent).toBe("Condensing the conversation so far…");
  expect(room.all("message-user")).toHaveLength(1);
  expect(room.host.textContent).not.toContain("/compact");
  expect(room.one("working")?.textContent).toContain("Condensing the conversation so far.");
});

test("condensed: the divider, and What was kept opens the summary as written", async () => {
  const summary = "## Lease review\n\n- Clause 4 caps the liability.";
  const room = await shown(
    compactTurn([compaction(21, "completed", summary), step(29, { turn: SECOND_TURN })]),
  );
  expect(room.one("condense-divider")?.textContent).toContain("Earlier conversation condensed");
  expect(room.one("condense-summary")).toBeNull();
  const more = room.one("condense-more");
  expect(more?.getAttribute("aria-expanded")).toBe("false");
  await room.click(more);
  expect(more?.getAttribute("aria-expanded")).toBe("true");
  expect(room.one("condense-summary")?.querySelector("h2")?.textContent).toBe("Lease review");
  // the step of the /compact turn draws nothing of its own: no "Clauseo" answer under the divider
  expect(room.all("message-agent")).toHaveLength(1);
});

test("with no summary, nothing to open; a failed and a stopped one each say so in a quiet line", async () => {
  let room = await shown(
    compactTurn([compaction(21, "completed"), step(29, { turn: SECOND_TURN })]),
  );
  expect(room.one("condense-more")).toBeNull();
  await room.unmount();
  room = await shown(compactTurn([compaction(21, "failed"), step(29, { turn: SECOND_TURN })]));
  expect(room.one("condense-line")?.textContent).toBe(
    "Couldn't condense the conversation. It carries on as it was.",
  );
  await room.unmount();
  room = await shown(
    compactTurn([compaction(21, "cancelled"), step(29, { turn: SECOND_TURN, stop: "cancelled" })]),
  );
  expect(room.one("condense-line")?.textContent).toBe(
    "Condensing stopped. The conversation carries on as it was.",
  );
});

test("a /compact with a note shows the note over the divider", async () => {
  const room = await shown(
    compactTurn([compaction(21, "started")], "/compact keep the dates"),
    "running",
  );
  expect(room.one("condense-note")?.textContent).toBe(
    "You asked to condense the conversation: “keep the dates”",
  );
});

test("a /compact that answered in words draws as any exchange, its question and answer shown", async () => {
  const words = {
    agent_text: {
      ...agentText(22, 2, "Not enough to condense yet.").agent_text!,
      turn: SECOND_TURN,
    },
  };
  const room = await shown(compactTurn([words, step(29, { turn: SECOND_TURN })]));
  expect(room.one("condense-exchange")).toBeNull();
  expect(room.all("message-user")).toHaveLength(2);
});

test("the agent condensing mid-answer: the divider in that answer; between turns, the composer says so", async () => {
  const mid: ViewEntry[] = [...first.slice(0, 2), compaction(15, "completed"), first[2]!];
  let room = await shown(mid);
  expect(room.one("condense-divider")?.dataset["state"]).toBe("completed");
  expect(room.one("working")).toBeNull();
  await room.unmount();
  room = await shown([...first, compaction(30, "started")]);
  expect(room.one("working")?.textContent).toContain("Condensing the conversation so far.");
});

test("the rules: /compact and its note, what counts as only condensing, and the / menu's words", () => {
  expect(condenseCommand("/compact")).toEqual({ note: "" });
  expect(condenseCommand("  /compact  keep the dates ")).toEqual({ note: "keep the dates" });
  expect(condenseCommand("/compacted")).toBeNull();
  expect(condenseCommand("please /compact")).toBeNull();
  expect(onlyCondensing([])).toBe(true);
  expect(onlyCondensing([compaction(1, "started")])).toBe(true);
  expect(onlyCondensing([step(2)])).toBe(false);
  expect(onlyCondensing([compaction(1, "completed"), step(2, { failure: "agent.exited" })])).toBe(
    false,
  );
  const review = { name: "review", description: "Review a pull request" };
  const agents = [
    {
      name: "compact",
      description: "Clear conversation history but keep a summary",
      input_hint: "<instructions>",
    },
    review,
  ];
  const plain = plainCommands(agents, "en");
  expect(plain[0]).toEqual({
    name: "compact",
    description: "Condense the conversation so far, to leave room to keep going",
  });
  expect(plain[1]).toBe(review);
  const none = [review];
  expect(plainCommands(none, "en")).toBe(none);
});
