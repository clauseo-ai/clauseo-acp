// @vitest-environment happy-dom
// Rename on the rail (rail-conversations.tsx, conversations.ts), in the real room over FakeTransport: the open
// conversation's actions offer Rename, whose field stands in the row's place with its title; Enter keeps a changed
// name, shown at once and sent as the lawyer's own title (rename_thread, no placeholder); Esc, or no change, sends
// nothing; a header or a list row from before the host's rename never puts the old name back meanwhile; a refusal puts
// it back, says why on the row, and leaves an untitled conversation its first-words title to come.
import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { errorWords } from "@clauseo/components/lib/words-errors.ts";
import { header, reset, THREAD, upsert, uuid } from "../testing/stream-script.ts";
import type { HostCommand, ThreadId, ThreadSummary } from "../transport/protocol.ts";
import { MAX_TITLE_CHARS } from "./conversation-title.ts";
import { defaultOutcome, mountRoom, THE_MATTER, type Harness } from "./thread/harness.ts";

let h: Harness | null = null;
afterEach(async () => {
  await h?.unmount();
  h = null;
  vi.restoreAllMocks();
});

const T1 = uuid(0, 1);
// the open one, on the stream the harness delivers headers to
const T2 = THREAD;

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
async function startRename(title = "Indemnity") {
  await h!.click(document.querySelector<HTMLElement>(`[aria-label="Actions for ${title}"]`));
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
        ? Promise.reject({ code: "command.invalid", message: "refused", retryable: false })
        : defaultOutcome(command),
  });
  await startRename();
  await typeAnd("Indemnity, clause 14", "Enter");
  expect(titles()).toEqual(["Indemnity", "Lease notice"]);
});

/** The open thread's header, naming `title`. */
const titled = (title: string, status: "idle" | "running" = "running") => ({
  header: { ...header(status).header!, title },
});

test("a header from before the host's rename keeps the typed name; the host's own then stands", async () => {
  h = await mountRoom({ threads: THREADS });
  await startRename();
  await typeAnd("Indemnity, clause 14", "Enter");
  // a turn's header that left before the rename landed: the old title in it
  h.deliver([reset([], titled("Indemnity"))]);
  await h.settle();
  expect(titles()).toEqual(["Indemnity, clause 14", "Lease notice"]);
  // the host's own echo, then a later header: the name stands
  h.deliver([upsert(titled("Indemnity, clause 14", "idle"))]);
  await h.settle();
  expect(titles()).toEqual(["Indemnity, clause 14", "Lease notice"]);
});

test("a refused rename says why on the row, and an untitled conversation still takes its first words", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const untitled: ThreadSummary = {
    thread: T2,
    matter: THE_MATTER.matter,
    agent: "claude-acp",
    status: "idle",
  };
  let refuse = true;
  h = await mountRoom({
    threads: [thread(T1, "Lease notice"), untitled],
    dispatch: (command: HostCommand) =>
      command.rename_thread !== undefined && refuse
        ? Promise.reject({ code: "command.invalid", message: "refused", retryable: false })
        : defaultOutcome(command),
  });
  await startRename("New conversation");
  await typeAnd("Indemnity", "Enter");
  expect(titles()[0]).toBe("New conversation");
  const said = document.querySelector('[data-testid="conversation-rename-refused"]');
  expect(said?.textContent).toBe(errorWords("en", "command.invalid"));
  expect(said?.getAttribute("role")).toBe("status");
  // its first question titles it from its first words, as any untitled conversation is
  refuse = false;
  await h.type("What does clause nine say about notice?");
  await h.key({ key: "Enter", keyCode: 13 });
  await h.settle();
  await vi.waitFor(() =>
    expect(h!.sent("rename_thread").at(-1)).toMatchObject({ thread: T2, placeholder: true }),
  );
});

test("a name past the host's limit is cut to MAX_TITLE_CHARS characters, counted as characters", async () => {
  h = await mountRoom({ threads: THREADS });
  // 201 emoji: 402 UTF-16 units, 201 characters
  await startRename();
  await typeAnd("😀".repeat(MAX_TITLE_CHARS + 1), "Enter");
  const sent = h.sent("rename_thread").at(-1)?.title ?? "";
  expect(Array.from(sent)).toHaveLength(MAX_TITLE_CHARS);
  expect(titles()[0]).toBe(sent);
});

test("a name the host would refuse (a bidi control, a line separator) sends nothing, keeps the old name and says why", async () => {
  h = await mountRoom({ threads: THREADS });
  for (const typed of [
    "Indemnity \u202Eclause",
    "Indemnity\u2028clause",
    "\u2066Indemnity, 14\u2069",
  ]) {
    await startRename();
    await typeAnd(typed, "Enter");
    expect(titles()).toEqual(["Indemnity", "Lease notice"]);
    const said = document.querySelector('[data-testid="conversation-rename-refused"]');
    expect(said?.textContent, JSON.stringify(typed)).toBe(errorWords("en", "command.invalid"));
  }
  expect(h.sent("rename_thread")).toEqual([]);
});

test("two quick renames both refused put the old name back, and an untitled conversation still takes its first words", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const untitled: ThreadSummary = {
    thread: T2,
    matter: THE_MATTER.matter,
    agent: "claude-acp",
    status: "idle",
  };
  const answers: (() => void)[] = [];
  let refuse = true;
  h = await mountRoom({
    threads: [thread(T1, "Lease notice"), untitled],
    dispatch: (command: HostCommand) =>
      command.rename_thread !== undefined && refuse
        ? new Promise((_done, refused) =>
            answers.push(() =>
              refused({ code: "command.invalid", message: "refused", retryable: false }),
            ),
          )
        : defaultOutcome(command),
  });
  await startRename("New conversation");
  await typeAnd("Indemnity", "Enter");
  await startRename("Indemnity");
  await typeAnd("Indemnity, clause 14", "Enter");
  expect(titles()[0]).toBe("Indemnity, clause 14");
  // the host refuses both, in order
  for (const refuseOne of answers.splice(0)) await act(async () => refuseOne());
  await h.settle();
  expect(titles()[0]).toBe("New conversation");
  refuse = false;
  await h.type("What does clause nine say about notice?");
  await h.key({ key: "Enter", keyCode: 13 });
  await h.settle();
  await vi.waitFor(() =>
    expect(h!.sent("rename_thread").at(-1)).toMatchObject({ thread: T2, placeholder: true }),
  );
});

test("Rename keeps its field when the menu would hand the focus back to the composer (WebKit, run 3)", async () => {
  // WebKit on the Mac never focuses a pressed button, so the menu remembers what had the focus before it opened
  // (here the composer) and hands it back as it shuts: the field, blurred at once, ended the rename unchanged
  h = await mountRoom({ threads: THREADS });
  const composer = document.querySelector<HTMLTextAreaElement>('[data-testid="composer"]');
  act(() => composer?.focus());
  expect(document.activeElement).toBe(composer);
  await startRename();
  await h.settle();
  expect(field()?.value).toBe("Indemnity");
  expect(document.activeElement).toBe(field());
  await typeAnd("Indemnity, clause 14", "Enter");
  expect(h.sent("rename_thread")).toEqual([{ thread: T2, title: "Indemnity, clause 14" }]);
});
