// @vitest-environment happy-dom
// The sample matter's first tasks on a new conversation's page (sample-tasks.tsx), in the real room over
// FakeTransport: a new, empty conversation in the sample shows Home's cards under its line, and a press fills its
// composer and sends nothing; once the conversation has a question, the cards go. A matter of the lawyer's own shows
// none on its new conversation.
import { afterEach, expect, test } from "vitest";
import { uuid } from "../testing/stream-script.ts";
import type { HostCommand, ThreadSummary } from "../transport/protocol.ts";
import { fakeNext } from "./fake-next.ts";
import { SAMPLE_MARKS_KEY } from "./first-run/sample.ts";
import type { PaperSummary } from "./host-next.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "./thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  localStorage.removeItem(SAMPLE_MARKS_KEY);
});

const T1 = uuid(1, 1);
const MADE = uuid(9, 1);
const COMPLAINT =
  "Prepare the consumer complaint against the insurer: a chronology, the case law on pre-existing disease, the claim amount from the bills, and an annexure index.";
const CHRONOLOGY =
  "Build a dated chronology from every document, and flag each place two documents disagree.";

const used: ThreadSummary = {
  thread: T1,
  matter: THE_MATTER.matter,
  agent: "claude-acp",
  status: "idle",
  title: "Consumer complaint",
};
const paper = (i: number, path: string): PaperSummary =>
  ({ file: uuid(i, 8), path, size: 1000, modified: 1_730_000_000_000 }) as PaperSummary;

/** The room in THE_MATTER, with one conversation already and two papers; marked a sample made here when `sample`. */
async function mount(sample: boolean) {
  if (sample) localStorage.setItem(SAMPLE_MARKS_KEY, JSON.stringify([THE_MATTER.matter]));
  // the cards are Home's, in its chunk: loaded first, so the page needn't wait on the import
  await import("./home/home.tsx");
  h = await mountRoom({
    threads: [used],
    next: fakeNext({
      matters: () => [],
      papers: [paper(1, "Policy.pdf"), paper(2, "Discharge summary.pdf")],
      parts: ["papers"],
    }),
    dispatch: (command) =>
      command.create_thread !== undefined
        ? { thread_created: { thread: MADE } }
        : defaultOutcome(command),
  });
  await h.click(h.one("new-conversation"));
  for (let i = 0; i < 6 && h.one("home-tasks") === null; i += 1) await h.settle();
}

const words = () =>
  h!.all("home-task").map((t) => t.querySelector(".home-task-words")?.textContent);
const field = () => h!.one("composer") as HTMLTextAreaElement | null;
const kinds = () =>
  h!.transport
    .only("dispatch")
    .map((c) => Object.keys(c.command.command)[0] as keyof HostCommand)
    .filter((k) => k !== "sweep_done");

test("the sample's new conversation shows its tasks under the line; a press fills the composer and sends nothing", async () => {
  await mount(true);
  expect(h!.one("new-conversation-line")?.textContent).toBe(
    "A new conversation. It reads this matter's 2 documents.",
  );
  expect(words()).toEqual([
    COMPLAINT,
    CHRONOLOGY,
    "Redline the junior's draft legal notice with tracked changes, and explain each change in a comment.",
  ]);
  // the cards stand after the line, in the page's order
  const line = h!.one("new-conversation-line")!;
  const cards = h!.one("home-tasks")!;
  expect(line.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await h!.click(h!.all("home-task")[1]);
  expect(field()?.value).toBe(CHRONOLOGY);
  expect(kinds()).toEqual([]);
});

test("the cards go once the sample's new conversation has a question", async () => {
  await mount(true);
  await h!.click(h!.all("home-task")[0]);
  expect(field()?.value).toBe(COMPLAINT);
  await h!.key({ key: "Enter", keyCode: 13 });
  await h!.settle();
  expect(kinds().slice(0, 2)).toEqual(["create_thread", "send_prompt"]);
  expect(h!.one("home-tasks")).toBeNull();
  expect(h!.one("new-conversation-line")).toBeNull();
});

test("a matter of the lawyer's own shows no tasks on its new conversation", async () => {
  await mount(false);
  expect(h!.one("new-conversation-line")).not.toBeNull();
  expect(h!.one("home-tasks")).toBeNull();
});
