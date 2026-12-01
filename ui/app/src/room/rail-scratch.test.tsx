// @vitest-environment happy-dom
// The scratch matter on the rail, in the real room over FakeTransport: Quick questions, the list's first row, opens as
// any matter's row does, its conversations under it and New conversation, so a quick question can start afresh instead
// of always reopening the last one; New conversation's first Ask makes a thread in the scratch matter. Closed, it is one
// row with no conversations.
import { afterEach, expect, test } from "vitest";
import { uuid } from "../testing/stream-script.ts";
import type { MatterSummary, ThreadSummary } from "../transport/protocol.ts";
import { detailed, fakeNext } from "./fake-next.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "./thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
});

const NOW = Date.now();
const SCRATCH: MatterSummary = { matter: uuid(8, 2), name: "Scratch", kind: "scratch" };
const MADE = uuid(9, 1);

const thread = (n: number, title: string, at: number): ThreadSummary => ({
  thread: uuid(n, 1),
  matter: SCRATCH.matter,
  agent: "claude-acp",
  status: "idle",
  title,
  last_activity: at,
});

const THREADS = [
  thread(1, "Limitation for a cheque bounce", NOW - 5_000),
  thread(2, "Stamp duty on a lease", NOW - 60_000),
];

async function mount() {
  const next = fakeNext({
    matters: () => [detailed(THE_MATTER, { last_opened: NOW }), detailed(SCRATCH)],
    threads: (m) => THREADS.filter((t) => t.matter === m),
    frames: true,
  });
  h = await mountRoom({
    matters: [THE_MATTER, SCRATCH],
    threads: THREADS,
    next,
    dispatch: (command) =>
      command.create_thread === undefined
        ? defaultOutcome(command)
        : { thread_created: { thread: MADE } },
  });
  return h;
}

const group = () => h!.one("rail-scratch");
const titles = () =>
  [...(group()?.querySelectorAll(".room-conv-title") ?? [])].map((e) => e.textContent);

test("Quick questions heads the list closed; pressed, its conversations open under its row, with New conversation", async () => {
  await mount();
  // closed: one row, the list's first, with no heading of its own and no conversations
  expect(group()?.querySelector(".room-matter-name")?.textContent).toBe("Quick questions");
  expect(group()?.querySelector("h2, h3")).toBeNull();
  expect(titles()).toEqual([]);
  expect(document.querySelector(".room-rail .room-matter-row")).toBe(
    group()?.querySelector(".room-matter-row"),
  );
  await h!.click(document.querySelector('[data-kind="scratch"]'));
  await h!.settle();
  expect(group()?.querySelector(".room-matter-name")?.textContent).toBe("Quick questions");
  expect(group()?.querySelector(".room-matter-row")?.getAttribute("aria-current")).toBe("page");
  expect(titles()).toEqual(["Limitation for a cheque bounce", "Stamp duty on a lease"]);
  expect(group()?.querySelector('[data-testid="new-conversation"]')).not.toBeNull();
});

test("New conversation in the scratch matter starts afresh, and its first Ask makes a scratch thread", async () => {
  await mount();
  await h!.click(document.querySelector('[data-kind="scratch"]'));
  await h!.settle();
  await h!.click(group()?.querySelector<HTMLElement>('[data-testid="new-conversation"]') ?? null);
  await h!.settle();
  expect(titles()[0]).toBe("Not started yet");
  await h!.type("Is a WhatsApp message a valid notice?");
  await h!.key({ key: "Enter", keyCode: 13 });
  await h!.settle();
  const made = h!.transport.only("dispatch").find((c) => c.command.command.create_thread);
  expect(made?.command.command.create_thread?.matter).toBe(SCRATCH.matter);
});
