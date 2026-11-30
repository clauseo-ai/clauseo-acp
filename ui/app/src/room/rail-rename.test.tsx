// @vitest-environment happy-dom
// Rename on the rail (rail-conversations.tsx, conversations.ts), in the real room over FakeTransport: the open
// conversation's actions offer Rename, whose field stands in the row's place with its title; Enter keeps a changed
// name, shown at once and sent as the lawyer's own title (rename_thread, no placeholder); Esc, or no change, sends
// nothing; a refusal puts the old name back.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { uuid } from "../testing/stream-script.ts";
import type { HostCommand, ThreadId, ThreadSummary } from "../transport/protocol.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "./thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  vi.restoreAllMocks();
});

const T1 = uuid(1, 1);
const T2 = uuid(2, 1);

const thread = (id: ThreadId, title: string): ThreadSummary => ({
  thread: id,
  matter: THE_MATTER.matter,
  agent: "claude-acp",
  status: "idle",
  title,
});

const THREADS = [thread(T1, "Lease notice"), thread(T2, "Indemnity")];

const titles = () =>
  h!.all("conversation").map((r) => r.querySelector(".room-conv-title")?.textContent);
const field = () =>
  document.querySelector<HTMLInputElement>('[data-testid="conversation-rename-field"]');

/** Opens the open conversation's actions and presses Rename. */
async function startRename() {
  await h!.click(document.querySelector<HTMLElement>('[aria-label="Actions for Indemnity"]'));
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (i) => i.textContent === "Rename",
  );
  await h!.click(item ?? null);
}

/** Types `text` into the field and presses `key`. */
async function typeAnd(text: string, key: "Enter" | "Escape") {
  const el = field();
  if (el === null) throw new Error("no rename field");
  await act(async () => {
    el.value = text;
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  await h!.settle();
}

test("Rename puts the title in a field in the row's place; Enter keeps the new name and sends it as the lawyer's", async () => {
  h = await mountRoom({ threads: THREADS });
  expect(titles()).toEqual(["Indemnity", "Lease notice"]);
  await startRename();
  expect(field()?.value).toBe("Indemnity");
  expect(field()?.getAttribute("aria-label")).toBe("Conversation name");
  expect(document.activeElement).toBe(field());
  await typeAnd("  Indemnity, clause 14  ", "Enter");
  expect(field()).toBeNull();
  expect(titles()).toEqual(["Indemnity, clause 14", "Lease notice"]);
  expect(h.sent("rename_thread")).toEqual([{ thread: T2, title: "Indemnity, clause 14" }]);
});

test("Esc, or Enter with the name unchanged or empty, keeps the old name and sends nothing", async () => {
  h = await mountRoom({ threads: THREADS });
  for (const [text, key] of [
    ["Something else", "Escape"],
    ["Indemnity", "Enter"],
    ["   ", "Enter"],
  ] as const) {
    await startRename();
    await typeAnd(text, key);
    expect(field()).toBeNull();
    expect(titles()).toEqual(["Indemnity", "Lease notice"]);
    // the row is back, its menu shut
    expect(document.querySelector('[role="menu"]')).toBeNull();
  }
  expect(h.sent("rename_thread")).toEqual([]);
});

test("a rename the host refuses puts the old name back", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h = await mountRoom({
    threads: THREADS,
    dispatch: (command: HostCommand) =>
      command.rename_thread !== undefined
        ? Promise.reject({ code: "command.invalid", message: "refused" })
        : defaultOutcome(command),
  });
  await startRename();
  await typeAnd("Indemnity, clause 14", "Enter");
  expect(titles()).toEqual(["Indemnity", "Lease notice"]);
});
