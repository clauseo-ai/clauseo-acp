// @vitest-environment happy-dom
// Home (home-place.ts, home-draft.ts, home-row.tsx, home.tsx) in the real room over FakeTransport: its row on the
// rail's foot turns the work into a new conversation in the open matter, titled Home, the wall hidden, with Home's
// question and its matter picker over the room's own composer and the conversations active last under it; the first
// Ask makes the thread and leaves Home for it; picking the scratch matter moves the new conversation there and Home
// stands; a row opened leaves Home for what it names; the line to Suggested tools stands until the lawyer has a tool.
import { afterEach, expect, test, vi } from "vitest";
import { uuid } from "../../testing/stream-script.ts";
import type { MatterSummary, ThreadSummary } from "../../transport/protocol.ts";
import { detailed, fakeNext } from "../fake-next.ts";
import { provideTools } from "../../settings/sections/tools-model.ts";
import { FakeTools, remote, SUGGESTED } from "../../settings/sections/tools-fake.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "../thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  localStorage.clear();
  vi.restoreAllMocks();
});

const NOW = Date.now();
const OTHER: MatterSummary = { matter: uuid(7, 2), name: "Kapoor Exports", kind: "folder" };
const SCRATCH: MatterSummary = { matter: uuid(8, 2), name: "Scratch", kind: "scratch" };
const MADE = uuid(9, 1);

const thread = (n: number, matter: MatterSummary, title: string, at: number): ThreadSummary => ({
  thread: uuid(n, 1),
  matter: matter.matter,
  agent: "claude-acp",
  status: "idle",
  title,
  last_activity: at,
});

const THREADS = [
  thread(1, THE_MATTER, "Bail conditions", NOW - 60_000),
  thread(2, OTHER, "Export credit terms", NOW - 5_000),
  thread(3, SCRATCH, "Limitation for a cheque bounce", NOW - 30_000),
];

async function mount(servers: "none" | "one" = "none") {
  const next = fakeNext({
    matters: () => [
      detailed(THE_MATTER, { last_opened: NOW, last_activity: NOW - 60_000 }),
      detailed(OTHER, { last_opened: NOW - 3_600_000, last_activity: NOW - 5_000 }),
      detailed(SCRATCH, { last_activity: NOW - 30_000 }),
    ],
    threads: (m) => THREADS.filter((t) => t.matter === m),
    frames: true,
  });
  h = await mountRoom({
    matters: [THE_MATTER, OTHER, SCRATCH],
    threads: THREADS,
    next,
    openSettings: () => {},
    dispatch: (command) =>
      command.create_thread === undefined
        ? defaultOutcome(command)
        : { thread_created: { thread: MADE } },
  });
  provideTools(
    h.transport,
    new FakeTools({
      control: "lawyer",
      servers: servers === "none" ? [] : [remote("lex", "https://lex.example/mcp")],
      suggested: SUGGESTED,
    }),
  );
  return h;
}

const texts = (id: string) => h!.all(id).map((e) => e.textContent);
const field = () => h!.one("composer") as HTMLTextAreaElement | null;
const picker = () => document.querySelector<HTMLElement>('[role="combobox"][aria-label="Ask in"]');
const draftRow = () =>
  h!
    .all("conversation")
    .find((r) => r.querySelector(".room-conv-title")?.textContent === "Not started yet");

/** Presses Home's row and waits for its chunk and its draft. */
async function openHome() {
  await h!.click(h!.one("home-entry"));
  await vi.waitFor(() => expect(h!.one("home")).not.toBeNull());
  await h!.settle();
}

test("Home is a new conversation in the open matter: its question and picker over the room's composer", async () => {
  await mount();
  expect(h!.one("home")).toBeNull();
  // Home is a house beside New matter, named to assistive technology and under the pointer
  const entry = h!.one("home-entry");
  expect(entry?.getAttribute("aria-label")).toBe("Home");
  expect(entry?.title).toBe("Home");
  expect(
    entry?.closest(".room-rail-first")?.querySelector('[data-testid="new-matter"]'),
  ).not.toBeNull();
  await openHome();
  expect(entry?.getAttribute("aria-current")).toBe("page");
  expect(h!.one("home")?.querySelector("h2")?.textContent).toBe("Start a conversation");
  // the work is Home's: the room's composer in it, a draft open in the matter, the thread's box hidden by Home's sheet
  const work = document.querySelector(".room-work");
  expect(work?.hasAttribute("data-home")).toBe(true);
  expect(work?.contains(field())).toBe(true);
  expect(picker()?.textContent).toContain("Sharma v. State of Delhi");
  expect(draftRow()?.getAttribute("aria-current")).toBe("true");
  // the conversations active last, every matter's, the scratch matter's named as the room names it
  expect(texts("home-conversation")).toEqual([
    "Export credit termsKapoor Exports",
    "Limitation for a cheque bounceQuick questions",
    "Bail conditionsSharma v. State of Delhi",
  ]);
});

test("the first Ask on Home makes the thread in the picked matter and leaves Home for it", async () => {
  await mount();
  await openHome();
  await h!.type("Summarise the bail order");
  await h!.key({ key: "Enter", keyCode: 13 });
  await h!.settle();
  const made = h!.transport.only("dispatch").find((c) => c.command.command.create_thread);
  expect(made?.command.command.create_thread?.matter).toBe(THE_MATTER.matter);
  await vi.waitFor(() => expect(h!.one("home")).toBeNull());
  expect(h!.one("home-entry")?.getAttribute("aria-current")).toBeNull();
  expect(document.querySelector(".room-work")?.hasAttribute("data-home")).toBe(false);
});

test("picking the scratch matter moves Home's new conversation there, and Home stands", async () => {
  await mount();
  await openHome();
  await h!.click(picker());
  await h!.settle();
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent === "Quick questions",
  );
  expect(option).toBeDefined();
  await h!.click(option ?? null);
  await h!.settle();
  await vi.waitFor(() => expect(picker()?.textContent).toContain("Quick questions"));
  await h!.settle();
  expect(h!.one("home")).not.toBeNull();
  expect(h!.one("home-entry")?.getAttribute("aria-current")).toBe("page");
  expect(draftRow()?.getAttribute("aria-current")).toBe("true");
});

test("a conversation opened from Home leaves it for that conversation", async () => {
  await mount();
  await openHome();
  await h!.click(h!.all("home-conversation")[2] ?? null);
  await h!.settle();
  expect(h!.one("home")).toBeNull();
  expect(h!.one("home-entry")?.getAttribute("aria-current")).toBeNull();
});

test("the line to Suggested tools stands until the lawyer has a tool, and opens Settings › Tools", async () => {
  await mount();
  await openHome();
  await vi.waitFor(() => expect(h!.one("home-tools")).not.toBeNull());
  await h!.click(h!.one("home-tools-open"));
  expect(h!.transport.only("open_settings")).toEqual([{ call: "open_settings", section: "tools" }]);
  await h!.unmount();
  await mount("one");
  await openHome();
  expect(h!.one("home-tools")).toBeNull();
});
